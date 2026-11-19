//! Colour palettes derived from product screenshots: `"palette": "auto"` in project.json.
//!
//! Samples every screenshot the scenes show, finds the brand accent (most common saturated hue) and a
//! second accent at a different hue, decides dark or light from the screenshots' overall brightness,
//! then builds a full palette (bg, surfaces, ink, muted...) tinted with the accent hue, with ink and
//! accents pushed to readable contrast. The result is written into `Timeline.palette`.

use anyhow::Result;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Mode {
    /// Follow the screenshots: light UIs give a light video, dark UIs a dark one.
    Match,
    Dark,
    Light,
}

impl Mode {
    /// "auto" | "auto-dark" | "auto-light"; None for anything else.
    pub fn parse(s: &str) -> Option<Mode> {
        match s {
            "auto" => Some(Mode::Match),
            "auto-dark" => Some(Mode::Dark),
            "auto-light" => Some(Mode::Light),
            _ => None,
        }
    }
}

/// Image paths referenced by visuals (keys shot/screens/tiles/image/...), relative to studio/public.
pub fn collect_images(v: &Value, out: &mut Vec<String>) {
    match v {
        Value::Object(m) => {
            for (k, c) in m {
                match c {
                    Value::String(s) if is_image_key(k) && is_image(s) => out.push(s.clone()),
                    _ => collect_images(c, out),
                }
            }
        }
        Value::Array(a) => a.iter().for_each(|c| match c {
            Value::String(s) if is_image(s) => out.push(s.clone()),
            _ => collect_images(c, out),
        }),
        _ => {}
    }
}

fn is_image_key(k: &str) -> bool {
    let k = k.to_ascii_lowercase();
    ["shot", "screen", "tile", "image", "src", "flat"].iter().any(|w| k.contains(w))
}

fn is_image(s: &str) -> bool {
    let s = s.to_ascii_lowercase();
    [".png", ".jpg", ".jpeg", ".webp"].iter().any(|e| s.ends_with(e))
}

struct Stats {
    /// Weighted pixel counts per hue bin (24 bins of 15°), saturated pixels only.
    hue: [f64; 24],
    /// Mean saturation/value of pixels per hue bin (to rebuild a representative colour).
    sat: [f64; 24],
    val: [f64; 24],
    lum_sum: f64,
    n: f64,
}

/// Build a palette from screenshot files. Returns None when no image could be read.
pub fn from_images(paths: &[PathBuf], mode: Mode) -> Option<Value> {
    let mut st = Stats { hue: [0.0; 24], sat: [0.0; 24], val: [0.0; 24], lum_sum: 0.0, n: 0.0 };
    let mut read = 0;
    for p in paths.iter().take(24) {
        if sample(p, &mut st).is_ok() {
            read += 1;
        }
    }
    if read == 0 || st.n == 0.0 {
        return None;
    }
    let avg_lum = st.lum_sum / st.n;
    let dark = match mode {
        Mode::Dark => true,
        Mode::Light => false,
        Mode::Match => avg_lum < 0.5,
    };

    // Accent: the strongest hue bin (smoothed with neighbours so a gradient doesn't split).
    let score = |i: usize| st.hue[i] * 2.0 + st.hue[(i + 23) % 24] + st.hue[(i + 1) % 24];
    let mut order: Vec<usize> = (0..24).collect();
    order.sort_by(|a, b| score(*b).partial_cmp(&score(*a)).unwrap());
    let colourful = st.hue.iter().sum::<f64>() > st.n * 0.004;
    let (h1, s1) = if colourful {
        let i = order[0];
        (i as f64 * 15.0 + 7.5, (st.sat[i] / st.hue[i].max(1e-9)).clamp(0.55, 0.95))
    } else {
        (225.0, 0.75) // greyscale UI: a calm blue accent
    };
    // Second accent: next strong bin at least 50° away, else the complementary-ish hue.
    let h2 = order
        .iter()
        .skip(1)
        .find(|&&i| hue_dist(i as f64 * 15.0 + 7.5, h1) >= 50.0 && st.hue[i] > st.hue[order[0]] * 0.08)
        .map(|&i| i as f64 * 15.0 + 7.5)
        .unwrap_or((h1 + 150.0) % 360.0);

    let pal = if dark {
        let bg = hsl(h1, 0.32, 0.06);
        json!({
            "group": "dark",
            "bg": bg, "bg2": hsl(h1, 0.38, 0.13),
            "surface": hsl(h1, 0.26, 0.10), "surface2": hsl(h1, 0.24, 0.15),
            "ink": hsl(h1, 0.25, 0.96), "muted": hsl(h1, 0.12, 0.64),
            "accent": readable(h1, s1, 0.62, &bg, true), "accent2": readable(h2, s1.min(0.85), 0.62, &bg, true),
            "good": "#4ADE80", "bad": "#FB7185",
        })
    } else {
        let bg = hsl(h1, 0.35, 0.96);
        json!({
            "group": "light",
            "bg": bg, "bg2": hsl(h1, 0.38, 0.90),
            "surface": "#FFFFFF", "surface2": hsl(h1, 0.30, 0.98),
            "ink": hsl(h1, 0.35, 0.10), "muted": hsl(h1, 0.12, 0.40),
            "accent": readable(h1, s1, 0.45, &bg, false), "accent2": readable(h2, s1.min(0.85), 0.42, &bg, false),
            "good": "#16A34A", "bad": "#DC2626",
        })
    };
    Some(pal)
}

