//! Autopilot: a calendar of planned videos per channel (content/calendar.json), made inside a
//! nightly time window by the same jobs the Create tab runs, plus a weekly planning pass in which
//! the writer agent fills next week's calendar (content/plans/<monday>.json, validated and merged here).
//!
//! Files (content/):
//!   channels.json  - channels: engine, mode, avatar, slots, brief, formats, weekly planner rules
//!   calendar.json  - items {id, channel, date, slot, topic, hook, facts, format?, engine?, mode?, status, job?, project?}
//!   autopilot.json - settings {enabled, start, end, agent, aheadDays, retries, plan{enabled, weekday, lastWeek}, minutes{engine: [..]}}
//!
//! Scheduling: every 30 s, `tick` reconciles items with their jobs, then, inside the window, starts the
//! next due item when its estimated finish still fits before the window ends. A studio job's script phase
//! (agent, network) overlaps the previous job's production (voice + render), so at most two run at once.

use super::*;
use std::sync::OnceLock;

const SCRIPT_MIN: f64 = 6.0;

fn default_minutes(engine: &str) -> f64 {
    match engine {
        "studio" => 40.0,
        "studio-natural" => 14.0,
        "cinematic-natural" => 45.0,
        "cinematic" => 75.0,
        "explainer2" => 120.0,
        _ => 60.0,
    }
}

// ---------------------------------------------------------------- files

fn file(st: &S, name: &str) -> PathBuf {
    st.root.join("content").join(name)
}

fn read(st: &S, name: &str) -> Value {
    std::fs::read(file(st, name)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_else(|| json!({}))
}

fn write(st: &S, name: &str, v: &Value) -> Result<()> {
    let p = file(st, name);
    std::fs::create_dir_all(p.parent().unwrap())?;
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(v)?)?;
    std::fs::rename(&tmp, &p)?;
    Ok(())
}

/// Serialises read-modify-write of calendar.json / autopilot.json.
fn lock() -> std::sync::MutexGuard<'static, ()> {
    static L: OnceLock<Mutex<()>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(())).lock().unwrap_or_else(|e| e.into_inner())
}

fn settings(st: &S) -> Value {
    let mut s = json!({
        "enabled": false, "start": "01:00", "end": "06:00", "agent": "antigravity",
        "aheadDays": 3, "retries": 1,
        "plan": { "enabled": true, "weekday": 6, "lastWeek": null },
        "minutes": {}
    });
    merge(&mut s, &read(st, "autopilot.json"));
    s
}

fn merge(a: &mut Value, b: &Value) {
    match (a, b) {
        (Value::Object(a), Value::Object(b)) => {
            for (k, v) in b {
                merge(a.entry(k.clone()).or_insert(Value::Null), v);
            }
        }
        (a, b) => *a = b.clone(),
    }
}

fn channels(st: &S) -> Vec<Value> {
    read(st, "channels.json")["channels"].as_array().cloned().unwrap_or_default()
}

fn channel(st: &S, id: &str) -> Option<Value> {
    channels(st).into_iter().find(|c| c["id"] == id)
}

// ---------------------------------------------------------------- local clock (no chrono)

#[derive(Clone, Copy)]
struct Clock {
    day: i64, // days since 1970-01-01, local
    mins: i64,
    secs: i64,
    weekday: i64, // 1 = Monday .. 7 = Sunday
    epoch: f64,
}

fn clock() -> Clock {
    let o = Command::new("date").arg("+%Y %m %d %H %M %S %u").output().ok();
    let s = o.map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default();
    let n: Vec<i64> = s.split_whitespace().filter_map(|x| x.parse().ok()).collect();
    if n.len() < 7 {
        return Clock { day: 0, mins: 0, secs: 0, weekday: 1, epoch: now() };
    }
    Clock { day: days(n[0], n[1], n[2]), mins: n[3] * 60 + n[4], secs: n[5], weekday: n[6], epoch: now() }
}

/// Howard Hinnant's days_from_civil.
fn days(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn ymd(day: i64) -> String {
    let z = day + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}")
}

fn parse_day(s: &str) -> Option<i64> {
    let p: Vec<i64> = s.splitn(3, '-').filter_map(|x| x.parse().ok()).collect();
    (p.len() == 3 && (1..=12).contains(&p[1]) && (1..=31).contains(&p[2])).then(|| days(p[0], p[1], p[2]))
}

fn parse_hm(s: &str) -> Option<i64> {
    let (h, m) = s.split_once(':')?;
    let (h, m): (i64, i64) = (h.trim().parse().ok()?, m.trim().parse().ok()?);
    (h < 24 && m < 60).then_some(h * 60 + m)
}

/// Minutes from now until the window ends, if now is inside it.
fn window_left(s: &Value, c: Clock) -> Option<i64> {
    let start = parse_hm(s["start"].as_str()?)?;
    let end = parse_hm(s["end"].as_str()?)?;
    let inside = if start < end { c.mins >= start && c.mins < end } else { c.mins >= start || c.mins < end };
    inside.then(|| (end - c.mins).rem_euclid(1440))
}

fn window_minutes(s: &Value) -> i64 {
    match (s["start"].as_str().and_then(parse_hm), s["end"].as_str().and_then(parse_hm)) {
        (Some(a), Some(b)) => (b - a).rem_euclid(1440),
        _ => 0,
    }
}

