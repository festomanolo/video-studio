//! Auto-publisher: a finished video is scheduled in AutoPost without anyone pressing a button.
//!
//! Routing (content/publish.json, `accounts`):
//!   * owner videos (the owner's avatar + cloned voice)  -> Instagram `_festomanolo`
//!   * every other video (faceless, Kokoro voice, films) -> Instagram `florah_vista` and YouTube
//!
//! Each target gets its own post at its own best time (AutoPost keeps one date per request), with a caption
//! written for that platform (`social.rs`). State lives next to the video in `<projects|films>/<id>/publish.json`
//! so a restart, a crash or an AutoPost outage never double-posts or loses a video: the GUI's sweeper retries
//! whatever is still pending, and finished targets are never touched again.
//!
//! Flow: a production job finishes -> `enqueue` writes status "pending" -> `sweep` (every 45 s, inside `vs gui`)
//! -> `publish_one` -> status "done" (all targets scheduled) | "retry" | "failed".

use crate::{post, social};
use anyhow::{bail, Context, Result};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const CONFIG: &str = "content/publish.json";

const DEFAULTS: &str = r##"{
  "_doc": "Auto-publish rules. A finished video is scheduled in AutoPost by `vs gui` (or `vs publish <id>`). mode: schedule | draft | now (post immediately). Best times are Gaussian peaks [hour, weight, spread] in the audience's local time (tzOffsetMinutes; East Africa = 180); edit them when your analytics say otherwise.",
  "enabled": true,
  "mode": "schedule",
  "tzOffsetMinutes": 180,
  "minLeadMinutes": 20,
  "horizonHours": 48,
  "minGapMinutes": 150,
  "maxPerDay": 3,
  "maxAttempts": 12,
  "retryMinutes": 10,
  "maxHashtags": 5,
  "cards": { "enabled": true, "accounts": ["owner"] },
  "covers": { "enabled": true, "accounts": ["owner", "faceless"] },
  "thumbnails": { "enabled": true, "accounts": ["owner", "faceless"] },
  "accounts": {
    "owner": {
      "label": "Owner videos (own avatar + cloned voice)",
      "handle": "_festomanolo",
      "promise": "the magic hiding in your everyday tech",
      "brandTags": ["#EverydayTechMagic"],
      "targets": [
        { "id": "instagram-owner", "platform": "instagram", "profile": "_festomanolo" }
      ]
    },
    "faceless": {
      "label": "All other videos",
      "handle": "florah_vista",
      "promise": "a new one every day",
      "brandTags": [],
      "targets": [
        { "id": "instagram-faceless", "platform": "instagram", "profile": "florah_vista" },
        { "id": "youtube-faceless", "platform": "youtube" }
      ]
    }
  },
  "bestTimes": {
    "instagram": {
      "weekday": [[7.5, 1.0, 1.0], [12.5, 0.85, 1.0], [19.5, 1.0, 1.3], [21.0, 0.9, 1.0]],
      "weekend": [[10.0, 0.9, 1.5], [14.0, 0.6, 1.5], [20.0, 1.0, 1.5]]
    },
    "youtube": {
      "weekday": [[13.0, 0.8, 1.5], [18.0, 1.0, 1.8], [20.5, 0.85, 1.2]],
      "weekend": [[10.0, 1.0, 2.0], [17.0, 0.95, 2.0]]
    }
  }
}"##;

fn lock() -> std::sync::MutexGuard<'static, ()> {
    static L: Mutex<()> = Mutex::new(());
    L.lock().unwrap_or_else(|e| e.into_inner())
}

// ---------------------------------------------------------------- time

pub fn now() -> f64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs_f64()).unwrap_or(0.0)
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

pub fn iso(epoch: f64) -> String {
    let s = epoch.floor() as i64;
    let (y, m, d) = civil_from_days(s.div_euclid(86400));
    let r = s.rem_euclid(86400);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", r / 3600, r % 3600 / 60, r % 60)
}

pub fn parse_iso(s: &str) -> Option<f64> {
    let s = s.trim();
    let (date, time) = s.split_once(['T', ' '])?;
    let mut dp = date.split('-');
    let (y, m, d) = (dp.next()?.parse().ok()?, dp.next()?.parse().ok()?, dp.next()?.parse().ok()?);
    let t = time.trim_end_matches('Z');
    let t = t.split(['+', '.']).next()?;
    let mut tp = t.split(':');
    let (hh, mm): (i64, i64) = (tp.next()?.parse().ok()?, tp.next()?.parse().ok()?);
    let ss: i64 = tp.next().and_then(|x| x.parse().ok()).unwrap_or(0);
    Some((days_from_civil(y, m, d) * 86400 + hh * 3600 + mm * 60 + ss) as f64)
}

/// Local (audience) clock: (day number, hour as float, weekend?). Sunday = 0.
fn local(epoch: f64, tz_min: f64) -> (i64, f64, bool) {
    let l = epoch + tz_min * 60.0;
    let day = (l / 86400.0).floor() as i64;
    let hour = (l - day as f64 * 86400.0) / 3600.0;
    let wd = (day + 4).rem_euclid(7); // 1970-01-01 was a Thursday
    (day, hour, wd == 0 || wd == 6)
}

// ---------------------------------------------------------------- config

fn merge(a: &mut Value, b: &Value) {
    match (a, b) {
        (Value::Object(x), Value::Object(y)) => {
            for (k, v) in y {
                match x.get_mut(k) {
                    Some(cur) => merge(cur, v),
                    None => {
                        x.insert(k.clone(), v.clone());
                    }
                }
            }
        }
        (a, b) => *a = b.clone(),
    }
}

/// content/publish.json over the defaults (written on first use so it can be edited).
pub fn config(root: &Path) -> Value {
    let mut cfg: Value = serde_json::from_str(DEFAULTS).unwrap();
    let path = root.join(CONFIG);
    match std::fs::read_to_string(&path) {
        Ok(t) => {
            if let Ok(user) = serde_json::from_str::<Value>(&t) {
                merge(&mut cfg, &user);
            }
        }
        Err(_) => {
            let _ = std::fs::create_dir_all(root.join("content"));
            let _ = std::fs::write(&path, serde_json::to_string_pretty(&cfg).unwrap_or_default());
        }
    }
    cfg
}

pub fn save_config(root: &Path, patch: &Value) -> Result<Value> {
    let path = root.join(CONFIG);
    let mut cur: Value = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_else(|| serde_json::from_str(DEFAULTS).unwrap());
    merge(&mut cur, patch);
    std::fs::write(&path, serde_json::to_string_pretty(&cur)?)?;
    Ok(config(root))
}

// ---------------------------------------------------------------- what a video is

pub struct Video {
    id: String,
    dir: PathBuf,
    file: PathBuf,
    film: bool,
    project: Value,
}

