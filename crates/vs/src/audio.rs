//! Audio in plain Rust: WAV I/O, silence trimming, the per-frame mouth envelope that drives the
//! avatar's lip-sync, and word timing for captions (energy-guided forced alignment).

use anyhow::{Context, Result};
use std::path::Path;

pub const SR: u32 = 48_000;
pub type Mono = Vec<f32>;

pub fn read_mono(path: &Path) -> Result<Mono> {
    let mut r = hound::WavReader::open(path).with_context(|| format!("opening {}", path.display()))?;
    let spec = r.spec();
    let ch = spec.channels as usize;
    let raw: Vec<f32> = match spec.sample_format {
        hound::SampleFormat::Float => r.samples::<f32>().collect::<Result<_, _>>()?,
        hound::SampleFormat::Int => {
            let scale = 1.0 / (1i64 << (spec.bits_per_sample - 1)) as f32;
            r.samples::<i32>().map(|s| s.map(|v| v as f32 * scale)).collect::<Result<_, _>>()?
        }
    };
    Ok(raw.chunks(ch).map(|f| f.iter().sum::<f32>() / ch as f32).collect())
}

pub fn write_mono(path: &Path, samples: &[f32]) -> Result<()> {
    let spec = hound::WavSpec { channels: 1, sample_rate: SR, bits_per_sample: 16, sample_format: hound::SampleFormat::Int };
    let mut w = hound::WavWriter::create(path, spec)?;
    for s in samples {
        w.write_sample((s.clamp(-1.0, 1.0) * 32767.0) as i16)?;
    }
    w.finalize()?;
    Ok(())
}

/// RMS per window of `win` samples.
fn rms_frames(s: &[f32], win: usize) -> Vec<f32> {
    s.chunks(win)
        .map(|c| (c.iter().map(|x| x * x).sum::<f32>() / c.len().max(1) as f32).sqrt())
        .collect()
}

fn db(x: f32) -> f32 {
    20.0 * (x.max(1e-6)).log10()
}

/// Cuts leading/trailing silence (below -42 dBFS in 10 ms windows), keeping 40 ms of air.
pub fn trim_silence(s: &[f32]) -> Mono {
    let win = (SR / 100) as usize;
    let r = rms_frames(s, win);
    let loud = |v: &f32| db(*v) > -42.0;
    let (Some(a), Some(b)) = (r.iter().position(loud), r.iter().rposition(loud)) else {
        return s.to_vec();
    };
    let pad = 4;
    let start = a.saturating_sub(pad) * win;
    let end = ((b + 1 + pad) * win).min(s.len());
    s[start..end].to_vec()
}

/// Mouth openness 0..100 for every video frame. The scale adapts to the narration's own loudness
/// (voiced-frame percentiles), so syllables open and close the mouth instead of loud speech pinning
/// it at 100. Fast attack, slower release.
pub fn mouth_envelope(s: &[f32], fps: u32, frames: u32) -> Vec<u8> {
    let hop = SR as f32 / fps as f32;
    let dbs: Vec<f32> = (0..frames)
        .map(|f| {
            let c = (f as f32 * hop) as usize;
            let a = c.saturating_sub(hop as usize / 2);
            let b = (c + hop as usize / 2).min(s.len());
            let v = if a < b { (s[a..b].iter().map(|x| x * x).sum::<f32>() / (b - a) as f32).sqrt() } else { 0.0 };
            db(v)
        })
        .collect();
    let mut voiced: Vec<f32> = dbs.iter().copied().filter(|d| *d > -45.0).collect();
    voiced.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let pct = |p: f32| voiced.get(((voiced.len() as f32 - 1.0) * p) as usize).copied();
    let (lo, hi) = match (pct(0.5), pct(0.97)) {
        (Some(mid), Some(top)) => ((mid - 16.0).max(-48.0), top + 1.0),
        _ => (-46.0, -16.0),
    };
    let mut level = 0.0f32;
    dbs.iter()
        .map(|&d| {
            let target = ((d - lo) / (hi - lo).max(6.0)).clamp(0.0, 1.0).powf(1.3);
            level = if target > level { level + (target - level) * 0.75 } else { level + (target - level) * 0.45 };
            (level * 100.0).round() as u8
        })
        .collect()
}