/// Monday (day number) of the week after the one containing `c`.
fn next_monday(c: Clock) -> i64 {
    c.day - (c.weekday - 1) + 7
}

// ---------------------------------------------------------------- estimates

fn est_minutes(s: &Value, engine: &str) -> (f64, usize) {
    let v: Vec<f64> = s["minutes"][engine].as_array().map(|a| a.iter().filter_map(|x| x.as_f64()).collect()).unwrap_or_default();
    if v.is_empty() {
        (default_minutes(engine), 0)
    } else {
        (v.iter().sum::<f64>() / v.len() as f64, v.len())
    }
}

/// Caller holds `lock()`.
fn record_minutes(st: &S, engine: &str, m: f64) {
    let mut s = read(st, "autopilot.json");
    let mut v: Vec<Value> = s["minutes"][engine].as_array().cloned().unwrap_or_default();
    v.push(json!((m * 10.0).round() / 10.0));
    if v.len() > 10 {
        v.remove(0);
    }
    if !s["minutes"].is_object() {
        s["minutes"] = json!({});
    }
    s["minutes"][engine] = json!(v);
    let _ = write(st, "autopilot.json", &s);
}

/// How many videos of each engine fit in one window: production runs one at a time, and only the
/// first video's script phase isn't hidden behind the previous render.
pub fn estimate(st: &S) -> Value {
    let s = settings(st);
    let w = window_minutes(&s) as f64;
    let mut per = serde_json::Map::new();
    for e in ["studio", "studio-natural", "cinematic", "cinematic-natural", "explainer2", "bang", "lemo", "shotcraft"] {
        let (m, n) = est_minutes(&s, e);
        let studio = e.starts_with("studio");
        let produce = if studio { (m - SCRIPT_MIN).max(1.0) } else { m };
        let first = if studio { SCRIPT_MIN } else { 0.0 };
        let fit = ((w - first) / produce).floor().max(0.0);
        per.insert(e.into(), json!({ "minutes": (m * 10.0).round() / 10.0, "samples": n, "perNight": fit }));
    }
    json!({ "windowMinutes": w, "engines": per })
}

// ---------------------------------------------------------------- items

fn engine_of(it: &Value, ch: &Value) -> String {
    it["engine"].as_str().or(ch["engine"].as_str()).unwrap_or("studio").to_string()
}

/// "clone" (the owner's voice), "kokoro:<speaker>" or "chatterbox:<sample>" (Swahili narrator); item beats channel.
/// A channel with a `voices` list takes turns through it: the next voice each day, and in each later slot of a day.
fn voice_of(it: &Value, ch: &Value) -> String {
    let turn = || {
        let v = ch["voices"].as_array().filter(|v| !v.is_empty())?;
        let slot = ch["slots"].as_array().and_then(|s| s.iter().position(|s| *s == it["slot"])).unwrap_or(0) as i64;
        v[(it["date"].as_str().and_then(parse_day)? + slot).rem_euclid(v.len() as i64) as usize].as_str()
    };
    it["voice"].as_str().or_else(turn).or(ch["voice"].as_str()).filter(|v| !v.is_empty()).unwrap_or("clone").to_string()
}

/// short | medium | long | xl (studio) or the engine's own length choice; item beats channel.
fn length_of(it: &Value, ch: &Value) -> String {
    it["length"].as_str().or(ch["length"].as_str()).or(ch["options"]["length"].as_str()).filter(|v| !v.is_empty()).unwrap_or("short").to_string()
}

/// How many short videos' worth of production one item is.
fn length_mult(l: &str) -> f64 {
    match l {
        "medium" => 3.0,
        "long" => 8.0,
        "xl" => 15.0,
        _ => 1.0,
    }
}

/// Key of the minutes history: the natural voice is far faster than the clone, so it is timed apart.
fn minutes_key(engine: &str, voice: &str) -> String {
    if voice.starts_with("kokoro:") { format!("{engine}-natural") } else { engine.to_string() }
}

/// Minutes to make this item: per-short history x length (the script phase does not grow).
fn item_minutes(s: &Value, it: &Value, ch: &Value) -> f64 {
    let engine = engine_of(it, ch);
    let (m, _) = est_minutes(s, &minutes_key(&engine, &voice_of(it, ch)));
    let k = length_mult(&length_of(it, ch));
    if engine == "studio" { SCRIPT_MIN + (m - SCRIPT_MIN).max(1.0) * k } else { m * k }
}

fn slugify(s: &str, n: usize) -> String {
    let w: Vec<String> = s.split(|c: char| !c.is_ascii_alphanumeric()).filter(|w| w.len() > 1).take(n).map(|w| w.to_ascii_lowercase()).collect();
    w.join("-")
}

fn project_id(it: &Value) -> String {
    let date = it["date"].as_str().unwrap_or("");
    let md = date.get(5..).unwrap_or("").replace('-', "");
    let slot = it["slot"].as_str().unwrap_or("").replace(':', "");
    let base = format!("{}-{md}{slot}-{}", it["channel"].as_str().unwrap_or("x"), slugify(it["topic"].as_str().unwrap_or("video"), 4));
    let id: String = base.chars().filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == '-').collect();
    id[..id.len().min(60)].trim_end_matches('-').to_string()
}