/// Language versions rendered next to a video: `out/<id>-<lang>.mp4` from `project.<lang>.json` (pipeline::write_variants).
fn variants(v: &Video) -> Vec<Video> {
    let mut out = Vec::new();
    for lang in v.project["translations"].as_object().into_iter().flat_map(|m| m.keys()) {
        let id = format!("{}-{lang}", v.id);
        let file = v.dir.join("out").join(format!("{id}.mp4"));
        let project = std::fs::read(v.dir.join(format!("project.{lang}.json"))).ok().and_then(|b| serde_json::from_slice(&b).ok());
        if let (Some(project), true, false) = (project, file.exists(), v.film) {
            out.push(Video { id, dir: v.dir.clone(), file, film: false, project });
        }
    }
    out
}

fn safe_id(s: &str) -> bool {
    !s.is_empty() && s.len() < 120 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn load(root: &Path, id: &str) -> Result<Video> {
    anyhow::ensure!(safe_id(id), "bad project id");
    let pdir = root.join("projects").join(id);
    let fdir = root.join("films").join(id);
    if pdir.join("project.json").exists() {
        let project: Value = serde_json::from_str(&std::fs::read_to_string(pdir.join("project.json"))?).context("project.json")?;
        let file = pdir.join("out").join(format!("{id}.mp4"));
        Ok(Video { id: id.into(), dir: pdir, file, film: false, project })
    } else if fdir.is_dir() {
        let file = fdir.join("out").join(format!("{id}.mp4"));
        Ok(Video { id: id.into(), dir: fdir, file, film: true, project: json!({}) })
    } else {
        bail!("no project or film called {id}")
    }
}

/// "owner" when the owner's own avatar presents in the cloned voice, else "faceless".
/// `project.json` may force it with `"publish": {"account": "<key of accounts in content/publish.json>"}`; the autopilot
/// writes that for channels with a `publishAccount`. An unknown key is kept, so publishing fails instead of going elsewhere.
pub fn account_of(v: &Value, film: bool) -> String {
    if let Some(a) = v["publish"]["account"].as_str() {
        return a.into();
    }
    if film {
        return "faceless".into();
    }
    let style = v["avatar"]["style"].as_str().unwrap_or("");
    let avatar = style != "none" && (v["mode"].as_str().unwrap_or("explainer") == "explainer" || (v["avatar"].is_object() && !style.is_empty()));
    let clone = v["voice"]["engine"].as_str().is_none_or(|e| e != "kokoro");
    if avatar && clone { "owner" } else { "faceless" }.into()
}

fn calendar_item(root: &Path, id: &str) -> Option<Value> {
    let cal: Value = serde_json::from_str(&std::fs::read_to_string(root.join("content/calendar.json")).ok()?).ok()?;
    cal["items"].as_array()?.iter().find(|it| it["project"].as_str() == Some(id)).cloned()
}

fn duration(root: &Path, id: &str) -> Option<f64> {
    let t: Value = serde_json::from_str(&std::fs::read_to_string(root.join("studio/public/p").join(id).join("timeline.json")).ok()?).ok()?;
    Some(t["durationInFrames"].as_f64()? / t["fps"].as_f64()?)
}

// ---------------------------------------------------------------- best time

fn peaks(cfg: &Value, platform: &str, weekend: bool) -> Vec<(f64, f64, f64)> {
    cfg["bestTimes"][platform][if weekend { "weekend" } else { "weekday" }]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|p| Some((p[0].as_f64()?, p[1].as_f64()?, p[2].as_f64()?.max(0.2))))
                .collect()
        })
        .unwrap_or_default()
}

/// How good it is to post at this local hour: the strongest nearby peak.
fn weight(hour: f64, pk: &[(f64, f64, f64)]) -> f64 {
    pk.iter().map(|(h, w, sd)| w * (-0.5 * ((hour - h) / sd).powi(2)).exp()).fold(0.0, f64::max)
}

/// An account with `keepSlots` posts at the calendar's own date and time (a series stays in order, never more a
/// day than planned). None: not such an account, no calendar item, or the time has already passed.
fn planned_slot(account: &Value, earliest: f64, preferred: Option<f64>) -> Option<f64> {
    preferred.filter(|p| account["keepSlots"] == true && *p >= earliest)
}

/// The best free moment in [earliest, earliest + horizon] for `platform`, on a 15-minute grid.
/// Score = audience-peak weight, a small bonus for the slot the content calendar planned, and a gentle
/// preference for sooner (0.15 % per hour) so equal peaks go to the earlier one.
/// Slots closer than `minGapMinutes` to something already scheduled on the same channel, and days that
/// already hold `maxPerDay` posts, are skipped.
pub fn best_slot(cfg: &Value, platform: &str, earliest: f64, occupied: &[f64], preferred: Option<f64>) -> f64 {
    let tz = cfg["tzOffsetMinutes"].as_f64().unwrap_or(180.0);
    let gap = cfg["minGapMinutes"].as_f64().unwrap_or(150.0) * 60.0;
    let per_day = cfg["maxPerDay"].as_u64().unwrap_or(3) as usize;
    let horizon = cfg["horizonHours"].as_f64().unwrap_or(48.0) * 3600.0;
    let start = (earliest / 900.0).ceil() * 900.0;
    let mut best: Option<(f64, f64)> = None;
    let mut t = start;
    while t <= start + horizon {
        let (day, hour, weekend) = local(t, tz);
        let free = occupied.iter().all(|o| (o - t).abs() >= gap) && occupied.iter().filter(|o| local(**o, tz).0 == day).count() < per_day;
        if free {
            let mut s = weight(hour, &peaks(cfg, platform, weekend));
            if preferred.is_some_and(|p| (p - t).abs() <= 900.0) {
                s += 0.08;
            }
            s -= 0.0015 * (t - start) / 3600.0;
            if best.is_none_or(|(bs, _)| s > bs + 1e-9) {
                best = Some((s, t));
            }
        }
        t += 900.0;
    }
    // everything blocked (a very full channel): fall back to the first slot after the last post + gap
    best.map(|(_, t)| t).unwrap_or_else(|| occupied.iter().cloned().fold(start, f64::max) + gap)
}

// ---------------------------------------------------------------- channels

fn norm(s: &str) -> String {
    s.trim().trim_start_matches('@').to_lowercase()
}

fn identifiers(target: &Value) -> Vec<String> {
    if let Some(a) = target["identifier"].as_array() {
        return a.iter().filter_map(|v| v.as_str().map(String::from)).collect();
    }
    if let Some(s) = target["identifier"].as_str() {
        return vec![s.into()];
    }
    match target["platform"].as_str().unwrap_or("") {
        "instagram" => vec!["instagram".into(), "instagram-standalone".into()],
        p => vec![p.into()],
    }
}

