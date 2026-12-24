//! Narration: cloned voice through the local VoxCPM2 engine (or macOS `say` for fast drafts).
//! Every sentence chunk is cached by a hash of text + voice sample + settings, so re-building a
//! project only synthesizes lines that changed. Chunks run in parallel (`--jobs`).

use crate::audio::{self, Mono, SR};
use crate::project::VoiceSettings;
use crate::util::{self, log};
use anyhow::{bail, Context, Result};
use rayon::prelude::*;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};

/// Error text when `VS_DEADLINE` (unix seconds) passes mid-narration: finished chunks stay cached and
/// `vs` exits with code 75 so the autopilot can resume the voice the next night.
pub const PAUSED: &str = "paused: VS_DEADLINE reached";

fn past_deadline() -> bool {
    let d = std::env::var("VS_DEADLINE").ok().and_then(|v| v.parse::<f64>().ok());
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs_f64()).unwrap_or(0.0);
    d.is_some_and(|d| now >= d)
}

fn pause_or(e: anyhow::Error, done: usize, n: usize) -> anyhow::Error {
    if e.to_string() == PAUSED {
        log(format!("voice paused at the deadline: {done}/{n} new chunk(s) cached this run, the rest next time"));
    }
    e
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Engine {
    /// Your cloned voice (VoxCPM2, local, slow on CPU).
    Clone,
    /// macOS `say`: instant, robotic; for iterating on visuals before the final voice.
    Draft,
}

pub struct Voice {
    engine: Engine,
    cli: PathBuf,
    base: PathBuf,
    acoustic: PathBuf,
    ref_wav: PathBuf,
    ref_short: PathBuf,
    ref_text: Option<String>,
    voice_key: String,
    cache: PathBuf,
}

impl Voice {
    /// `sample`: the project's `voice.sample` (a name in the voice folder, or a path); None = default voice.
    pub fn with_sample(engine: Engine, cache_root: &Path, sample: Option<&str>) -> Result<Self> {
        let dir = util::voxcpm_dir();
        let chosen = sample.map(|s| {
            let p = PathBuf::from(s);
            if p.is_absolute() || s.contains('/') {
                p
            } else if p.extension().is_some() {
                dir.join("voice").join(p)
            } else {
                dir.join("voice").join(format!("{s}.wav"))
            }
        });
        let sample = chosen.clone().unwrap_or_else(|| std::env::var("VOICE_WAV").map(PathBuf::from).unwrap_or_else(|_| dir.join("voice/me.wav")));
        let text_path = if chosen.is_some() {
            sample.with_extension("txt")
        } else {
            std::env::var("VOICE_TXT").map(PathBuf::from).unwrap_or_else(|_| sample.with_extension("txt"))
        };
        let cache = cache_root.join("tts");
        std::fs::create_dir_all(&cache)?;

        let (voice_key, ref_wav, ref_short, ref_text) = if engine == Engine::Clone {
            if !sample.exists() {
                bail!("voice sample not found: {} (set VOICE_WAV)", sample.display());
            }
            let key = util::file_sha(&sample)?;
            let ref_wav = cache_root.join(format!("voice/ref-{key}.wav"));
            if !ref_wav.exists() {
                std::fs::create_dir_all(ref_wav.parent().unwrap())?;
                log("preparing voice reference (mono 48 kHz, silence trimmed)");
                util::run_ffmpeg(&[
                    "-i",
                    sample.to_str().unwrap(),
                    "-ac",
                    "1",
                    "-ar",
                    "48000",
                    "-af",
                    "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse",
                    ref_wav.to_str().unwrap(),
                ])?;
            }
            let short = cache_root.join(format!("voice/ref-{key}-10s.wav"));
            if !short.exists() {
                util::run_ffmpeg(&["-i", ref_wav.to_str().unwrap(), "-t", "10", short.to_str().unwrap()])?;
            }
            let text = std::fs::read_to_string(&text_path).ok().map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
            (key, ref_wav, short, text)
        } else {
            ("say".to_string(), PathBuf::new(), PathBuf::new(), None)
        };

        Ok(Self {
            engine,
            cli: dir.join("engine/voxcpm2-cli"),
            base: dir.join("models/VoxCPM2-BaseLM-F16.gguf"),
            acoustic: dir.join("models/VoxCPM2-Acoustic-F16.gguf"),
            ref_wav,
            ref_short,
            ref_text,
            voice_key,
            cache,
        })
    }

    /// The 10 s reference of the voice sample.
    pub fn sample_wav(&self) -> &Path {
        &self.ref_short
    }

    fn chunk_key(&self, text: &str, s: &VoiceSettings) -> String {
        let mut settings = format!("{:?}|{}|{}|{}|{}", self.engine, s.timesteps, s.cfg, s.seed, s.clone);
        // Only non-default engines extend the key, so existing VoxCPM2 chunks stay cached.
        if self.engine == Engine::Clone && s.is_chatterbox() {
            settings.push_str(&format!("|chatterbox|{}|{}", s.lang.as_deref().unwrap_or("en"), s.preset.as_deref().unwrap_or("best")));
        }
        if self.engine == Engine::Clone && s.is_kokoro() {
            settings.push_str(&format!("|kokoro|{}", s.kokoro_speaker()));
        }
        util::sha(&[text.as_bytes(), self.voice_key.as_bytes(), settings.as_bytes(), b"v2"])
    }

    /// Synthesizes every scene's lines and returns one mono 48 kHz buffer per scene (None = silent).
    pub fn narrate(&self, lines: &[Option<String>], s: &VoiceSettings, jobs: usize) -> Result<Vec<Option<Mono>>> {
        // Flatten scenes -> sentence chunks so all of them share one job pool.
        let per_scene: Vec<Vec<String>> = lines
            .iter()
            .map(|l| l.as_deref().map(|t| split_chunks(&speakable(t, s.lang.as_deref()))).unwrap_or_default())
            .collect();
        let mut todo: Vec<(String, PathBuf)> = Vec::new();
        for chunk in per_scene.iter().flatten() {
            let path = self.cache.join(format!("{}.wav", self.chunk_key(chunk, s)));
            if !path.exists() && !todo.iter().any(|(_, p)| p == &path) {
                todo.push((chunk.clone(), path));
            }
        }
        let total = per_scene.iter().map(|v| v.len()).sum::<usize>();
        let engine_name = if self.engine == Engine::Clone && s.is_kokoro() {
            format!("Kokoro {}", s.kokoro_speaker())
        } else if self.engine == Engine::Clone && s.is_chatterbox() {
            format!("Chatterbox {} {}", s.lang.as_deref().unwrap_or("en"), s.preset.as_deref().unwrap_or("best"))
        } else {
            format!("{:?}", self.engine)
        };
        let shown_jobs = if self.engine == Engine::Draft { std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4) } else { jobs };
        log(format!(
            "voice ({}): {} chunk(s), {} cached, {} to synthesize with {} job(s)",
            engine_name,
            total,
            total - todo.len(),
            todo.len(),
            shown_jobs
        ));

        // `say` is light: use every core. VoxCPM2 is heavy (~4.7 GB each): respect --jobs.
        let jobs = if self.engine == Engine::Draft { std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4) } else { jobs };
        if self.engine == Engine::Clone && s.is_kokoro() && !todo.is_empty() {
            let t0 = std::time::Instant::now();
            self.kokoro(&todo, s)?;
            log(format!("  {} chunk(s) in {:.1}s", todo.len(), t0.elapsed().as_secs_f32()));
        }
        if self.engine == Engine::Clone && s.is_chatterbox() {
            // One process for every chunk: loading the model is the slow part.
            if !todo.is_empty() {
                let t0 = std::time::Instant::now();
                self.chatterbox(&todo, s)?;
                log(format!("  {} chunk(s) in {:.1}s", todo.len(), t0.elapsed().as_secs_f32()));
            }
        }
        let todo: Vec<(String, PathBuf)> = todo.into_iter().filter(|(_, p)| !p.exists()).collect();
        let done = AtomicUsize::new(0);
        let n = todo.len();
        let pool = rayon::ThreadPoolBuilder::new().num_threads(jobs.max(1)).build()?;
        pool.install(|| {
            todo.par_iter().try_for_each(|(text, path)| -> Result<()> {
                if past_deadline() {
                    bail!("{PAUSED}");
                }
                let t0 = std::time::Instant::now();
                self.synthesize(text, s, path)?;
                let k = done.fetch_add(1, Ordering::SeqCst) + 1;
                log(format!("  [{k}/{n}] {:.1}s  {}", t0.elapsed().as_secs_f32(), preview(text)));
                Ok(())
            })
        })
        .map_err(|e| pause_or(e, done.load(Ordering::SeqCst), n))?;

        per_scene
            .iter()
            .map(|chunks| {
                if chunks.is_empty() {
                    return Ok(None);
                }
                let mut out: Mono = Vec::new();
                for (i, c) in chunks.iter().enumerate() {
                    let path = self.tempo_chunk(&self.cache.join(format!("{}.wav", self.chunk_key(c, s))), s.tempo)?;
                    let samples = audio::trim_silence(&audio::read_mono(&path)?);
                    if i > 0 {
                        out.extend(std::iter::repeat(0.0).take((s.sentence_gap * SR as f32) as usize));
                    }
                    out.extend(samples);
                }
                Ok(Some(out))
            })
            .collect()
    }

    /// Chatterbox Multilingual (`/Volumes/MacX/Apps/Chatterbox`, env CHATTERBOX_DIR): all chunks in one run.
    fn chatterbox(&self, todo: &[(String, PathBuf)], s: &VoiceSettings) -> Result<()> {
        let dir = std::env::var("CHATTERBOX_DIR").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from("/Volumes/MacX/Apps/Chatterbox"));
        let py = dir.join(".venv/bin/python");
        if !py.exists() {
            bail!("Chatterbox not installed at {} (set CHATTERBOX_DIR)", dir.display());
        }
        let reference = if s.clone == "full" { &self.ref_wav } else { &self.ref_short };
        let mut cmd = Command::new(&py);
        cmd.arg(dir.join("say.py"))
            .args(["-r", reference.to_str().unwrap()])
            .args(["--lang", s.lang.as_deref().unwrap_or("en")])
            .args(["--seed", &s.seed.to_string()]);
        if s.preset.as_deref() == Some("fast") {
            cmd.arg("--fast");
        }
        for (text, out) in todo {
            cmd.args(["-t", text]).args(["-o", out.with_extension("raw.wav").to_str().unwrap()]);
        }
        let o = cmd.output().with_context(|| format!("running {}", py.display()))?;
        if !o.status.success() {
            bail!("chatterbox failed: {}", String::from_utf8_lossy(&o.stderr).lines().rev().take(15).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n"));
        }
        for (_, out) in todo {
            Self::normalize(out)?;
        }
        Ok(())
    }

    /// Kokoro-82M (`/Volumes/MacX/Apps/Kokoro`, env KOKORO_DIR): all chunks in one process, in batches so a
    /// long video streams progress and a stopped run keeps what it finished.
    fn kokoro(&self, todo: &[(String, PathBuf)], s: &VoiceSettings) -> Result<()> {
        let dir = std::env::var("KOKORO_DIR").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from("/Volumes/MacX/Apps/Kokoro"));
        let py = dir.join(".venv/bin/python");
        if !py.exists() {
            bail!("Kokoro not installed at {} (set KOKORO_DIR)", dir.display());
        }
        let n = todo.len();
        for (b, batch) in todo.chunks(12).enumerate() {
            if past_deadline() {
                return Err(pause_or(anyhow::anyhow!(PAUSED), b * 12, n));
            }
            let mut cmd = Command::new(&py);
            cmd.arg(dir.join("say.py")).args(["--voice", s.kokoro_speaker()]);
            for (text, out) in batch {
                cmd.args(["-t", text]).args(["-o", out.with_extension("raw.wav").to_str().unwrap()]);
            }
            let o = cmd.output().with_context(|| format!("running {}", py.display()))?;
            if !o.status.success() {
                bail!("kokoro failed: {}", String::from_utf8_lossy(&o.stderr).lines().rev().take(15).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n"));
            }
            for (_, out) in batch {
                Self::normalize(out)?;
            }
            log(format!("  [{}/{n}] kokoro", (b * 12 + batch.len()).min(n)));
        }
        Ok(())
    }

    /// The chunk time-stretched by `tempo` (pitch kept), cached next to it; the chunk itself when tempo is ~1.
    fn tempo_chunk(&self, path: &Path, tempo: Option<f32>) -> Result<PathBuf> {
        let t = tempo.unwrap_or(1.0).clamp(0.5, 2.0);
        if (t - 1.0).abs() < 0.005 {
            return Ok(path.to_path_buf());
        }
        let out = path.with_extension(format!("t{:.2}.wav", t));
        if !out.exists() {
            let tmp = out.with_extension("tmp.wav");
            util::run_ffmpeg(&["-i", path.to_str().unwrap(), "-af", &format!("atempo={t:.3}"), "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", tmp.to_str().unwrap()])?;
            std::fs::rename(&tmp, &out)?;
        }
        Ok(out)
    }

    /// Normalize `<out>.raw.wav` to the house format: mono, 48 kHz, 16 bit, at `out`.
    fn normalize(out: &Path) -> Result<()> {
        let raw = out.with_extension("raw.wav");
        if !raw.exists() {
            bail!("missing {}", raw.display());
        }
        let tmp = out.with_extension("tmp.wav");
        util::run_ffmpeg(&["-i", raw.to_str().unwrap(), "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", tmp.to_str().unwrap()])?;
        std::fs::rename(&tmp, out)?;
        let _ = std::fs::remove_file(raw);
        Ok(())
    }

    fn synthesize(&self, text: &str, s: &VoiceSettings, out: &Path) -> Result<()> {
        let raw = out.with_extension("raw.wav");
        match self.engine {
            Engine::Clone => {
                let mut cmd = Command::new(&self.cli);
                // The default (GPU) backend measured ~1.6x faster than --cpu on this Intel Mac.
                if std::env::var("VOXCPM_CPU").is_ok() {
                    cmd.arg("--cpu");
                }
                cmd.args(["-t", text]);
                match (&self.ref_text, s.clone.as_str()) {
                    (Some(t), "full") => cmd.args(["--prompt-wav", self.ref_wav.to_str().unwrap(), "--prompt-text", t]),
                    (None, "full") => cmd.args(["-r", self.ref_wav.to_str().unwrap()]),
                    _ => cmd.args(["-r", self.ref_short.to_str().unwrap()]),
                };
                cmd.args(["--timesteps", &s.timesteps.to_string()])
                    .args(["--cfg", &s.cfg.to_string()])
                    .args(["--seed", &s.seed.to_string()])
                    .args(["-o", raw.to_str().unwrap()])
                    .arg(&self.base)
                    .arg(&self.acoustic);
                let o = cmd.output().with_context(|| format!("running {}", self.cli.display()))?;
                if !o.status.success() || !raw.exists() {
                    bail!("voxcpm2-cli failed on {:?}: {}", preview(text), String::from_utf8_lossy(&o.stderr));
                }
            }
            Engine::Draft => {
                let aiff = out.with_extension("aiff");
                let o = Command::new("say").args(["-o", aiff.to_str().unwrap(), text]).output()?;
                if !o.status.success() {
                    bail!("say failed: {}", String::from_utf8_lossy(&o.stderr));
                }
                util::run_ffmpeg(&["-i", aiff.to_str().unwrap(), raw.to_str().unwrap()])?;
                let _ = std::fs::remove_file(aiff);
            }
        }
        Self::normalize(out)
    }
}

