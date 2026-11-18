//! Product screenshot library shared with the mockup app.
//!
//! One folder per product under the Ads root (`/Volumes/MacX/Ads`, or env `VS_ADS_DIR`). A folder may hold
//! raw screenshots and/or finished mockups exported by the mockup app (transparent PNGs named
//! `<screen>[-<device-id>]-<orientation>.png`). `scan` groups every angle of one screen into a `Screen`,
//! classifies it mobile or desktop, and caches the result. Two files in `<folder>/.studio/` are the
//! durable, shared part:
//!   - `brief.json`     what each screen shows + hotspot boxes, written once (by Claude) and reused by
//!                      every later video, so screenshots are looked at once per product, not per video.
//!   - `overrides.json` GUI choices: screens flipped mobile/desktop, screens excluded.
//! Everything else (index, thumbnails, contact sheets, resized copies) lives in `.cache/ads/` and can
//! be deleted.
//!
//! At build time `resolve` turns `walkthrough` / `duo` / `wall` visuals that name screens into image
//! paths under studio/public/p/<id>/product/ (raw screenshots are rendered into a 3D device first).

use anyhow::{anyhow, bail, Context, Result};
use image::{imageops, imageops::FilterType, Rgba, RgbaImage};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::{Component, Path, PathBuf};

const VERSION: u32 = 1;
const ORIENTS: [&str; 5] = ["portrait", "landscape", "right", "left", "front"];
const EXTS: [&str; 4] = ["png", "jpg", "jpeg", "webp"];
const SKIP_WORDS: [&str; 5] = ["icon", "feature-graphic", "logo", "favicon", "poster"];
const DESKTOP_WORDS: [&str; 8] = ["desktop", "imac", "macbook", "laptop", "web", "pc", "browser", "mac"];
const MOBILE_WORDS: [&str; 10] = ["phone", "mobile", "android", "ios", "iphone", "galaxy", "pixel", "playstore", "tablet", "ipad"];
const FALLBACK_DEVICES: [(&str, &str); 13] = [
    ("galaxy-s24-ultra", "phone"),
    ("galaxy-s24", "phone"),
    ("iphone-15-pro", "phone"),
    ("pixel-8-pro", "phone"),
    ("ipad-pro-11", "tablet"),
    ("generic-phone", "phone"),
    ("generic-tablet", "tablet"),
    ("macbook-pro-14", "laptop"),
    ("macbook-pro-16", "laptop"),
    ("macbook-air-13", "laptop"),
    ("macbook-air-15", "laptop"),
    ("surface-laptop-13-5", "laptop"),
    ("imac-24", "imac"),
];

pub fn ads_root() -> PathBuf {
    std::env::var("VS_ADS_DIR").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from("/Volumes/MacX/Ads"))
}

