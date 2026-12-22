//! A real photograph behind every scene (`visual.bg`), so videos stop sharing one flat backdrop.
//! Scenes may name it (`"bgQuery": "old barcode scanner"`); otherwise words from the line are used.
//! Only CC0 / PDM / CC BY photos (openverse.rs), credited like every other download. Choices are kept
//! in `.cache/scenery.json`, so a re-render and the language versions show the same pictures and
//! other videos pick different ones.

use crate::openverse::Client;
use crate::project::{Credit, Project, TimedScene as Scene};
use crate::util::{self, log};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::Path;

/// Scenes that already fill the frame with their own pictures.
const OWN_PICTURES: [&str; 10] = ["footage", "toon", "mockup", "walkthrough", "duo", "wall", "scene3d", "quiz", "wyr", "story"];
const DARK: [&str; 11] = ["midnight", "neon", "sunset", "ocean", "forest", "ember", "aurora", "royal", "night", "charcoal", "blueprint"];
const SAFE: [&str; 8] = ["circuit board", "city night", "smartphone", "laptop desk", "night sky", "library books", "headphones", "city skyline"];

pub fn enabled(p: &Project) -> bool {
    p.photos.unwrap_or(true) && p.product.is_none() && p.background_query.is_none()
}

/// A dark theme that changes from video to video.
pub fn theme_for(key: &str) -> String {
    DARK[seed(key) % DARK.len()].into()
}

fn seed(s: &str) -> usize {
    usize::from_str_radix(&util::sha(&[s.as_bytes()])[..6], 16).unwrap_or(0)
}

/// Search terms for a scene, best first: the deliberate `bgQuery` and its words, then safe subjects.
/// Never words guessed from the narration ("uniting" once found a medical photograph of a body).
fn queries(visual: &Value, slot: &str) -> Vec<String> {
    let mut out = Vec::new();
    if let Some(q) = visual["bgQuery"].as_str() {
        out.push(q.to_string());
        let words: Vec<&str> = q.split_whitespace().collect();
        if words.len() > 1 {
            out.extend([words[words.len() - 1], words[0]].map(String::from));
        }
    }
    let n = seed(slot);
    out.extend((0..3).map(|k| SAFE[(n + k) % SAFE.len()].to_string()));
    out
}

pub fn resolve(scenes: &mut [Scene], key: &str, ov: &Client, aspect: &str, root: &Path, public_dir: &Path, public_rel: &str, credits: &mut Vec<Credit>) {
    let ledger_path = root.join(".cache/scenery.json");
    let mut ledger: Value = std::fs::read(&ledger_path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_else(|| json!({}));
    let mut used: HashSet<String> = ledger.as_object().into_iter().flat_map(|m| m.values()).filter_map(|v| v["id"].as_str().map(String::from)).collect();
    for (i, s) in scenes.iter_mut().enumerate() {
        let kind = s.visual["type"].as_str().unwrap_or("").to_string();
        if OWN_PICTURES.contains(&kind.as_str()) || s.visual.get("hostClip").is_some() || s.visual.get("bg").is_some() || s.visual.get("image").is_some() || s.visual.get("video").is_some() {
            continue;
        }
        let slot = format!("{key}:{i}");
        let stem = format!("bg-{i}");
        let kept = ledger[&slot]["file"].as_str().map(std::path::PathBuf::from).filter(|f| f.exists());
        let picked = match kept {
            Some(file) => {
                let dest = public_dir.join(format!("{stem}.{}", file.extension().and_then(|e| e.to_str()).unwrap_or("jpg")));
                let credit = serde_json::from_value::<Credit>(ledger[&slot]["credit"].clone()).ok();
                std::fs::copy(&file, &dest).ok().and(credit).map(|c| (dest, c))
            }
            // The scene's own subject, as a real photo from Wikimedia Commons, before any stock search.
            None => s.visual["bgQuery"].as_str().and_then(|q| {
                let (dest, credit, id, cached) = crate::realmedia::commons_photo(root.join(".cache").as_path(), q, public_dir, &stem, &used)?;
                used.insert(id.clone());
                ledger[&slot] = json!({ "id": id, "file": cached, "credit": credit, "query": q });
                Some((dest, credit))
            }).or_else(|| queries(&s.visual, &slot).iter().find_map(|q| {
                let (dest, credit, id, cached) = ov.photo(q, aspect, public_dir, &stem, &used, seed(&slot))?;
                used.insert(id.clone());
                ledger[&slot] = json!({ "id": id, "file": cached, "credit": credit, "query": q });
                Some((dest, credit))
            })),
        };
        match (picked, s.visual.as_object_mut()) {
            (Some((dest, credit)), Some(map)) => {
                let name = dest.file_name().unwrap().to_string_lossy().to_string();
                map.insert("bg".into(), json!(format!("{public_rel}/{name}")));
                credits.push(credit);
            }
            _ => log(format!("scene {}: no photo found", i + 1)),
        }
    }
    if let Err(e) = std::fs::write(&ledger_path, serde_json::to_vec_pretty(&ledger).unwrap_or_default()) {
        log(format!("scenery ledger not saved: {e}"));
    }
}
