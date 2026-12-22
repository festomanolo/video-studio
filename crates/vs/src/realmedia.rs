//! Real pictures and footage of the thing a scene talks about.
//!
//! - Photos: Wikimedia Commons (real objects, historical machines, places). Only Public Domain, CC0 and
//!   CC BY, the same rule as openverse.rs: no share-alike, non-commercial or no-derivatives files.
//! - Video: Pexels (stock footage under the Pexels License: free for commercial use and editing, no
//!   attribution required; we credit anyway). Needs `PEXELS_API_KEY` in the environment or `<repo>/.env`.
//!
//! Searches and files are cached in `.cache/commons` and `.cache/pexels`. Footage picked for a scene is
//! remembered in `.cache/footage.json`, so a re-render keeps it and other videos choose different clips.

use crate::project::Credit;
use crate::util::{self, log};
use anyhow::{bail, Context, Result};
use serde_json::Value;
use std::collections::HashSet;
use std::io::Read;
use std::path::{Path, PathBuf};

const UA: &str = "video-studio/0.1 (local video renderer)";
const UNSAFE: [&str; 16] = ["nude", "naked", "topless", "lingerie", "erotic", "injur", "wound", "fracture", "surgery", "disease", "corpse", "dead", "blood", "weapon", "gun", "anatom"];

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().user_agent(UA).timeout(std::time::Duration::from_secs(90)).build()
}

fn fetch(agent: &ureq::Agent, url: &str, auth: Option<&str>, cap: u64) -> Result<Vec<u8>> {
    let mut req = agent.get(url);
    if let Some(a) = auth {
        req = req.set("Authorization", a);
    }
    let mut buf = Vec::new();
    req.call().map_err(|e| anyhow::anyhow!("GET {url}: {e}"))?.into_reader().take(cap).read_to_end(&mut buf)?;
    Ok(buf)
}

fn strip_html(s: &str) -> String {
    let mut out = String::new();
    let mut tag = false;
    for c in s.chars() {
        match c {
            '<' => tag = true,
            '>' => tag = false,
            _ if !tag => out.push(c),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Licences we may use in a commercial, edited video.
fn allowed(license: &str) -> bool {
    let l = license.to_lowercase();
    if l.contains("sa") && l.contains("by") || l.contains("nc") || l.contains("nd") || l.contains("gfdl") {
        return false;
    }
    l.contains("public domain") || l.starts_with("pd") || l.contains("cc0") || l.starts_with("cc by") || l.starts_with("cc-by")
}

// ---------------------------------------------------------------- Wikimedia Commons photos

/// The best unused Commons photo for `q`: (copy in dest_dir, credit, file id, cached original).
pub fn commons_photo(cache_root: &Path, q: &str, dest_dir: &Path, stem: &str, used: &HashSet<String>) -> Option<(PathBuf, Credit, String, PathBuf)> {
