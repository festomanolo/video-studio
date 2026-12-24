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

/// GET with patience: Wikimedia and Pexels answer 429/503 when asked too fast, so wait and retry.
fn fetch(agent: &ureq::Agent, url: &str, auth: Option<&str>, cap: u64) -> Result<Vec<u8>> {
    let mut wait = 4;
    let mut waited = false;
    for attempt in 0..5 {
        let mut req = agent.get(url);
        if let Some(a) = auth {
            req = req.set("Authorization", a);
        }
        match req.call() {
            Ok(r) => {
                let mut buf = Vec::new();
                r.into_reader().take(cap).read_to_end(&mut buf)?;
                return Ok(buf);
            }
            Err(ureq::Error::Status(code, r)) if (code == 429 || code == 503) && attempt < 4 => {
                let after = r.header("Retry-After").and_then(|v| v.parse::<u64>().ok()).unwrap_or(wait);
                // Wikimedia asks for up to 10 minutes when a file is throttled: wait that out once per file.
                if after > 60 && std::mem::replace(&mut waited, true) {
                    bail!("GET {url}: still rate limited");
                }
                let after = after.min(620);
                std::thread::sleep(std::time::Duration::from_secs(after));
                wait *= 2;
            }
            Err(e) => bail!("GET {url}: {e}"),
        }
    }
    bail!("GET {url}: still rate limited")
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
    l.contains("public domain") || l.starts_with("ogl") || l.starts_with("pd") || l.contains("cc0") || l.starts_with("cc by") || l.starts_with("cc-by")
}

// ---------------------------------------------------------------- Wikimedia Commons photos

