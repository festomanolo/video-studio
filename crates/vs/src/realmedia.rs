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
    let cache = cache_root.join("commons");
    std::fs::create_dir_all(&cache).ok()?;
    let ag = agent();
    let body = match commons_search(&ag, &cache, q) {
        Ok(b) => b,
        Err(e) => {
            log(format!("commons search {q:?} failed: {e}"));
            return None;
        }
    };
    let mut pages: Vec<&Value> = body["query"]["pages"].as_object()?.values().collect();
    pages.sort_by_key(|p| p["index"].as_i64().unwrap_or(999));
    for p in pages {
        let title = p["title"].as_str().unwrap_or("");
        let ii = &p["imageinfo"][0];
        let meta = &ii["extmetadata"];
        let license = meta["LicenseShortName"]["value"].as_str().unwrap_or("");
        let mime = ii["mime"].as_str().unwrap_or("");
        let (w, h) = (ii["width"].as_u64().unwrap_or(0), ii["height"].as_u64().unwrap_or(0));
        let id = format!("commons:{title}");
        let low = title.to_lowercase();
        if used.contains(&id) || !allowed(license) || !matches!(mime, "image/jpeg" | "image/png" | "image/webp") || w.max(h) < 900 || UNSAFE.iter().any(|u| low.contains(u)) {
            continue;
        }
        let Some(url) = ii["thumburl"].as_str().or(ii["url"].as_str()) else { continue };
        let ext = url.rsplit('.').next().map(|e| e.to_lowercase()).filter(|e| matches!(e.as_str(), "jpg" | "jpeg" | "png" | "webp")).unwrap_or_else(|| "jpg".into());
        let cached = cache.join(format!("{}.{ext}", &util::sha(&[title.as_bytes()])[..24]));
        if !cached.exists() {
            log(format!("downloading {title} ({license})"));
            match fetch(&ag, url, None, 60 << 20) {
                Ok(b) if b.len() > 4096 => {
                    if std::fs::write(&cached, &b).is_err() {
                        continue;
                    }
                }
                Ok(_) => continue,
                Err(e) => {
                    log(format!("skipping {title}: {e}"));
                    continue;
                }
            }
        }
        if std::fs::create_dir_all(dest_dir).is_err() {
            return None;
        }
        let dest = dest_dir.join(format!("{stem}.{ext}"));
        std::fs::copy(&cached, &dest).ok()?;
        let artist = strip_html(meta["Artist"]["value"].as_str().unwrap_or(""));
        let credit = Credit {
            kind: "image".into(),
            title: title.trim_start_matches("File:").rsplit_once('.').map(|(a, _)| a).unwrap_or(title).to_string(),
            creator: Some(artist).filter(|a| !a.is_empty()),
            license: license.to_string(),
            license_url: meta["LicenseUrl"]["value"].as_str().map(String::from),
            source_url: ii["descriptionurl"].as_str().map(String::from),
            file: dest.file_name().unwrap().to_string_lossy().into(),
        };
        return Some((dest, credit, id, cached));
    }
    None
}

fn commons_search(ag: &ureq::Agent, cache: &Path, q: &str) -> Result<Value> {