/// A folder name under the Ads root, or an absolute path. No `..`.
pub fn folder_path(name: &str) -> Result<PathBuf> {
    let p = PathBuf::from(name);
    if p.components().any(|c| matches!(c, Component::ParentDir)) {
        bail!("bad product folder {name:?}");
    }
    let full = if p.is_absolute() { p } else { ads_root().join(p) };
    if !full.is_dir() {
        bail!("product folder not found: {}", full.display());
    }
    Ok(full)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Shot {
    /// Path relative to the product folder.
    pub file: String,
    pub w: u32,
    pub h: u32,
    /// A finished mockup (transparent corners: the device is already drawn).
    pub finished: bool,
    pub angle: Option<String>,
    pub device: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Screen {
    /// Stable id, from the file name (`03-timetables`).
    pub id: String,
    /// 1-based number printed on the contact sheets.
    pub n: usize,
    /// "mobile" | "desktop"
    pub cls: String,
    /// True when a raw screenshot exists (it gets rendered into a device); false = finished mockups only.
    pub raw: bool,
    /// Index into `shots` of the flat image the brief's boxes refer to.
    pub primary: usize,
    pub shots: Vec<Shot>,
    #[serde(default)]
    pub skip: bool,
}

#[derive(Serialize, Deserialize)]
pub struct Index {
    pub version: u32,
    pub folder: String,
    pub sig: String,
    pub screens: Vec<Screen>,
    /// Images left out (icons, posters, tiny files).
    pub ignored: Vec<String>,
}

#[derive(Serialize, Deserialize, Default)]
pub struct Overrides {
    #[serde(default)]
    pub cls: BTreeMap<String, String>,
    #[serde(default)]
    pub skip: BTreeSet<String>,
}

fn studio_dir(folder: &Path) -> PathBuf {
    folder.join(".studio")
}

fn cache_dir(folder: &Path) -> Result<PathBuf> {
    let key = crate::util::sha(&[folder.to_string_lossy().as_bytes()]);
    let d = crate::util::root()?.join(".cache/ads").join(&key[..16]);
    std::fs::create_dir_all(&d)?;
    Ok(d)
}

pub fn load_overrides(folder: &Path) -> Overrides {
    std::fs::read(studio_dir(folder).join("overrides.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

pub fn save_overrides(folder: &Path, o: &Overrides) -> Result<()> {
    let d = studio_dir(folder);
    std::fs::create_dir_all(&d)?;
    std::fs::write(d.join("overrides.json"), serde_json::to_vec_pretty(o)?)?;
    Ok(())
}

pub fn brief_path(folder: &Path) -> PathBuf {
    studio_dir(folder).join("brief.json")
}

pub fn load_brief(folder: &Path) -> Option<Value> {
    std::fs::read(brief_path(folder)).ok().and_then(|b| serde_json::from_slice(&b).ok())
}

/// Store a brief Claude wrote. Merges per-screen entries into an existing brief so a partial
/// brief (only the screens of one video) never drops what is already known.
pub fn store_brief(folder: &Path, new: &Value) -> Result<()> {
    anyhow::ensure!(new.is_object(), "brief must be a JSON object");
    let mut merged = load_brief(folder).unwrap_or_else(|| json!({}));
    for (k, v) in new.as_object().unwrap() {
        if k == "screens" {
            let dst = merged.as_object_mut().unwrap().entry("screens").or_insert_with(|| json!({}));
            if let (Some(d), Some(s)) = (dst.as_object_mut(), v.as_object()) {
                for (id, e) in s {
                    d.insert(id.clone(), e.clone());
                }
            }
        } else if !v.is_null() && !(v.is_string() && v.as_str() == Some("")) {
            merged[k] = v.clone();
        }
    }
    let d = studio_dir(folder);
    std::fs::create_dir_all(&d)?;
    std::fs::write(d.join("brief.json"), serde_json::to_vec_pretty(&merged)?)?;
    Ok(())
}

fn device_table() -> Vec<(String, String)> {
    let mut v: Vec<(String, String)> = crate::mockup::devices().into_iter().map(|d| (d.id, d.category.to_lowercase())).collect();
    if v.is_empty() {
        v = FALLBACK_DEVICES.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect();
    }
    // Longest first so "galaxy-s24-ultra" wins over "galaxy-s24".
    v.sort_by_key(|(id, _)| std::cmp::Reverse(id.len()));
    v
}

fn is_desktop_category(c: &str) -> bool {
    let c = c.to_lowercase();
    c.contains("laptop") || c.contains("imac") || c.contains("mac") || c.contains("surface") || c.contains("desktop")
}

fn kind_of(devs: &[(String, String)], id: &str) -> Option<&'static str> {
    // Category strings from the manifest are brand names ("MacBook Pro"); decide by id + category.
    devs.iter().find(|(d, _)| d == id).map(|(d, c)| if is_desktop_category(c) || d.contains("macbook") || d.contains("imac") || d.contains("laptop") { "desktop" } else { "mobile" })
}

fn tokens(s: &str) -> BTreeSet<String> {
    s.to_lowercase().split(|c: char| !c.is_ascii_alphanumeric()).filter(|t| !t.is_empty()).map(String::from).collect()
}

/// Strip `-<orientation>` then `-<device-id>` from a lowercase stem.
fn split_stem(stem: &str, devs: &[(String, String)]) -> (String, Option<String>, Option<String>) {
    let mut s = stem.to_lowercase();
    let mut angle = None;
    for o in ORIENTS {
        if let Some(x) = s.strip_suffix(&format!("-{o}")) {
            angle = Some(o.to_string());
            s = x.to_string();
            break;
        }
    }
    let mut device = None;
    for (d, _) in devs {
        if let Some(x) = s.strip_suffix(&format!("-{d}")) {
            device = Some(d.clone());
            s = x.to_string();
            break;
        }
    }
    (s, angle, device)
}

fn slug(s: &str) -> String {
    let mut out = String::new();
    for c in s.to_lowercase().chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let out = out.trim_end_matches('-').to_string();
    if out.is_empty() {
        "screen".into()
    } else {
        out
    }
}

fn walk(dir: &Path, base: &Path, out: &mut Vec<PathBuf>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        let name = e.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if p.is_dir() {
            walk(&p, base, out);
        } else if p.extension().and_then(|x| x.to_str()).map(|x| EXTS.contains(&x.to_lowercase().as_str())).unwrap_or(false) {
            out.push(p);
        }
    }
}

fn signature(files: &[PathBuf], folder: &Path) -> String {
    let mut parts: Vec<String> = files
        .iter()
        .map(|f| {
            let m = std::fs::metadata(f).ok();
            let size = m.as_ref().map(|m| m.len()).unwrap_or(0);
            let mt = m.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
            format!("{}|{size}|{mt}", f.strip_prefix(folder).unwrap_or(f).display())
        })
        .collect();
    parts.sort();
    parts.push(format!("v{VERSION}"));
    crate::util::sha(&[parts.join("\n").as_bytes()])
}

struct Probe {
    rel: String,
    w: u32,
    h: u32,
    finished: bool,
}

fn probe(path: &Path, rel: &str) -> Option<Probe> {
    let img = image::open(path).ok()?;
    let (w, h) = (img.width(), img.height());
    let finished = img.color().has_alpha() && {
        let rgba = img.to_rgba8();
        let a = |x: u32, y: u32| rgba.get_pixel(x, y)[3];
        a(0, 0) < 16 && a(w - 1, 0) < 16 && a(0, h - 1) < 16 && a(w - 1, h - 1) < 16
    };
    Some(Probe { rel: rel.to_string(), w, h, finished })
}

/// Scan a product folder (cached in `.cache/ads/<key>/index.json` until a file changes), with GUI overrides applied.
pub fn scan(folder: &Path) -> Result<Index> {
    let cache = cache_dir(folder)?;
    let mut files = Vec::new();
    walk(folder, folder, &mut files);
    let sig = signature(&files, folder);
    let idx_path = cache.join("index.json");
    let mut index: Index = match std::fs::read(&idx_path).ok().and_then(|b| serde_json::from_slice::<Index>(&b).ok()) {
        Some(i) if i.sig == sig && i.version == VERSION => i,
        _ => {
            let i = build_index(folder, &files, sig)?;
            std::fs::write(&idx_path, serde_json::to_vec(&i)?)?;
            i
        }
    };
    let ov = load_overrides(folder);
    for s in index.screens.iter_mut() {
        if let Some(c) = ov.cls.get(&s.id) {
            s.cls = c.clone();
        }
        s.skip = ov.skip.contains(&s.id);
    }
    Ok(index)
}

fn build_index(folder: &Path, files: &[PathBuf], sig: String) -> Result<Index> {
    let devs = device_table();
    let mut ignored = Vec::new();
    let rels: Vec<(PathBuf, String)> = files
        .iter()
        .filter_map(|f| {
            let rel = f.strip_prefix(folder).ok()?.to_string_lossy().to_string();
            let low = rel.to_lowercase();
            if SKIP_WORDS.iter().any(|w| low.contains(w)) {
                ignored.push(rel);
                None
            } else {
                Some((f.clone(), rel))
            }
        })
        .collect();
    crate::util::log(format!("product: scanning {} image(s) in {}", rels.len(), folder.display()));
    let probes: Vec<Option<Probe>> = rels.par_iter().map(|(f, rel)| probe(f, rel)).collect();

    // group key -> shots
    let mut groups: BTreeMap<(String, String, String), Vec<Shot>> = BTreeMap::new();
    for (p, (_, rel)) in probes.into_iter().zip(rels.iter()) {
        let Some(p) = p else {
            ignored.push(rel.clone());
            continue;
        };
        if p.w.min(p.h) < 360 {
            ignored.push(p.rel);
            continue;
        }
        let path = Path::new(&p.rel);
        let dir = path.parent().map(|d| d.to_string_lossy().to_string()).unwrap_or_default();
        let stem = path.file_stem().unwrap_or_default().to_string_lossy().to_string();
        let (key, angle, device) = split_stem(&stem, &devs);
        let tk = tokens(&p.rel);
        let cls = if let Some(k) = device.as_deref().and_then(|d| kind_of(&devs, d)) {
            k
        } else if let Some((d, _)) = devs.iter().find(|(d, _)| p.rel.to_lowercase().contains(d.as_str())) {
            kind_of(&devs, d).unwrap_or("mobile")
        } else if DESKTOP_WORDS.iter().any(|w| tk.contains(*w)) {
            "desktop"
        } else if MOBILE_WORDS.iter().any(|w| tk.contains(*w)) {
            "mobile"
        } else if p.finished {
            if angle.as_deref() == Some("front") {
                "desktop"
            } else {
                "mobile"
            }
        } else if p.h as f32 > p.w as f32 * 1.15 {
            "mobile"
        } else {
            "desktop"
        };
        groups.entry((dir, key, cls.to_string())).or_default().push(Shot { file: p.rel, w: p.w, h: p.h, finished: p.finished, angle, device });
    }

    let mut used: HashMap<String, usize> = HashMap::new();
    let mut screens = Vec::new();
    for (n, ((_, key, cls), mut shots)) in groups.into_iter().enumerate() {
        shots.sort_by(|a, b| a.file.cmp(&b.file));
        let raw = shots.iter().any(|s| !s.finished);
        let pref: &[&str] = if cls == "desktop" { &["front", "landscape"] } else { &["portrait", "landscape", "front"] };
        let primary = shots
            .iter()
            .enumerate()
            .filter(|(_, s)| !s.finished)
            .max_by_key(|(_, s)| s.w * s.h)
            .map(|(i, _)| i)
            .or_else(|| pref.iter().find_map(|o| shots.iter().position(|s| s.angle.as_deref() == Some(o))))
            .or_else(|| shots.iter().position(|s| s.angle.is_none()))
            .unwrap_or(0);
        let mut id = slug(&key);
        let c = used.entry(id.clone()).or_insert(0);
        *c += 1;
        if *c > 1 {
            id = format!("{id}-{}", if cls == "desktop" { "d" } else { "m" });
        }
        screens.push(Screen { id, n: n + 1, cls, raw, primary, shots, skip: false });
    }
    Ok(Index { version: VERSION, folder: folder.to_string_lossy().to_string(), sig, screens, ignored })
}

impl Screen {
    pub fn primary_shot(&self) -> &Shot {
        &self.shots[self.primary]
    }
}

pub fn find<'a>(index: &'a Index, key: &str) -> Option<&'a Screen> {
    let k = key.trim().to_lowercase();
    let k = k.trim_start_matches('#');
    index
        .screens
        .iter()
        .find(|s| s.id == k)
        .or_else(|| k.trim_start_matches('s').parse::<usize>().ok().and_then(|n| index.screens.iter().find(|s| s.n == n)))
        .or_else(|| index.screens.iter().find(|s| s.id.contains(k) || slug(k).len() > 2 && s.id.contains(&slug(k))))
}

// ---------------------------------------------------------------- thumbnails + contact sheets

/// Small JPEG of a screen's primary image (finished mockups composited over `bg`). Cached.
pub fn thumb(folder: &Path, s: &Screen, long: u32) -> Result<PathBuf> {
    let shot = s.primary_shot();
    let src = folder.join(&shot.file);
    let key = crate::util::sha(&[shot.file.as_bytes(), shot.w.to_string().as_bytes(), shot.h.to_string().as_bytes(), long.to_string().as_bytes()]);
    let out = cache_dir(folder)?.join("t").join(format!("{}.jpg", &key[..16]));
    if out.exists() {
        return Ok(out);
    }
    let img = image::open(&src).with_context(|| format!("reading {}", src.display()))?;
    let small = img.resize(long, long, FilterType::Triangle).to_rgba8();
    let mut bg = RgbaImage::from_pixel(small.width(), small.height(), Rgba([236, 238, 242, 255]));
    imageops::overlay(&mut bg, &small, 0, 0);
    std::fs::create_dir_all(out.parent().unwrap())?;
    image::DynamicImage::ImageRgba8(bg).to_rgb8().save(&out)?;
    Ok(out)
}

// 5x7 digits for the sheet badges.
const DIGITS: [[u8; 7]; 10] = [
    [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
    [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
    [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
    [0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E],
    [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
    [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
    [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
    [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
    [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
    [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
];

fn fill(img: &mut RgbaImage, x: u32, y: u32, w: u32, h: u32, c: Rgba<u8>) {
    for yy in y..(y + h).min(img.height()) {
        for xx in x..(x + w).min(img.width()) {
            img.put_pixel(xx, yy, c);
        }
    }
}

fn badge(img: &mut RgbaImage, x: u32, y: u32, n: usize, color: Rgba<u8>) {
    let s = n.to_string();
    let k = 4; // pixel scale
    let w = s.len() as u32 * 6 * k + 2 * k + 4;
    fill(img, x, y, w, 7 * k + 4 * k, color);
    for (i, ch) in s.chars().enumerate() {
        let d = ch.to_digit(10).unwrap() as usize;
        for (row, bits) in DIGITS[d].iter().enumerate() {
            for col in 0..5 {
                if bits & (0x10 >> col) != 0 {
                    fill(img, x + 2 * k + 2 + (i as u32 * 6 + col) * k, y + 2 * k + row as u32 * k, k, k, Rgba([255, 255, 255, 255]));
                }
            }
        }
    }
}

/// Contact sheets for Claude: ~1072 px squares (one image costs about 1.5k tokens), numbered cells,
/// blue badge = mobile, orange = desktop. Mobile: 4x2 per sheet, desktop: 2x3.
pub fn sheets(folder: &Path, screens: &[&Screen]) -> Result<Vec<(PathBuf, Vec<usize>)>> {
    let mut out = Vec::new();
    let dir = cache_dir(folder)?;
    for cls in ["mobile", "desktop"] {
        let list: Vec<&&Screen> = screens.iter().filter(|s| s.cls == cls).collect();
        let (cols, rows) = if cls == "mobile" { (4u32, 2u32) } else { (2, 3) };
        let (sw, sh) = (1072u32, 1072u32);
        let (cw, ch) = (sw / cols, sh / rows);
        for (pi, page) in list.chunks((cols * rows) as usize).enumerate() {
            let mut sheet = RgbaImage::from_pixel(sw, sh, Rgba([214, 218, 225, 255]));
            for (i, s) in page.iter().enumerate() {
                let (cx, cy) = ((i as u32 % cols) * cw, (i as u32 / cols) * ch);
                let t = image::open(thumb(folder, s, 640)?)?.to_rgba8();
                let k = ((cw - 8) as f32 / t.width() as f32).min((ch - 8) as f32 / t.height() as f32);
                let r = imageops::resize(&t, (t.width() as f32 * k) as u32, (t.height() as f32 * k) as u32, FilterType::Triangle);
                imageops::overlay(&mut sheet, &r, (cx + (cw - r.width()) / 2) as i64, (cy + (ch - r.height()) / 2) as i64);
                let color = if cls == "mobile" { Rgba([37, 99, 235, 255]) } else { Rgba([234, 88, 12, 255]) };
                badge(&mut sheet, cx + 4, cy + 4, s.n, color);
            }
            let p = dir.join(format!("sheet-{cls}-{}.jpg", pi + 1));
            image::DynamicImage::ImageRgba8(sheet).to_rgb8().save(&p)?;
            out.push((p, page.iter().map(|s| s.n).collect()));
        }
    }
    Ok(out)
}

/// One line per screen for prompts: `n id cls kind [brief title]`.
pub fn summary(index: &Index, brief: Option<&Value>, only: Option<&[String]>) -> String {
    index
        .screens
        .iter()
        .filter(|s| !s.skip && only.map(|o| o.contains(&s.id)).unwrap_or(true))
        .map(|s| {
            let b = brief.and_then(|b| b["screens"].get(&s.id));
            let title = b.and_then(|b| b["title"].as_str()).map(|t| format!(" - {t}")).unwrap_or_default();
            format!("{} {} {}{}{}", s.n, s.id, s.cls, if s.raw { "" } else { " mockup" }, title)
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// The brief cut down to the given screens, minified, for a prompt.
pub fn brief_for(brief: &Value, ids: &[String]) -> String {
    let mut b = brief.clone();
    if let Some(s) = b.get_mut("screens").and_then(|s| s.as_object_mut()) {
        s.retain(|k, _| ids.is_empty() || ids.contains(k));
    }
    serde_json::to_string(&b).unwrap_or_default()
}

// ---------------------------------------------------------------- build-time resolution

/// Copy of `src` with its long side capped, cached by content. Keeps alpha (PNG) when present.
fn fit_copy(src: &Path, max_long: u32) -> Result<(PathBuf, u32, u32)> {
    let fh = crate::util::file_sha(src)?;
    let dir = crate::util::root()?.join(".cache/ads/fit");
    std::fs::create_dir_all(&dir)?;
    let key = crate::util::sha(&[fh.as_bytes(), max_long.to_string().as_bytes()]);
    for ext in ["png", "jpg"] {
        let p = dir.join(format!("{}.{ext}", &key[..20]));
        if p.exists() {
            let (w, h) = image::image_dimensions(&p)?;
            return Ok((p, w, h));
        }
    }
    let img = image::open(src).with_context(|| format!("reading {}", src.display()))?;
    let img = if img.width().max(img.height()) > max_long { img.resize(max_long, max_long, FilterType::Lanczos3) } else { img };
    let (w, h) = (img.width(), img.height());
    let p = if img.color().has_alpha() {
        let p = dir.join(format!("{}.png", &key[..20]));
        img.to_rgba8().save(&p)?;
        p
    } else {
        let p = dir.join(format!("{}.jpg", &key[..20]));
        img.to_rgb8().save(&p)?;
        p
    };
    Ok((p, w, h))
}

/// Where the screen sits inside a device render (normalized x,y,w,h), found by rendering a magenta
/// screenshot through the same pipeline and taking the magenta bounding box.
fn screen_rect(device: &str, orientation: &str, max_long: u32) -> Result<[f32; 4]> {
    let dir = crate::util::root()?.join(".cache/ads");
    std::fs::create_dir_all(&dir)?;
    let probe_png = dir.join("probe-magenta.png");
    if !probe_png.exists() {
        RgbaImage::from_pixel(90, 160, Rgba([255, 0, 255, 255])).save(&probe_png)?;
    }
    let memo = dir.join(format!("rect-{device}-{orientation}-{max_long}.json"));
    if let Some(r) = std::fs::read(&memo).ok().and_then(|b| serde_json::from_slice::<[f32; 4]>(&b).ok()) {
        return Ok(r);
    }
    let (png, w, h) = crate::mockup::cached(&probe_png, device, orientation, max_long)?;
    let img = image::open(&png)?.to_rgba8();
    let (mut x0, mut y0, mut x1, mut y1) = (w, h, 0u32, 0u32);
    for (x, y, p) in img.enumerate_pixels() {
        if p[3] > 200 && p[0] > 170 && p[1] < 110 && p[2] > 170 {
            x0 = x0.min(x);
            y0 = y0.min(y);
            x1 = x1.max(x);
            y1 = y1.max(y);
        }
    }
    anyhow::ensure!(x1 > x0 && y1 > y0, "could not find the screen in the {device} {orientation} render");
    let r = [x0 as f32 / w as f32, y0 as f32 / h as f32, (x1 - x0 + 1) as f32 / w as f32, (y1 - y0 + 1) as f32 / h as f32];
    std::fs::write(&memo, serde_json::to_vec(&r)?)?;
    Ok(r)
}

pub struct Ctx<'a> {
    pub folder: PathBuf,
    pub index: Index,
    pub brief: Option<Value>,
    pub public_dir: &'a Path,
    pub public_rel: &'a str,
    pub mobile_device: String,
    pub desktop_device: String,
}

impl Ctx<'_> {
    fn publish(&self, cached: &Path) -> Result<String> {
        let dir = self.public_dir.join("product");
        std::fs::create_dir_all(&dir)?;
        let name = cached.file_name().unwrap().to_string_lossy().to_string();
        let dst = dir.join(&name);
        if !dst.exists() {
            std::fs::copy(cached, &dst)?;
        }
        Ok(format!("{}/product/{name}", self.public_rel))
    }

    fn screen(&self, key: &str) -> Result<&Screen> {
        find(&self.index, key).ok_or_else(|| anyhow!("screen {key:?} not in {} (see `vs product {}`)", self.folder.display(), self.folder.file_name().unwrap_or_default().to_string_lossy()))
    }

    /// Image set for one screen. `flat` = the image the brief's boxes refer to (finished: that mockup
    /// itself; raw: a device render, with `screen` = where the screenshot sits and `raw` overlaid for
    /// crisp zooms). `angles` = tilted 3D views for entrances.
    fn resolve_screen(&self, s: &Screen, flat_long: u32, want_angles: bool) -> Result<Value> {
        let title = self.brief.as_ref().and_then(|b| b["screens"][&s.id]["title"].as_str()).map(String::from);
        let prim = s.primary_shot();
        let mut angles = Vec::new();
        let flat = if s.raw {
            let raw = self.folder.join(&prim.file);
            let dev = if s.cls == "desktop" { &self.desktop_device } else { &self.mobile_device };
            let laptop = dev.contains("mac") || dev.contains("laptop") || dev.contains("imac") || dev.contains("surface");
            let orient = if laptop { "front" } else if prim.h >= prim.w { "portrait" } else { "landscape" };
            let (png, w, h) = crate::mockup::cached(&raw, dev, orient, flat_long)?;
            let rect = screen_rect(dev, orient, flat_long)?;
            let (rp, rw, rh) = fit_copy(&raw, 2400)?;
            if want_angles {
                let (ap, aw, ah) = crate::mockup::cached(&raw, dev, "right", flat_long.min(2000))?;
                angles.push(json!({ "o": "right", "src": self.publish(&ap)?, "w": aw, "h": ah }));
            }
            json!({ "src": self.publish(&png)?, "w": w, "h": h, "screen": rect, "raw": self.publish(&rp)?, "rawW": rw, "rawH": rh })
        } else {
            let (p, w, h) = fit_copy(&self.folder.join(&prim.file), flat_long)?;
            if want_angles {
                for o in ["right", "left"] {
                    if let Some(a) = s.shots.iter().find(|x| x.angle.as_deref() == Some(o) && x.file != prim.file) {
                        let (ap, aw, ah) = fit_copy(&self.folder.join(&a.file), flat_long.min(2000))?;
                        angles.push(json!({ "o": o, "src": self.publish(&ap)?, "w": aw, "h": ah }));
                    }
                }
            }
            json!({ "src": self.publish(&p)?, "w": w, "h": h })
        };
        Ok(json!({ "id": s.id, "cls": s.cls, "title": title, "flat": flat, "angles": angles }))
    }

    /// A step's focus: [x,y,w,h] in 0..1 or 0..100, or a hotspot label from the brief.
    fn focus(&self, s: &Screen, f: &Value) -> Option<[f32; 4]> {
        let arr = |v: &Value| -> Option<[f32; 4]> {
            let a: Vec<f32> = v.as_array()?.iter().filter_map(|x| x.as_f64().map(|x| x as f32)).collect();
            if a.len() != 4 {
                return None;
            }
            let k = if a.iter().any(|x| *x > 1.5) { 100.0 } else { 1.0 };
            let c = |x: f32| (x / k).clamp(0.0, 1.0);
            Some([c(a[0]), c(a[1]), c(a[2]).max(0.02), c(a[3]).max(0.02)])
        };
        if f.is_array() {
            return arr(f);
        }
        let label = f.as_str()?.to_lowercase();
        let hs = self.brief.as_ref()?["screens"][&s.id]["hotspots"].as_array()?.clone();
        let hit = hs.iter().find(|h| h["label"].as_str().map(|l| l.to_lowercase() == label).unwrap_or(false)).or_else(|| {
            hs.iter().find(|h| h["label"].as_str().map(|l| l.to_lowercase().contains(&label) || label.contains(&l.to_lowercase())).unwrap_or(false))
        })?;
        arr(&hit["box"])
    }
}

/// Fill product visuals in place. `product` is the project's `"product"` value.
pub fn resolve(product: &Value, visuals: &mut [&mut Value], public_dir: &Path, public_rel: &str, frame_long: u32) -> Result<()> {
    let name = product.get("folder").and_then(|v| v.as_str()).or_else(|| product.as_str()).ok_or_else(|| anyhow!("\"product\" needs a \"folder\""))?;
    let folder = folder_path(name)?;
    let index = scan(&folder)?;
    let ctx = Ctx {
        brief: load_brief(&folder),
        index,
        folder,
        public_dir,
        public_rel,
        mobile_device: product.get("mobileDevice").and_then(|v| v.as_str()).unwrap_or("galaxy-s24-ultra").into(),
        desktop_device: product.get("desktopDevice").and_then(|v| v.as_str()).unwrap_or("macbook-pro-14").into(),
    };
    // Zooms go up to ~2.6x; render the flat image big enough to stay sharp.
    let flat_long = (frame_long as f32 * 1.5) as u32;
    let mut n = 0;
    for v in visuals.iter_mut() {
        match v.get("type").and_then(|t| t.as_str()) {
            Some("walkthrough") => {
                let key = v.get("screen").and_then(|x| x.as_str()).ok_or_else(|| anyhow!("walkthrough needs \"screen\""))?.to_string();
                let s = ctx.screen(&key)?;
                v["shot"] = ctx.resolve_screen(s, flat_long, true)?;
                if let Some(steps) = v.get_mut("steps").and_then(|x| x.as_array_mut()) {
                    for st in steps.iter_mut() {
                        let f = st.get("focus").cloned().unwrap_or(Value::Null);
                        match ctx.focus(s, &f) {
                            Some(b) => st["box"] = json!(b),
                            None if !f.is_null() => crate::util::log(format!("walkthrough {}: no hotspot {f} (step shows without a zoom)", s.id)),
                            None => {}
                        }
                    }
                }
                n += 1;
            }
            Some("duo") => {
                for k in ["mobile", "desktop"] {
                    if let Some(key) = v.get(k).and_then(|x| x.as_str()).map(String::from) {
                        let s = ctx.screen(&key)?;
                        v[format!("{k}Shot")] = ctx.resolve_screen(s, frame_long, false)?;
                    }
                }
                n += 1;
            }
            Some("wall") => {
                let keys: Vec<String> = v.get("screens").and_then(|x| x.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
                let picked: Vec<&Screen> = if keys.is_empty() {
                    let only: Vec<String> = product.get("screens").and_then(|x| x.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
                    ctx.index.screens.iter().filter(|s| !s.skip && (only.is_empty() || only.contains(&s.id))).take(18).collect()
                } else {
                    keys.iter().filter_map(|k| find(&ctx.index, k)).collect()
                };
                let mut tiles = Vec::new();
                for s in picked {
                    let r = ctx.resolve_screen(s, 900, false)?;
                    tiles.push(json!({ "id": r["id"], "cls": r["cls"], "src": r["flat"]["src"], "w": r["flat"]["w"], "h": r["flat"]["h"] }));
                }
                v["tiles"] = json!(tiles);
                n += 1;
            }
            _ => {}
        }
    }
    if n > 0 {
        crate::util::log(format!("product: {n} scene(s) from {}", ctx.folder.display()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn devs() -> Vec<(String, String)> {
        let mut v: Vec<(String, String)> = FALLBACK_DEVICES.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect();
        v.sort_by_key(|(id, _)| std::cmp::Reverse(id.len()));
        v
    }

    #[test]
    fn stems_drop_angle_and_device() {
        let d = devs();
        assert_eq!(split_stem("01-Login-galaxy-s24-ultra-right", &d), ("01-login".into(), Some("right".into()), Some("galaxy-s24-ultra".into())));
        assert_eq!(split_stem("07-secretary-home-imac-24-front", &d), ("07-secretary-home".into(), Some("front".into()), Some("imac-24".into())));
        assert_eq!(split_stem("03-timetables-portrait", &d), ("03-timetables".into(), Some("portrait".into()), None));
        assert_eq!(split_stem("Screenshot_2026", &d), ("screenshot_2026".into(), None, None));
    }

    #[test]
    fn device_kinds() {
        let d = devs();
        assert_eq!(kind_of(&d, "imac-24"), Some("desktop"));
        assert_eq!(kind_of(&d, "macbook-air-13"), Some("desktop"));
        assert_eq!(kind_of(&d, "surface-laptop-13-5"), Some("desktop"));
        assert_eq!(kind_of(&d, "galaxy-s24"), Some("mobile"));
        assert_eq!(kind_of(&d, "ipad-pro-11"), Some("mobile"));
    }

    #[test]
    fn find_by_id_number_or_fragment() {
        let shot = Shot { file: "a.png".into(), w: 10, h: 20, finished: false, angle: None, device: None };
        let mk = |id: &str, n| Screen { id: id.into(), n, cls: "mobile".into(), raw: true, primary: 0, shots: vec![shot.clone()], skip: false };
        let idx = Index { version: VERSION, folder: String::new(), sig: String::new(), screens: vec![mk("00-login", 1), mk("08-conflicts", 9)], ignored: vec![] };
        assert_eq!(find(&idx, "08-conflicts").unwrap().n, 9);
        assert_eq!(find(&idx, "9").unwrap().id, "08-conflicts");
        assert_eq!(find(&idx, "s1").unwrap().id, "00-login");
        assert_eq!(find(&idx, "conflicts").unwrap().id, "08-conflicts");
        assert!(find(&idx, "nope").is_none());
    }
}
