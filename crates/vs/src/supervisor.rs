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