fn prompt_of(it: &Value, ch: &Value) -> String {
    let mut p = format!("{}", it["topic"].as_str().unwrap_or(""));
    if let Some(f) = it["format"].as_str().filter(|x| !x.is_empty()) {
        p.push_str(&format!(" (format: {f})"));
    }
    p.push_str(&format!(".\n{}\n", ch["brief"].as_str().unwrap_or("")));
    if let Some(h) = it["hook"].as_str().filter(|x| !x.is_empty()) {
        p.push_str(&format!("Hook (scene 1, say it in under 3 s): \"{h}\"\n"));
    }
    if let Some(f) = it["facts"].as_str().filter(|x| !x.is_empty()) {
        p.push_str(&format!("Facts (use these; no other numbers, names or dates): {f}\n"));
    }
    if let Some(n) = it["notes"].as_str().filter(|x| !x.is_empty()) {
        p.push_str(&format!("Notes: {n}\n"));
    }
    p.push_str("Nobody reviews this before it renders: re-read your project file once against these rules and fix it before you finish.\n");
    p
}

fn output_of(st: &S, project: &str) -> Option<String> {
    [format!("projects/{project}/out/{project}.mp4"), format!("films/{project}/out/{project}.mp4")].into_iter().find(|p| st.root.join(p).exists())
}

/// Starts the job that makes one item and marks it `making`. `items` is the locked calendar.
fn launch(st: &S, cal: &mut Value, idx: usize, s: &Value, deadline: Option<f64>) -> Result<String> {
    let it = cal["items"][idx].clone();
    let ch = channel(st, it["channel"].as_str().unwrap_or("")).context("unknown channel")?;
    let engine = engine_of(&it, &ch);
    if it["resume"] == true {
        // the voice paused at last night's deadline: same project, cached lines, carry on
        let project = it["project"].as_str().filter(|p| safe_id(p)).context("resume without a project")?.to_string();
        let job = start_production_until(st, &project, "make", false, deadline);
        let i = &mut cal["items"][idx];
        i["status"] = json!("making");
        i["job"] = json!(job);
        i["error"] = Value::Null;
        return Ok(job);
    }
    let id = it["project"].as_str().filter(|p| safe_id(p) && it["status"] != "planned").map(String::from).unwrap_or_else(|| project_id(&it));
    let pick = |k: &str| if it[k].is_null() { ch[k].clone() } else { it[k].clone() };
    let mut b = json!({
        "id": id, "prompt": prompt_of(&it, &ch), "engine": engine,
        "agent": pick("agent").as_str().map(String::from).unwrap_or_else(|| s["agent"].as_str().unwrap_or("antigravity").into()),
        "mode": pick("mode"), "format": pick("format"), "language": pick("language"),
        "avatar": pick("avatar"), "quality": "final", "look": {}, "options": pick("options"),
    });
    if b["avatar"].is_null() {
        b["avatar"] = json!(b["mode"] != "trend");
    }
    if !b["options"].is_object() {
        b["options"] = json!({});
    }
    b["options"]["length"] = json!(length_of(&it, &ch));
    b["voice"] = json!(voice_of(&it, &ch));
    b["publishAccount"] = ch["publishAccount"].clone();
    if let Some(d) = deadline {
        b["deadline"] = json!(d);
    }
    let job = start_create(st, &b)?;
    let i = &mut cal["items"][idx];
    i["status"] = json!("making");
    i["job"] = json!(job);
    i["project"] = json!(id);
    i["engine"] = json!(engine);
    i["error"] = Value::Null;
    Ok(job)
}

