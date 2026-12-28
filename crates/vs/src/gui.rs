//! `vs gui`: local web app (127.0.0.1 only). Type a prompt, watch the video get made.
//!
//! A job runs in two phases so every step is visible:
//!   1. Script: Claude Code headless (`claude -p ... --output-format stream-json`) writes
//!      projects/<id>/project.json following the make-video skill. Its text and tool calls stream
//!      into the activity feed.
//!   2. Production: this binary runs `vs make <id>` itself and streams the `[vs]` / Remotion lines,
//!      which the UI turns into the Voice → Media → Timeline → Render stage tracker.
//! Only one production phase runs at a time (voice + render saturate the machine); scripts can overlap.

use crate::{pipeline, post, product, publish, skills, supervisor, util};
use anyhow::{Context, Result};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

const INDEX: &str = include_str!("../gui/index.html");
const APP_JS: &str = include_str!("../gui/app.js");
const APP_CSS: &str = include_str!("../gui/app.css");
const SKILLS_JS: &str = include_str!("../gui/skills.js");
const CALENDAR_JS: &str = include_str!("../gui/calendar.js");

#[path = "autopilot.rs"]
mod autopilot;
#[path = "hostmaker.rs"]
mod hostmaker;

#[derive(Clone, serde::Serialize, serde::Deserialize)]
struct Event {
    t: f64,
    kind: String, // text | tool | result | log | stage | error | info
    text: String,
}

#[derive(serde::Serialize, serde::Deserialize)]
struct Job {
    id: String,
    kind: String, // create | render | make
    project: String,
    prompt: String,
    status: String, // queued | script | waiting | producing | done | failed | cancelled
    started: f64,
    ended: Option<f64>,
    draft: bool,
    #[serde(skip, default)]
    events: Vec<Event>,
    #[serde(skip, default)]
    pid: Option<u32>,
    /// Unix seconds: production passes it as VS_DEADLINE, so a long cloned voice pauses (status "paused") and resumes later.
    #[serde(skip, default)]
    deadline: Option<f64>,
}

struct State {
    root: PathBuf,
    jobs: Mutex<HashMap<String, Job>>,
    order: Mutex<Vec<String>>,
    produce: Mutex<()>, // one `vs make` / `vs render` at a time
}

type S = Arc<State>;

fn now() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs_f64()).unwrap_or(0.0)
}

fn safe_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 80 && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn slug(prompt: &str) -> String {
    let words: Vec<String> = prompt
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| w.len() > 1)
        .take(5)
        .map(|w| w.to_ascii_lowercase())
        .collect();
    let base = if words.is_empty() { "video".to_string() } else { words.join("-") };
    let suffix = format!("{:x}", (now() * 1000.0) as u64 & 0xffff);
    format!("{}-{suffix}", &base[..base.len().min(48)].trim_end_matches('-'))
}

fn strip_ansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            if chars.peek() == Some(&'[') {
                chars.next();
                while let Some(&n) = chars.peek() {
                    chars.next();
                    if n.is_ascii_alphabetic() {
                        break;
                    }
                }
            }
        } else {
            out.push(c);
        }
    }
    out
}

impl State {
    fn push(&self, job: &str, kind: &str, text: impl Into<String>) {
        let ev = Event { t: now(), kind: kind.into(), text: text.into() };
        let line = format!("{:.3}\t{}\t{}\n", ev.t, ev.kind, ev.text.replace('\n', "\\n"));
        let dir = self.root.join(".cache/gui");
        let _ = std::fs::create_dir_all(&dir);
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join(format!("{job}.log"))) {
            let _ = f.write_all(line.as_bytes());
        }
        if let Some(j) = self.jobs.lock().unwrap().get_mut(job) {
            j.events.push(ev);
        }
    }
    fn set(&self, job: &str, f: impl FnOnce(&mut Job)) {
        if let Some(j) = self.jobs.lock().unwrap().get_mut(job) {
            f(j);
            self.save(j);
        }
    }
    /// Job metadata survives restarts in .cache/gui/<job>.json (events are in <job>.log).
    fn save(&self, j: &Job) {
        let dir = self.root.join(".cache/gui");
        let _ = std::fs::create_dir_all(&dir);
        if let Ok(b) = serde_json::to_vec(j) {
            let _ = std::fs::write(dir.join(format!("{}.json", j.id)), b);
        }
    }
    fn load(&self) {
        let dir = self.root.join(".cache/gui");
        let Ok(rd) = std::fs::read_dir(&dir) else { return };
        let mut loaded: Vec<Job> = rd
            .flatten()
            .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
            .filter_map(|e| serde_json::from_slice::<Job>(&std::fs::read(e.path()).ok()?).ok())
            .collect();
        loaded.sort_by(|a, b| a.started.partial_cmp(&b.started).unwrap_or(std::cmp::Ordering::Equal));
        let mut jobs = self.jobs.lock().unwrap();
        let mut order = self.order.lock().unwrap();
        for mut j in loaded {
            if let Ok(log) = std::fs::read_to_string(dir.join(format!("{}.log", j.id))) {
                j.events = log
                    .lines()
                    .filter_map(|l| {
                        let mut it = l.splitn(3, '\t');
                        let t = it.next()?.parse().ok()?;
                        let kind = it.next()?.to_string();
                        Some(Event { t, kind, text: it.next().unwrap_or("").replace("\\n", "\n") })
                    })
                    .collect();
            }
            if !matches!(j.status.as_str(), "done" | "failed" | "cancelled") {
                j.status = "failed".into(); // the server stopped while it ran
                j.ended.get_or_insert(j.started);
            }
            order.push(j.id.clone());
            jobs.insert(j.id.clone(), j);
        }
    }
    fn status(&self, job: &str) -> String {
        self.jobs.lock().unwrap().get(job).map(|j| j.status.clone()).unwrap_or_default()
    }
}

pub fn serve(port: u16, open: bool) -> Result<()> {
    let root = util::root()?;
    let addr = format!("127.0.0.1:{port}");
    let server = Server::http(&addr).map_err(|e| anyhow::anyhow!("cannot listen on {addr}: {e}"))?;
    let state: S = Arc::new(State { root, jobs: Mutex::new(HashMap::new()), order: Mutex::new(vec![]), produce: Mutex::new(()) });
    state.load();
    autopilot::start(state.clone());
    publish::start(state.root.clone());
    supervisor::start(state.root.clone());
    let url = format!("http://{addr}");
    util::log(format!("Video Studio GUI on {url}  (Ctrl+C to stop)"));
    if open {
        let _ = Command::new("open").arg(&url).spawn();
    }
    for req in server.incoming_requests() {
        let st = state.clone();
        std::thread::spawn(move || {
            if let Err(e) = handle(&st, req) {
                eprintln!("gui: {e:#}");
            }
        });
    }
    Ok(())
}

fn json_resp(v: &Value, code: u16) -> Response<std::io::Cursor<Vec<u8>>> {
    Response::from_data(serde_json::to_vec(v).unwrap_or_default())
        .with_status_code(StatusCode(code))
        .with_header(hdr("Content-Type", "application/json"))
        .with_header(hdr("Cache-Control", "no-store"))
}

fn hdr(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).unwrap()
}

fn text_resp(body: &str, ctype: &str) -> Response<std::io::Cursor<Vec<u8>>> {
    Response::from_data(body.as_bytes().to_vec()).with_header(hdr("Content-Type", ctype)).with_header(hdr("Cache-Control", "no-store"))
}

fn err(msg: impl std::fmt::Display, code: u16) -> Response<std::io::Cursor<Vec<u8>>> {
    json_resp(&json!({ "error": msg.to_string() }), code)
}

fn body_json(req: &mut Request) -> Result<Value> {
    let mut s = String::new();
    req.as_reader().take(2_000_000).read_to_string(&mut s)?;
    Ok(if s.trim().is_empty() { json!({}) } else { serde_json::from_str(&s).context("invalid JSON body")? })
}

fn query(url: &str) -> HashMap<String, String> {
    url.split_once('?')
        .map(|(_, q)| {
            q.split('&')
                .filter_map(|kv| kv.split_once('='))
                .map(|(k, v)| (k.to_string(), urldecode(v)))
                .collect()
        })
        .unwrap_or_default()
}