/// Lip shape 0..100 for every video frame: high = spread lips ("ee", "i"), low = rounded ("oo",
/// "w"), 50 = neutral or silent. Estimated from the second formant: a pre-emphasised, smoothed
/// spectrum (Goertzel bins, 200..3200 Hz) around each frame, peak picked in the F2 range.
pub fn mouth_shape(s: &[f32], fps: u32, frames: u32) -> Vec<u8> {
    use rayon::prelude::*;
    const WIN: usize = 1536;
    let freqs: Vec<f32> = (0..61).map(|k| 200.0 + 50.0 * k as f32).collect();
    let coefs: Vec<f32> = freqs.iter().map(|f| 2.0 * (2.0 * std::f32::consts::PI * f / SR as f32).cos()).collect();
    let hann: Vec<f32> = (0..WIN).map(|n| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * n as f32 / (WIN - 1) as f32).cos()).collect();
    let hop = SR as f32 / fps as f32;
    let raw: Vec<f32> = (0..frames)
        .into_par_iter()
        .map(|f| {
            let c = (f as f32 * hop + hop / 2.0) as usize;
            let a = c.saturating_sub(WIN / 2);
            if a + WIN + 1 > s.len() {
                return 0.5;
            }
            let x: Vec<f32> = (0..WIN).map(|n| (s[a + n + 1] - 0.95 * s[a + n]) * hann[n]).collect();
            let rms = (s[a..a + WIN].iter().map(|v| v * v).sum::<f32>() / WIN as f32).sqrt();
            if db(rms) < -38.0 {
                return 0.5;
            }
            let pow: Vec<f32> = coefs
                .iter()
                .map(|&co| {
                    let (mut s1, mut s2) = (0.0f32, 0.0f32);
                    for &v in &x {
                        let s0 = v + co * s1 - s2;
                        s2 = s1;
                        s1 = s0;
                    }
                    s1 * s1 + s2 * s2 - co * s1 * s2
                })
                .collect();
            // Smooth over +-150 Hz so single harmonics don't win.
            let sm: Vec<f32> = (0..pow.len())
                .map(|k| {
                    let (lo, hi) = (k.saturating_sub(3), (k + 4).min(pow.len()));
                    pow[lo..hi].iter().sum::<f32>() / (hi - lo) as f32
                })
                .collect();
            let peak = |lo: f32, hi: f32| {
                let mut best = (lo, 0.0f32);
                for (k, &p) in sm.iter().enumerate() {
                    if freqs[k] >= lo && freqs[k] <= hi && p > best.1 {
                        best = (freqs[k], p);
                    }
                }
                best
            };
            let (f2, p2) = peak(950.0, 2900.0);
            let (_, p1) = peak(250.0, 950.0);
            // F2 weak relative to the low band means a back/rounded vowel even if the pick is noisy.
            let conf = (p2 / p1.max(1e-12)).sqrt().clamp(0.0, 1.0);
            let spread = ((f2 - 1100.0) / 1100.0).clamp(0.0, 1.0);
            0.5 + (spread - 0.5) * (0.4 + 0.6 * conf)
        })
        .collect();
    (0..raw.len())
        .map(|i| {
            let (lo, hi) = (i.saturating_sub(1), (i + 2).min(raw.len()));
            let v = raw[lo..hi].iter().sum::<f32>() / (hi - lo) as f32;
            (v * 100.0).round().clamp(0.0, 100.0) as u8
        })
        .collect()
}

/// Distributes the words of `text` over the voiced parts of `s` (scene-local seconds).
/// Words are weighted by length (+ a bonus after punctuation), mapped onto the timeline of
/// voiced 10 ms windows only, so no word lands inside a pause.
pub fn align_words(text: &str, s: &[f32]) -> Vec<(String, f32, f32)> {
    let words: Vec<&str> = text.split_whitespace().collect();
    if words.is_empty() {
        return vec![];
    }
    let win = (SR / 100) as usize;
    let r = rms_frames(s, win);
    let peak = r.iter().cloned().fold(0.0f32, f32::max);
    let thresh = (peak * 0.08).max(10f32.powf(-40.0 / 20.0));
    let mut voiced: Vec<bool> = r.iter().map(|v| *v > thresh).collect();
    // Close tiny gaps (< 80 ms) inside words.
    let mut i = 0;
    while i < voiced.len() {
        if !voiced[i] {
            let j = (i..voiced.len()).find(|&k| voiced[k]).unwrap_or(voiced.len());
            if i > 0 && j < voiced.len() && j - i < 8 {
                voiced[i..j].iter_mut().for_each(|v| *v = true);
            }
            i = j;
        } else {
            i += 1;
        }
    }
    let idx: Vec<usize> = voiced.iter().enumerate().filter(|(_, v)| **v).map(|(i, _)| i).collect();
    if idx.is_empty() {
        let d = s.len() as f32 / SR as f32 / words.len() as f32;
        return words.iter().enumerate().map(|(i, w)| (w.to_string(), i as f32 * d, (i + 1) as f32 * d)).collect();
    }
    let weights: Vec<f32> = words
        .iter()
        .map(|w| {
            let letters = w.chars().filter(|c| c.is_alphanumeric()).count().max(1) as f32;
            letters + 1.5
        })
        .collect();
    let total: f32 = weights.iter().sum();
    let n = idx.len() as f32;
    let at = |pos: f32| -> f32 {
        let k = (pos.clamp(0.0, n - 1.0)) as usize;
        idx[k] as f32 * 0.01
    };
    let mut acc = 0.0;
    words
        .iter()
        .zip(weights)
        .map(|(w, wt)| {
            let a = acc / total * n;
            acc += wt;
            let b = acc / total * n;
            (w.to_string(), at(a), at(b - 1.0) + 0.01)
        })
        .collect()
}

#[cfg(test)]
mod shape_tests {
    use super::*;

    fn vowel(f1: f32, f2: f32) -> Vec<f32> {
        // Harmonics of 120 Hz, shaped by two formant peaks.
        (0..SR as usize)
            .map(|n| {
                let t = n as f32 / SR as f32;
                (1..28)
                    .map(|h| {
                        let f = 120.0 * h as f32;
                        let g = (-((f - f1) / 120.0).powi(2)).exp() + (-((f - f2) / 160.0).powi(2)).exp() * 0.6;
                        g * (2.0 * std::f32::consts::PI * f * t).sin()
                    })
                    .sum::<f32>()
                    * 0.1
            })
            .collect()
    }

    #[test]
    fn ee_is_wider_than_oo() {
        let ee = mouth_shape(&vowel(300.0, 2300.0), 30, 20);
        let oo = mouth_shape(&vowel(320.0, 800.0), 30, 20);
        assert!(ee[10] > 65, "ee {}", ee[10]);
        assert!(oo[10] < 45, "oo {}", oo[10]);
        assert_eq!(mouth_shape(&vec![0.0; SR as usize], 30, 20)[10], 50);
    }
}

