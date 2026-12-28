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
        "You are the SUPERVISOR of this video studio: (1) video production (items in content/calendar.json, made by the \
autopilot) and (2) publishing finished videos to AutoPost. Working directory: {root}.\n\
Do not run any terminal command and do not write any file: one refused command loses your run. You may read files with \
your file tools (content/supervisor-log.md has earlier reports). Your final answer is your whole output.\n\n\
STATUS NOW:\n{status}\n\nDISK:\n{disk}\n\
Answer with 3 to 6 short report lines, each starting with \"- **healthy**:\", \"- **fixed**:\" or \"- **needs a human**:\". Report \
AutoPost errors, many failures in a row, planned items dated before today, and under 8 GB of free disk.\n\
Then, only if needed, action lines, one per line, nothing else on the line:\n\
RESET <calendar item id>   (a failed item worth another try; not one that was RESET in an earlier report)\n\
RETRY <video id>           (a publish entry stuck on retry or failed, only if autopost.reachable is true)\n",
        root = root.display(),
        status = serde_json::to_string_pretty(status).unwrap_or_default(),
    )
}

/// `RESET c0001` / `RETRY video-id` lines of the answer; anything else, or an unsafe id, is ignored.
fn actions(answer: &str) -> Vec<(&str, &str)> {
    answer
        .lines()
        .filter_map(|l| l.trim().split_once(' '))
        .filter(|(verb, id)| matches!(*verb, "RESET" | "RETRY") && !id.is_empty() && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'))
        .take(20)
        .collect()
}

fn post(path: &str, body: &str) -> bool {
    Command::new("curl")
        .args(["-sf", "-m", "30", "-X", "POST", "-H", "content-type: application/json", "-d", body])
        .arg(format!("{API}/{path}"))
        .stdout(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

fn studio_up() -> bool {
    Command::new("curl").args(["-sf", "-m", "20"]).arg(format!("{API}/health")).stdout(Stdio::null()).status().is_ok_and(|s| s.success())
}

fn kickstart(label: &str, kill: bool) {
    let uid = Command::new("id").arg("-u").output().map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).unwrap_or_default();
    let mut c = Command::new("launchctl");
    c.arg("kickstart");
    if kill {
        c.arg("-k");
    }
    eprintln!("[vs] supervisor: starting {label}");
    let _ = c.arg(format!("gui/{uid}/{label}")).status();
}

fn run_once(root: &Path, reason: &str) {
    let c = cfg(root);
    let epoch = super::publish::now();
    let mut s = state(root);
    let mins = c["timeoutMinutes"].as_i64().unwrap_or(15);
    if s["runningSince"].as_f64().is_some_and(|t| epoch - t < mins as f64 * 60.0) {
        return; // a manual run and the scheduled one must not overlap
    }
    s["runningSince"] = json!(epoch);
    save(root, &s);
    let log = dir(root).join(format!("{}.log", epoch as i64));
    let home = std::env::var("HOME").unwrap_or_default();
    let bin = ["antigravity", "agy"].iter().map(|n| format!("{home}/.local/bin/{n}")).find(|p| Path::new(p).exists()).unwrap_or_else(|| "agy".into());
    eprintln!("[vs] supervisor ({reason}): Antigravity is checking production and AutoPost, log {}", log.display());
    let out = Command::new(bin)
        .current_dir(root)
        .args(["-p", &prompt(root, &super::publish::status(root)), "--output-format", "text", "--print-timeout", &format!("{mins}m")])
        .stdin(Stdio::null())
        .output();
    let (answer, errors) = match &out {
        Ok(o) => (String::from_utf8_lossy(&o.stdout).to_string(), String::from_utf8_lossy(&o.stderr).to_string()),
        Err(e) => (String::new(), format!("could not start agy: {e}")),
    };
    let _ = std::fs::write(&log, format!("{answer}\n{errors}"));
    let report: Vec<&str> = answer.lines().map(str::trim).filter(|l| l.starts_with("- **")).collect();
    let ok = !report.is_empty();

    let past = std::fs::read_to_string(root.join("content/supervisor-log.md")).unwrap_or_default();
    let mut done = Vec::new();
    for (verb, id) in actions(&answer) {
        let line = format!("{verb} {id}");
        let worked = match verb {
            "RESET" => {
                let cal: Value = std::fs::read_to_string(root.join("content/calendar.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null);
                let failed = cal["items"].as_array().is_some_and(|a| a.iter().any(|i| i["id"] == id && i["status"] == "failed"));
                failed && !past.lines().any(|l| l == format!("  - {line}: done")) && post(&format!("calendar/items/{id}/update"), r#"{"status":"planned"}"#)
            }
            _ => post(&format!("publish/retry/{id}"), "{}"),
        };
        done.push(format!("  - {line}: {}", if worked { "done" } else { "not applied" }));
    }

    let date = Command::new("date").arg("+%Y-%m-%d %H:%M").output().map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).unwrap_or_default();
    let body = if ok { report.join("\n") } else { format!("- **needs a human**: the supervisor got no report from agy, see {}", log.display()) };
    let entry = format!("\n## {date}\n{body}\n{}", done.iter().map(|d| format!("{d}\n")).collect::<String>());
    let _ = std::fs::write(root.join("content/supervisor-log.md"), format!("{past}{entry}"));

    let mut s = state(root);
    s["runningSince"] = Value::Null;
    s["lastRun"] = json!(epoch);
    s["lastReason"] = json!(reason);
    s["lastOk"] = json!(ok);
    s["lastLog"] = json!(log.to_string_lossy());
    save(root, &s);
}

fn save(root: &Path, s: &Value) {
    let _ = std::fs::write(dir(root).join("state.json"), serde_json::to_string_pretty(s).unwrap_or_default());
}

pub fn api_get(root: &Path) -> Value {
    json!({ "config": cfg(root), "state": state(root), "report": std::fs::read_to_string(root.join("content/supervisor-log.md")).unwrap_or_default().lines().rev().take(25).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n") })
}

pub fn run_now(root: PathBuf) {
    std::thread::spawn(move || run_once(&root, "manual"));
}

/// `vs supervise`: the standalone loop. `once` checks now and returns.
pub fn serve(root: PathBuf, once: bool) {
    if once {
        return run_once(&root, "manual");
    }
    let mut down = 0;
    loop {
        // the first pass waits too, so the studio and AutoPost can come up after a boot
        std::thread::sleep(std::time::Duration::from_secs(300));
        let c = cfg(&root);
        if c["enabled"] != true {
            continue;
        }
        down = if studio_up() { 0 } else { down + 1 };
        // start it if it is not running; kill it only when it has not answered for 15 minutes
        if down > 0 {
            kickstart("com.videostudio.gui", down >= 3);
            if down >= 3 {
                down = 0;
            }
        }
        if super::publish::status(&root)["autopost"]["reachable"] == false {
            kickstart("com.autopost.colima", false);
            kickstart("com.autopost.stack", false);
        }
        let now = super::publish::now();
        let Some(slot) = latest_slot(&c, now) else { continue };
        if state(&root)["lastRun"].as_f64().unwrap_or(0.0) < slot {
            run_once(&root, if now - slot > 3600.0 { "catch-up after the computer was off" } else { "scheduled" });
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_known_actions_with_safe_ids_are_taken() {
        let a = "- **fixed**: x\nRESET c0070\nRETRY mix-1\nDELETE c0001\nRETRY ../x\nRESET c0001 and more";
        assert_eq!(super::actions(a), vec![("RESET", "c0070"), ("RETRY", "mix-1")]);
    }
}