fn urldecode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn handle(st: &S, mut req: Request) -> Result<()> {
    let method = req.method().clone();
    let url = req.url().to_string();
    let path = url.split('?').next().unwrap_or("/").to_string();
    let parts: Vec<&str> = path.trim_matches('/').split('/').collect();

    let resp = match (&method, parts.as_slice()) {
        (Method::Get, [""]) | (Method::Get, ["index.html"]) => text_resp(INDEX, "text/html; charset=utf-8"),
        (Method::Get, ["app.js"]) => text_resp(APP_JS, "text/javascript; charset=utf-8"),
        (Method::Get, ["app.css"]) => text_resp(APP_CSS, "text/css; charset=utf-8"),
        (Method::Get, ["skills.js"]) => text_resp(SKILLS_JS, "text/javascript; charset=utf-8"),
        (Method::Get, ["calendar.js"]) => text_resp(CALENDAR_JS, "text/javascript; charset=utf-8"),
        (Method::Get, ["api", "supervisor"]) => json_resp(&supervisor::api_get(&st.root), 200),
        (Method::Post, ["api", "supervisor", "run"]) => {
            supervisor::run_now(st.root.clone());
            json_resp(&json!({ "started": true }), 200)
        }
        (Method::Get, ["api", "publish"]) => json_resp(&publish::api_get(&st.root), 200),
        (Method::Post, ["api", "publish", rest @ ..]) => {
            let b = body_json(&mut req)?;
            match publish::api_post(&st.root, rest, &b) {
                Ok(v) => json_resp(&v, 200),
                Err(e) => err(format!("{e:#}"), 400),
            }
        }
        (Method::Get, ["api", "calendar"]) => json_resp(&autopilot::api_get(st), 200),
        (Method::Post, ["api", "calendar", rest @ ..]) => {
            let b = body_json(&mut req)?;
            match autopilot::api_post(st, rest, &b) {
                Ok(v) => json_resp(&v, 200),
                Err(e) => err(format!("{e:#}"), 400),
            }
        }
        (Method::Get, ["files", rest @ ..]) => return serve_file(st, req, &rest.join("/")),

        (Method::Get, ["api", "voices"]) => json_resp(&voices(), 200),
        (Method::Get, ["api", "voices", "sample"]) => match voice_sample(st, query(&url).get("v").map(String::as_str).unwrap_or("")) {
            Ok(b) => Response::from_data(b).with_header(hdr("Content-Type", "audio/wav")).with_header(hdr("Cache-Control", "max-age=3600")),
            Err(e) => err(format!("{e:#}"), 404),
        },
        (Method::Get, ["api", "health"]) => json_resp(&health(st), 200),
        (Method::Get, ["api", "agents"]) => json_resp(&agents_status(), 200),
        (Method::Get, ["api", "looks"]) => json_resp(&themes_json(st), 200),
        (Method::Get, ["api", "skills"]) => match skills::catalog(&st.root) {
            Ok(v) => json_resp(&v, 200),
            Err(e) => err(format!("{e:#}"), 500),
        },
        // { "what": "sync" | "update" | "deps", "engine": "shotcraft" | ..., "extra": ["voice"] }
        (Method::Post, ["api", "skills", "install"]) => {
            let b = body_json(&mut req)?;
            let ok_word = |w: &str| !w.is_empty() && w.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
            let mut args: Vec<String> = vec![];
            match b["what"].as_str().unwrap_or("sync") {
                "sync" => {}
                "update" => args.push("update".into()),
                "deps" => {
                    args.push("deps".into());
                    args.push(b["engine"].as_str().unwrap_or("").into());
                    for x in b["extra"].as_array().into_iter().flatten().filter_map(|v| v.as_str()) {
                        args.push(x.into());
                    }
                }
                _ => {}
            }
            if args.iter().all(|a| ok_word(a)) {
                json_resp(&json!({ "id": start_install(st, args) }), 200)
            } else {
                err("bad install request", 400)
            }
        }
        (Method::Post, ["api", "films", id, action]) if safe_id(id) => {
            let b = body_json(&mut req)?;
            match *action {
                "revise" => {
                    let engine = film_meta(st, id).and_then(|m| m["engine"].as_str().map(String::from)).unwrap_or_else(|| "cinematic".into());
                    let prompt = b["prompt"].as_str().unwrap_or("").trim().to_string();
                    if prompt.is_empty() {
                        err("say what to change", 400)
                    } else {
                        let mut b = b.clone();
                        if let Some(m) = film_meta(st, id) {
                            for k in ["format", "language", "options", "layers"] {
                                if b[k].is_null() {
                                    b[k] = m[k].clone();
                                }
                            }
                        }
                        match start_film(st, &engine, id, &prompt, &b, true) {
                            Ok(j) => json_resp(&json!({ "id": j }), 200),
                            Err(e) => err(format!("{e:#}"), 400),
                        }
                    }
                }
                "workbench" => match open_workbench(st, id) {
                    Ok(v) => json_resp(&v, 200),
                    Err(e) => err(format!("{e:#}"), 400),
                },
                "delete-output" => {
                    let mut n = 0;
                    for e in std::fs::read_dir(skills::films_dir(&st.root).join(id).join("out")).into_iter().flatten().flatten() {
                        if e.path().is_file() && std::fs::remove_file(e.path()).is_ok() {
                            n += 1;
                        }
                    }
                    json_resp(&json!({ "removed": n }), 200)
                }
                _ => err("unknown action", 404),
            }
        }
        (Method::Get, ["api", "palette"]) => match palette_preview(st, &query(&url)) {
            Ok(v) => json_resp(&v, 200),
            Err(e) => err(format!("{e:#}"), 400),
        },
        (Method::Get, ["api", "jobs"]) => {
            let jobs = st.jobs.lock().unwrap();
            let order = st.order.lock().unwrap();
            let list: Vec<Value> = order
                .iter()
                .rev()
                .filter_map(|id| jobs.get(id))
                .map(|j| json!({"id": j.id, "kind": j.kind, "project": j.project, "prompt": j.prompt, "status": j.status, "started": j.started, "ended": j.ended, "draft": j.draft}))
                .collect();
            json_resp(&json!(list), 200)
        }
        (Method::Get, ["api", "jobs", id]) => {
            let since: usize = query(&url).get("since").and_then(|s| s.parse().ok()).unwrap_or(0);
            let jobs = st.jobs.lock().unwrap();
            match jobs.get(*id) {
                Some(j) => {
                    let evs: Vec<&Event> = j.events.iter().skip(since).collect();
                    json_resp(
                        &json!({"id": j.id, "kind": j.kind, "project": j.project, "prompt": j.prompt, "status": j.status, "started": j.started, "ended": j.ended, "draft": j.draft, "total": j.events.len(), "events": evs}),
                        200,
                    )
                }
                None => err("no such job", 404),
            }
        }
        (Method::Post, ["api", "jobs"]) => {
            let b = body_json(&mut req)?;
            match start_create(st, &b) {
                Ok(id) => json_resp(&json!({ "id": id }), 200),
                Err(e) => err(e, 400),
            }
        }
        (Method::Post, ["api", "jobs", id, "cancel"]) => {
            let pid = st.jobs.lock().unwrap().get(*id).and_then(|j| j.pid);
            st.set(id, |j| j.status = "cancelled".into());
            if let Some(pid) = pid {
                let _ = Command::new("kill").arg(pid.to_string()).status();
            }
            st.push(id, "error", "cancelled by user");
            json_resp(&json!({"ok": true}), 200)
        }
        (Method::Post, ["api", "uploads"]) => {
            let q = query(&url);
            let batch = q.get("batch").cloned().unwrap_or_default();
            let name = sanitize_name(q.get("name").map(String::as_str).unwrap_or("screen.png"));
            if !safe_id(&batch) {
                err("bad batch id", 400)
            } else {
                let dir = st.root.join("studio/public/uploads").join(&batch);
                std::fs::create_dir_all(&dir)?;
                let mut data = Vec::new();
                req.as_reader().take(60_000_000).read_to_end(&mut data)?;
                std::fs::write(dir.join(&name), &data)?;
                json_resp(&json!({ "path": format!("uploads/{batch}/{name}"), "bytes": data.len() }), 200)
            }
        }
        (Method::Get, ["api", "projects"]) => json_resp(&list_projects(st), 200),
        (Method::Get, ["api", "projects", id]) => match project_detail(st, id).or_else(|_| film_detail(st, id)) {
            Ok(v) => json_resp(&v, 200),
            Err(e) => err(e, 404),
        },
        (Method::Post, ["api", "projects", id, action]) if safe_id(id) => {
            let b = body_json(&mut req)?;
            let draft = b["draft"].as_bool().unwrap_or(false);
            match *action {
                "render" | "make" => json_resp(&json!({ "id": start_production(st, id, action, draft) }), 200),
                "sheet" => match run_vs(st, &["sheet", id].iter().map(|s| s.to_string()).chain(draft.then(|| "--draft".to_string())).collect::<Vec<_>>()) {
                    Ok(out) => json_resp(&json!({ "ok": true, "out": out }), 200),
                    Err(e) => err(e, 500),
                },
                "look" => {
                    let pj = st.root.join("projects").join(id).join("project.json");
                    let r = (|| -> Result<Value> {
                        let mut pv: Value = serde_json::from_str(&std::fs::read_to_string(&pj)?)?;
                        set_look(&mut pv, &b)?;
                        std::fs::write(&pj, serde_json::to_string_pretty(&pv)? + "\n")?;
                        Ok(pv)
                    })();
                    match r {
                        Ok(pv) => json_resp(&json!({ "ok": true, "theme": pv["theme"], "palette": pv["palette"], "style": pv["style"] }), 200),
                        Err(e) => err(format!("{e:#}"), 400),
                    }
                }
                "delete-output" => {
                    let out = st.root.join("projects").join(id).join("out");
                    let mut n = 0;
                    if let Ok(rd) = std::fs::read_dir(&out) {
                        for e in rd.flatten() {
                            if e.path().is_file() {
                                std::fs::remove_file(e.path())?;
                                n += 1;
                            }
                        }
                    }
                    json_resp(&json!({ "removed": n }), 200)
                }
                "post" => {
                    let channels: Vec<String> = b["channels"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect()).unwrap_or_default();
                    let when = b["when"].as_str().unwrap_or("draft").to_string();
                    let caption = b["caption"].as_str().unwrap_or("").to_string();
                    match do_post(st, id, &channels, &when, &caption, draft) {
                        Ok(v) => json_resp(&json!({ "ok": true, "result": v }), 200),
                        Err(e) => err(format!("{e:#}"), 400),
                    }
                }
                _ => err("unknown action", 404),
            }
        }
        (Method::Get, ["api", "channels"]) => {
            if !post::has_key() {
                json_resp(&json!({ "error": "AUTOPOST_API_KEY is not set. In AutoPost open Settings > Public API, copy the key, then start the GUI with: AUTOPOST_API_KEY=... vs gui", "channels": [] }), 200)
            } else {
                match post::integrations() {
                    Ok(v) => json_resp(&json!({ "channels": v, "url": post::base() }), 200),
                    Err(e) => json_resp(&json!({ "error": format!("AutoPost not reachable: {e:#}"), "channels": [] }), 200),
                }
            }
        }
        (Method::Get, ["api", "devices"]) => json_resp(&devices(), 200),

        // Product screenshot folders (src/product.rs), shared with the mockup app.
        (Method::Get, ["api", "ads"]) => match ads_folders() {
            Ok(f) => json_resp(&json!({ "root": product::ads_root(), "folders": f }), 200),
            Err(e) => json_resp(&json!({ "root": product::ads_root(), "folders": [], "error": format!("{e:#}") }), 200),
        },
        (Method::Get, ["api", "ads", "index"]) => {
            let q = query(&url);
            match ads_index(q.get("folder").map(String::as_str).unwrap_or("")) {
                Ok(v) => json_resp(&v, 200),
                Err(e) => err(format!("{e:#}"), 400),
            }
        }
        (Method::Get, ["api", "ads", "thumb"]) => {
            let q = query(&url);
            let folder = q.get("folder").cloned().unwrap_or_default();
            let id = q.get("id").cloned().unwrap_or_default();
            let r = (|| -> Result<Vec<u8>> {
                let dir = product::folder_path(&folder)?;
                let idx = product::scan(&dir)?;
                let s = product::find(&idx, &id).ok_or_else(|| anyhow::anyhow!("no screen {id}"))?;
                Ok(std::fs::read(product::thumb(&dir, s, 360)?)?)
            })();
            match r {
                Ok(b) => Response::from_data(b).with_header(hdr("Content-Type", "image/jpeg")).with_header(hdr("Cache-Control", "max-age=3600")),
                Err(e) => err(format!("{e:#}"), 404),
            }
        }
        (Method::Post, ["api", "ads", "overrides"]) => {
            let q = query(&url);
            let b = body_json(&mut req)?;
            let r = (|| -> Result<()> {
                let dir = product::folder_path(q.get("folder").map(String::as_str).unwrap_or(""))?;
                // Patch one screen: { id, cls?: "mobile"|"desktop", skip?: bool }
                let id = b["id"].as_str().filter(|i| !i.is_empty()).ok_or_else(|| anyhow::anyhow!("missing id"))?.to_string();
                let mut o = product::load_overrides(&dir);
                if let Some(c) = b["cls"].as_str() {
                    anyhow::ensure!(c == "mobile" || c == "desktop", "cls must be mobile or desktop");
                    o.cls.insert(id.clone(), c.to_string());
                }
                if let Some(skip) = b["skip"].as_bool() {
                    if skip {
                        o.skip.insert(id);
                    } else {
                        o.skip.remove(&id);
                    }
                }
                product::save_overrides(&dir, &o)
            })();
            match r {
                Ok(()) => json_resp(&json!({ "ok": true }), 200),
                Err(e) => err(format!("{e:#}"), 400),
            }
        }
        _ => err("not found", 404),
    };
    req.respond(resp)?;
    Ok(())
}

