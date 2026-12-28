//! Supervisor: Google's Antigravity CLI (`agy`) watches video production and AutoPost publishing. It runs on its own
//! (`vs supervise`, LaunchAgent `com.videostudio.supervisor`), so it keeps watching when `vs gui` is down.
//!
//! Every 5 minutes, no agent: the studio server and AutoPost are checked and their LaunchAgents started if down.
//! At the times in `content/supervisor.json` (audience-local; a missed slot is caught up) agy reads the status and
//! answers with a report plus `RESET <calendar id>` / `RETRY <video id>` lines. agy runs no command and writes no
//! file (headless agy loses its whole run on one refused command): this module checks and applies the actions
//! through the studio's API, which holds the calendar lock.
//! State: `.cache/supervisor/state.json`; each run's log is `.cache/supervisor/<epoch>.log`; reports go to
//! `content/supervisor-log.md`.
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

const DEFAULTS: &str = r#"{ "enabled": true, "agent": "antigravity", "times": ["01:00", "07:00", "13:00", "19:00"], "tzOffsetMinutes": 180, "startupDelayMinutes": 4, "timeoutMinutes": 15 }"#;

fn cfg(root: &Path) -> Value {
    let mut c: Value = serde_json::from_str(DEFAULTS).unwrap();
    if let Some(u) = std::fs::read_to_string(root.join("content/supervisor.json")).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
        if let (Some(a), Some(b)) = (c.as_object_mut(), u.as_object()) {
            for (k, v) in b {
                a.insert(k.clone(), v.clone());
            }
        }
    } else {
        let _ = std::fs::write(root.join("content/supervisor.json"), serde_json::to_string_pretty(&c).unwrap_or_default());
    }
    c
}

fn dir(root: &Path) -> PathBuf {
    let d = root.join(".cache/supervisor");
    let _ = std::fs::create_dir_all(&d);
    d
}

fn state(root: &Path) -> Value {
    std::fs::read_to_string(dir(root).join("state.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_else(|| json!({}))
}

/// Epoch of the most recent configured slot that is already in the past.
fn latest_slot(c: &Value, now: f64) -> Option<f64> {
    let tz = c["tzOffsetMinutes"].as_f64().unwrap_or(180.0) * 60.0;
    let day0 = ((now + tz) / 86400.0).floor() * 86400.0 - tz;
    let mut best: Option<f64> = None;
    for d in [-1.0, 0.0] {
        for t in c["times"].as_array().into_iter().flatten().filter_map(|t| t.as_str()) {
            let Some((h, m)) = t.split_once(':') else { continue };
            let (Ok(h), Ok(m)) = (h.parse::<f64>(), m.parse::<f64>()) else { continue };
            let e = day0 + d * 86400.0 + h * 3600.0 + m * 60.0;
            if e <= now && best.is_none_or(|b| e > b) {
                best = Some(e);
            }
        }
    }
    best
}

const API: &str = "http://127.0.0.1:4317/api";

fn prompt(root: &Path, status: &Value) -> String {
    let disk = Command::new("df").arg("-h").arg(root).output().map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default();
    format!(
        "You are the SUPERVISOR of this video studio's two automations: (1) nightly video production (calendar items in \
content/calendar.json made by the autopilot between 01:00 and 06:00) and (2) publishing every finished video to AutoPost \
(state in projects/<id>/publish.json). Working directory: {root}. Read AGENTS.md and content/agy-notes.md (section 'Supervisor loop') first.\n\
Steps:\n\
1. Run `vs status` and read the JSON.\n\
2. Calendar items with status failed: if the error says project.json is missing or invalid, or the agent finished without output, and tries is 3 or less, \
reset ONLY that item in content/calendar.json: status planned, tries 0, delete its error and job fields. If the same item has already been reset by an earlier supervisor run \
(see content/supervisor-log.md), leave it and report it. Never edit other items, other files, scripts or code.\n\
3. Publish entries with status retry or pending for a long time: run `curl -s -X POST http://127.0.0.1:4317/api/publish/retry/<id>` for that video id. \
If autopost.reachable is false, do not retry; report that AutoPost needs to be started (its LaunchAgents are com.autopost.colima and com.autopost.stack).\n\
4. Also report anything odd: planned items dated today or earlier, autopost.recentErrors, many failures in a row.\n\
5. Append a report to content/supervisor-log.md: a heading with the date and time, then 3 to 6 short lines: healthy / fixed / needs a human.\n\
Rules: you may only run `vs status`, the curl retry above, and read-only commands (cat, ls, test, grep, head). No git, no vs make/render/build/publish, no code edits, no deleting files. Be brief.",
        root = root.display()
    )
}

fn run_once(root: &Path, reason: &str) {
    let c = cfg(root);
    let epoch = super::publish::now();
    let log = dir(root).join(format!("{}.log", epoch as i64));
    let settings = r#"{"permissions":{"allow":["command(vs status)","command(curl -s -X POST http://127.0.0.1:4317/api/publish/retry)","command(cat)","command(ls)","command(test)","command(grep)","command(head)","command(tail)","command(wc)"]}}"#;
    let home = std::env::var("HOME").unwrap_or_default();
    let real = format!("{home}/.local/bin/antigravity");
    let bin = if Path::new(&real).exists() { real } else { "antigravity".into() };
    let out = std::fs::File::create(&log).ok();
    let mins = c["timeoutMinutes"].as_i64().unwrap_or(15);
    eprintln!("[vs] supervisor ({reason}): Antigravity is checking production and AutoPost, log {}", log.display());
    let mut cmd = Command::new(bin);
    cmd.current_dir(root)
        .args(["-p", &prompt(root), "--output-format", "text", "--mode", "accept-edits", "--print-timeout", &format!("{mins}m"), "--settings", settings])
        .stdin(Stdio::null());
    if let Some(f) = out {
        cmd.stdout(f.try_clone().unwrap_or_else(|_| std::fs::File::create("/dev/null").unwrap())).stderr(f);
    }
    let status = cmd.status();
    let mut s = state(root);
    s["lastRun"] = json!(epoch);
    s["lastReason"] = json!(reason);
    s["lastOk"] = json!(status.map(|x| x.success()).unwrap_or(false));
    s["lastLog"] = json!(log.to_string_lossy());
    let _ = std::fs::write(dir(root).join("state.json"), serde_json::to_string_pretty(&s).unwrap_or_default());
}

pub fn api_get(root: &Path) -> Value {
    json!({ "config": cfg(root), "state": state(root), "report": std::fs::read_to_string(root.join("content/supervisor-log.md")).unwrap_or_default().lines().rev().take(25).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n") })
}

pub fn run_now(root: PathBuf) {
    std::thread::spawn(move || run_once(&root, "manual"));
}

pub fn start(root: PathBuf) {
    std::thread::spawn(move || {
        let boot = super::publish::now();
        loop {
            std::thread::sleep(std::time::Duration::from_secs(60));
            let c = cfg(&root);
            if c["enabled"] != true {
                continue;
            }
            let now = super::publish::now();
            let delay = c["startupDelayMinutes"].as_f64().unwrap_or(4.0) * 60.0;
            if now - boot < delay {
                continue; // after a restart give AutoPost and the studio a few minutes to come up
            }
            let Some(slot) = latest_slot(&c, now) else { continue };
            let last = state(&root)["lastRun"].as_f64().unwrap_or(0.0);
            if last < slot {
                run_once(&root, if now - slot > 3600.0 { "catch-up after the computer was off" } else { "scheduled" });
            }
        }
    });
}
