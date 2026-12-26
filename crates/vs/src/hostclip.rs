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

/// Fails unless the file is a playable video with at least a second of speech.
pub fn check(src: &Path) -> Result<()> {
    let raw = std::env::temp_dir().join(format!("vs-hostcheck-{}.wav", std::process::id()));
    let r = util::run_ffmpeg(&["-i", src.to_str().context("bad path")?, "-map", "0:v:0", "-frames:v", "1", "-f", "null", "-", "-map", "0:a:0", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", raw.to_str().unwrap()])
        .and_then(|_| audio::read_mono(&raw));
    let _ = std::fs::remove_file(&raw);
    match speech_span(&r?) {
        Some((a, b)) if b - a >= 1.0 => Ok(()),
        _ => bail!("the clip has no speech"),
    }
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
    let (a, b) = speech_span(&all).ok_or_else(|| anyhow!("no speech in {f}"))?;
    let (from, to) = ((a - 0.06).max(0.0), (b + 0.12).min(all.len() as f32 / SR as f32));
    let done = dir.join(format!("{key}.wav"));
    if !done.exists() {
        util::log(format!("host clip: converting {:.1}s of speech to the owner's voice ({f})", to - from));
        audio::write_mono(&raw, &all[(from * SR as f32) as usize..(to * SR as f32) as usize])?;
        let cb = std::env::var("CHATTERBOX_DIR").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from("/Volumes/MacX/Apps/Chatterbox"));
        let part = dir.join(format!("{key}-24k.wav"));
        let st = Command::new(cb.join(".venv/bin/python")).arg(root.join("scripts/host-voice.py")).arg(&raw).arg(&part).arg("--ref").arg(voice_wav).status().context("running host-voice.py")?;
        if !st.success() {
            bail!("voice conversion failed for {f}");
        }
        let tmp = dir.join(format!("{key}-tmp.wav"));
        util::run_ffmpeg(&["-i", part.to_str().unwrap(), "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", tmp.to_str().unwrap()])?;
        std::fs::rename(&tmp, &done)?;
        let _ = std::fs::remove_file(&part);
    }
    let _ = std::fs::remove_file(&raw);
    Ok(Some(HostClip { voice: audio::read_mono(&done)?, from, src }))
}

/// Writes the silent picture for the scene (`lead` = seconds before the voice) and points the visual at it.
pub fn place(c: &HostClip, visual: &mut serde_json::Value, index: usize, lead: f32, dur: f32, fps: u32, public_dir: &Path, public_rel: &str) -> Result<()> {
    let name = format!("host-{index}.mp4");
    let start = (c.from - lead).max(0.0);
    // Hold the first / last picture if the clip is shorter than the scene.
    let vf = format!("fps={fps},tpad=start_mode=clone:start_duration={:.3}:stop_mode=clone:stop_duration=5", (lead - c.from).max(0.0));
    util::run_ffmpeg(&[
        "-ss", &format!("{start:.3}"), "-i", c.src.to_str().unwrap(), "-an", "-vf", &vf, "-t", &format!("{:.3}", dur + 0.1),
        "-c:v", "libx264", "-crf", "15", "-g", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart", public_dir.join(&name).to_str().unwrap(),
    ])?;
    visual["hostVideo"] = serde_json::json!(format!("{public_rel}/{name}"));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn span_ignores_noise_after_the_line() {
        let mut s = vec![0.0f32; SR as usize * 6];
        let mut tone = |a: f32, b: f32, v: f32| (((a * SR as f32) as usize)..((b * SR as f32) as usize)).for_each(|i| s[i] = v * (i as f32 * 0.05).sin());
        tone(1.0, 2.5, 0.3);
        tone(3.0, 4.0, 0.3); // a pause inside the line is kept
        tone(5.0, 5.04, 0.1); // crackle
        let (a, b) = speech_span(&s).unwrap();
        assert!((a - 1.0).abs() < 0.03 && (b - 4.0).abs() < 0.03, "{a} {b}");
    }
}