fn health(st: &S) -> Value {
    let claude = Command::new("claude").arg("--version").output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());
    json!({
        "root": st.root,
        "claude": claude,
        "autopost": post::has_key(),
        "voxcpm": util::voxcpm_dir().exists(),
        "busy": st.produce.try_lock().is_err(),
    })
}

fn sanitize_name(s: &str) -> String {
    let base = s.rsplit(['/', '\\']).next().unwrap_or("file");
    let clean: String = base.chars().map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c.to_ascii_lowercase() } else { '-' }).collect();
    let clean = clean.trim_start_matches('.').to_string();
    if clean.is_empty() { "file.png".into() } else { clean }
}

// ---------------------------------------------------------------- jobs

fn new_job(st: &S, kind: &str, project: &str, prompt: &str, draft: bool) -> String {
    let id = format!("j{:x}", (now() * 1000.0) as u64);
    let job = Job { id: id.clone(), kind: kind.into(), project: project.into(), prompt: prompt.into(), status: "queued".into(), started: now(), ended: None, draft, events: vec![], pid: None, deadline: None };
    st.save(&job);
    st.jobs.lock().unwrap().insert(id.clone(), job);
    st.order.lock().unwrap().push(id.clone());
    id
}

fn start_create(st: &S, b: &Value) -> Result<String> {
    let id = start_create_inner(st, b)?;
    if let Some(d) = b["deadline"].as_f64() {
        st.set(&id, |j| j.deadline = Some(d));
    }
    Ok(id)
}

fn start_create_inner(st: &S, b: &Value) -> Result<String> {
    let prompt = b["prompt"].as_str().unwrap_or("").trim().to_string();
    anyhow::ensure!(!prompt.is_empty(), "write a prompt first");
    let draft = b["quality"].as_str() == Some("draft");
    let engine = b["engine"].as_str().unwrap_or("studio").to_string();
    // The calendar passes its own project id; the Create tab derives one from the prompt.
    let project = b["id"].as_str().filter(|i| safe_id(i)).map(String::from).unwrap_or_else(|| slug(&prompt));
    if engine != "studio" {
        return start_film(st, &engine, &project, &prompt, b, false);
    }
    let id = new_job(st, "create", &project, &prompt, draft);
    let st2 = st.clone();
    let b = b.clone();
    let jid = id.clone();
    std::thread::spawn(move || {
        let ok = script_phase(&st2, &jid, &project, &prompt, &b);
        if ok && st2.status(&jid) != "cancelled" {
            produce(&st2, &jid, &project, "make", draft);
        } else if st2.status(&jid) != "cancelled" {
            st2.set(&jid, |j| {
                j.status = "failed".into();
                j.ended = Some(now());
            });
        }
    });
    Ok(id)
}

fn start_production(st: &S, project: &str, action: &str, draft: bool) -> String {
    start_production_until(st, project, action, draft, None)
}

fn start_production_until(st: &S, project: &str, action: &str, draft: bool, deadline: Option<f64>) -> String {
    let id = new_job(st, action, project, &format!("{action} {project}"), draft);
    st.set(&id, |j| j.deadline = deadline);
    let st2 = st.clone();
    let (jid, p, a) = (id.clone(), project.to_string(), action.to_string());
    std::thread::spawn(move || produce(&st2, &jid, &p, &a, draft));
    id
}

/// Studio length choices (skills.json, studio options).
pub(crate) fn length_rule(l: &str) -> Option<&'static str> {
    Some(match l {
        "short" => "short, 30-60 s of narration (7-9 scenes).",
        "medium" => "medium, 1.5-3 min of narration (18-30 scenes). Build it in 3-4 parts with a mini hook before each part so viewers stay.",
        "long" => "long, 5-8 min of narration (50-80 scenes), in chapters (a `title` scene per chapter). Open with a promise of what they will learn, give every chapter its own payoff, recap at the end.",
        "xl" => "very long, 10-15 min of narration (90-140 scenes), in 5-7 chapters with a `title` scene each. Open with a promise, re-hook at every chapter, vary the visuals a lot, recap at the end.",
        _ => return None,
    })
}

fn build_prompt(project: &str, prompt: &str, b: &Value) -> String {
    let mode = b["mode"].as_str().unwrap_or("auto");
    let format = b["format"].as_str().unwrap_or("vertical");
    let lang = b["language"].as_str().unwrap_or("English");
    let avatar = b["avatar"].as_bool().unwrap_or(true);
    let device = b["device"].as_str().unwrap_or("galaxy-s24-ultra");
    let orientation = b["orientation"].as_str().unwrap_or("right");
    let uploads: Vec<String> = b["uploads"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect()).unwrap_or_default();

    let mut p = format!(
        "You are writing one video for the video-studio repo (the current directory).\n\
         Read .claude/skills/make-video/SKILL.md first and follow its schema, scene types and writing rules.\n\n\
         USER REQUEST:\n{prompt}\n\n\
         REQUIREMENTS:\n\
         - Project id: {project}. Create projects/{project}/project.json with \"id\": \"{project}\". Use no other id or folder.\n\
         - Mode: {}.\n\
         - Format: {format}.\n",
        if mode == "auto" { "choose explainer (teaching tech/programming) or trend (faceless viral format) — whichever fits the request".to_string() } else { mode.to_string() }
    );
    if lang.to_ascii_lowercase().starts_with("kiswahili") || lang.to_ascii_lowercase().starts_with("swahili") {
        p.push_str("- Language: Kiswahili. Write every `say` line, all on-screen text and the caption in natural, fluent Kiswahili (Tanzanian/Kenyan everyday style). Keep code and technical identifiers as they are.\n");
    } else {
        p.push_str("- Language: English.\n");
    }
    if !avatar {
        p.push_str("- No host avatar: set \"avatar\": {\"style\": \"none\"}.\n");
    }
    if let Some(l) = b["options"]["length"].as_str().and_then(length_rule) {
        p.push_str(&format!("- Length: {l}\n"));
    }
    if kokoro_of(b).is_some() || swahili_voice_of(b).is_some() {
        p.push_str("- Voice: a natural narrator voice is applied after you finish; leave `voice` out of project.json.\n");
    }
    if !uploads.is_empty() {
        p.push_str(&format!(
            "- The user uploaded app screenshots (paths relative to studio/public): {}.\n  Show them in at least one scene of this shape, narrated: {{\"type\": \"mockup\", \"screens\": [...those paths...], \"device\": \"{device}\", \"orientation\": \"{orientation}\"}}. Look at the screenshots with Read (studio/public/<path>) so the narration describes what is on them.\n",
            uploads.iter().map(|u| format!("\"{u}\"")).collect::<Vec<_>>().join(", ")
        ));
    }
    let look = &b["look"];
    let picked: Vec<String> = ["theme", "palette", "style"].iter().filter_map(|k| look.get(*k).filter(|v| !v.is_null()).map(|v| format!("\"{k}\": {v}"))).collect();
    if picked.is_empty() {
        p.push_str("- Look: choose `theme` (palette) and `style` to fit the topic and audience, following the \"Look\" section of the skill. Don't default to midnight.\n");
    } else {
        p.push_str(&format!("- Look: the user picked {} in the GUI; it is applied after you finish, so leave those fields out or set them to exactly that. Choose anything not picked to fit the topic.\n", picked.join(", ")));
    }
    p.push_str(
        "- Write only the project file. Do NOT run `vs make`, `vs build`, `vs render`, `vs post`, git, or anything that renders, publishes or commits: the GUI runs production itself right after you finish.\n\
         - You may use `vs trends` or `vs search` for research, and Read files in the repo for reference (existing projects/*/project.json are good examples).\n\
         - Make sure the file is valid JSON.\n\
         - Finish with a single short line describing the video.\n",
    );
    p
}

/// Phase 1: a coding agent (Claude Code, Gemini CLI, Antigravity, OpenCode or Codex) writes the project. Returns true if a valid project.json exists afterwards.
fn script_phase(st: &S, job: &str, project: &str, prompt: &str, b: &Value) -> bool {
    st.set(job, |j| j.status = "script".into());
    st.push(job, "stage", "script");
    st.push(job, "info", format!("{} is writing the script for {project}", Agent::parse(b["agent"].as_str().unwrap_or("claude")).label()));
    let mut full = build_prompt(project, prompt, b);
    full.push_str(&skills::studio_layers(&st.root, b));
    if b["product"]["folder"].as_str().is_some_and(|f| !f.is_empty()) {
        match product_prompt(st, job, project, b) {
            Ok(extra) => full.push_str(&extra),
            Err(e) => {
                st.push(job, "error", format!("product folder: {e:#}"));
                return false;
            }
        }
    }
    let agent = Agent::parse(b["agent"].as_str().unwrap_or("claude"));
    let mut cmd = agent.command(&full);
    cmd.current_dir(&st.root).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            st.push(job, "error", format!("could not start `{}` (is {} installed and on PATH?): {e}", agent.bin(), agent.label()));
            return false;
        }
    };
    st.set(job, |j| j.pid = Some(child.id()));
    pump_stderr(st, job, &mut child);
    let out = child.stdout.take().unwrap();
    let mut acc = String::new();
    for line in BufReader::new(out).lines().map_while(Result::ok) {
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        for (kind, text) in agent.events(&v, &mut acc) {
            st.push(job, kind, text);
        }
    }
    let ok = child.wait().map(|s| s.success()).unwrap_or(false);
    st.set(job, |j| j.pid = None);
    if st.status(job) == "cancelled" {
        return false;
    }
    let pj = st.root.join("projects").join(project).join("project.json");
    match std::fs::read_to_string(&pj).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()) {
        Some(mut pv) => {
            apply_look(st, job, &pj, &mut pv, &b["look"]);
            if let Err(e) = apply_account(&pj, &mut pv, b) {
                st.push(job, "error", format!("could not set the publishing account: {e:#}"));
                return false;
            }
            apply_voice(st, job, &pj, &mut pv, b);
            if let Some(folder) = b["product"]["folder"].as_str().filter(|f| !f.is_empty()) {
                after_product_script(st, job, project, folder, &pj, &mut pv);
            }
            st.push(job, "project", project.to_string());
            true
        }
        None => {
            st.push(job, "error", if ok { format!("the agent finished but projects/{project}/project.json is missing or invalid") } else { "the agent exited with an error".into() });
            false
        }
    }
}

// ---------------------------------------------------------------- skill engines (films/<id>/)