/// The AutoPost integration a target means. Never guesses between accounts: a named profile must match.
fn resolve(target: &Value, list: &[Value]) -> Result<Value> {
    let ids = identifiers(target);
    let of_kind: Vec<&Value> = list.iter().filter(|i| i["disabled"] != true && ids.iter().any(|k| i["identifier"].as_str() == Some(k))).collect();
    let want = target["profile"].as_str().or(target["name"].as_str()).map(norm);
    let describe = |v: &[&Value]| v.iter().map(|i| format!("{} ({})", i["profile"].as_str().filter(|s| !s.is_empty()).unwrap_or(i["name"].as_str().unwrap_or("?")), i["identifier"].as_str().unwrap_or(""))).collect::<Vec<_>>().join(", ");
    match want {
        Some(w) => of_kind
            .iter()
            .find(|i| i["profile"].as_str().map(norm).as_deref() == Some(&w) || i["name"].as_str().map(norm).as_deref() == Some(&w))
            .map(|i| (*i).clone())
            .with_context(|| format!("{} account \"{}\" is not connected (or is disabled) in AutoPost; connected: [{}]", ids.join("/"), w, describe(&of_kind))),
        None => match of_kind.len() {
            1 => Ok(of_kind[0].clone()),
            0 => bail!("no enabled {} channel is connected in AutoPost", ids.join("/")),
            _ => bail!("several {} channels are connected ([{}]); set \"profile\" on the target in content/publish.json", ids.join("/"), describe(&of_kind)),
        },
    }
}

// ---------------------------------------------------------------- state

fn state_path(v: &Video) -> PathBuf {
    v.dir.join("publish.json")
}