/// Splits text into sentence groups of at most ~250 characters; the model is stable on short input.
/// Text as the voice should read it. Swahili voices garble digits, so numbers become words ("1891" ->
/// "elfu moja mia nane tisini na moja"); captions keep the digits.
pub fn speakable(text: &str, lang: Option<&str>) -> String {
    if lang != Some("sw") || !text.contains(|c: char| c.is_ascii_digit()) {
        return text.to_string();
    }
    let c: Vec<char> = text.chars().collect();
    let digit = |i: usize| c.get(i).is_some_and(|x| x.is_ascii_digit());
    let (mut out, mut i) = (String::new(), 0);
    while i < c.len() {
        if !digit(i) {
            // a range: "1909-1913" -> "... hadi ..."
            if matches!(c[i], '-' | '\u{2013}') && i > 0 && digit(i - 1) && digit(i + 1) {
                out.push_str(" hadi ");
            } else {
                out.push(c[i]);
            }
            i += 1;
            continue;
        }
        let mut n = String::new();
        // "2,000" is one number; the comma in "1891, jeshi" is not part of it
        while digit(i) || (c.get(i) == Some(&',') && (1..4).all(|k| digit(i + k)) && !digit(i + 4)) {
            if c[i] != ',' {
                n.push(c[i]);
            }
            i += 1;
        }
        let mut words = n.parse().map(sw_number).unwrap_or(n);
        if c.get(i) == Some(&'.') && digit(i + 1) {
            words.push_str(" nukta");
            i += 1;
            while digit(i) {
                words.push_str(&format!(" {}", sw_number(c[i].to_digit(10).unwrap_or(0) as u64)));
                i += 1;
            }
        }
        if c.get(i) == Some(&'%') {
            words = format!("asilimia {words}");
            i += 1;
        }
        out.push_str(&words);
    }
    out
}