/// A film made by a skill engine (skills.json): the agent runs the engine's whole pipeline, renders
/// included, so the job holds the production lock from start to finish.
fn start_film(st: &S, engine: &str, id: &str, prompt: &str, b: &Value, revise: bool) -> Result<String> {
    anyhow::ensure!(safe_id(id), "bad film id");
    let reg = skills::registry(&st.root)?;
    let e = skills::engine(&reg, engine).ok_or_else(|| anyhow::anyhow!("unknown engine {engine}"))?;
    anyhow::ensure!(e["output"] == "films", "{engine} does not make films");
    if let Some(sk) = e["skill"].as_str() {
        anyhow::ensure!(st.root.join(sk).exists(), "{} is not installed: open the Skills tab and press Install", e["label"].as_str().unwrap_or(engine));
    }
    let mut b = b.clone();
    b["revise"] = json!(revise);
    let full = skills::brief(&st.root, engine, id, prompt, &b)?;
    let draft = b["quality"].as_str() == Some("draft");
    let job = new_job(st, "film", id, prompt, draft);
    let (st2, jid, id, engine, prompt) = (st.clone(), job.clone(), id.to_string(), engine.to_string(), prompt.to_string());
    std::thread::spawn(move || film_run(&st2, &jid, &id, &engine, &prompt, &b, &full));
    Ok(job)
}

fn film_run(st: &S, job: &str, id: &str, engine: &str, prompt: &str, b: &Value, full: &str) {
    let fail = |msg: String| {
        st.push(job, "error", msg);
        st.set(job, |j| {
            j.status = "failed".into();
            j.ended = Some(now());
        });
    };
    if st.produce.try_lock().is_err() {
        st.set(job, |j| j.status = "waiting".into());
        st.push(job, "info", "waiting for the current render to finish (engines render too, one at a time)");
    }
    let _guard = st.produce.lock().unwrap();
    if st.status(job) == "cancelled" {
        return;
    }
    let dir = skills::films_dir(&st.root).join(id);
    let _ = std::fs::create_dir_all(dir.join("out"));
    let meta = dir.join("film.json");
    let mut fm: Value = std::fs::read(&meta).ok().and_then(|x| serde_json::from_slice(&x).ok()).unwrap_or_else(|| json!({ "id": id, "engine": engine, "prompt": prompt, "created": now() }));
    if b["revise"].as_bool() == Some(true) {
        let mut revs = fm["revisions"].as_array().cloned().unwrap_or_default();
        revs.push(json!({ "prompt": prompt, "t": now() }));
        fm["revisions"] = json!(revs);
    } else {
        fm["format"] = b["format"].clone();
        fm["language"] = b["language"].clone();
        fm["options"] = b["options"].clone();
        fm["layers"] = b["layers"].clone();
    }
    fm["agent"] = b["agent"].clone();
    let _ = std::fs::write(&meta, serde_json::to_string_pretty(&fm).unwrap_or_default() + "\n");
    // Clear a stale final so the output check below sees this run's render only.
    if b["revise"].as_bool() != Some(true) {
        let _ = std::fs::remove_file(dir.join("out").join(format!("{id}.mp4")));
    }

    let agent = Agent::parse(b["agent"].as_str().unwrap_or("claude"));
    st.set(job, |j| j.status = "producing".into());
    st.push(job, "stage", "script");
    st.push(job, "info", format!("{} runs the {engine} engine in films/{id}/ — research, script, voice, build and render all happen in this run", agent.label()));
    st.push(job, "film", id.to_string());
    let mut cmd = agent.command_engine(full);
    cmd.current_dir(&st.root).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    for (k, v) in skills::env(&st.root) {
        cmd.env(k, v);
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => return fail(format!("could not start `{}` (is {} installed and on PATH?): {e}", agent.bin(), agent.label())),
    };
    st.set(job, |j| j.pid = Some(child.id()));
    pump_stderr(st, job, &mut child);
    let out = child.stdout.take().unwrap();
    let mut acc = String::new();
    let mut stage = "script";
    for line in BufReader::new(out).lines().map_while(Result::ok) {
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        for (kind, text) in agent.events(&v, &mut acc) {
            if kind == "tool" {
                // The raw line holds the whole command; the tool label is cut at 140 chars.
                if let Some(s) = skills::stage_of(&line).or_else(|| skills::stage_of(&text)).filter(|s| *s != stage) {
                    stage = s;
                    st.push(job, "stage", s);
                }
            }
            let text = if kind == "result" { text.replace("script ready", "agent finished") } else { text };
            st.push(job, kind, text);
        }
    }
    let code = child.wait().ok().and_then(|s| s.code());
    let ok = code == Some(0);
    st.set(job, |j| j.pid = None);
    if st.status(job) == "cancelled" {
        st.set(job, |j| j.ended = Some(now()));
        return;
    }
    if code == Some(75) {
        st.push(job, "info", "voice paused at the end of the window: finished lines are cached, the rest continues next time");
        st.set(job, |j| {
            j.status = "paused".into();
            j.ended = Some(now());
        });
        return;
    }
    match skills::settle_output(&st.root, id) {
        Some(rel) => {
            st.push(job, "stage", "done");
            st.push(job, "output", rel);
            queue_publish(st, job, id);
            st.set(job, |j| {
                j.status = "done".into();
                j.ended = Some(now());
            });
        }
        None => fail(if ok { format!("the agent finished but no video was rendered in films/{id}/") } else { "the agent exited with an error — see Activity and Log".into() }),
    }
}

/// A finished final render goes to the auto-publisher (content/publish.json decides where and when).
fn queue_publish(st: &S, job: &str, id: &str) {
    match publish::enqueue(&st.root, id, false) {
        Ok(()) => {
            if publish::config(&st.root)["enabled"] == true {
                st.push(job, "info", "queued for AutoPost: it will be scheduled at its best time (see the Publish status in the Calendar tab, or `vs publish <id> --dry-run`)");
            }
        }
        Err(e) => st.push(job, "log", format!("auto-publish skipped: {e:#}")),
    }
}