/// The best unused Commons photo for `q` (or that very file when `q` is "File:<name>"): (copy in dest_dir, credit, file id, cached original).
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
    let exact = q.starts_with("File:");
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
        if used.contains(&id) || !allowed(license) || !matches!(mime, "image/jpeg" | "image/png" | "image/webp") || w.max(h) < if exact { 600 } else { 900 } || (!exact && UNSAFE.iter().any(|u| low.contains(u))) {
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

/// `vs search commons "<q>"`: the files a `photo` may name, one per line: title, size, licence, date, description.
pub fn commons_list(cache_root: &Path, q: &str) -> Result<Vec<String>> {
    let cache = cache_root.join("commons");
    std::fs::create_dir_all(&cache)?;
    let body = commons_search(&agent(), &cache, q)?;
    let mut pages: Vec<&Value> = body["query"]["pages"].as_object().map(|m| m.values().collect()).unwrap_or_default();
    pages.sort_by_key(|p| p["index"].as_i64().unwrap_or(999));
    Ok(pages
        .into_iter()
        .filter_map(|p| {
            let ii = &p["imageinfo"][0];
            let meta = |k: &str| strip_html(ii["extmetadata"][k]["value"].as_str().unwrap_or("")).chars().take(160).collect::<String>();
            let (w, h) = (ii["width"].as_u64()?, ii["height"].as_u64()?);
            (allowed(&meta("LicenseShortName")) && w.max(h) >= 600).then(|| format!("{} | {w}x{h} | {} | {} | {}", p["title"].as_str().unwrap_or(""), meta("LicenseShortName"), meta("DateTimeOriginal"), meta("ImageDescription")))
        })
        .collect())
}

fn commons_search(ag: &ureq::Agent, cache: &Path, q: &str) -> Result<Value> {
    let cached = cache.join(format!("search-{}.json", &util::sha(&[q.as_bytes()])[..24]));
    if let Ok(b) = std::fs::read(&cached) {
        if let Ok(v) = serde_json::from_slice::<Value>(&b) {
            return Ok(v);
        }
    }
    let pick = if q.starts_with("File:") {
        format!("titles={}", crate::openverse::urlencode(q))
    } else {
        format!("generator=search&gsrnamespace=6&gsrlimit=25&gsrsearch={}", crate::openverse::urlencode(&format!("{q} filetype:bitmap")))
    };
    let url = format!("https://commons.wikimedia.org/w/api.php?action=query&format=json&{pick}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiextmetadatafilter=LicenseShortName|LicenseUrl|Artist|ImageDescription|DateTimeOriginal&iiurlwidth=1280");
    // Commons search sometimes answers "too busy": wait and retry a few times.
    for attempt in 0..5 {
        let v: Value = serde_json::from_slice(&fetch(ag, &url, None, 20 << 20)?)?;
        if v["error"]["code"].as_str() == Some("cirrussearch-too-busy-error") {
            std::thread::sleep(std::time::Duration::from_secs(5 + attempt * 6));
            continue;
        }
        if let Some(e) = v["error"]["info"].as_str() {
            bail!("{e}");
        }
        std::fs::write(&cached, serde_json::to_vec(&v)?)?;
        return Ok(v);
    }
    bail!("Commons search stayed busy")
}

// ---------------------------------------------------------------- Pexels footage

pub fn pexels_key() -> Option<String> {
    crate::post::setting("PEXELS_API_KEY")
}

pub struct Footage {
    pub file: PathBuf,
    pub credit: Credit,
    pub id: String,
    pub secs: f64,
}

/// One clip for `q`, at least `min_secs` long when possible. aspect = tall | wide | square.
pub fn pexels_video(cache_root: &Path, q: &str, aspect: &str, min_secs: f64, used: &HashSet<String>) -> Result<Footage> {
    let key = pexels_key().context("PEXELS_API_KEY is not set")?;
    let cache = cache_root.join("pexels");
    std::fs::create_dir_all(&cache)?;
    let ag = agent();
    let orientation = match aspect {
        "wide" => "landscape",
        "square" => "square",
        _ => "portrait",
    };
    let search = |orient: &str| -> Result<Value> {
        let cached = cache.join(format!("search-{}.json", &util::sha(&[q.as_bytes(), orient.as_bytes()])[..24]));
        if let Ok(v) = std::fs::read(&cached).map_err(anyhow::Error::from).and_then(|b| Ok(serde_json::from_slice::<Value>(&b)?)) {
            return Ok(v);
        }
        let mut url = format!("https://api.pexels.com/videos/search?query={}&per_page=20", crate::openverse::urlencode(q));
        if !orient.is_empty() {
            url.push_str(&format!("&orientation={orient}"));
        }
        let v: Value = serde_json::from_slice(&fetch(&ag, &url, Some(&key), 20 << 20)?)?;
        std::fs::write(&cached, serde_json::to_vec(&v)?)?;
        Ok(v)
    };
    let mut videos: Vec<Value> = search(orientation)?["videos"].as_array().cloned().unwrap_or_default();
    if videos.len() < 3 {
        // any orientation: the scene crops to fill the frame
        videos.extend(search("")?["videos"].as_array().cloned().unwrap_or_default());
    }
    videos.retain(|v| !used.contains(&format!("pexels:{}", v["id"])));
    // relevance first, but skip clips too short to cover the line when a longer one is close by
    let top: Vec<&Value> = videos.iter().take(6).collect();
    let pick = top.iter().find(|v| v["duration"].as_f64().unwrap_or(0.0) >= min_secs).or(top.first()).copied().context(format!("no Pexels footage for {q:?}"))?;
    let target = 1920.0;
    let file = pick["video_files"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|f| f["file_type"].as_str() == Some("video/mp4") && f["link"].is_string())
        .min_by_key(|f| {
            let long = f["width"].as_f64().unwrap_or(0.0).max(f["height"].as_f64().unwrap_or(0.0));
            // nearest to full HD, never above 4K, prefer sizes over the target
            let over = if long > 2200.0 { 10_000.0 } else { 0.0 };
            ((target - long).abs() + over + if long < target { 500.0 } else { 0.0 }) as i64
        })
        .context("no mp4 file in the Pexels result")?;
    let id = pick["id"].as_u64().unwrap_or(0);
    let cached = cache.join(format!("{id}-{}.mp4", file["id"].as_u64().unwrap_or(0)));
    if !cached.exists() {
        log(format!("downloading Pexels video {id} for {q:?}"));
        let b = fetch(&ag, file["link"].as_str().unwrap(), None, 400 << 20)?;
        if b.len() < 50_000 {
            bail!("Pexels download too small");
        }
        std::fs::write(&cached, &b)?;
    }
    let page = pick["url"].as_str().unwrap_or("").to_string();
    let title = page.trim_end_matches('/').rsplit('/').next().unwrap_or("").rsplit_once('-').map(|(a, _)| a.replace('-', " ")).filter(|t| !t.is_empty()).unwrap_or_else(|| format!("Pexels video {id}"));
    Ok(Footage {
        credit: Credit {
            kind: "video".into(),
            title,
            creator: pick["user"]["name"].as_str().map(String::from),
            license: "Pexels License".into(),
            license_url: Some("https://www.pexels.com/license/".into()),
            source_url: Some(page),
            file: cached.file_name().unwrap().to_string_lossy().into(),
        },
        file: cached,
        id: format!("pexels:{id}"),
        secs: pick["duration"].as_f64().unwrap_or(0.0),
    })
}

#[cfg(test)]
mod tests {
    use super::allowed;
    #[test]
    fn licences() {
        for ok in ["Public domain", "PD-USGov", "CC0", "CC BY 4.0", "CC BY 2.0"] {
            assert!(allowed(ok), "{ok}");
        }
        for no in ["CC BY-SA 4.0", "CC BY-SA 3.0", "CC BY-NC 2.0", "CC BY-ND 4.0", "GFDL"] {
            assert!(!allowed(no), "{no}");
        }
    }
}