/// Item statuses follow their jobs: done -> ready, failed -> retry (script failures) or failed.
fn reconcile(st: &S, cal: &mut Value, s: &Value) -> bool {
    let mut changed = false;
    let retries = s["retries"].as_u64().unwrap_or(1);
    for it in cal["items"].as_array_mut().into_iter().flatten() {
        if it["status"] != "making" {
            continue;
        }
        let Some(job) = it["job"].as_str().map(String::from) else {
            // made by hand outside the GUI: ready once its MP4 exists
            if let Some(out) = it["project"].as_str().and_then(|p| output_of(st, p)) {
                it["status"] = json!("ready");
                it["output"] = json!(out);
                changed = true;
            }
            continue;
        };
        let (status, took) = {
            let jobs = st.jobs.lock().unwrap();
            jobs.get(&job).map(|j| (j.status.clone(), j.ended.map(|e| (e - j.started) / 60.0))).unwrap_or(("failed".into(), None))
        };
        match status.as_str() {
            "done" => {
                let project = it["project"].as_str().unwrap_or("").to_string();
                it["status"] = json!("ready");
                it["output"] = json!(output_of(st, &project));
                let multi_night = it["nights"].as_u64().unwrap_or(0) > 0;
                if let (Some(m), Some(e)) = (took, it["engine"].as_str()) {
                    if it["manual"] != true && !multi_night {
                        let ch = channel(st, it["channel"].as_str().unwrap_or("")).unwrap_or(json!({}));
                        let k = length_mult(&length_of(it, &ch));
                        let per = if e == "studio" { SCRIPT_MIN + (m - SCRIPT_MIN).max(1.0) / k } else { m / k };
                        record_minutes(st, &minutes_key(e, &voice_of(it, &ch)), per);
                    }
                }
                it["resume"] = Value::Null;
                it["retryAfter"] = Value::Null;
                it["authFails"] = Value::Null;
                it["makeTries"] = Value::Null;
                changed = true;
            }
            "paused" => {
                // long cloned voice: finished lines are cached, the next window carries on
                it["status"] = json!("planned");
                it["resume"] = json!(true);
                // or Gemini is full: other videos go first and this one asks again later
                match it["project"].as_str().and_then(|p| hostmaker::retry_at(&st.root, p)) {
                    Some(t) => it["retryAfter"] = json!(t),
                    None => it["nights"] = json!(it["nights"].as_u64().unwrap_or(0) + 1),
                }
                it["error"] = Value::Null;
                changed = true;
            }
            "failed" if interrupted(st, &job) && it["interrupts"].as_u64().unwrap_or(0) < 6 => {
                // the Mac rebooted or the server restarted mid-job: not a failure of the item, no try used up.
                // A written project goes straight back to production (finished voice lines are cached).
                let written = it["project"].as_str().filter(|p| safe_id(p)).is_some_and(|p| {
                    std::fs::read(st.root.join("projects").join(p).join("project.json")).ok().is_some_and(|b| serde_json::from_slice::<Value>(&b).is_ok())
                });
                it["status"] = json!("planned");
                it["resume"] = if written { json!(true) } else { Value::Null };
                it["interrupts"] = json!(it["interrupts"].as_u64().unwrap_or(0) + 1);
                it["error"] = Value::Null;
                changed = true;
            }
            "failed" | "cancelled" if status == "failed" && agent_unavailable(st, &job) => {
                // Writer logged out or offline (a shaky line, a lapsed token):
                // not the item's fault, so retry in 10 min without using up a try.
                it["status"] = json!("planned");
                it["retryAfter"] = json!(now() + 600.0);
                it["error"] = json!("the writer agent was offline or logged out; retrying in 10 min (if it keeps failing, check the connection and sign the agent in again)");
                it["authFails"] = json!(it["authFails"].as_u64().unwrap_or(0) + 1);
                changed = true;
            }
            // The script is fine but voice or render broke (ffmpeg killed, disk full...): try production again, twice.
            "failed" if it["makeTries"].as_u64().unwrap_or(0) < 2 && it["project"].as_str().is_some_and(|p| safe_id(p) && st.root.join("projects").join(p).join("project.json").exists()) => {
                it["status"] = json!("planned");
                it["resume"] = json!(true);
                it["makeTries"] = json!(it["makeTries"].as_u64().unwrap_or(0) + 1);
                it["retryAfter"] = json!(now() + 900.0);
                it["error"] = json!("production failed; trying again in 15 min");
                changed = true;
            }
            "failed" | "cancelled" => {
                let tries = it["tries"].as_u64().unwrap_or(0) + 1;
                it["tries"] = json!(tries);
                let scripted = it["project"].as_str().is_some_and(|p| st.root.join("projects").join(p).join("project.json").exists() || st.root.join("films").join(p).exists());
                let msg = st.jobs.lock().unwrap().get(&job).and_then(|j| j.events.iter().rev().find(|e| e.kind == "error").map(|e| e.text.clone())).unwrap_or_else(|| status.clone());
                it["error"] = json!(msg);
                it["status"] = json!(if status == "failed" && !scripted && tries <= retries { "planned" } else { "failed" });
                it["resume"] = Value::Null;
                changed = true;
            }
            _ => {}
        }
    }
    changed
}

fn agent_unavailable(st: &S, job: &str) -> bool {
    const SIGNS: [&str; 4] = ["Authentication required", "authentication failed or timed out", "Not logged in", "Can't reach the API server"];
    st.jobs.lock().unwrap().get(job).is_some_and(|j| j.events.iter().any(|e| e.kind == "error" && SIGNS.iter().any(|s| e.text.contains(s))))
}

/// A real failure always logs an `error` event; a job cut off by a restart has none.
fn interrupted(st: &S, job: &str) -> bool {
    st.jobs.lock().unwrap().get(job).is_none_or(|j| !j.events.iter().any(|e| e.kind == "error"))
}

fn running(st: &S, cal: &Value) -> Vec<(String, String)> {
    let jobs = st.jobs.lock().unwrap();
    cal["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|it| it["status"] == "making")
        .filter_map(|it| {
            let job = it["job"].as_str()?;
            let s = jobs.get(job)?.status.clone();
            matches!(s.as_str(), "queued" | "script" | "waiting" | "producing").then(|| (job.to_string(), s))
        })
        .collect()
}

// ---------------------------------------------------------------- the loop

struct Run {
    busy_until: f64,
    caffeine_until: f64,
    plan_job: Option<String>,
    note: String,
}

fn run() -> &'static Mutex<Run> {
    static R: OnceLock<Mutex<Run>> = OnceLock::new();
    R.get_or_init(|| Mutex::new(Run { busy_until: 0.0, caffeine_until: 0.0, plan_job: None, note: String::new() }))
}

