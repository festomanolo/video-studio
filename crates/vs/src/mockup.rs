//! Device mockups via mockup-core (sibling repo /Volumes/MacX/projects/mockup, MIT).
//! Renders a screenshot into a real 3D device (13 models, tilted views) as a transparent PNG.

use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
pub struct DeviceInfo {
    pub id: String,
    pub name: String,
    pub category: String,
    pub orientations: Vec<String>,
}

#[derive(Serialize, Clone)]
pub struct Shot {
    pub src: String,
    pub screen: usize,
    pub orientation: String,
    pub w: u32,
    pub h: u32,
}

#[cfg(feature = "mockup")]
mod imp {
    use super::*;
    use mockup_core::compose::{compose, parse_style};
    use mockup_core::manifest::{bundled, find};
    use mockup_core::render::{output_size, render, Fit, Image, Orientation, Params};

    pub fn devices() -> Vec<DeviceInfo> {
        bundled()
            .devices
            .into_iter()
            .map(|d| DeviceInfo { id: d.id, name: if d.name.starts_with(&d.brand) { d.name } else { format!("{} {}", d.brand, d.name) }, category: d.category, orientations: d.orientations })
            .collect()
    }

    /// Render one screenshot. `max_long` caps the long side of the device (before shadow padding).
    pub fn render_png(screenshot: &Path, device: &str, orientation: &str, max_long: u32, shadow: bool, out: &Path) -> Result<(u32, u32)> {
        let m = bundled();
        let d = find(&m, device).ok_or_else(|| anyhow!("unknown device '{device}' (see `vs devices`)"))?;
        if !d.orientations.iter().any(|o| o == orientation) {
            bail!("{device} has no '{orientation}' view; it has {}", d.orientations.join(", "));
        }
        let o = Orientation::parse(orientation).ok_or_else(|| anyhow!("bad orientation {orientation}"))?;
        let img = image::open(screenshot).with_context(|| format!("reading {}", screenshot.display()))?.to_rgba8();
        let (iw, ih) = img.dimensions();
        // Native size has the screen at 1:1 screen pixels; scale so the long side fits max_long.
        let (nw, nh) = output_size(d, o, 1.0).map_err(|e| anyhow!(e))?;
        let scale = (max_long as f32 / nw.max(nh) as f32).min(1.0);
        let r = render(d, &Params { finish: 0, orientation: o, fit: Fit::Cover, scale, screenshot: Some(Image { rgba: img.as_raw(), w: iw, h: ih }) })
            .map_err(|e| anyhow!(e))?;
        let (data, w, h) = if shadow {
            let st = parse_style(r#"{"shadow":"soft","padding":0.06,"strength":0.55}"#).map_err(|e| anyhow!(e))?;
            compose(&r.data, r.width, r.height, &st).map_err(|e| anyhow!(e))?
        } else {
            (r.data, r.width, r.height)
        };
        if let Some(p) = out.parent() {
            std::fs::create_dir_all(p)?;
        }
        image::save_buffer(out, &data, w, h, image::ColorType::Rgba8)?;
        Ok((w, h))
    }
}

#[cfg(not(feature = "mockup"))]
mod imp {
    use super::*;
    const MSG: &str = "built without the `mockup` feature (needs /Volumes/MacX/projects/mockup next to this repo)";
    pub fn devices() -> Vec<DeviceInfo> {
        Vec::new()
    }
    pub fn render_png(_: &Path, _: &str, _: &str, _: u32, _: bool, _: &Path) -> Result<(u32, u32)> {
        bail!(MSG)
    }
}

pub use imp::{devices, render_png};

/// Cached render: key = file hash + device + orientation + size. Returns (png path in cache, w, h).
pub fn cached(screenshot: &Path, device: &str, orientation: &str, max_long: u32) -> Result<(PathBuf, u32, u32)> {
    let fh = crate::util::file_sha(screenshot)?;
    let key = crate::util::sha(&[fh.as_bytes(), device.as_bytes(), orientation.as_bytes(), max_long.to_string().as_bytes(), b"v1"]);
    let dir = crate::util::root()?.join(".cache/mockup");
    let png = dir.join(format!("{}.png", &key[..20]));
    if png.exists() {
        let (w, h) = image::image_dimensions(&png)?;
        return Ok((png, w, h));
    }
    let (w, h) = render_png(screenshot, device, orientation, max_long, true, &png)?;
    Ok((png, w, h))
}

/// Every `{"type":"mockup","screens":[...]}` visual gets `"shots"`: one rendered PNG per
/// screen x orientation, copied to studio/public/<public_rel>/mockup/. Screens are paths relative to
/// studio/public, relative to the project dir, or absolute.
pub fn resolve_scene(visual: &mut serde_json::Value, root: &Path, project_dir: &Path, public_dir: &Path, public_rel: &str, frame_long: u32) -> Result<()> {
    if visual.get("type").and_then(|t| t.as_str()) != Some("mockup") {
        return Ok(());
    }
    let device = visual.get("device").and_then(|v| v.as_str()).unwrap_or("galaxy-s24-ultra").to_string();
    let screens: Vec<String> = visual.get("screens").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
    if screens.is_empty() {
        bail!("mockup scene needs \"screens\"");
    }
    let known: Vec<String> = devices().into_iter().find(|d| d.id == device).map(|d| d.orientations).ok_or_else(|| anyhow!("unknown device '{device}' (see `vs devices`)"))?;
    let default: Vec<String> = if known.iter().any(|o| o == "right") { vec!["right".into(), "portrait".into(), "left".into()] } else { vec![known[0].clone()] };
    let mut orients: Vec<String> = visual.get("orientations").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or(default);
    orients.retain(|o| known.contains(o));
    if orients.is_empty() {
        orients.push(known[0].clone());
    }
    let studio_public = root.join("studio/public");
    let out_dir = public_dir.join("mockup");
    std::fs::create_dir_all(&out_dir)?;
    let mut shots = Vec::new();
    for (i, s) in screens.iter().enumerate() {
        let cands = [PathBuf::from(s), studio_public.join(s), project_dir.join(s)];
        let src = cands.iter().find(|p| p.is_file()).ok_or_else(|| anyhow!("screenshot not found: {s}"))?;
        // Several screens: one angle each, cycling (the scene shows one shot per screen).
        // One screen: every listed angle.
        let picked: Vec<&String> = if screens.len() > 1 { vec![&orients[i % orients.len()]] } else { orients.iter().collect() };
        for o in picked {
            let (png, w, h) = cached(src, &device, o, frame_long)?;
            let name = png.file_name().unwrap().to_string_lossy().to_string();
            std::fs::copy(&png, out_dir.join(&name))?;
            shots.push(Shot { src: format!("{public_rel}/mockup/{name}"), screen: i, orientation: o.clone(), w, h });
        }
    }
    crate::util::log(format!("mockup: {} shot(s) on {device}", shots.len()));
    visual["shots"] = serde_json::to_value(&shots)?;
    Ok(())
}