/// Resolve `"palette"` of a project: "auto*" strings sample the scenes' screenshots; objects pass through.
pub fn resolve(spec: Option<&Value>, visuals: &[&Value], public_root: &Path) -> Option<Value> {
    match spec? {
        Value::String(s) => {
            let mode = Mode::parse(s)?;
            let mut rel = vec![];
            visuals.iter().for_each(|v| collect_images(v, &mut rel));
            rel.dedup();
            let files: Vec<PathBuf> = rel.iter().map(|r| public_root.join(r)).filter(|p| p.exists()).collect();
            let p = from_images(&files, mode);
            match &p {
                Some(v) => crate::util::log(format!("palette from {} screenshots: accent {} on {}", files.len(), v["accent"].as_str().unwrap_or(""), v["bg"].as_str().unwrap_or(""))),
                None => crate::util::log("palette \"auto\": no screenshots in the scenes, using the theme"),
            }
            p
        }
        v @ Value::Object(_) => Some(v.clone()),
        _ => None,
    }
}

fn sample(p: &Path, st: &mut Stats) -> Result<()> {
    let img = image::open(p)?.thumbnail(96, 96).to_rgba8();
    for px in img.pixels() {
        let [r, g, b, a] = px.0;
        if a < 128 {
            continue; // transparent mockup surroundings
        }
        let (r, g, b) = (r as f64 / 255.0, g as f64 / 255.0, b as f64 / 255.0);
        let (h, s, v) = hsv(r, g, b);
        st.lum_sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        st.n += 1.0;
        if s > 0.35 && v > 0.30 {
            let i = ((h / 15.0) as usize).min(23);
            let w = s * v; // vivid pixels count more
            st.hue[i] += w;
            st.sat[i] += s * w;
            st.val[i] += v * w;
        }
    }
    Ok(())
}

fn hsv(r: f64, g: f64, b: f64) -> (f64, f64, f64) {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let d = max - min;
    let h = if d == 0.0 {
        0.0
    } else if max == r {
        60.0 * (((g - b) / d).rem_euclid(6.0))
    } else if max == g {
        60.0 * ((b - r) / d + 2.0)
    } else {
        60.0 * ((r - g) / d + 4.0)
    };
    (h, if max == 0.0 { 0.0 } else { d / max }, max)
}

fn hue_dist(a: f64, b: f64) -> f64 {
    let d = (a - b).abs() % 360.0;
    d.min(360.0 - d)
}

fn hsl_rgb(h: f64, s: f64, l: f64) -> (f64, f64, f64) {
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let hp = (h.rem_euclid(360.0)) / 60.0;
    let x = c * (1.0 - (hp % 2.0 - 1.0).abs());
    let (r, g, b) = match hp as u32 {
        0 => (c, x, 0.0),
        1 => (x, c, 0.0),
        2 => (0.0, c, x),
        3 => (0.0, x, c),
        4 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    let m = l - c / 2.0;
    (r + m, g + m, b + m)
}

fn hex(r: f64, g: f64, b: f64) -> String {
    let c = |v: f64| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
    format!("#{:02X}{:02X}{:02X}", c(r), c(g), c(b))
}

fn hsl(h: f64, s: f64, l: f64) -> String {
    let (r, g, b) = hsl_rgb(h, s, l);
    hex(r, g, b)
}

fn lum_hex(h: &str) -> f64 {
    let n = u32::from_str_radix(h.trim_start_matches('#'), 16).unwrap_or(0);
    let ch = |v: u32| {
        let s = v as f64 / 255.0;
        if s <= 0.03928 { s / 12.92 } else { ((s + 0.055) / 1.055).powf(2.4) }
    };
    0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255)
}

fn contrast(a: &str, b: &str) -> f64 {
    let (x, y) = (lum_hex(a), lum_hex(b));
    (x.max(y) + 0.05) / (x.min(y) + 0.05)
}

/// Accent at hue `h`, starting from lightness `l`, moved lighter (dark bg) or darker (light bg) until it
/// reaches 3:1 contrast with the background (large text / graphics).
fn readable(h: f64, s: f64, l: f64, bg: &str, dark: bool) -> String {
    let mut l = l;
    for _ in 0..30 {
        let c = hsl(h, s, l);
        if contrast(&c, bg) >= 3.0 {
            return c;
        }
        l = if dark { (l + 0.02).min(0.9) } else { (l - 0.02).max(0.15) };
    }
    hsl(h, s, l)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn colours_round_trip() {
        assert_eq!(hsl(0.0, 1.0, 0.5), "#FF0000");
        assert_eq!(hsl(240.0, 1.0, 0.5), "#0000FF");
        let (h, s, v) = hsv(0.0, 1.0, 0.0);
        assert!((h - 120.0).abs() < 1e-6 && s == 1.0 && v == 1.0);
        assert!(contrast("#FFFFFF", "#000000") > 20.0);
    }

    #[test]
    fn green_ui_gives_green_accent() {
        let dir = std::env::temp_dir().join(format!("vs-pal-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("shot.png");
        let img = image::RgbaImage::from_fn(60, 120, |x, _| if x < 15 { image::Rgba([20, 160, 80, 255]) } else { image::Rgba([250, 250, 250, 255]) });
        img.save(&p).unwrap();
        let pal = from_images(&[p], Mode::Match).unwrap();
        assert_eq!(pal["group"], "light");
        let acc = pal["accent"].as_str().unwrap();
        let n = u32::from_str_radix(&acc[1..], 16).unwrap();
        assert!(((n >> 8) & 255) > ((n >> 16) & 255), "accent {acc} should be green");
        std::fs::remove_dir_all(dir).ok();
    }
}