/// `scripts/skills-sync.sh <args>` as a job, so installs stream into the run view.
fn start_install(st: &S, args: Vec<String>) -> String {
    let label = format!("skills-sync {}", args.join(" "));
    let job = new_job(st, "install", "skills", &label, false);
    let (st2, jid) = (st.clone(), job.clone());
    std::thread::spawn(move || {
        st2.set(&jid, |j| j.status = "producing".into());
        st2.push(&jid, "info", format!("running scripts/{label}"));
        let mut cmd = Command::new("sh");
        cmd.current_dir(&st2.root).arg("scripts/skills-sync.sh").args(&args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        for (k, v) in skills::env(&st2.root) {
            cmd.env(k, v);
        }
        let ok = match cmd.spawn() {
            Ok(mut child) => {
                st2.set(&jid, |j| j.pid = Some(child.id()));
                pump_stderr(&st2, &jid, &mut child);
                let out = child.stdout.take().unwrap();
                stream_lines(out, |l| st2.push(&jid, "log", l));
                child.wait().map(|s| s.success()).unwrap_or(false)
            }
            Err(e) => {
                st2.push(&jid, "error", format!("could not run the sync script: {e}"));
                false
            }
        };
        if st2.status(&jid) == "cancelled" {
            return;
        }
        st2.push(&jid, if ok { "result" } else { "error" }, if ok { "installed".to_string() } else { "install failed — see the log".to_string() });
        st2.set(&jid, |j| {
            j.status = if ok { "done".into() } else { "failed".into() };
            j.ended = Some(now());
            j.pid = None;
        });
    });
    job
}

/// Shotcraft's Motion Workbench on a film (port 5198): shot / transition / subtitle / SFX tracks.
fn open_workbench(st: &S, id: &str) -> Result<Value> {
    let wb = st.root.join("vendor/ext/video-shotcraft/workbench");
    anyhow::ensure!(wb.join("node_modules").exists(), "install the workbench first (Skills tab → Shotcraft → Workbench)");
    let dir = skills::films_dir(&st.root).join(id);
    anyhow::ensure!(dir.join("src/workbench.ts").exists(), "this film has no src/workbench.ts manifest (only Shotcraft films made with one can be opened)");
    let log = File::create(st.root.join(".cache/gui").join(format!("workbench-{id}.log")))?;
    let mut cmd = Command::new("node");
    cmd.current_dir(&st.root).arg(wb.join("scripts/open.mjs")).arg(&dir).stdin(Stdio::null()).stdout(log.try_clone()?).stderr(log);
    for (k, v) in skills::env(&st.root) {
        cmd.env(k, v);
    }
    cmd.spawn()?;
    Ok(json!({ "url": "http://localhost:5198" }))
}

fn film_meta(st: &S, id: &str) -> Option<Value> {
    serde_json::from_slice(&std::fs::read(skills::films_dir(&st.root).join(id).join("film.json")).ok()?).ok()
}

fn film_outputs(st: &S, id: &str) -> Vec<Value> {
    let dir = skills::films_dir(&st.root).join(id).join("out");
    let mut v: Vec<Value> = std::fs::read_dir(&dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().is_file())
                .map(|e| {
                    let name = e.file_name().to_string_lossy().to_string();
                    json!({ "name": name, "url": format!("/files/films/{id}/out/{name}"), "bytes": e.metadata().map(|m| m.len()).unwrap_or(0), "mtime": mtime(&e.path()) })
                })
                .collect()
        })
        .unwrap_or_default();
    v.sort_by(|a, b| b["mtime"].as_f64().partial_cmp(&a["mtime"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
    v
}

fn list_films(st: &S) -> Vec<Value> {
    let mut list = vec![];
    for e in std::fs::read_dir(skills::films_dir(&st.root)).into_iter().flatten().flatten() {
        let id = e.file_name().to_string_lossy().to_string();
        if !e.path().is_dir() || !safe_id(&id) {
            continue;
        }
        let meta = film_meta(st, &id);
        let outs = film_outputs(st, &id);
        if meta.is_none() && outs.is_empty() {
            continue;
        }
        let m = meta.unwrap_or(json!({}));
        let caption = std::fs::read_to_string(e.path().join("caption.txt")).unwrap_or_default();
        list.push(json!({
            "id": id, "kind": "film", "engine": m["engine"].as_str().unwrap_or("cinematic"), "format": m["format"],
            "title": m["prompt"].as_str().map(|p| p.chars().take(90).collect::<String>()).unwrap_or_else(|| id.clone()),
            "caption": caption.trim(), "outputs": outs,
            "workbench": e.path().join("src/workbench.ts").exists(),
            "mtime": mtime(&e.path()),
        }));
    }
    list
}

fn film_detail(st: &S, id: &str) -> Result<Value> {
    anyhow::ensure!(safe_id(id), "bad id");
    let dir = skills::films_dir(&st.root).join(id);
    anyhow::ensure!(dir.is_dir(), "no such project or film");
    let docs: Vec<Value> = ["TREATMENT.md", "BRIEF.md", "NOTES.md", "script/narration.txt", "beats.md", "caption.txt"]
        .iter()
        .filter_map(|n| {
            let t = std::fs::read_to_string(dir.join(n)).ok()?;
            Some(json!({ "name": n, "text": t.chars().take(6000).collect::<String>() }))
        })
        .collect();
    Ok(json!({
        "id": id, "kind": "film", "film": film_meta(st, id), "docs": docs,
        "credits": std::fs::read_to_string(dir.join("credits.txt")).unwrap_or_default(),
        "outputs": film_outputs(st, id), "workbench": dir.join("src/workbench.ts").exists(),
    }))
}

// ---------------------------------------------------------------- coding agents

/// Which CLI writes the script. All of them read AGENTS.md (or CLAUDE.md / GEMINI.md, which point at it)
/// and the skills in .claude/skills (linked as .agents/.agent/.gemini/.opencode skills).
#[derive(Clone, Copy, PartialEq)]
enum Agent {
    Claude,
    Gemini,
    Antigravity,
    OpenCode,
    Codex,
}

const AGENTS: [Agent; 5] = [Agent::Claude, Agent::Gemini, Agent::Antigravity, Agent::OpenCode, Agent::Codex];

impl Agent {
    fn parse(s: &str) -> Agent {
        match s {
            "gemini" => Agent::Gemini,
            "antigravity" | "agy" => Agent::Antigravity,
            "opencode" => Agent::OpenCode,
            "codex" => Agent::Codex,
            _ => Agent::Claude,
        }
    }
    fn id(self) -> &'static str {
        match self {
            Agent::Claude => "claude",
            Agent::Gemini => "gemini",
            Agent::Antigravity => "antigravity",
            Agent::OpenCode => "opencode",
            Agent::Codex => "codex",
        }
    }
    fn label(self) -> &'static str {
        match self {
            Agent::Claude => "Claude Code",
            Agent::Gemini => "Gemini CLI",
            Agent::Antigravity => "Antigravity",
            Agent::OpenCode => "OpenCode",
            Agent::Codex => "Codex",
        }
    }
    /// Executable. Antigravity's `agy` may be a TTY shim, so prefer the real `antigravity` binary.
    fn bin(self) -> String {
        match self {
            Agent::Antigravity => {
                let home = std::env::var("HOME").unwrap_or_default();
                // newer installs name the binary `agy` (the absolute path also skips any TTY shim on PATH)
                ["antigravity", "agy"].iter().map(|n| format!("{home}/.local/bin/{n}")).find(|p| Path::new(p).exists()).unwrap_or_else(|| "agy".into())
            }
            a => a.id().into(),
        }
    }
    fn version(self) -> Option<String> {
        let o = Command::new(self.bin()).arg("--version").stdin(Stdio::null()).output().ok()?;
        let txt = String::from_utf8_lossy(&o.stdout).trim().lines().next().unwrap_or("").to_string();
        // Antigravity prints usage (exit 0/2) instead of a version: being runnable is what matters.
        if o.status.success() || self == Agent::Antigravity { Some(if txt.is_empty() || txt.starts_with("Usage") { "installed".into() } else { txt }) } else { None }
    }
    /// Headless invocation: edits allowed, git/render/publish denied where the CLI supports it.
    fn command(self, prompt: &str) -> Command {
        let mut c = Command::new(self.bin());
        match self {
            Agent::Claude => {
                c.args(["-p", prompt, "--output-format", "stream-json", "--verbose", "--permission-mode", "acceptEdits"])
                    .args(["--allowedTools", "Read", "Write", "Edit", "Glob", "Grep", "Bash(vs trends:*)", "Bash(vs search:*)", "Bash(ls:*)", "Bash(cat:*)", "Bash(python3 -m json.tool:*)"])
                    .args(["--disallowedTools", "Bash(git:*)", "Bash(vs post:*)", "Bash(vs make:*)", "Bash(vs render:*)", "Bash(vs build:*)"]);
            }
            // auto_edit: file edits are approved, shell commands are not (headless = denied).
            Agent::Gemini => {
                c.args(["-p", prompt, "--output-format", "stream-json", "--approval-mode", "auto_edit"]);
            }
            Agent::Antigravity => {
                c.args(["-p", prompt, "--output-format", "stream-json", "--mode", "accept-edits", "--print-timeout", "20m"]);
                // Newer Antigravity builds verify their own writes with a shell command, which headless mode auto-denies and
                // counts as "no output". Allow read-only commands (and mkdir) for this session only; git, vs make/render/publish stay denied.
                c.args(["--settings", r#"{"permissions":{"allow":["command(test)","command(cat)","command(ls)","command(mkdir)","command(grep)","command(head)","command(wc)","command(python3 -m json.tool)","command(vs trends)","command(vs search)","command(target/release/vs search)"]}}"#]);
            }
            // opencode.json in the repo denies git / vs make|render|build|post.
            Agent::OpenCode => {
                c.args(["run", "--format", "json", "--auto", prompt]);
            }
            Agent::Codex => {
                c.args(["exec", "--json", "--full-auto", "--skip-git-repo-check", prompt]);
            }
        }
        c
    }
    /// Headless invocation for a skill engine: the agent runs the whole pipeline (npm, node, python,
    /// ffmpeg, `vs say`, renders) inside films/<id>/, so shell is allowed; git, gh and publishing are not.
    fn command_engine(self, prompt: &str) -> Command {
        let mut c = Command::new(self.bin());
        match self {
            Agent::Claude => {
                c.args(["-p", prompt, "--output-format", "stream-json", "--verbose", "--permission-mode", "acceptEdits"])
                    .args(["--allowedTools", "Read", "Write", "Edit", "MultiEdit", "Glob", "Grep", "Bash", "WebSearch", "WebFetch", "Task", "Agent", "TodoWrite"])
                    .args(["--disallowedTools", "Bash(git:*)", "Bash(gh:*)", "Bash(vs post:*)", "Bash(sudo:*)", "Bash(brew:*)", "AskUserQuestion"]);
            }
            Agent::Gemini => {
                c.args(["-p", prompt, "--output-format", "stream-json", "--approval-mode", "yolo"]);
            }
            Agent::Antigravity => {
                c.args(["-p", prompt, "--output-format", "stream-json", "--mode", "auto", "--print-timeout", "360m"]);
            }
            // opencode.json still denies git / rm -rf / vs post; vs make|render|build aren't needed by engines.
            Agent::OpenCode => {
                c.args(["run", "--format", "json", "--auto", prompt]);
            }
            Agent::Codex => {
                c.args(["exec", "--json", "--full-auto", "--skip-git-repo-check", "-c", "sandbox_workspace_write.network_access=true", prompt]);
            }
        }
        c
    }
    /// One JSON line of the agent's stream -> job events (text / tool / result / error).
    fn events(self, v: &Value, acc: &mut String) -> Vec<(&'static str, String)> {
        let s = |x: &Value| x.as_str().unwrap_or("").to_string();
        let mut ev = vec![];
        match self {
            Agent::Claude => match v["type"].as_str() {
                Some("assistant") => {
                    for c in v["message"]["content"].as_array().cloned().unwrap_or_default() {
                        match c["type"].as_str() {
                            Some("text") => ev.push(("text", s(&c["text"]))),
                            Some("tool_use") => ev.push(("tool", describe_tool(&c))),
                            _ => {}
                        }
                    }
                }
                Some("result") => {
                    let cost = v["total_cost_usd"].as_f64().map(|c| format!(" · ${c:.3}")).unwrap_or_default();
                    let secs = v["duration_ms"].as_f64().map(|d| format!("{:.0}s", d / 1000.0)).unwrap_or_default();
                    if v["is_error"].as_bool() == Some(true) {
                        ev.push(("error", format!("Claude stopped: {}", v["result"].as_str().unwrap_or("error"))));
                    } else {
                        ev.push(("result", format!("script ready in {secs}{cost}")));
                    }
                }
                _ => {}
            },
            Agent::Gemini => match v["type"].as_str() {
                Some("message") if v["role"] == "assistant" => {
                    acc.push_str(v["content"].as_str().unwrap_or(""));
                    if v["delta"].as_bool() != Some(true) {
                        ev.push(("text", std::mem::take(acc)));
                    }
                }
                Some("tool_use") => {
                    flush(acc, &mut ev);
                    ev.push(("tool", format!("{} {}", s(&v["tool_name"]), brief(&v["parameters"]))));
                }
                Some("result") => {
                    flush(acc, &mut ev);
                    if v["status"] == "success" { ev.push(("result", "script ready".into())) } else { ev.push(("error", format!("Gemini stopped: {}", v["error"]))) }
                }
                _ => {}
            },
            Agent::Antigravity => match v["event"].as_str() {
                Some("step_update") => {
                    let u = &v["step_update"];
                    if u["step_type"] == "agent_response" {
                        acc.push_str(u["text_delta"].as_str().unwrap_or(""));
                        if u["state"] == "DONE" {
                            flush(acc, &mut ev);
                        }
                    } else if u["state"] == "DONE" && u["step_type"] != "user_input" {
                        flush(acc, &mut ev);
                        let name = [&u["tool_name"], &u["name"], &u["step_type"]].iter().find_map(|x| x.as_str()).unwrap_or("step").to_string();
                        ev.push(("tool", name));
                    }
                }
                Some("result") => {
                    flush(acc, &mut ev);
                    let r = &v["result"];
                    let secs = r["duration_seconds"].as_f64().map(|d| format!(" in {d:.0}s")).unwrap_or_default();
                    if r["status"] == "SUCCESS" { ev.push(("result", format!("script ready{secs}"))) } else { ev.push(("error", format!("Antigravity stopped: {}", s(&r["status"])))) }
                }
                _ => {}
            },
            Agent::OpenCode => match v["type"].as_str() {
                Some("text") => ev.push(("text", s(&v["part"]["text"]))),
                Some("tool_use") => ev.push(("tool", format!("{} {}", s(&v["part"]["tool"]), brief(&v["part"]["state"]["input"])))),
                Some("error") => ev.push(("error", format!("OpenCode: {}", v["error"]))),
                Some("step_finish") if v["part"]["reason"] == "stop" => ev.push(("result", "script ready".into())),
                _ => {}
            },
            Agent::Codex => match v["type"].as_str() {
                Some("item.completed") => {
                    let it = &v["item"];
                    match it["type"].as_str() {
                        Some("agent_message") => ev.push(("text", s(&it["text"]))),
                        Some("command_execution") => ev.push(("tool", format!("$ {}", s(&it["command"])))),
                        Some("file_change") => ev.push(("tool", format!("edit {}", brief(&it["changes"])))),
                        _ => {}
                    }
                }
                Some("turn.completed") => ev.push(("result", "script ready".into())),
                Some("turn.failed") | Some("error") => ev.push(("error", format!("Codex: {}", v))),
                _ => {}
            },
        }
        ev.retain(|(_, t)| !t.trim().is_empty());
        ev
    }
}

fn flush(acc: &mut String, ev: &mut Vec<(&'static str, String)>) {
    if !acc.trim().is_empty() {
        ev.push(("text", std::mem::take(acc)));
    }
    acc.clear();
}

/// Short one-line view of tool parameters (a path if there is one).
fn brief(v: &Value) -> String {
    for k in ["file_path", "path", "filePath", "absolute_path", "command", "pattern"] {
        if let Some(x) = v[k].as_str() {
            return x.chars().take(100).collect();
        }
    }
    let t = v.to_string();
    if t == "null" { String::new() } else { t.chars().take(100).collect() }
}

fn agents_status() -> Value {
    let list: Vec<Value> = std::thread::scope(|sc| {
        let hs: Vec<_> = AGENTS.iter().map(|a| sc.spawn(move || json!({ "id": a.id(), "label": a.label(), "version": a.version() }))).collect();
        hs.into_iter().map(|h| h.join().unwrap_or(Value::Null)).collect()
    });
    Value::Array(list)
}

// ---------------------------------------------------------------- looks (palette + style)

fn themes_json(st: &S) -> Value {
    std::fs::read_to_string(st.root.join("studio/src/themes.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(json!({}))
}

/// Writes theme / palette / style chosen in the GUI into project.json. Fields absent from `look` are
/// left to the agent; `null` or "" removes the field (agent's choice -> defaults).
/// Kokoro voice id from a job body: `"voice": "kokoro:af_heart"` -> Some("af_heart"); "clone" / missing -> None.
/// Kokoro speaks English only, so Kiswahili always keeps the cloned voice.
pub(crate) fn kokoro_of(b: &Value) -> Option<String> {
    let sw = b["language"].as_str().is_some_and(|l| l.to_ascii_lowercase().contains("swahili"));
    let v = b["voice"].as_str()?.strip_prefix("kokoro:")?.trim();
    (!sw && !v.is_empty() && v.chars().all(|c| c.is_ascii_alphanumeric() || "_:.,".contains(c))).then(|| v.to_string())
}

/// Swahili narrator from a job body: `"voice": "chatterbox:<sample>"` -> Chatterbox speaking Swahili with voice/<sample>.wav.
fn swahili_voice_of(b: &Value) -> Option<String> {
    let v = b["voice"].as_str()?.strip_prefix("chatterbox:")?.trim();
    safe_id(v).then(|| v.to_string())
}

/// A channel with its own `publishAccount` posts only there; written by us, never left to the writer agent.
fn apply_account(pj: &Path, pv: &mut Value, b: &Value) -> Result<()> {
    let Some(a) = b["publishAccount"].as_str().filter(|a| !a.is_empty()) else { return Ok(()) };
    if !pv["publish"].is_object() {
        pv["publish"] = json!({});
    }
    pv["publish"]["account"] = json!(a);
    std::fs::write(pj, format!("{}\n", serde_json::to_string_pretty(pv)?))?;
    Ok(())
}

/// The voice picked in the GUI / channel wins over whatever the writer put in project.json.
fn apply_voice(st: &S, job: &str, pj: &Path, pv: &mut Value, b: &Value) {
    if b["voice"].is_null() {
        return;
    }
    if !pv["voice"].is_object() {
        pv["voice"] = json!({});
    }
    if let Some(sample) = swahili_voice_of(b) {
        pv["voice"] = json!({ "engine": "chatterbox", "lang": "sw", "sample": sample });
    }
    let v = &mut pv["voice"];
    match kokoro_of(b) {
        Some(sp) => {
            v["engine"] = json!("kokoro");
            v["speaker"] = json!(sp);
        }
        None => {
            if v["engine"] == "kokoro" {
                v.as_object_mut().unwrap().remove("engine");
            }
            v.as_object_mut().unwrap().remove("speaker");
        }
    }
    match serde_json::to_string_pretty(pv) {
        Ok(t) if std::fs::write(pj, format!("{t}\n")).is_ok() => st.push(job, "info", format!("voice: {}", kokoro_of(b).map(|s| format!("natural voice {s}")).or_else(|| swahili_voice_of(b).map(|s| format!("Swahili narrator {s}"))).unwrap_or_else(|| "your cloned voice".into()))),
        _ => st.push(job, "error", "could not set the voice in project.json"),
    }
}

fn apply_look(st: &S, job: &str, pj: &Path, pv: &mut Value, look: &Value) {
    let Some(m) = look.as_object() else { return };
    if m.is_empty() {
        return;
    }
    if let Err(e) = set_look(pv, look).and_then(|_| Ok(std::fs::write(pj, serde_json::to_string_pretty(pv)? + "\n")?)) {
        st.push(job, "error", format!("look: {e:#}"));
    } else {
        st.push(job, "info", format!("look: palette {} · style {}", pv.get("palette").map(|p| if p.is_string() { s_or(p) } else { "custom".into() }).or(pv.get("theme").map(s_or)).unwrap_or("default".into()), pv.get("style").map(s_or).unwrap_or("default".into())));
    }
}

fn s_or(v: &Value) -> String {
    v.as_str().unwrap_or("").to_string()
}

fn set_look(pv: &mut Value, look: &Value) -> Result<()> {
    let obj = pv.as_object_mut().context("project.json is not an object")?;
    for k in ["theme", "palette", "style"] {
        match look.get(k) {
            None => {}
            Some(Value::Null) => {
                obj.remove(k);
            }
            Some(Value::String(x)) if x.is_empty() => {
                obj.remove(k);
            }
            Some(v) => {
                obj.insert(k.into(), v.clone());
            }
        }
    }
    // A named palette replaces any custom/auto one.
    if look.get("theme").is_some_and(|t| t.as_str().is_some_and(|x| !x.is_empty())) && look.get("palette").is_none() {
        obj.remove("palette");
    }
    Ok(())
}

/// Auto palette preview for a product folder (primary shot of each screen) or a built project.
fn palette_preview(st: &S, q: &HashMap<String, String>) -> Result<Value> {
    let mode = crate::palette::Mode::parse(q.get("mode").map(String::as_str).unwrap_or("auto")).unwrap_or(crate::palette::Mode::Match);
    let mut files: Vec<PathBuf> = vec![];
    if let Some(folder) = q.get("folder").filter(|f| !f.is_empty()) {
        let dir = product::folder_path(folder)?;
        let idx = product::scan(&dir)?;
        files.extend(idx.screens.iter().map(|s| dir.join(&s.primary_shot().file)));
    } else if let Some(id) = q.get("project").filter(|p| safe_id(p)) {
        let tl: Value = serde_json::from_str(&std::fs::read_to_string(st.root.join("studio/public/p").join(id).join("timeline.json")).context("build the project first")?)?;
        let mut rel = vec![];
        tl["scenes"].as_array().into_iter().flatten().for_each(|s| crate::palette::collect_images(&s["visual"], &mut rel));
        files.extend(rel.iter().map(|r| st.root.join("studio/public").join(r)));
    }
    crate::palette::from_images(&files, mode).context("no readable screenshots")
}

const PURPOSES: [(&str, &str); 7] = [
    ("ad", "Ad, 20-35 s: open on the viewer's pain (title or stat), a `wall` of the product, 2-3 punchy `walkthrough` highlights (1-2 steps each), a `duo` if both mobile and desktop screens exist, outro with a clear CTA."),
    ("tour", "Feature tour, 45-90 s: title, `wall`, then one `walkthrough` per key feature (2-3 steps each, in a sensible order), a `duo` if both kinds exist, outro."),
    ("tutorial", "Tutorial, 40-90 s: say the goal first, then `walkthrough` scenes in the real order of use with `\"numbered\": true` and steps whose action is tap (mobile) or click (desktop), each step one concrete instruction; finish with a short `bullets` recap and an outro."),
    ("onboarding", "Onboarding / staff training, 60-120 s, calm pace: who the product is for, then the 3-5 daily tasks in order, each a `walkthrough` with numbered tap/click steps; `bullets` recap; outro pointing to where help lives."),
    ("whatsnew", "What's new / release notes, 25-45 s: title \"What's new\", one `walkthrough` per change with `\"badge\": \"NEW\"`, outro."),
    ("pitch", "Pitch for decision makers (owners, investors), 45-75 s: the problem as a `stat` or `compare` (old way vs this product), `wall`, 2-3 `walkthrough` scenes that show outcomes not buttons, a `stat`, outro."),
    ("support", "Support answer, 20-45 s: the user's question as the title, the exact steps as `walkthrough` scenes (numbered, tap/click), outro offering more help."),
];

/// Prompt section for a product video: screen list + brief (no images), or contact sheets + an
/// instruction to write the brief once. Screens are looked at once per product, never per video.
fn product_prompt(st: &S, job: &str, project: &str, b: &Value) -> Result<String> {
    let folder = b["product"]["folder"].as_str().unwrap_or("");
    let dir = product::folder_path(folder)?;
    st.push(job, "info", format!("scanning screenshots in {}", dir.display()));
    let idx = product::scan(&dir)?;
    let show = b["product"]["show"].as_str().unwrap_or("both");
    let picked: Vec<String> = b["product"]["screens"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect()).unwrap_or_default();
    let ids: Vec<String> = idx
        .screens
        .iter()
        .filter(|s| !s.skip && (picked.is_empty() || picked.contains(&s.id)) && (show == "both" || s.cls == show))
        .map(|s| s.id.clone())
        .collect();
    anyhow::ensure!(!ids.is_empty(), "no screens selected in {folder} (show: {show})");
    let brief = product::load_brief(&dir);
    let missing: Vec<&product::Screen> = idx.screens.iter().filter(|s| ids.contains(&s.id) && brief.as_ref().map(|b| b["screens"].get(&s.id).is_none()).unwrap_or(true)).collect();
    let purpose = b["product"]["purpose"].as_str().unwrap_or("ad");
    let guide = PURPOSES.iter().find(|(k, _)| *k == purpose).map(|(_, g)| *g).unwrap_or(PURPOSES[0].1);

    let mut p = format!(
        "\nPRODUCT VIDEO. Screens come from the shared folder \"{folder}\" ({}). Set \"product\": {{\"folder\": {}}} in project.json and show the product with `walkthrough`, `duo` and `wall` scenes (SKILL.md, section \"Product videos\"); use `mode: explainer` unless the request says faceless/trend.\n\
         - Purpose: {guide}\n\
         - Use only these screens (n id kind - title):\n{}\n",
        dir.display(),
        serde_json::to_string(folder)?,
        product::summary(&idx, brief.as_ref(), Some(&ids)),
    );
    if show != "both" {
        p.push_str(&format!("- Show only {show} screens.\n"));
    }
    if let Some(bv) = brief.as_ref().filter(|_| missing.len() < ids.len()) {
        p.push_str(&format!("- Product brief (written earlier from the screenshots; trust it): {}\n", product::brief_for(bv, &ids)));
    }
    if missing.is_empty() {
        st.push(job, "info", format!("product brief found for all {} screens: no screenshots need to be read", ids.len()));
        p.push_str("- Do NOT open any screenshot or image: everything you need is in the brief above. A step's `focus` is one of the hotspot labels.\n");
    } else {
        let sheets = product::sheets(&dir, &missing)?;
        st.push(job, "info", format!("{} screen(s) not described yet: {} contact sheet(s) for Claude", missing.len(), sheets.len()));
        let list: Vec<String> = sheets.iter().map(|(p, ns)| format!("  {} (cells: screens {})", p.display(), ns.iter().map(|n| n.to_string()).collect::<Vec<_>>().join(", "))).collect();
        p.push_str(&format!(
            "- {} screen(s) have no description yet. Read these contact sheets (each cell is one screen, its number in the corner badge: blue = mobile, orange = desktop). They are the only images you may open; never open the original screenshots:\n{}\n\
             - First write projects/{project}/brief.json for exactly those screens: {{\"product\": \"name\", \"oneLiner\": \"what it does, one sentence\", \"audience\": \"who uses it\", \"screens\": {{\"<id>\": {{\"title\": \"3-5 words\", \"shows\": \"one sentence\", \"hotspots\": [{{\"label\": \"2-4 words\", \"box\": [x, y, w, h]}}]}}}}}}. 2-4 hotspots per screen on the parts worth zooming into (a key button, a list, a chart, an alert). Boxes are percent (0-100) of that screen's image as it appears inside its cell (the whole picture, including any device frame), padded a little. It is saved with the screenshots and reused by later videos.\n\
             - Then write the project; a step's `focus` is one of your hotspot labels.\n",
            missing.len(),
            list.join("\n")
        ));
    }
    Ok(p)
}

/// After the script: save the brief next to the screenshots and make sure the project points at the folder.
fn after_product_script(st: &S, job: &str, project: &str, folder: &str, pj: &Path, pv: &mut Value) {
    let Ok(dir) = product::folder_path(folder) else { return };
    let bp = st.root.join("projects").join(project).join("brief.json");
    if let Some(bv) = std::fs::read(&bp).ok().and_then(|x| serde_json::from_slice::<Value>(&x).ok()) {
        match product::store_brief(&dir, &bv) {
            Ok(()) => st.push(job, "info", format!("product brief saved to {} (later videos skip the screenshots)", product::brief_path(&dir).display())),
            Err(e) => st.push(job, "error", format!("could not save the brief: {e:#}")),
        }
    }
    if pv.get("product").is_none() {
        pv["product"] = json!({ "folder": folder });
        if let Ok(s) = serde_json::to_string_pretty(pv) {
            let _ = std::fs::write(pj, s);
        }
    }
}

fn describe_tool(c: &Value) -> String {
    let name = c["name"].as_str().unwrap_or("tool");
    let i = &c["input"];
    let detail = match name {
        "Read" | "Write" | "Edit" => i["file_path"].as_str().map(|p| p.rsplit("video-studio/").next().unwrap_or(p).to_string()),
        "Bash" => i["command"].as_str().map(|s| s.chars().take(140).collect()),
        "Glob" | "Grep" => i["pattern"].as_str().map(String::from),
        "Skill" => i["skill"].as_str().map(String::from),
        _ => None,
    };
    match detail {
        Some(d) => format!("{name} · {d}"),
        None => name.to_string(),
    }
}

fn pump_stderr(st: &S, job: &str, child: &mut Child) {
    if let Some(err) = child.stderr.take() {
        let st = st.clone();
        let job = job.to_string();
        std::thread::spawn(move || stream_lines(err, |l| st.push(&job, "log", l)));
    }
}

/// Split on both \n and \r (Remotion redraws progress with \r), strip ANSI, skip blanks.
fn stream_lines(r: impl Read, mut f: impl FnMut(String)) {
    let mut r = BufReader::new(r);
    let mut buf = Vec::new();
    let mut byte = [0u8; 4096];
    loop {
        let n = match r.read(&mut byte) {
            Ok(0) | Err(_) => break,
            Ok(n) => n,
        };
        for &c in &byte[..n] {
            if c == b'\n' || c == b'\r' {
                let s = strip_ansi(&String::from_utf8_lossy(&buf)).trim_end().to_string();
                if !s.trim().is_empty() {
                    f(s);
                }
                buf.clear();
            } else {
                buf.push(c);
            }
        }
    }
    let s = strip_ansi(&String::from_utf8_lossy(&buf)).trim().to_string();
    if !s.is_empty() {
        f(s);
    }
}

/// Phase 2: `vs make|render <id> [--draft]`, serialized behind `produce`.
fn produce(st: &S, job: &str, project: &str, action: &str, draft: bool) {
    if action == "make" && !draft {
        let wait = hostmaker::run(st, job, project);
        if st.status(job) == "cancelled" {
            return;
        }
        if wait {
            st.set(job, |j| {
                j.status = "paused".into();
                j.ended = Some(now());
            });
            return;
        }
    }
    if st.produce.try_lock().is_err() {
        st.set(job, |j| j.status = "waiting".into());
        st.push(job, "info", "waiting for the current render to finish");
    }
    let _guard = st.produce.lock().unwrap();
    if st.status(job) == "cancelled" {
        return;
    }
    st.set(job, |j| j.status = "producing".into());
    st.push(job, "stage", if action == "render" { "render" } else { "voice" });
    let exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("vs"));
    let mut cmd = Command::new(exe);
    cmd.current_dir(&st.root).arg(action).arg(project);
    if draft {
        cmd.arg("--draft");
    }
    cmd.env("FORCE_COLOR", "0").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    if let Some(d) = st.jobs.lock().unwrap().get(job).and_then(|j| j.deadline) {
        cmd.env("VS_DEADLINE", format!("{d:.0}"));
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            st.push(job, "error", format!("could not start vs: {e}"));
            st.set(job, |j| {
                j.status = "failed".into();
                j.ended = Some(now());
            });
            return;
        }
    };
    st.set(job, |j| j.pid = Some(child.id()));
    pump_stderr(st, job, &mut child);
    let out = child.stdout.take().unwrap();
    stream_lines(out, |l| st.push(job, "log", l));
    let code = child.wait().ok().and_then(|s| s.code());
    let ok = code == Some(0);
    st.set(job, |j| j.pid = None);
    if st.status(job) == "cancelled" {
        st.set(job, |j| j.ended = Some(now()));
        return;
    }
    if code == Some(75) {
        st.push(job, "info", "voice paused at the end of the window: finished lines are cached, the rest continues next time");
        st.set(job, |j| {
            j.status = "paused".into();
            j.ended = Some(now());
        });
        return;
    }
    if ok {
        let name = if draft { format!("{project}-draft") } else { project.to_string() };
        let mut args = vec!["sheet".to_string(), project.to_string()];
        if draft {
            args.push("--draft".into());
        }
        let _ = std::fs::remove_file(st.root.join("projects").join(project).join("out").join(format!("{name}-sheet.png")));
        if let Err(e) = run_vs(st, &args) {
            st.push(job, "log", format!("contact sheet skipped: {e}"));
        }
        st.push(job, "stage", "done");
        st.push(job, "output", format!("projects/{project}/out/{name}.mp4"));
        if !draft {
            queue_publish(st, job, project);
        }
    } else {
        st.push(job, "error", "production failed — see the log above");
    }
    st.set(job, |j| {
        j.status = if ok { "done".into() } else { "failed".into() };
        j.ended = Some(now());
    });
}

// ---------------------------------------------------------------- voices

/// Kokoro-82M English voices worth using (the A/B grades of its voice card), US and UK.
const KOKORO: [(&str, &str); 14] = [
    ("af_heart", "Heart · warm US woman"),
    ("af_bella", "Bella · lively US woman"),
    ("af_nicole", "Nicole · soft US woman, close mic"),
    ("af_aoede", "Aoede · calm US woman"),
    ("af_kore", "Kore · clear US woman"),
    ("af_sarah", "Sarah · friendly US woman"),
    ("am_michael", "Michael · steady US man"),
    ("am_fenrir", "Fenrir · deep US man"),
    ("am_puck", "Puck · playful US man"),
    ("am_onyx", "Onyx · low US man, documentary"),
    ("bf_emma", "Emma · UK woman"),
    ("bf_isabella", "Isabella · UK woman"),
    ("bm_george", "George · UK man, storyteller"),
    ("bm_fable", "Fable · UK man, bright"),
];

fn kokoro_dir() -> PathBuf {
    std::env::var("KOKORO_DIR").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from("/Volumes/MacX/Apps/Kokoro"))
}

fn voices() -> Value {
    let ok = kokoro_dir().join(".venv/bin/python").exists() && kokoro_dir().join("models/kokoro-v1.0.onnx").exists();
    let mut v = vec![json!({ "id": "clone", "label": "Your cloned voice", "kind": "clone" })];
    if ok {
        v.extend(KOKORO.iter().map(|(id, l)| json!({ "id": format!("kokoro:{id}"), "label": l, "kind": "kokoro" })));
    }
    json!({ "voices": v, "kokoro": ok })
}

/// A short preview WAV of one voice ("clone" = the owner's sample), cached in .cache/voices/.
fn voice_sample(st: &S, v: &str) -> Result<Vec<u8>> {
    if v == "clone" {
        return Ok(std::fs::read(util::voxcpm_dir().join("voice/me.wav"))?);
    }
    let sp = v.strip_prefix("kokoro:").unwrap_or(v);
    anyhow::ensure!(KOKORO.iter().any(|(id, _)| *id == sp), "unknown voice {v}");
    let out = st.root.join(".cache/voices").join(format!("{sp}.wav"));
    if !out.exists() {
        std::fs::create_dir_all(out.parent().unwrap())?;
        let text = "Here is something most people never notice. Every single day, it quietly changes your life. Let me show you how.";
        run_vs(st, &["say".into(), text.into(), "-o".into(), out.to_string_lossy().into(), "--engine".into(), "kokoro".into(), "--speaker".into(), sp.into()])?;
    }
    Ok(std::fs::read(out)?)
}

fn run_vs(st: &S, args: &[String]) -> Result<String> {
    let exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("vs"));
    let o = Command::new(exe).current_dir(&st.root).args(args).output()?;
    anyhow::ensure!(o.status.success(), "{}", strip_ansi(&String::from_utf8_lossy(&o.stderr)).lines().last().unwrap_or("failed"));
    Ok(String::from_utf8_lossy(&o.stdout).trim().to_string())
}

// ---------------------------------------------------------------- projects

fn mtime(p: &Path) -> f64 {
    std::fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_secs_f64()).unwrap_or(0.0)
}