fn sw_number(n: u64) -> String {
    const ONES: [&str; 10] = ["sifuri", "moja", "mbili", "tatu", "nne", "tano", "sita", "saba", "nane", "tisa"];
    const TENS: [&str; 10] = ["", "kumi", "ishirini", "thelathini", "arobaini", "hamsini", "sitini", "sabini", "themanini", "tisini"];
    if n < 10 {
        return ONES[n as usize].into();
    }
    let mut parts: Vec<String> = Vec::new();
    let mut r = n;
    for (size, name) in [(1_000_000_000, "bilioni"), (1_000_000, "milioni"), (100_000, "laki"), (1000, "elfu"), (100, "mia")] {
        if r >= size {
            parts.push(format!("{name} {}", sw_number(r / size)));
            r %= size;
        }
    }
    if r >= 10 {
        parts.push(TENS[(r / 10) as usize].into());
        r %= 10;
    }
    if r > 0 {
        parts.push(format!("na {}", ONES[r as usize]));
    }
    parts.join(" ")
}

pub fn split_chunks(text: &str) -> Vec<String> {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut sentences = Vec::new();
    let mut cur = String::new();
    let chars: Vec<char> = text.chars().collect();
    for (i, c) in chars.iter().enumerate() {
        cur.push(*c);
        let end = matches!(c, '.' | '!' | '?') && chars.get(i + 1).map_or(true, |n| *n == ' ');
        if end {
            sentences.push(cur.trim().to_string());
            cur.clear();
        }
    }
    if !cur.trim().is_empty() {
        sentences.push(cur.trim().to_string());
    }
    let mut chunks: Vec<String> = Vec::new();
    for s in sentences {
        match chunks.last_mut() {
            Some(last) if last.len() + s.len() < 250 && last.len() < 120 => {
                last.push(' ');
                last.push_str(&s);
            }
            _ => chunks.push(s),
        }
    }
    chunks
}

fn preview(t: &str) -> String {
    let p: String = t.chars().take(60).collect();
    if t.chars().count() > 60 {
        format!("{p}…")
    } else {
        p
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn swahili_numbers_are_spoken_as_words() {
        let sw = |t| speakable(t, Some("sw"));
        assert_eq!(sw("Mwaka 1891, jeshi"), "Mwaka elfu moja mia nane tisini na moja, jeshi");
        assert_eq!(sw("Mwaka 1954."), "Mwaka elfu moja mia tisa hamsini na nne.");
        assert_eq!(sw("Mwaka 1905 na 2026"), "Mwaka elfu moja mia tisa na tano na elfu mbili ishirini na sita");
        assert_eq!(sw("hekta 2,000 na watu 75,000"), "hekta elfu mbili na watu elfu sabini na tano");
        assert_eq!(sw("1909-1913, mita 13.27, 40%"), "elfu moja mia tisa na tisa hadi elfu moja mia tisa kumi na tatu, mita kumi na tatu nukta mbili saba, asilimia arobaini");
        assert_eq!(speakable("In 1891", None), "In 1891");
    }
}