/// Every channel slot of the week starting `mon` already has an item: there is nothing left to plan.
fn week_full(st: &S, cal: &Value, mon: i64) -> bool {
    let slots: usize = channels(st).iter().map(|c| c["slots"].as_array().map_or(0, |a| a.len())).sum();
    let have = cal["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|i| i["status"] != "skipped" && i["date"].as_str().and_then(parse_day).is_some_and(|d| d >= mon && d <= mon + 6))
        .count();
    have >= slots * 7
}

pub fn start(st: S) {
    std::thread::spawn(move || loop {
        if let Err(e) = tick(&st) {
            eprintln!("autopilot: {e:#}");
        }
        std::thread::sleep(std::time::Duration::from_secs(30));
    });
}

fn tick(st: &S) -> Result<()> {
    let s = settings(st);
    let c = clock();
    let _g = lock();
    let mut cal = read(st, "calendar.json");
    let mut changed = reconcile(st, &mut cal, &s);
    if changed {
        write(st, "calendar.json", &cal)?;
        changed = false;
    }

    let mut inside = window_left(&s, c);
    // Catch-up: if the computer was off (or the night failed) and an item due today or earlier is still planned,
    // make it now instead of waiting for tomorrow night's window.
    if inside.is_none() && s["enabled"] == true && s["catchUp"] != false {
        let overdue = cal["items"].as_array().into_iter().flatten().any(|it| {
            it["status"] == "planned" && it["retryAfter"].as_f64().is_none_or(|t| t <= c.epoch) && it["authFails"].as_u64().unwrap_or(0) < 6 && it["date"].as_str().and_then(parse_day).is_some_and(|d| d <= c.day)
        });
        if overdue {
            inside = Some(240);
        }
    }
    if s["enabled"] == true {
        if let Some(left) = inside {
            // weekly planning (once per target week), alongside making
            let week = ymd(next_monday(c));
            let mut r = run().lock().unwrap();
            let plan_busy = r.plan_job.as_ref().is_some_and(|j| matches!(st.status(j).as_str(), "queued" | "script"));
            if s["plan"]["enabled"] == true && s["plan"]["weekday"].as_i64() == Some(c.weekday) && s["plan"]["lastWeek"].as_str() != Some(&week) && !plan_busy && !week_full(st, &cal, next_monday(c)) && settings(st)["plan"]["lastWeek"].as_str() != Some(&week) {
                drop(r);
                drop(_g);
                let job = start_plan(st, None)?;
                run().lock().unwrap().plan_job = Some(job);
                return Ok(());
            }
            let active = running(st, &cal);
            if active.is_empty() {
                r.busy_until = c.epoch;
            }
            let scripting = active.iter().any(|(_, s)| s == "script" || s == "queued");
            if active.len() < 2 && !scripting {
                let end = c.epoch + left as f64 * 60.0 - c.secs as f64;
                let ahead = s["aheadDays"].as_i64().unwrap_or(3);
                // Order: shorts due today/tomorrow, then long videos (started early: they take several nights), then later shorts.
                let mut due: Vec<(u8, String, usize)> = cal["items"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .enumerate()
                    .filter(|(_, it)| it["status"] == "planned" && it["retryAfter"].as_f64().is_none_or(|t| t <= c.epoch))
                    .filter(|(_, it)| it["authFails"].as_u64().unwrap_or(0) < 6)
                    .filter_map(|(i, it)| {
                        let date = it["date"].as_str()?;
                        let d = parse_day(date)?;
                        let ch = channel(st, it["channel"].as_str().unwrap_or("")).unwrap_or(json!({}));
                        let long = it["resume"] == true || length_mult(&length_of(it, &ch)) > 1.0;
                        let key = format!("{date} {}", it["slot"].as_str().unwrap_or(""));
                        if it["resume"] == true {
                            Some((1, key, i))
                        } else if long {
                            (d <= c.day + ahead + 4).then_some((1, key, i))
                        } else {
                            // overdue ones are caught up after everything still upcoming
                            (d <= c.day + ahead).then_some((if d < c.day { 3 } else if d <= c.day + 1 { 0 } else { 2 }, key, i))
                        }
                    })
                    .collect();
                due.sort();
                if let Some(idx) = due.first().map(|(_, _, i)| *i) {
                    let it = &cal["items"][idx];
                    let ch = channel(st, it["channel"].as_str().unwrap_or("")).unwrap_or(json!({}));
                    let engine = engine_of(it, &ch);
                    let resume = it["resume"] == true;
                    let m = item_minutes(&s, it, &ch);
                    let finish = if resume {
                        f64::INFINITY
                    } else if engine == "studio" {
                        (c.epoch + SCRIPT_MIN * 60.0).max(r.busy_until) + (m - SCRIPT_MIN).max(1.0) * 60.0
                    } else {
                        c.epoch.max(r.busy_until) + m * 60.0
                    };
                    // A studio video too long for what is left of the window still starts when 45+ min remain: its
                    // voice pauses at the window's end (lines stay cached) and resumes the next night.
                    let spread = engine == "studio" && finish > end && left >= 45 && (resume || m > window_minutes(&s) as f64 * 0.5 || length_mult(&length_of(it, &ch)) > 1.0);
                    let deadline = spread.then_some(end);
                    if finish <= end || spread {
                        let finish = if spread { end } else { finish };
                        if r.caffeine_until < end {
                            // keep the Mac awake (idle + system sleep on AC) through the window and the last render
                            let secs = (end - c.epoch + 3.0 * 3600.0).max(60.0) as u64;
                            let _ = Command::new("caffeinate").args(["-i", "-s", "-t", &secs.to_string()]).stdin(Stdio::null()).spawn();
                            r.caffeine_until = end;
                        }
                        match launch(st, &mut cal, idx, &s, deadline) {
                            Ok(job) => {
                                r.busy_until = finish;
                                r.note = format!("started {} ({job})", cal["items"][idx]["topic"].as_str().unwrap_or(""));
                            }
                            Err(e) => {
                                cal["items"][idx]["status"] = json!("failed");
                                cal["items"][idx]["error"] = json!(format!("{e:#}"));
                            }
                        }
                        changed = true;
                    } else {
                        r.note = format!("stopped for tonight: the next video needs ~{m:.0} min, {left} min left in the window");
                    }
                } else {
                    r.note = format!("nothing planned for the next {ahead} days");
                }
            }
        }
    }
    if changed {
        write(st, "calendar.json", &cal)?;
    }
    Ok(())
}

// ---------------------------------------------------------------- weekly planner

/// Agent job that writes content/plans/<monday>.json for the week starting `monday` (default: next week).
pub fn start_plan(st: &S, monday: Option<i64>) -> Result<String> {
    let c = clock();
    let mon = monday.unwrap_or_else(|| next_monday(c));
    let week = ymd(mon);
    let sun = ymd(mon + 6);
    let s = settings(st);
    let chans = channels(st);
    anyhow::ensure!(!chans.is_empty(), "no channels in content/channels.json");
    let slots: usize = chans.iter().map(|c| c["slots"].as_array().map(|a| a.len()).unwrap_or(0)).sum();
    let rel = format!("content/plans/{week}.json");
    let prompt = format!(
        "You are planning next week's short videos for the video-studio repo (current directory).\n\
         1. Read content/channels.json: each channel's audience, brief, slots, formats and weekly rules.\n\
         2. Read content/calendar.json: everything already planned or made. Never repeat a topic.\n\
         3. Write ONLY the file {rel} with this shape:\n\
         {{\"items\": [{{\"channel\": \"<channel id>\", \"date\": \"YYYY-MM-DD\", \"slot\": \"HH:MM\", \"topic\": \"...\", \"hook\": \"first spoken line, a surprise in under 3 s\", \"facts\": \"...\", \"format\": \"<one of the channel's formats>\", \"engine\": \"studio|cinematic (optional)\", \"mode\": \"explainer|trend (optional)\", \"length\": \"short|medium|long|xl (optional, default the channel's)\"}}]}}\n\
         - One item for every channel slot on every day from {week} (Monday) to {sun} (Sunday): {} items in all.\n\
         - Pick topics that are interesting, inspiring and easy for anyone to follow; favour evergreen ideas, and use at most one news topic per channel.\n\
         - `facts`: only well-established facts you are certain of, with every number, name and date the video may use. The video writer will use no others, so be precise. Leave out anything you are unsure of. Popular stories that scientists or historians still debate go in `notes` with \"say: many experts think\".\n\
         - Quizzes: every question has exactly one correct answer, and the answers differ from each other.\n\
         - Follow each channel's `weekly` rules (including how many medium/long videos it wants) and rotate through its formats.\n\
         - Do not run vs make/build/render/post or git, and do not edit any other file. The file must be valid JSON.\n\
         - Finish with one short line saying how many items you planned.\n",
        slots * 7
    );
    let agent = Agent::parse(s["agent"].as_str().unwrap_or("antigravity"));
    let job = new_job(st, "plan", "calendar", &format!("Plan the week of {week}"), false);
    let (st2, jid) = (st.clone(), job.clone());
    std::thread::spawn(move || {
        st2.set(&jid, |j| j.status = "script".into());
        st2.push(&jid, "stage", "script");
        st2.push(&jid, "info", format!("{} is planning {week} → {sun}", agent.label()));
        let _ = std::fs::create_dir_all(st2.root.join("content/plans"));
        let _ = std::fs::remove_file(st2.root.join(&rel));
        let mut cmd = agent.command(&prompt);
        cmd.current_dir(&st2.root).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        let ok = match cmd.spawn() {
            Ok(mut child) => {
                st2.set(&jid, |j| j.pid = Some(child.id()));
                pump_stderr(&st2, &jid, &mut child);
                let out = child.stdout.take().unwrap();
                let mut acc = String::new();
                for line in BufReader::new(out).lines().map_while(Result::ok) {
                    let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
                    for (kind, text) in agent.events(&v, &mut acc) {
                        st2.push(&jid, kind, text);
                    }
                }
                let _ = child.wait();
                st2.set(&jid, |j| j.pid = None);
                match merge_plan(&st2, &rel, mon) {
                    Ok(n) => {
                        st2.push(&jid, "result", format!("added {n} videos to the calendar for {week} → {sun}"));
                        let _g = lock();
                        let mut a = read(&st2, "autopilot.json");
                        a["plan"] = json!({ "enabled": a["plan"]["enabled"].as_bool().unwrap_or(true), "weekday": a["plan"]["weekday"].as_i64().unwrap_or(6), "lastWeek": week });
                        let _ = write(&st2, "autopilot.json", &a);
                        true
                    }
                    Err(e) => {
                        st2.push(&jid, "error", format!("plan not merged: {e:#}"));
                        false
                    }
                }
            }
            Err(e) => {
                st2.push(&jid, "error", format!("could not start {}: {e}", agent.label()));
                false
            }
        };
        if st2.status(&jid) != "cancelled" {
            st2.set(&jid, |j| {
                j.status = if ok { "done".into() } else { "failed".into() };
                j.ended = Some(now());
            });
        }
    });
    Ok(job)
}

/// Validates the planner's file and adds its items to slots that are still empty in that week.
fn merge_plan(st: &S, rel: &str, mon: i64) -> Result<usize> {
    let v: Value = serde_json::from_slice(&std::fs::read(st.root.join(rel)).with_context(|| format!("{rel} was not written"))?).with_context(|| format!("{rel} is not valid JSON"))?;
    let items = v["items"].as_array().context("no `items` array")?;
    let chans = channels(st);
    let _g = lock();
    let mut cal = read(st, "calendar.json");
    let mut taken: std::collections::HashSet<String> = cal["items"].as_array().into_iter().flatten().filter(|i| i["status"] != "skipped").map(|i| format!("{}|{}|{}", i["channel"], i["date"], i["slot"])).collect();
    let mut added = 0;
    for it in items {
        let (Some(chid), Some(date), Some(slot), Some(topic)) = (it["channel"].as_str(), it["date"].as_str(), it["slot"].as_str(), it["topic"].as_str()) else { continue };
        let Some(d) = parse_day(date) else { continue };
        if d < mon || d > mon + 6 || parse_hm(slot).is_none() || topic.trim().is_empty() || !chans.iter().any(|c| c["id"] == chid) {
            continue;
        }
        let key = format!("{}|{}|{}", json!(chid), json!(ymd(d)), json!(slot));
        if !taken.insert(key) {
            continue;
        }
        let mut n = json!({ "id": next_id(&mut cal), "channel": chid, "date": ymd(d), "slot": slot, "topic": topic.trim(), "status": "planned", "planned": true });
        for k in ["hook", "facts", "format", "notes"] {
            if let Some(x) = it[k].as_str().filter(|x| !x.trim().is_empty()) {
                n[k] = json!(x.trim());
            }
        }
        if let Some(e) = it["engine"].as_str().filter(|e| matches!(*e, "studio" | "cinematic" | "explainer2" | "bang" | "lemo")) {
            n["engine"] = json!(e);
        }
        if let Some(m) = it["mode"].as_str().filter(|m| matches!(*m, "explainer" | "trend")) {
            n["mode"] = json!(m);
        }
        if let Some(l) = it["length"].as_str().filter(|l| matches!(*l, "short" | "medium" | "long" | "xl")) {
            n["length"] = json!(l);
        }
        push_item(&mut cal, n);
        added += 1;
    }
    anyhow::ensure!(added > 0, "the plan had no usable items");
    write(st, "calendar.json", &cal)?;
    Ok(added)
}

fn next_id(cal: &mut Value) -> String {
    let n = cal["next"].as_u64().unwrap_or_else(|| cal["items"].as_array().map(|a| a.len() as u64 + 1).unwrap_or(1));
    cal["next"] = json!(n + 1);
    format!("c{n:04}")
}

fn push_item(cal: &mut Value, it: Value) {
    if !cal["items"].is_array() {
        cal["items"] = json!([]);
    }
    cal["items"].as_array_mut().unwrap().push(it);
}

// ---------------------------------------------------------------- API

pub fn api_get(st: &S) -> Value {
    let s = settings(st);
    let c = clock();
    let cal = read(st, "calendar.json");
    let r = run().lock().unwrap();
    let plan_job = r.plan_job.clone().filter(|j| matches!(st.status(j).as_str(), "queued" | "script"));
    json!({
        "channels": channels(st),
        "items": cal["items"],
        "settings": s,
        "estimate": estimate(st),
        "now": { "date": ymd(c.day), "time": format!("{:02}:{:02}", c.mins / 60, c.mins % 60), "weekday": c.weekday, "inWindow": window_left(&s, c).is_some() },
        "nextWeek": ymd(next_monday(c)),
        "note": r.note,
        "planJob": plan_job,
        "running": running(st, &cal).len(),
    })
}

const EDITABLE: [&str; 13] = ["channel", "date", "slot", "topic", "hook", "facts", "format", "engine", "mode", "notes", "status", "length", "voice"];

fn clean_item(src: &Value, into: &mut Value) -> Result<()> {
    for k in EDITABLE {
        if let Some(v) = src.get(k) {
            into[k] = if v.as_str().is_some_and(|s| s.trim().is_empty()) { Value::Null } else { v.clone() };
        }
    }
    anyhow::ensure!(into["date"].as_str().and_then(parse_day).is_some(), "date must be YYYY-MM-DD");
    anyhow::ensure!(into["slot"].as_str().and_then(parse_hm).is_some(), "time must be HH:MM");
    anyhow::ensure!(into["topic"].as_str().is_some_and(|t| !t.trim().is_empty()), "write a topic");
    anyhow::ensure!(matches!(into["status"].as_str(), Some("planned" | "making" | "ready" | "failed" | "skipped")), "bad status");
    Ok(())
}

/// POST /api/calendar/<what...>
pub fn api_post(st: &S, parts: &[&str], b: &Value) -> Result<Value> {
    match parts {
        ["items"] => {
            let _g = lock();
            let mut cal = read(st, "calendar.json");
            anyhow::ensure!(b["channel"].as_str().and_then(|c| channel(st, c)).is_some(), "pick a channel");
            let mut it = json!({ "status": "planned" });
            clean_item(b, &mut it)?;
            it["id"] = json!(next_id(&mut cal));
            push_item(&mut cal, it.clone());
            write(st, "calendar.json", &cal)?;
            Ok(it)
        }
        ["items", id, action] => {
            let _g = lock();
            let mut cal = read(st, "calendar.json");
            let idx = cal["items"].as_array().and_then(|a| a.iter().position(|i| i["id"] == *id)).context("no such item")?;
            let out = match *action {
                "update" => {
                    let mut it = cal["items"][idx].clone();
                    clean_item(b, &mut it)?;
                    cal["items"][idx] = it.clone();
                    it
                }
                "delete" => {
                    anyhow::ensure!(cal["items"][idx]["status"] != "making", "it is being made right now");
                    cal["items"].as_array_mut().unwrap().remove(idx);
                    json!({ "deleted": id })
                }
                "make" => {
                    anyhow::ensure!(cal["items"][idx]["status"] != "making", "already being made");
                    if cal["items"][idx]["status"] != "planned" {
                        // remake: fresh project id
                        cal["items"][idx]["status"] = json!("planned");
                        cal["items"][idx]["project"] = Value::Null;
                        cal["items"][idx]["resume"] = Value::Null;
                        cal["items"][idx]["nights"] = Value::Null;
                    }
                    let s = settings(st);
                    let job = launch(st, &mut cal, idx, &s, None)?;
                    cal["items"][idx]["manual"] = json!(true);
                    json!({ "job": job })
                }
                _ => anyhow::bail!("unknown action"),
            };
            write(st, "calendar.json", &cal)?;
            Ok(out)
        }
        ["settings"] => {
            let _g = lock();
            let mut a = read(st, "autopilot.json");
            for k in ["enabled", "start", "end", "agent", "aheadDays", "retries"] {
                if let Some(v) = b.get(k) {
                    a[k] = v.clone();
                }
            }
            if let Some(p) = b.get("plan").and_then(|p| p.as_object()) {
                if !a["plan"].is_object() {
                    a["plan"] = json!({});
                }
                for k in ["enabled", "weekday"] {
                    if let Some(v) = p.get(k) {
                        a["plan"][k] = v.clone();
                    }
                }
            }
            let merged = { let mut s = settings(st); merge(&mut s, &a); s };
            anyhow::ensure!(merged["start"].as_str().and_then(parse_hm).is_some() && merged["end"].as_str().and_then(parse_hm).is_some(), "window times must be HH:MM");
            write(st, "autopilot.json", &a)?;
            Ok(merged)
        }
        ["channels"] => {
            let chans = b["channels"].as_array().context("send {channels: [...]}")?;
            let mut seen = std::collections::HashSet::new();
            for c in chans {
                let id = c["id"].as_str().unwrap_or("");
                anyhow::ensure!(safe_id(id) && seen.insert(id.to_string()), "channel ids must be unique lowercase-dash words");
                anyhow::ensure!(c["slots"].as_array().is_some_and(|a| a.iter().all(|s| s.as_str().and_then(parse_hm).is_some())), "slots must be HH:MM times ({id})");
            }
            let _g = lock();
            let mut f = read(st, "channels.json");
            f["channels"] = b["channels"].clone();
            write(st, "channels.json", &f)?;
            Ok(json!({ "ok": true }))
        }
        ["plan"] => {
            let monday = b["week"].as_str().and_then(parse_day);
            Ok(json!({ "job": start_plan(st, monday)? }))
        }
        _ => anyhow::bail!("unknown calendar action"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn channel_voices_take_turns_by_day() {
        let ch = json!({ "voice": "chatterbox:street", "voices": ["chatterbox:street-george", "chatterbox:street"] });
        let on = |d: &str| voice_of(&json!({ "date": d }), &ch);
        assert_ne!(on("2026-12-28"), on("2026-12-29"));
        assert_eq!(on("2026-12-28"), on("2026-12-30"));
        let two = json!({ "voices": ["a", "b"], "slots": ["12:30", "20:30"] });
        let at = |s: &str| voice_of(&json!({ "date": "2026-12-28", "slot": s }), &two);
        assert_ne!(at("12:30"), at("20:30"));
        assert_eq!(voice_of(&json!({ "date": "2026-12-28", "voice": "clone" }), &ch), "clone");
        assert_eq!(voice_of(&json!({}), &ch), "chatterbox:street");
        assert_eq!(voice_of(&json!({ "date": "2026-12-28" }), &json!({ "voice": "kokoro:af_heart" })), "kokoro:af_heart");
    }

    #[test]
    fn civil_dates_round_trip() {
        assert_eq!(ymd(days(2026, 11, 24)), "2026-11-24");
        assert_eq!(ymd(days(2027, 3, 1) - 1), "2027-02-28");
        assert_eq!(days(1970, 1, 1), 0);
    }
    #[test]
    fn window_wraps_midnight() {
        let c = |mins| Clock { day: 0, mins, secs: 0, weekday: 1, epoch: 0.0 };
        let s = json!({ "start": "01:00", "end": "06:00" });
        assert_eq!(window_left(&s, c(60)), Some(300));
        assert_eq!(window_left(&s, c(359)), Some(1));
        assert_eq!(window_left(&s, c(360)), None);
        let s = json!({ "start": "23:00", "end": "05:00" });
        assert_eq!(window_left(&s, c(23 * 60 + 30)), Some(330));
        assert_eq!(window_left(&s, c(120)), Some(180));
        assert_eq!(window_minutes(&s), 360);
    }
    #[test]
    fn project_ids_are_safe() {
        let it = json!({ "channel": "tech", "date": "2026-11-25", "slot": "07:30", "topic": "GPS: clocks in space!" });
        let id = project_id(&it);
        assert_eq!(id, "tech-11250730-gps-clocks-in-space");
        assert!(safe_id(&id));
    }
}