fn outputs(st: &S, id: &str) -> Vec<Value> {
    let dir = st.root.join("projects").join(id).join("out");
    let mut v: Vec<Value> = std::fs::read_dir(&dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().is_file())
                .map(|e| {
                    let name = e.file_name().to_string_lossy().to_string();
                    let md = e.metadata().ok();
                    json!({ "name": name, "url": format!("/files/projects/{id}/out/{name}"), "bytes": md.as_ref().map(|m| m.len()).unwrap_or(0), "mtime": mtime(&e.path()) })
                })
                .collect()
        })
        .unwrap_or_default();
    v.sort_by(|a, b| b["mtime"].as_f64().partial_cmp(&a["mtime"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
    v
}

fn title_of(p: &Value) -> String {
    if let Some(scenes) = p["scenes"].as_array() {
        for s in scenes {
            let v = &s["visual"];
            for k in ["title", "text", "question"] {
                if let Some(t) = v[k].as_str() {
                    return t.to_string();
                }
            }
        }
    }
    p["caption"].as_str().unwrap_or("").chars().take(80).collect()
}

fn list_projects(st: &S) -> Value {
    let mut list = vec![];
    if let Ok(rd) = std::fs::read_dir(st.root.join("projects")) {
        for e in rd.flatten() {
            let pj = e.path().join("project.json");
            let Some(p) = std::fs::read_to_string(&pj).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()) else { continue };
            let id = e.file_name().to_string_lossy().to_string();
            list.push(json!({
                "id": id,
                "mode": p["mode"], "format": p["format"], "template": p["template"],
                "title": title_of(&p),
                "scenes": p["scenes"].as_array().map(|a| a.len()).unwrap_or(0),
                "outputs": outputs(st, &id),
                "mtime": mtime(&pj),
            }));
        }
    }
    list.extend(list_films(st));
    list.sort_by(|a, b| b["mtime"].as_f64().partial_cmp(&a["mtime"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
    json!(list)
}

fn project_detail(st: &S, id: &str) -> Result<Value> {
    anyhow::ensure!(safe_id(id), "bad id");
    let dir = st.root.join("projects").join(id);
    let p: Value = serde_json::from_str(&std::fs::read_to_string(dir.join("project.json")).context("no project.json")?)?;
    let credits = std::fs::read_to_string(dir.join("credits.txt")).unwrap_or_default();
    let timeline = st.root.join("studio/public/p").join(id).join("timeline.json");
    let duration = std::fs::read_to_string(&timeline).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).and_then(|t| {
        let f = t["durationInFrames"].as_f64()?;
        let fps = t["fps"].as_f64()?;
        Some(f / fps)
    });
    Ok(json!({ "id": id, "project": p, "credits": credits, "outputs": outputs(st, id), "duration": duration }))
}

fn do_post(st: &S, id: &str, channels: &[String], when: &str, caption: &str, draft: bool) -> Result<Value> {
    let film = skills::films_dir(&st.root).join(id);
    if !st.root.join("projects").join(id).join("project.json").exists() && film.is_dir() {
        let file = film.join("out").join(format!("{id}.mp4"));
        anyhow::ensure!(file.exists(), "render the film first ({} is missing)", file.display());
        let mut text = if caption.trim().is_empty() { std::fs::read_to_string(film.join("caption.txt")).unwrap_or_default().trim().to_string() } else { caption.to_string() };
        if let Ok(credits) = std::fs::read_to_string(film.join("credits.txt")) {
            if !credits.trim().is_empty() {
                text.push_str("\n\nCredits:\n");
                text.push_str(&credits);
            }
        }
        return post::post(&file, &text, channels, when, &json!({}));
    }
    let (p, paths) = pipeline::resolve(id)?;
    let name = if draft { format!("{}-draft", p.id) } else { p.id.clone() };
    let file = paths.project_dir.join("out").join(format!("{name}.mp4"));
    anyhow::ensure!(file.exists(), "render the video first ({} is missing)", file.display());
    let mut text = if caption.trim().is_empty() { p.caption.clone().unwrap_or_default() } else { caption.to_string() };
    if let Ok(credits) = std::fs::read_to_string(paths.project_dir.join("credits.txt")) {
        if !credits.trim().is_empty() {
            text.push_str("\n\nCredits:\n");
            text.push_str(&credits);
        }
    }
    let _ = st;
    post::post(&file, &text, channels, when, &json!({}))
}

/// Top-level folders of the Ads root with an image count (no decoding) and whether a brief exists.
pub fn ads_folders() -> Result<Vec<Value>> {
    fn count(d: &Path, depth: u32) -> usize {
        let Ok(rd) = std::fs::read_dir(d) else { return 0 };
        rd.flatten()
            .map(|e| {
                let p = e.path();
                let n = e.file_name().to_string_lossy().to_string();
                if n.starts_with('.') {
                    0
                } else if p.is_dir() {
                    if depth < 4 { count(&p, depth + 1) } else { 0 }
                } else {
                    let ext = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
                    usize::from(matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp"))
                }
            })
            .sum()
    }
    let root = product::ads_root();
    let mut out = Vec::new();
    for e in std::fs::read_dir(&root).with_context(|| format!("reading {}", root.display()))?.flatten() {
        let p = e.path();
        let name = e.file_name().to_string_lossy().to_string();
        if !p.is_dir() || name.starts_with('.') {
            continue;
        }
        let images = count(&p, 0);
        if images == 0 {
            continue;
        }
        out.push(json!({ "name": name, "images": images, "brief": product::brief_path(&p).is_file() }));
    }
    out.sort_by(|a, b| a["name"].as_str().unwrap_or("").to_lowercase().cmp(&b["name"].as_str().unwrap_or("").to_lowercase()));
    Ok(out)
}

fn ads_index(folder: &str) -> Result<Value> {
    let dir = product::folder_path(folder)?;
    let idx = product::scan(&dir)?;
    let brief = product::load_brief(&dir);
    let screens: Vec<Value> = idx
        .screens
        .iter()
        .map(|s| {
            let b = brief.as_ref().map(|b| &b["screens"][&s.id]);
            json!({
                "id": s.id, "n": s.n, "cls": s.cls, "raw": s.raw, "skip": s.skip,
                "angles": s.shots.iter().filter_map(|x| x.angle.clone()).collect::<Vec<_>>(),
                "file": s.primary_shot().file,
                "title": b.and_then(|b| b["title"].as_str()),
                "hotspots": b.and_then(|b| b["hotspots"].as_array()).cloned().unwrap_or_default(),
            })
        })
        .collect();
    Ok(json!({
        "folder": folder, "path": dir, "screens": screens, "ignored": idx.ignored.len(),
        "brief": brief.as_ref().map(|b| json!({ "product": b["product"], "oneLiner": b["oneLiner"] })),
    }))
}

fn devices() -> Value {
    let dir = std::env::var("MOCKUP_DIR").unwrap_or_else(|_| "/Volumes/MacX/projects/mockup".into());
    let path = Path::new(&dir).join("core/devices.json");
    match std::fs::read_to_string(&path).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()) {
        Some(v) => {
            let list: Vec<Value> = v["devices"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .iter()
                .map(|d| json!({ "id": d["id"], "name": d["name"], "kind": d["kind"], "category": d["category"], "year": d["year"], "orientations": d["orientations"], "screen": d["screen"] }))
                .collect();
            json!({ "source": path, "devices": list })
        }
        None => json!({ "source": path, "devices": [], "error": format!("mockup app not found at {dir} (set MOCKUP_DIR)") }),
    }
}

// ---------------------------------------------------------------- files

fn content_type(p: &Path) -> &'static str {
    match p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref() {
        Some("mp4") => "video/mp4",
        Some("webm") => "video/webm",
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        Some("wav") => "audio/wav",
        Some("mp3") => "audio/mpeg",
        Some("txt" | "log") => "text/plain; charset=utf-8",
        Some("json") => "application/json",
        _ => "application/octet-stream",
    }
}

/// /files/projects/<id>/out/<file> and /files/uploads/<batch>/<file>; nothing else.
fn serve_file(st: &S, req: Request, rel: &str) -> Result<()> {
    let rel = urldecode(rel);
    let segs: Vec<&str> = rel.split('/').collect();
    let ok_seg = |s: &str| !s.is_empty() && s != "." && s != ".." && !s.contains('\\');
    let path = match segs.as_slice() {
        ["projects", id, "out", f] if safe_id(id) && ok_seg(f) => st.root.join("projects").join(id).join("out").join(f),
        ["projects", id, "credits.txt"] if safe_id(id) => st.root.join("projects").join(id).join("credits.txt"),
        ["uploads", b, f] if safe_id(b) && ok_seg(f) => st.root.join("studio/public/uploads").join(b).join(f),
        ["films", id, "out", f] if safe_id(id) && ok_seg(f) => skills::films_dir(&st.root).join(id).join("out").join(f),
        ["films", id, "credits.txt"] if safe_id(id) => skills::films_dir(&st.root).join(id).join("credits.txt"),
        ["skill-media", "lemo", slug, "poster.jpg"] if safe_id(slug) => st.root.join("vendor/ext/lemo-opuscar/styles").join(slug).join("poster.jpg"),
        _ => return Ok(req.respond(err("not found", 404))?),
    };
    let Ok(mut file) = File::open(&path) else { return Ok(req.respond(err("not found", 404))?) };
    let len = file.metadata()?.len();
    let ctype = content_type(&path);
    let range = req.headers().iter().find(|h| h.field.equiv("Range")).map(|h| h.value.as_str().to_string());
    if let Some((start, end)) = range.as_deref().and_then(|r| parse_range(r, len)) {
        file.seek(SeekFrom::Start(start))?;
        let n = end - start + 1;
        let resp = Response::new(
            StatusCode(206),
            vec![hdr("Content-Type", ctype), hdr("Accept-Ranges", "bytes"), hdr("Content-Range", &format!("bytes {start}-{end}/{len}")), hdr("Cache-Control", "no-cache")],
            file.take(n),
            Some(n as usize),
            None,
        );
        req.respond(resp)?;
    } else {
        let resp = Response::new(StatusCode(200), vec![hdr("Content-Type", ctype), hdr("Accept-Ranges", "bytes"), hdr("Cache-Control", "no-cache")], file, Some(len as usize), None);
        req.respond(resp)?;
    }
    Ok(())
}

fn parse_range(h: &str, len: u64) -> Option<(u64, u64)> {
    let spec = h.strip_prefix("bytes=")?.split(',').next()?.trim();
    let (a, b) = spec.split_once('-')?;
    if len == 0 {
        return None;
    }
    let (start, end) = if a.is_empty() {
        let n: u64 = b.parse().ok()?;
        (len.saturating_sub(n), len - 1)
    } else {
        let s: u64 = a.parse().ok()?;
        let e: u64 = if b.is_empty() { len - 1 } else { b.parse::<u64>().ok()?.min(len - 1) };
        (s, e)
    };
    (start <= end && start < len).then_some((start, end))
}
