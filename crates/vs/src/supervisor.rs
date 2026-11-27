//! Supervisor: Google's Antigravity CLI (`agy`) watches the two automations (nightly video production and AutoPost
//! publishing), fixes what it is allowed to fix, and writes a report. Not Claude: this runs inside `vs gui`.
//!
//! Runs at the times in `content/supervisor.json` (default 07:00 and 19:00, audience-local) and, because it checks
//! "was the latest slot missed?", also shortly after the Mac starts up again when a slot passed while it was off.
//! It may read `vs status`, edit `content/calendar.json`, and POST /api/publish/retry; never git, renders or code.
//! State: `.cache/supervisor/state.json`; each run's log is `.cache/supervisor/<epoch>.log`; the report goes to
//! `content/supervisor-log.md`.
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

const DEFAULTS: &str = r#"{ "enabled": true, "agent": "antigravity", "times": ["07:00", "19:00"], "tzOffsetMinutes": 180, "startupDelayMinutes": 4, "timeoutMinutes": 15 }"#;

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