fn read_state(v: &Video) -> Value {
    std::fs::read_to_string(state_path(v)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_else(|| json!({}))
}

fn write_state(v: &Video, s: &Value) {
    let _ = std::fs::write(state_path(v), serde_json::to_string_pretty(s).unwrap_or_default());
}

/// Called when a production job finishes a final render. Idempotent: a video that is already queued,
/// published or skipped is left alone; `force` re-queues it.
/// Mark a video's scheduled main posts for replacement by the current render: the next publish uploads
/// the new file, schedules it at the same time and then deletes the old post. Cards and language versions
/// stay as they are. Returns how many targets were marked.
pub fn mark_replace(root: &Path, id: &str) -> Result<usize> {
    let v = load(root, id)?;
    let cfg = config(root);
    let account = account_of(&v.project, v.film);
    let main: Vec<String> = cfg["accounts"][account]["targets"].as_array().into_iter().flatten().filter_map(|t| t["id"].as_str().map(String::from)).collect();
    let _g = lock();
    let mut s = read_state(&v);
    let mut n = 0;
    if let Some(ts) = s["targets"].as_object_mut() {
        for (tid, t) in ts.iter_mut() {
            if main.contains(tid) && t["status"] == "scheduled" {
                t["status"] = json!("replace");
                n += 1;
            }
        }
    }
    if let Some(m) = s.as_object_mut() {
        m.remove("media");
    }
    write_state(&v, &s);
    Ok(n)
}

pub fn enqueue(root: &Path, id: &str, force: bool) -> Result<()> {
    let cfg = config(root);
    if cfg["enabled"] != true && !force {
        return Ok(());
    }
    let v = load(root, id)?;
    shelve(root, id);
    if v.project["publish"]["skip"] == true {
        return Ok(());
    }
    let _g = lock();
    let mut s = read_state(&v);
    if !force && matches!(s["status"].as_str(), Some("pending" | "retry" | "done" | "skipped")) {
        return Ok(());
    }
    if force {
        // keep what is already scheduled; only unfinished targets run again
        s["attempts"] = json!(0);
        s["error"] = Value::Null;
    }
    s["status"] = json!("pending");
    s["queuedAt"] = json!(now());
    s["nextAttempt"] = json!(0);
    write_state(&v, &s);
    Ok(())
}

// ---------------------------------------------------------------- publishing

/// Everything one video needs, composed once; platforms pick from it.
fn compose_for(root: &Path, v: &Video, cfg: &Value, account: &str) -> social::Composed {
    let acc = &cfg["accounts"][account];
    let item = calendar_item(root, &v.id);
    let credits = std::fs::read_to_string(v.dir.join("credits.txt")).unwrap_or_default();
    let (says, title, caption): (Vec<String>, Option<String>, Option<String>) = if v.film {
        let narr = std::fs::read_to_string(v.dir.join("script/narration.txt")).unwrap_or_default();
        let says = narr.lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect();
        let cap = std::fs::read_to_string(v.dir.join("caption.txt")).ok().filter(|c| !c.trim().is_empty());
        (says, Some(v.id.replace('-', " ")), cap)
    } else {
        let scenes = v.project["scenes"].as_array().cloned().unwrap_or_default();
        let says = scenes.iter().filter_map(|s| s["say"].as_str().map(String::from)).collect();
        let title = scenes.iter().find_map(|s| s["visual"]["title"].as_str().map(String::from));
        (says, title, v.project["caption"].as_str().map(String::from))
    };
    let dur = duration(root, &v.id);
    let landscape = v.project["format"].as_str() == Some("landscape");
    let short = !landscape && dur.is_none_or(|d| d <= 180.0);
    let brand: Vec<String> = acc["brandTags"].as_array().map(|a| a.iter().filter_map(|t| t.as_str().map(String::from)).collect()).unwrap_or_default();
    let topic = item.as_ref().and_then(|i| i["topic"].as_str().map(String::from));
    let hook = item.as_ref().and_then(|i| i["hook"].as_str().map(String::from));
    let handle = acc["handle"].as_str().unwrap_or("").to_string();
    let promise = acc["promise"].as_str().unwrap_or("more like this").to_string();
    let template = v.project["template"].as_str().map(String::from);
    let input = social::Input {
        id: &v.id,
        account,
        lang: acc["language"].as_str().unwrap_or("en"),
        handle: &handle,
        promise: &promise,
        topic: topic.as_deref(),
        hook: hook.as_deref(),
        title: title.as_deref(),
        template: template.as_deref(),
        says,
        caption: caption.as_deref(),
        social: v.project.get("social").filter(|s| s.is_object()),
        credits: &credits,
        short,
        max_tags: cfg["maxHashtags"].as_u64().unwrap_or(5) as usize,
        brand_tags: brand,
    };
    social::compose(&input)
}

fn preferred_epoch(root: &Path, id: &str, tz_min: f64) -> Option<f64> {
    let it = calendar_item(root, id)?;
    let (d, s) = (it["date"].as_str()?, it["slot"].as_str()?);
    parse_iso(&format!("{d}T{s}:00")).map(|e| e - tz_min * 60.0)
}

// ---------------------------------------------------------------- feed cards

/// The two lines of the owner's feed card: a hook and a short payoff (project.json `social.card` wins).
pub fn card_texts(root: &Path, v: &Video) -> (String, String) {
    let card = &v.project["social"]["card"];
    let item = calendar_item(root, &v.id);
    let says: Vec<String> = if v.film {
        std::fs::read_to_string(v.dir.join("script/narration.txt")).unwrap_or_default().lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect()
    } else {
        v.project["scenes"].as_array().cloned().unwrap_or_default().iter().filter_map(|s| s["say"].as_str().map(String::from)).collect()
    };
    let top = card["top"]
        .as_str()
        .map(String::from)
        .or_else(|| v.project["social"]["hook"].as_str().map(String::from))
        .or_else(|| item.as_ref().and_then(|i| i["hook"].as_str().map(String::from)))
        .or_else(|| says.first().cloned())
        .unwrap_or_else(|| v.id.replace('-', " "));
    let calls = ["follow", "subscribe", "like and", "share this", "comment"];
    let first = |s: &str, n: usize| {
        let s = s.trim();
        let f = s.split_inclusive(['.', '!', '?']).next().unwrap_or(s).trim();
        social::trim_to(if f.chars().count() >= 18 { f } else { s }, n)
    };
    let top = first(&unspell(&top), 90);
    // the payoff: the latest complete sentence that is short enough to read at a glance (never cut mid-thought)
    let sentences: Vec<String> = says
        .iter()
        .rev()
        .filter(|l| !calls.iter().any(|c| l.to_lowercase().contains(c)))
        .flat_map(|l| {
            let mut v: Vec<String> = l.split_inclusive(['.', '!', '?']).map(|x| unspell(x.trim())).filter(|x| !x.is_empty()).collect();
            v.reverse();
            v
        })
        .filter(|l| norm_text(l) != norm_text(&top))
        .collect();
    let bottom = card["bottom"].as_str().map(unspell).or_else(|| sentences.iter().find(|l| (14..=78).contains(&l.chars().count())).cloned()).or_else(|| sentences.iter().find(|l| (14..=105).contains(&l.chars().count())).cloned()).or_else(|| sentences.first().map(|l| social::trim_to(l, 105))).unwrap_or_default();
    (top, bottom)
}

/// "U S B" -> "USB": the scripts spell letters out for the voice, the card should not.
fn unspell(s: &str) -> String {
    let mut out: Vec<String> = Vec::new();
    let mut run = String::new();
    for w in s.split_whitespace() {
        let single = w.chars().count() == 1 && w.chars().all(|c| c.is_ascii_uppercase()) && w != "A" && w != "I";
        if single {
            run.push_str(w);
        } else {
            if !run.is_empty() {
                out.push(std::mem::take(&mut run));
            }
            out.push(w.to_string());
        }
    }
    if !run.is_empty() {
        out.push(run);
    }
    out.join(" ")
}

fn norm_text(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase()
}

/// Renders above this size go up as a 3.5 Mbps copy (`out/<id>-upload.mp4`): AutoPost stores media on Cloudflare R2,
/// so every upload crosses the home uplink (~1.3 Mbps), and 16 Mbps masters outlast the 600 s upload timeout.
/// Instagram and YouTube re-encode to about this bitrate anyway. The master is never touched.
const UPLOAD_MAX_BYTES: u64 = 75_000_000;

fn upload_copy(v: &Video) -> PathBuf {
    let size = std::fs::metadata(&v.file).map(|m| m.len()).unwrap_or(0);
    if size <= UPLOAD_MAX_BYTES {
        return v.file.clone();
    }
    let out = v.dir.join("out").join(format!("{}-upload.mp4", v.id));
    let mtime = |p: &Path| std::fs::metadata(p).and_then(|m| m.modified()).ok();
    if out.exists() && mtime(&out) >= mtime(&v.file) {
        return out;
    }
    let tmp = v.dir.join("out").join(format!(".{}-upload.mp4", v.id));
    let (src, dst) = (v.file.to_string_lossy(), tmp.to_string_lossy());
    let made = crate::util::run_ffmpeg(&[
        "-i", &src, "-map", "0", "-c:v", "h264_videotoolbox", "-b:v", "3500k", "-maxrate", "4500k", "-bufsize", "7000k",
        "-profile:v", "high", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", &dst,
    ])
    .and_then(|_| Ok(std::fs::rename(&tmp, &out)?));
    match made {
        Ok(()) => {
            let new = std::fs::metadata(&out).map(|m| m.len()).unwrap_or(0);
            crate::util::log(format!("upload copy {} ({:.0} -> {:.0} MB)", v.id, size as f64 / 1e6, new as f64 / 1e6));
            out
        }
        Err(e) => {
            crate::util::log(format!("upload copy of {} failed, sending the master: {e}", v.id));
            let _ = std::fs::remove_file(&tmp);
            v.file.clone()
        }
    }
}

/// Render `projects/<id>/out/<id>-card.jpg` (1080x1350, the template's size) with scripts/post-card.py.
pub fn make_card(root: &Path, id: &str, force: bool) -> Result<PathBuf> {
    make_image(root, id, "card", force)
}

/// One of the video's art images, all from `assets/post-card/plate.png` by scripts/post-card.py:
/// `card` 1080x1350 (Instagram feed post), `cover` 1080x1920 (Instagram Reel cover), `thumb` 1280x720 (YouTube thumbnail).
pub fn make_image(root: &Path, id: &str, kind: &str, force: bool) -> Result<PathBuf> {
    let v = load(root, id)?;
    let (name, mode) = match kind {
        "card" => ("card", "feed"),
        "cover" => ("cover", "reel"),
        "thumb" => ("thumb", "thumb"),
        _ => bail!("unknown image kind {kind}"),
    };
    let out = v.dir.join("out").join(format!("{id}-{name}.jpg"));
    let (top, bottom) = card_texts(root, &v);
    let stamp = v.dir.join("out").join(format!("{id}-{name}.txt"));
    let want = format!("{top}\n{bottom}");
    if !force && out.exists() && std::fs::read_to_string(&stamp).ok().as_deref() == Some(want.as_str()) {
        return Ok(out);
    }
    std::fs::create_dir_all(v.dir.join("out"))?;
    let o = std::process::Command::new("python3")
        .arg(root.join("scripts/post-card.py"))
        .args(["render", "--kind", mode, "--top", &top, "--bottom", &bottom, "--out"])
        .arg(&out)
        .current_dir(root)
        .output()
        .context("python3 scripts/post-card.py")?;
    anyhow::ensure!(o.status.success(), "{name} render failed: {}", String::from_utf8_lossy(&o.stderr));
    std::fs::write(&stamp, want)?;
    Ok(out)
}

fn feature_on(cfg: &Value, key: &str, account: &str) -> bool {
    cfg[key]["enabled"] == true && cfg[key]["accounts"].as_array().is_some_and(|a| a.iter().any(|x| x.as_str() == Some(account)))
}

/// Cards for every owner video that exists (`id` limits it to one). Returns (id, path or error).
pub fn make_all_cards(root: &Path, only: Option<&str>, force: bool) -> Vec<(String, Result<PathBuf>)> {
    let mut ids: Vec<String> = match only {
        Some(i) => vec![i.to_string()],
        None => std::fs::read_dir(root.join("projects")).map(|rd| rd.flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect()).unwrap_or_default(),
    };
    ids.sort();
    let mut out = Vec::new();
    for id in ids {
        let Ok(v) = load(root, &id) else { continue };
        if only.is_none() && v.film {
            continue;
        }
        let owner = account_of(&v.project, v.film) == "owner";
        for kind in ["card", "cover", "thumb"] {
            if kind == "card" && !owner && only.is_none() {
                continue;
            }
            out.push((format!("{id} [{kind}]"), make_image(root, &id, kind, force)));
        }
    }
    out
}

fn settings_for(platform: &str, c: &social::Composed) -> Value {
    match platform {
        "youtube" => json!({
            "title": c.yt_title, "type": "public", "selfDeclaredMadeForKids": "no",
            "tags": c.yt_tags.iter().map(|t| json!({ "value": t, "label": t })).collect::<Vec<_>>()
        }),
        _ => json!({ "post_type": "post" }),
    }
}

/// Plan (dry) or perform the publishing of one video. Returns the per-target report.
pub fn publish_one(root: &Path, id: &str, dry: bool) -> Result<Value> {
    let _g = lock();
    let cfg = config(root);
    let v = load(root, id)?;
    let account = account_of(&v.project, v.film);
    let account = account.as_str();
    let acc = &cfg["accounts"][account];
    let targets = acc["targets"].as_array().cloned().unwrap_or_default();
    anyhow::ensure!(!targets.is_empty(), "no targets for account {account} in {CONFIG}");
    if !dry {
        anyhow::ensure!(v.file.exists(), "the video is not rendered yet ({} is missing)", v.file.display());
    }
    let tz = cfg["tzOffsetMinutes"].as_f64().unwrap_or(180.0);
    let lead = cfg["minLeadMinutes"].as_f64().unwrap_or(20.0) * 60.0;
    let draft = cfg["mode"].as_str() == Some("draft");
    let live = cfg["mode"].as_str() == Some("now"); // post immediately instead of at the best time
    let composed = compose_for(root, &v, &cfg, account);
    let mut state = read_state(&v);
    state["account"] = json!(account);
    let preferred = preferred_epoch(root, id, tz);

    // channels + what is already scheduled (both need AutoPost; a dry run tolerates its absence)
    let channels = match post::integrations() {
        Ok(l) => l.as_array().cloned().unwrap_or_default(),
        Err(e) if dry => {
            state["note"] = json!(format!("AutoPost not reachable ({e:#}); showing the plan without channel checks"));
            vec![]
        }
        Err(e) => return Err(e).context("AutoPost"),
    };
    let t0 = now();
    let posts = if channels.is_empty() { vec![] } else { post::posts_between(&iso(t0 - 86400.0), &iso(t0 + 86400.0 * 4.0)).unwrap_or_default() };

    let mut report = Vec::new();
    let mut all_done = true;
    // the owner's Instagram also gets the feed card (template artwork + large text) as its own image post
    let cards_on = feature_on(&cfg, "cards", account);
    // language versions (`<id>-<lang>.mp4`) go to the same channels, at the same time as the main video
    // `"languageVersions": false` on an account: render them, but never post them beside the original
    let langs = if acc["languageVersions"] == false { Vec::new() } else { variants(&v) };
    let mut jobs: Vec<(Value, bool, Option<&Video>)> = Vec::new();
    for t in &targets {
        jobs.push((t.clone(), false, None));
        for var in &langs {
            let mut l = t.clone();
            l["base"] = t["id"].clone();
            l["id"] = json!(format!("{}-{}", t["id"].as_str().unwrap_or("target"), &var.id[v.id.len() + 1..]));
            jobs.push((l, false, Some(var)));
        }
        if cards_on && t["platform"].as_str() == Some("instagram") {
            let mut c = t.clone();
            c["id"] = json!(format!("{}-card", t["id"].as_str().unwrap_or("instagram")));
            jobs.push((c, true, None));
        }
    }
    let mut chosen: Vec<(String, f64)> = Vec::new(); // slots this run already gave to a channel
    for (t, is_card, var) in &jobs {
        let (is_card, var) = (*is_card, *var);
        let tid = t["id"].as_str().unwrap_or("target").to_string();
        let platform = t["platform"].as_str().unwrap_or("instagram").to_string();
        if state["targets"][&tid]["status"] == "scheduled" {
            report.push(state["targets"][&tid].clone());
            continue;
        }
        // `vs publish --replace`: post the new render in the old one's slot, then remove the old post
        let prior = state["targets"][&tid].clone();
        let replacing = prior["status"] == "replace";
        let res = (|| -> Result<Value> {
            let integ = if channels.is_empty() { json!({ "id": "(unchecked)", "name": t["profile"] }) } else { resolve(t, &channels)? };
            let iid = integ["id"].as_str().unwrap_or("").to_string();
            let mut occupied: Vec<f64> = posts
                .iter()
                .filter(|p| p["integration"]["id"].as_str() == Some(&iid))
                .filter_map(|p| p["publishDate"].as_str().and_then(parse_iso))
                .collect();
            // what this very run (or an earlier one) put on the channel is already in `posts` only after it is
            // created, so add the other targets' slots of the same channel from the state files too
            occupied.extend(local_slots(root, &iid, &v.id));
            occupied.extend(chosen.iter().filter(|(i, _)| *i == iid).map(|(_, d)| *d));
            occupied.extend(state["targets"].as_object().into_iter().flat_map(|m| m.values()).filter(|x| x["integration"].as_str() == Some(&iid) && x["status"] == "scheduled").filter_map(|x| x["date"].as_str().and_then(parse_iso)));
            // a video and its language versions share one time: count that slot once
            occupied.sort_by(f64::total_cmp);
            occupied.dedup();
            let when = match var {
                _ if draft || live => t0,
                Some(_) => {
                    let base = t["base"].as_str().unwrap_or("");
                    match (state["targets"][base]["status"].as_str(), state["targets"][base]["date"].as_str().and_then(parse_iso)) {
                        (Some("scheduled"), Some(d)) => d,
                        // a dry run plans the main video first in this same report
                        _ if dry => report.iter().find(|r| r["id"].as_str() == Some(base)).and_then(|r| r["date"].as_str()).and_then(parse_iso).unwrap_or(t0),
                        _ => bail!("waiting for {base} to be scheduled (this version posts at the same time)"),
                    }
                }
                None => match prior["date"].as_str().and_then(parse_iso).filter(|_| replacing) {
                    Some(d) => d,
                    None => match planned_slot(&cfg["accounts"][account], t0 + lead, preferred) {
                        Some(d) => d,
                        None => best_slot(&cfg, &platform, t0 + lead, &occupied, preferred),
                    },
                },
            };
            let composed = match var {
                Some(var) => compose_for(root, var, &cfg, account),
                None => composed.clone(),
            };
            let (content, settings) = (if platform == "youtube" { composed.yt_description.clone() } else { cap_len(&composed.instagram, 2150) }, settings_for(&platform, &composed));
            let mut out = json!({
                "id": tid, "platform": platform, "integration": iid, "channel": integ["profile"].as_str().filter(|s| !s.is_empty()).unwrap_or(integ["name"].as_str().unwrap_or("")),
                "date": iso(when), "local": local_label(when, tz), "caption": content, "settings": settings,
                "kind": if draft { "draft" } else if live { "now" } else { "schedule" },
            });
            chosen.push((iid.clone(), when));
            if is_card {
                out["kind"] = json!(if draft { "draft card" } else { "card" });
                let (top, bottom) = card_texts(root, &v);
                out["card"] = json!({ "top": top, "bottom": bottom });
            }
            if dry {
                out["status"] = json!("dry-run");
                return Ok(out);
            }
            let key = match var {
                Some(var) => format!("media:{}", var.id),
                None if is_card => "cardMedia".to_string(),
                None => "media".to_string(),
            };
            let key = key.as_str();
            if !state[key].is_object() {
                let file = match var {
                    Some(var) => upload_copy(var),
                    None if is_card => make_card(root, &v.id, false)?,
                    None => upload_copy(&v),
                };
                shelve(root, &v.id);
                let m = post::upload(&file)?;
                state[key] = json!({ "id": m["id"], "path": m["path"] });
                write_state(&v, &state);
            }
            let mut settings = settings;
            let mut cover: Option<String> = None;
            // the cover and thumbnail art carry the English hook, so language versions keep the platform's own frame
            if !is_card && var.is_none() && platform == "instagram" && feature_on(&cfg, "covers", account) {
                if !state["coverMedia"].is_object() {
                    let m = post::upload(&make_image(root, &v.id, "cover", false)?)?;
                    state["coverMedia"] = json!({ "id": m["id"], "path": m["path"] });
                    write_state(&v, &state);
                }
                cover = state["coverMedia"]["path"].as_str().map(String::from);
            }
            if var.is_none() && platform == "youtube" && feature_on(&cfg, "thumbnails", account) {
                if !state["thumbMedia"].is_object() {
                    let m = post::upload(&make_image(root, &v.id, "thumb", false)?)?;
                    state["thumbMedia"] = json!({ "id": m["id"], "path": m["path"] });
                    write_state(&v, &state);
                }
                settings["thumbnail"] = state["thumbMedia"].clone();
            }
            let r = post::schedule_one(&state[key].clone(), &content, &iid, &iso(when), if draft { "draft" } else if live { "now" } else { "schedule" }, &settings, cover.as_deref())?;
            out["status"] = json!("scheduled");
            out["result"] = r;
            if replacing {
                let mut gone = Vec::new();
                for pid in prior["result"].as_array().into_iter().flatten().filter_map(|x| x["postId"].as_str()) {
                    match post::delete_post(pid) {
                        Ok(()) => gone.push(pid.to_string()),
                        Err(e) => crate::util::log(format!("old post {pid} not deleted, remove it in AutoPost: {e:#}")),
                    }
                }
                out["replaced"] = json!(gone);
            }
            out["scheduledAt"] = json!(now());
            Ok(out)
        })();
        match res {
            Ok(o) => {
                if !dry {
                    state["targets"][&tid] = o.clone();
                }
                report.push(o);
            }
            Err(e) => {
                all_done = false;
                let o = if replacing {
                    let mut p = prior.clone();
                    p["error"] = json!(format!("{e:#}"));
                    p
                } else {
                    json!({ "id": tid, "platform": platform, "status": "error", "error": format!("{e:#}") })
                };
                if !dry {
                    state["targets"][&tid] = o.clone();
                }
                report.push(o);
            }
        }
    }
    if dry {
        return Ok(json!({ "id": id, "account": account, "targets": report, "hashtags": composed.hashtags, "note": state["note"] }));
    }
    let failed: Vec<String> = report.iter().filter(|r| r["status"] == "error").filter_map(|r| r["error"].as_str().map(String::from)).collect();
    state["status"] = json!(if all_done { "done" } else { "retry" });
    state["error"] = if failed.is_empty() { Value::Null } else { json!(failed.join(" | ")) };
    if all_done {
        state["publishedAt"] = json!(now());
    }
    write_state(&v, &state);
    Ok(json!({ "id": id, "account": account, "targets": report, "status": state["status"], "error": state["error"] }))
}

fn cap_len(s: &str, n: usize) -> String {
    if s.chars().count() <= n {
        s.to_string()
    } else {
        s.chars().take(n).collect()
    }
}

fn local_label(epoch: f64, tz_min: f64) -> String {
    let (_, h, weekend) = local(epoch, tz_min);
    format!("{:02}:{:02} local, {}", h as i64, ((h - h.floor()) * 60.0).round() as i64 % 60, if weekend { "weekend" } else { "weekday" })
}

/// Slots other videos already reserved on a channel (state files not yet visible in AutoPost's list).
fn local_slots(root: &Path, integration: &str, except: &str) -> Vec<f64> {
    let mut out = Vec::new();
    for sub in ["projects", "films"] {
        let Ok(rd) = std::fs::read_dir(root.join(sub)) else { continue };
        for e in rd.flatten() {
            if e.file_name().to_string_lossy() == except {
                continue;
            }
            let Ok(t) = std::fs::read_to_string(e.path().join("publish.json")) else { continue };
            let Ok(s) = serde_json::from_str::<Value>(&t) else { continue };
            for tg in s["targets"].as_object().into_iter().flat_map(|m| m.values()) {
                if tg["integration"].as_str() == Some(integration) && tg["status"] == "scheduled" {
                    if let Some(d) = tg["date"].as_str().and_then(parse_iso) {
                        if d > now() - 86400.0 {
                            out.push(d);
                        }
                    }
                }
            }
        }
    }
    out
}

// ---------------------------------------------------------------- the sweeper

fn pending(root: &Path) -> Vec<String> {
    let mut out = Vec::new();
    for sub in ["projects", "films"] {
        let Ok(rd) = std::fs::read_dir(root.join(sub)) else { continue };
        for e in rd.flatten() {
            let Ok(t) = std::fs::read_to_string(e.path().join("publish.json")) else { continue };
            let Ok(s) = serde_json::from_str::<Value>(&t) else { continue };
            if matches!(s["status"].as_str(), Some("pending" | "retry")) && s["nextAttempt"].as_f64().unwrap_or(0.0) <= now() {
                out.push(e.file_name().to_string_lossy().to_string());
            }
        }
    }
    out
}

/// One pass: publish what is waiting. Safe to call often.
pub fn sweep(root: &Path) {
    let cfg = config(root);
    if cfg["enabled"] != true || !post::has_key() {
        return;
    }
    for id in pending(root) {
        let Ok(v) = load(root, &id) else { continue };
        let ready = v.file.exists();
        let outcome = if ready { publish_one(root, &id, false) } else { Err(anyhow::anyhow!("waiting for the render ({} is missing)", v.file.display())) };
        let _g = lock();
        let mut s = read_state(&v);
        let retry = cfg["retryMinutes"].as_f64().unwrap_or(10.0) * 60.0;
        match outcome {
            Ok(r) if r["status"] == "done" => crate::util::log(format!("published {id}: {}", r["targets"].as_array().map(|a| a.iter().map(|t| format!("{} @ {}", t["id"].as_str().unwrap_or(""), t["local"].as_str().unwrap_or(""))).collect::<Vec<_>>().join(", ")).unwrap_or_default())),
            Ok(_) | Err(_) => {
                // publish_one already stored target errors; count the attempt unless AutoPost is simply down
                let err = s["error"].as_str().map(String::from).filter(|_| ready);
                let msg = err.unwrap_or_else(|| match &outcome { Err(e) => format!("{e:#}"), Ok(_) => String::new() });
                let outage = msg.contains("AutoPost") && (msg.contains("Connection") || msg.contains("refused") || msg.contains("dns") || msg.contains("timed out"));
                // an account that is not connected yet, or AutoPost being down, keeps finished videos waiting (30 days)
                let unconnected = msg.contains("is not connected");
                let attempts = s["attempts"].as_u64().unwrap_or(0) + u64::from(ready && !outage && !unconnected);
                s["attempts"] = json!(attempts);
                s["error"] = json!(msg);
                let age_h = (now() - s["queuedAt"].as_f64().unwrap_or(now())) / 3600.0;
                if attempts >= cfg["maxAttempts"].as_u64().unwrap_or(12) || age_h > if unconnected || outage { 720.0 } else { 72.0 } {
                    s["status"] = json!("failed");
                } else {
                    s["status"] = json!("retry");
                    s["nextAttempt"] = json!(now() + retry * (1.0 + attempts as f64 * 0.5));
                }
                write_state(&v, &s);
                crate::util::log(format!("publish {id}: {}", s["error"].as_str().unwrap_or("")));
            }
        }
    }
}

pub fn start(root: PathBuf) {
    std::thread::spawn(move || loop {
        sweep(&root);
        std::thread::sleep(std::time::Duration::from_secs(45));
    });
}

// ---------------------------------------------------------------- GUI api

/// Config, key/channel status and every video's publish state.
pub fn api_get(root: &Path) -> Value {
    let cfg = config(root);
    let (has_key, channels) = (post::has_key(), if post::has_key() { post::integrations().map_err(|e| format!("{e:#}")) } else { Err("AUTOPOST_API_KEY is not set".into()) });
    let mut items = Vec::new();
    for sub in ["projects", "films"] {
        let Ok(rd) = std::fs::read_dir(root.join(sub)) else { continue };
        for e in rd.flatten() {
            let Ok(t) = std::fs::read_to_string(e.path().join("publish.json")) else { continue };
            let Ok(mut s) = serde_json::from_str::<Value>(&t) else { continue };
            s["id"] = json!(e.file_name().to_string_lossy());
            if let Some(m) = s.as_object_mut() {
                m.remove("media");
            }
            items.push(s);
        }
    }
    items.sort_by(|a, b| b["queuedAt"].as_f64().partial_cmp(&a["queuedAt"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
    // which configured target found its channel
    let mut routes = json!({});
    for (acc, a) in cfg["accounts"].as_object().into_iter().flatten() {
        let mut ts = Vec::new();
        for t in a["targets"].as_array().into_iter().flatten() {
            let r = match &channels {
                Ok(l) => resolve(t, l.as_array().map(|v| v.as_slice()).unwrap_or(&[])).map(|i| json!({ "ok": true, "name": i["name"], "profile": i["profile"] })).unwrap_or_else(|e| json!({ "ok": false, "error": format!("{e:#}") })),
                Err(e) => json!({ "ok": false, "error": e }),
            };
            ts.push(json!({ "id": t["id"], "platform": t["platform"], "profile": t["profile"], "channel": r }));
        }
        routes[acc] = json!({ "label": a["label"], "handle": a["handle"], "targets": ts });
    }
    json!({ "config": cfg, "hasKey": has_key, "url": post::base(), "routes": routes, "items": items })
}

pub fn api_post(root: &Path, parts: &[&str], b: &Value) -> Result<Value> {
    match parts {
        ["config"] => save_config(root, b),
        ["preview", id] => publish_one(root, id, true),
        ["now", id] => {
            enqueue(root, id, true)?;
            publish_one(root, id, false)
        }
        ["retry", id] => {
            enqueue(root, id, true)?;
            Ok(json!({ "queued": id }))
        }
        _ => bail!("unknown publish action"),
    }
}

// ---------------------------------------------------------------- library folders

/// Library folder for an account: `output/festomanolo` (own avatar + cloned voice) or `output/general`.
fn shelf_of(account: &str) -> &str {
    match account {
        "owner" => "festomanolo",
        "faceless" => "general",
        a => a,
    }
}

fn link_or_copy(from: &Path, to: &Path) {
    let same = match (std::fs::metadata(from), std::fs::metadata(to)) {
        (Ok(a), Ok(b)) => a.len() == b.len() && b.modified().ok() >= a.modified().ok(),
        _ => false,
    };
    if same {
        return;
    }
    let _ = std::fs::remove_file(to);
    if std::fs::hard_link(from, to).is_err() {
        let _ = std::fs::copy(from, to);
    }
}

/// Files a finished video under `output/<festomanolo|general>/<id>/` (hard links: no extra disk space).
/// Safe to run any number of times; returns the folder, or None when there is no final render yet.
pub fn shelve(root: &Path, id: &str) -> Option<PathBuf> {
    let v = load(root, id).ok()?;
    if !v.file.exists() {
        return None;
    }
    let account = account_of(&v.project, v.film);
    if !safe_id(&account) {
        return None;
    }
    let dest = root.join("output").join(shelf_of(&account)).join(id);
    std::fs::create_dir_all(&dest).ok()?;
    // a video that changed account leaves the other shelf
    for a in ["owner", "faceless"].iter().filter(|a| **a != account) {
        let other = root.join("output").join(shelf_of(a)).join(id);
        if other.is_dir() {
            let _ = std::fs::remove_dir_all(&other);
        }
    }
    let out = v.dir.join("out");
    for name in [format!("{id}.mp4"), format!("{id}.srt"), format!("{id}-card.jpg"), format!("{id}-cover.jpg"), format!("{id}-thumb.jpg")] {
        let f = out.join(&name);
        if f.exists() {
            link_or_copy(&f, &dest.join(&name));
        }
    }
    for extra in ["credits.txt", "caption.txt"] {
        let f = v.dir.join(extra);
        if f.exists() {
            link_or_copy(&f, &dest.join(extra));
        }
    }
    Some(dest)
}

pub fn shelve_all(root: &Path) -> Vec<(String, String, PathBuf)> {
    let mut ids = Vec::new();
    for sub in ["projects", "films"] {
        if let Ok(rd) = std::fs::read_dir(root.join(sub)) {
            ids.extend(rd.flatten().map(|e| e.file_name().to_string_lossy().to_string()));
        }
    }
    ids.sort();
    ids.dedup();
    ids.into_iter()
        .filter_map(|id| {
            let d = shelve(root, &id)?;
            let shelf = d.parent().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            Some((id, shelf, d))
        })
        .collect()
}

// ---------------------------------------------------------------- status (for supervising agents)

/// One JSON health report of production + publishing, meant for a supervising agent (Antigravity, Claude, ...):
/// calendar counts, failed items with their errors, per-video publish state, and what AutoPost holds ahead.
pub fn status(root: &Path) -> Value {
    let cal: Value = std::fs::read_to_string(root.join("content/calendar.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null);
    let mut counts = serde_json::Map::new();
    let mut failed = Vec::new();
    for it in cal["items"].as_array().into_iter().flatten() {
        let st = it["status"].as_str().unwrap_or("?").to_string();
        *counts.entry(st.clone()).or_insert(json!(0)) = json!(counts.get(&st).and_then(|v| v.as_i64()).unwrap_or(0) + 1);
        if st == "failed" {
            failed.push(json!({ "id": it["id"], "date": it["date"], "topic": it["topic"], "tries": it["tries"], "error": it["error"] }));
        }
    }
    let mut publish = Vec::new();
    if let Ok(rd) = std::fs::read_dir(root.join("projects")) {
        for e in rd.flatten() {
            if let Some(s) = std::fs::read_to_string(e.path().join("publish.json")).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
                publish.push(json!({ "video": e.file_name().to_string_lossy(), "status": s["status"], "attempts": s["attempts"], "error": s["error"] }));
            }
        }
    }
    let t0 = now();
    let ahead = post::posts_between(&iso(t0), &iso(t0 + 86400.0 * 14.0)).map(|p| p.len() as i64).ok();
    let recent = post::posts_between(&iso(t0 - 86400.0 * 2.0), &iso(t0)).unwrap_or_default();
    let errors: Vec<Value> = recent.iter().filter(|p| p["status"].as_str().is_some_and(|s| s.eq_ignore_ascii_case("error"))).map(|p| json!({ "channel": p["integration"]["name"], "at": p["publishDate"] })).collect();
    json!({
        "time": iso(t0),
        "autopost": { "keyConfigured": post::has_key(), "reachable": ahead.is_some(), "scheduledAhead": ahead, "recentErrors": errors },
        "calendar": { "counts": counts, "failed": failed },
        "publish": publish,
        "howToFix": {
            "agent denied a command": "headless Antigravity auto-denies unlisted shell commands: see the --settings allow list in crates/vs/src/gui.rs",
            "retry a video's publish": "POST http://127.0.0.1:4317/api/publish/retry/<id>",
            "reset a failed calendar item": "set its status to planned and tries to 0 in content/calendar.json",
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg() -> Value {
        serde_json::from_str(DEFAULTS).unwrap()
    }

    #[test]
    fn iso_round_trips() {
        let e = parse_iso("2026-11-26T14:30:00Z").unwrap();
        assert_eq!(iso(e), "2026-11-26T14:30:00Z");
        assert_eq!(parse_iso("2026-11-26T14:30:00.000Z"), Some(e));
    }

    #[test]
    fn nov_26_2026_is_a_thursday() {
        let e = parse_iso("2026-11-26T09:00:00Z").unwrap();
        let (_, _, weekend) = local(e, 0.0);
        assert!(!weekend);
        assert!(local(parse_iso("2026-11-28T09:00:00Z").unwrap(), 0.0).2);
    }

    #[test]
    fn best_slot_lands_on_a_peak_in_local_time() {
        let c = cfg();
        // Thu 2026-11-26 08:00 UTC = 11:00 EAT: the next big Instagram peak is the 19:30 EAT evening one
        let from = parse_iso("2026-11-26T08:00:00Z").unwrap();
        let t = best_slot(&c, "instagram", from, &[], None);
        let (_, h, _) = local(t, 180.0);
        assert!((12.0..=13.5).contains(&h) || (18.5..=21.5).contains(&h), "got {h}");
    }

    #[test]
    fn best_slot_avoids_neighbours_and_full_days() {
        let c = cfg();
        let from = parse_iso("2026-11-26T02:00:00Z").unwrap(); // 05:00 EAT
        let first = best_slot(&c, "instagram", from, &[], None);
        let second = best_slot(&c, "instagram", from, &[first], None);
        assert!((second - first).abs() >= 150.0 * 60.0);
        let full = [first, first + 3.0 * 3600.0, first + 6.0 * 3600.0];
        let d = best_slot(&c, "instagram", from, &full, None);
        assert!(local(d, 180.0).0 != local(first, 180.0).0, "full day must be skipped");
    }

    #[test]
    fn never_schedules_before_the_lead_time() {
        let c = cfg();
        let from = parse_iso("2026-11-26T04:40:00Z").unwrap();
        assert!(best_slot(&c, "youtube", from, &[], None) >= from);
    }

    #[test]
    fn keep_slots_posts_at_the_planned_time() {
        let keep = json!({ "keepSlots": true });
        assert_eq!(planned_slot(&keep, 100.0, Some(900.0)), Some(900.0));
        assert_eq!(planned_slot(&keep, 1000.0, Some(900.0)), None);
        assert_eq!(planned_slot(&json!({}), 100.0, Some(900.0)), None);
        assert_eq!(planned_slot(&keep, 100.0, None), None);
    }

    #[test]
    fn calendar_slot_breaks_ties() {
        let c = cfg();
        let from = parse_iso("2026-11-27T20:00:00Z").unwrap();
        let pref = parse_iso("2026-11-28T04:30:00Z").unwrap(); // 07:30 EAT Saturday (a weak weekend hour)
        let t = best_slot(&c, "instagram", from, &[], Some(pref));
        assert!(t > from);
    }

    #[test]
    fn routing() {
        // owner: explainer with the avatar and the cloned voice
        assert_eq!(account_of(&json!({ "mode": "explainer", "voice": { "clone": "fast" } }), false), "owner");
        // faceless trend with Kokoro
        assert_eq!(account_of(&json!({ "mode": "trend", "avatar": { "style": "none" }, "voice": { "engine": "kokoro" } }), false), "faceless");
        // an explainer narrated by Kokoro is not the owner
        assert_eq!(account_of(&json!({ "mode": "explainer", "voice": { "engine": "kokoro" } }), false), "faceless");
        // trend without avatar, even with the clone
        assert_eq!(account_of(&json!({ "mode": "trend" }), false), "faceless");
        assert_eq!(account_of(&json!({}), true), "faceless");
        assert_eq!(account_of(&json!({ "mode": "trend", "publish": { "account": "owner" } }), false), "owner");
        // a channel's own account is never mapped to another one, not even when it is missing from the config
        assert_eq!(account_of(&json!({ "mode": "trend", "publish": { "account": "street" } }), false), "street");
    }

    #[test]
    fn channel_resolution_is_exact() {
        let list: Vec<Value> = vec![
            json!({ "id": "a", "identifier": "instagram", "profile": "festomanolo", "name": "festomanolo" }),
            json!({ "id": "b", "identifier": "instagram-standalone", "profile": "_festomanolo", "name": "Festo" }),
            json!({ "id": "c", "identifier": "instagram", "profile": "florah_vista", "name": "Florah" }),
            json!({ "id": "d", "identifier": "youtube", "profile": "", "name": "My channel" }),
            json!({ "id": "e", "identifier": "instagram", "profile": "other", "name": "x", "disabled": true }),
        ];
        let c = cfg();
        let owner = &c["accounts"]["owner"]["targets"][0];
        assert_eq!(resolve(owner, &list).unwrap()["id"], "b"); // the underscore matters
        assert_eq!(resolve(&c["accounts"]["faceless"]["targets"][0], &list).unwrap()["id"], "c");
        assert_eq!(resolve(&c["accounts"]["faceless"]["targets"][1], &list).unwrap()["id"], "d");
        let missing = json!({ "platform": "instagram", "profile": "nobody" });
        assert!(resolve(&missing, &list).unwrap_err().to_string().contains("not connected"));
        let two_yt = vec![json!({ "id": "1", "identifier": "youtube" }), json!({ "id": "2", "identifier": "youtube" })];
        assert!(resolve(&json!({ "platform": "youtube" }), &two_yt).unwrap_err().to_string().contains("several"));
    }
}
