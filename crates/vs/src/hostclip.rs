//! Per-video host clips: `"hostClip": "<file>"` on a scene's visual is a Gemini clip of the owner saying
//! that scene's exact line. The clip's speech is converted to the owner's voice with its timing unchanged
//! (scripts/host-voice.py), so the lips stay in sync, and the clip fills the frame for the scene.

use crate::audio::{self, Mono, SR};
use crate::util;
use anyhow::{anyhow, bail, Context, Result};
use std::path::{Path, PathBuf};
use std::process::Command;

pub struct HostClip {
    pub voice: Mono,
    /// Seconds into the source clip where the spoken line starts.
    from: f32,
    src: PathBuf,
}

/// First and last second of the line in a clip. Short room noises after the line are ignored.
fn speech_span(s: &[f32]) -> Option<(f32, f32)> {
    let win = (SR / 100) as usize;
    let r: Vec<f32> = s.chunks(win).map(|c| (c.iter().map(|x| x * x).sum::<f32>() / c.len() as f32).sqrt()).collect();
    let mut sorted = r.clone();
    sorted.sort_by(|a, b| a.total_cmp(b));
    let level = (sorted.get(sorted.len() * 97 / 100)? * 0.12).max(0.008);
    let mut runs: Vec<(usize, usize, f32)> = Vec::new();
    for (i, v) in r.iter().enumerate().filter(|(_, v)| **v > level) {
        match runs.last_mut() {
            Some(q) if i - q.1 <= 25 => {
                q.1 = i;
                q.2 += v * v;
            }
            _ => runs.push((i, i, v * v)),
        }
    }
    let big = runs.iter().map(|q| q.2).fold(0.0, f32::max);
    runs.retain(|q| q.2 > 0.04 * big);
    Some((runs.first()?.0 as f32 * 0.01, (runs.last()?.1 + 1) as f32 * 0.01))
}

/// Loads a scene's clip and returns the line in the owner's voice (cached by clip + voice sample).
pub fn load(visual: &serde_json::Value, root: &Path, project_dir: &Path, cache: &Path, voice_wav: &Path) -> Result<Option<HostClip>> {
    let Some(f) = visual.get("hostClip").and_then(|v| v.as_str()) else { return Ok(None) };
    let src = [PathBuf::from(f), root.join(f), project_dir.join(f)].into_iter().find(|p| p.is_file()).ok_or_else(|| anyhow!("host clip not found: {f}"))?;
    let dir = cache.join("host");
    std::fs::create_dir_all(&dir)?;
    let key = util::sha(&[util::file_sha(&src)?.as_bytes(), util::file_sha(voice_wav)?.as_bytes(), b"vc1"]);
    let raw = dir.join(format!("{key}-src.wav"));
    util::run_ffmpeg(&["-i", src.to_str().unwrap(), "-vn", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", raw.to_str().unwrap()])?;
    let all = audio::read_mono(&raw)?;
