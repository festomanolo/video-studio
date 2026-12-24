//! `vs build`: project.json -> narration, lip-sync, captions, assets -> timeline.json for Remotion.
//! `vs render`: timeline.json -> MP4 through Remotion (React frames, rendered in parallel).

use crate::audio::{self, SR};
use crate::openverse;
use crate::project::*;
use crate::tts::{Engine, Voice};
use crate::util::{self, log};
use anyhow::{bail, Context, Result};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;

pub struct Paths {
    pub root: PathBuf,
    pub project_dir: PathBuf,
    pub public_dir: PathBuf,
    /// Path of the public dir relative to studio/public (what React's staticFile() takes).
    pub public_rel: String,
    pub cache: PathBuf,
}

pub fn resolve(target: &str) -> Result<(Project, Paths)> {
    let root = util::root()?;
    let file = {
        let p = PathBuf::from(target);
        if p.is_file() {
            p
        } else if p.join("project.json").is_file() {
            p.join("project.json")
        } else {
            root.join("projects").join(target).join("project.json")
        }
    };
    let project: Project = serde_json::from_slice(&std::fs::read(&file).with_context(|| format!("reading {}", file.display()))?)
        .with_context(|| format!("parsing {}", file.display()))?;
    if project.id.is_empty() || !project.id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') {
        bail!("project id must be [a-z0-9-]: {:?}", project.id);
    }
    let public_rel = format!("p/{}", project.id);
    let paths = Paths {
        project_dir: file.parent().unwrap().to_path_buf(),
        public_dir: root.join("studio/public").join(&public_rel),
        public_rel,
        cache: root.join(".cache"),
        root,
    };
    Ok((project, paths))
}

/// Language versions of a project: project.json `translations` {"sw": {scenes: [{say?, visual?}], social?, caption?, voice?}}
/// becomes `project.<lang>.json` next to it (id `<id>-<lang>`, so it renders to `out/<id>-<lang>.mp4`). Scenes keep their
/// order and visuals; `say` is replaced and the given `visual` keys override the original ones. The voice is Chatterbox
/// cloning the `voice/<lang>.wav` sample unless `voice` says otherwise. Returns the written files.
pub fn write_variants(target: &str) -> Result<Vec<PathBuf>> {
    let (_, paths) = resolve(target)?;
    let file = paths.project_dir.join("project.json");
    let base: Value = serde_json::from_slice(&std::fs::read(&file)?)?;
    let mut out = Vec::new();
    for (lang, tr) in base["translations"].as_object().into_iter().flatten() {
        anyhow::ensure!(!lang.is_empty() && lang.chars().all(|c| c.is_ascii_lowercase()), "translation key must be a language code like \"sw\": {lang:?}");
        let scenes = base["scenes"].as_array().cloned().unwrap_or_default();
        let tr_scenes = tr["scenes"].as_array().cloned().unwrap_or_default();
        anyhow::ensure!(tr_scenes.len() == scenes.len(), "translations.{lang} has {} scenes, the project has {}", tr_scenes.len(), scenes.len());
        let mut v = base.clone();
        v.as_object_mut().unwrap().remove("translations");
        v["id"] = json!(format!("{}-{lang}", base["id"].as_str().unwrap_or("")));
        for (s, t) in v["scenes"].as_array_mut().unwrap().iter_mut().zip(&tr_scenes) {
            // A host clip speaks the original language; a translation shows its own clip or the normal scene.
            if let Some(o) = s["visual"].as_object_mut() {
                o.remove("hostClip");
            }
            if let Some(say) = t.get("say") {
                s["say"] = say.clone();
            }
            for (k, x) in t["visual"].as_object().into_iter().flatten() {
                s["visual"][k] = x.clone();
            }
        }
        if !v["voice"].is_object() {
            v["voice"] = json!({});
        }
        // Chatterbox Multilingual (has a language setting) sounded better than VoxCPM2 for Swahili in a side-by-side test.
        v["voice"]["engine"] = json!("chatterbox");
        v["voice"]["sample"] = json!(lang);
        v["voice"]["lang"] = json!(lang);
        for (k, x) in tr["voice"].as_object().into_iter().flatten() {
            v["voice"][k] = x.clone();
        }
        for k in ["social", "caption"] {
            if let Some(x) = tr.get(k) {
                v[k] = x.clone();
            }
        }
        let dest = paths.project_dir.join(format!("project.{lang}.json"));
        std::fs::write(&dest, serde_json::to_vec_pretty(&v)?)?;
        out.push(dest);
    }
    Ok(out)
}

pub fn build(target: &str, engine: Engine, jobs: usize, offline: bool) -> Result<PathBuf> {
    let t0 = Instant::now();
    let (project, paths) = resolve(target)?;
    std::fs::create_dir_all(&paths.public_dir)?;
    let fps = project.fps;
    let (width, height) = dimensions(&project.format);
    log(format!("building {} ({} {}x{} @ {fps} fps, {} scenes)", project.id, project.mode, width, height, project.scenes.len()));

    // 1. Narration, one buffer per scene, cached per sentence.
    let voice = Voice::with_sample(engine, &paths.cache, project.voice.sample.as_deref())?;
    let lines: Vec<Option<String>> = project
        .scenes
        .iter()
        .map(|s| s.say.clone().filter(|t| !t.trim().is_empty()))
        .collect();
    // Scenes with a Gemini clip of the owner bring their own speech (hostclip.rs).
    let mut clips = Vec::new();
    for s in &project.scenes {
        clips.push(crate::hostclip::load(&s.visual, &paths.root, &paths.project_dir, &paths.cache, voice.sample_wav())?);
    }
    let spoken: Vec<Option<String>> = lines.iter().zip(&clips).map(|(l, c)| if c.is_some() { None } else { l.clone() }).collect();
    let mut buffers = voice.narrate(&spoken, &project.voice, jobs)?;
    for (b, c) in buffers.iter_mut().zip(&clips) {
        if let Some(c) = c {
            *b = Some(c.voice.clone());
        }
    }

    // 2. Scene timing from the speech lengths.
    const LEAD: f32 = 0.18;
    const TAIL: f32 = 0.42;
    let mut cursor = 0.0f32;
    let mut narration: Vec<f32> = Vec::new();
    let mut scenes = Vec::new();
    let mut words = Vec::new();
    for (i, (spec, buf)) in project.scenes.iter().zip(&buffers).enumerate() {
        let start = cursor;
        let (speech_start, speech_end, mut end) = match buf {
            Some(b) => {
                let ss = start + LEAD;
                let se = ss + b.len() as f32 / SR as f32;
                let at = (ss * SR as f32) as usize;
                if narration.len() < at + b.len() {
                    narration.resize(at + b.len(), 0.0);
                }
                narration[at..at + b.len()].iter_mut().zip(b).for_each(|(d, s)| *d += s);
                for (w, a, e) in audio::align_words(spec.say.as_deref().unwrap_or(""), b, project.voice.lang.as_deref()) {
                    words.push(Word { text: w, start: ss + a, end: ss + e, scene: i });
                }
                (Some(ss), Some(se), se + TAIL)
            }
            None => (None, None, start + 2.5),
        };
        // Formats that keep going after the voice stops: quiz countdown + reveal, vote bars.
        let after_speech = match spec.visual.get("type").and_then(|t| t.as_str()) {
            Some("quiz") => spec.visual.get("countdown").and_then(|c| c.as_f64()).unwrap_or(3.0) as f32 + 1.6,
            Some("wyr") => 2.2,
            Some("outro") => 1.0,
            _ => 0.0,
        };
        if after_speech > 0.0 {
            end = speech_end.unwrap_or(start) + after_speech;
        }
        if let Some(h) = spec.hold {
            end = end.max(start + h);
        }
        // Snap scene boundaries to whole frames so React and audio agree exactly.
        end = (end * fps as f32).round() / fps as f32;
        scenes.push(TimedScene { index: i, start, end, speech_start, speech_end, say: spec.say.clone(), visual: spec.visual.clone() });
        cursor = end;
    }
    for (i, (s, c)) in scenes.iter_mut().zip(&clips).enumerate() {
        if let Some(c) = c {
            crate::hostclip::place(c, &mut s.visual, i, LEAD, s.end - s.start, fps, &paths.public_dir, &paths.public_rel)?;
        }
    }
    let duration = cursor;
    let frames = (duration * fps as f32).ceil() as u32;

    // 3. Master the narration (same chain as VoxCPM2's podcast.sh, at a social-media -14 LUFS).
    let narration_file = if narration.is_empty() {
        None
    } else {
        narration.resize((duration * SR as f32) as usize + SR as usize, 0.0);
        let raw = paths.public_dir.join("narration.raw.wav");
        let master = paths.public_dir.join("narration.wav");
        audio::write_mono(&raw, &narration)?;
        util::run_ffmpeg(&[
            "-i",
            raw.to_str().unwrap(),
            "-af",
            "highpass=f=70,equalizer=f=110:t=q:w=1.0:g=3,equalizer=f=320:t=q:w=1.2:g=-2.5,equalizer=f=3200:t=q:w=1.0:g=2,equalizer=f=7000:t=q:w=2.0:g=-2,acompressor=threshold=-20dB:ratio=3:attack=10:release=150:makeup=2,loudnorm=I=-14:TP=-1.5:LRA=7",
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            master.to_str().unwrap(),
        ])?;
        let _ = std::fs::remove_file(raw);
        Some(master)
    };
    let mouth = match &narration_file {
        Some(f) => audio::mouth_envelope(&audio::read_mono(f)?, fps, frames),
        None => vec![0; frames as usize],
    };

    // 4. Openverse assets: music bed, background, per-scene images.
    let mut credits: Vec<Credit> = Vec::new();
    let ov = if offline { None } else { Some(openverse::Client::new(&paths.cache)?) };
    let aspect = match project.format.as_str() {
        "landscape" => "wide",
        "square" => "square",
        _ => "tall",
    };
    let music = match &project.music {
        Some(m) => {
            let file = if let Some(f) = &m.file {
                let src = if Path::new(f).is_absolute() { PathBuf::from(f) } else { paths.project_dir.join(f) };
                let ext = src.extension().and_then(|e| e.to_str()).unwrap_or("mp3");
                let dest = paths.public_dir.join(format!("music.{ext}"));
                std::fs::copy(&src, &dest).with_context(|| format!("copying {}", src.display()))?;
                Some(dest)
            } else if let (Some(q), Some(ov)) = (&m.query, &ov) {
                match ov.music(q, duration, &paths.public_dir) {
                    Ok((p, c)) => {
                        credits.push(c);
                        Some(p)
                    }
                    Err(e) => {
                        log(format!("music skipped: {e}"));
                        None
                    }
                }
            } else {
                None
            };
            file.map(|f| {
                let level = m.under.and_then(|u| util::loudness(&f).map(|l| bed_volume(l, u)));
                MusicTrack { src: rel(&paths, &f), volume: level.unwrap_or(m.volume) }
            })
        }
        None => None,
    };
    let background = match (&project.background_query, &ov) {
        (Some(q), Some(ov)) => match ov.image(q, aspect, &paths.public_dir, "background") {
            Ok((p, c)) => {
                credits.push(c);
                Some(rel(&paths, &p))
            }
            Err(e) => {
                log(format!("background skipped: {e}"));
                None
            }
        },
        _ => None,
    };
    // Real footage of the thing a scene talks about (`footage` visuals, Pexels), then every imageQuery
    // (Wikimedia Commons first for real objects, Openverse as the fallback).
    if !offline {
        let key = paths.project_dir.file_name().map(|f| f.to_string_lossy().to_string()).unwrap_or_else(|| project.id.clone());
        resolve_footage(&mut scenes, &key, aspect, &paths, &mut credits);
        let mut n = 0;
        for s in scenes.iter_mut() {
            resolve_images(&mut s.visual, ov.as_ref(), aspect, &paths, &mut credits, &mut n);
        }
    }
    // A photograph behind each scene, and a theme that differs from the last video's.
    let key = paths.project_dir.file_name().map(|f| f.to_string_lossy().to_string()).unwrap_or_else(|| project.id.clone());
    let photos = crate::scenery::enabled(&project) && ov.is_some();
    if let (true, Some(ov)) = (photos, &ov) {
        crate::scenery::resolve(&mut scenes, &key, ov, aspect, &paths.root, &paths.public_dir, &paths.public_rel, &mut credits);
    }
    // Device mockups from uploaded screenshots (rendered natively, cached in .cache/mockup).
    for s in scenes.iter_mut() {
        crate::mockup::resolve_scene(&mut s.visual, &paths.root, &paths.project_dir, &paths.public_dir, &paths.public_rel, width.max(height))?;
    }
    // Product screens (walkthrough / duo / wall) from the shared screenshot folder.
    if let Some(product) = &project.product {
        let mut vs: Vec<&mut serde_json::Value> = scenes.iter_mut().map(|s| &mut s.visual).collect();
        crate::product::resolve(product, &mut vs, &paths.public_dir, &paths.public_rel, width.max(height))?;
    }

    // Colours: "palette": "auto" samples the screenshots these scenes show (palette.rs).
    let palette = {
        let vis: Vec<&serde_json::Value> = scenes.iter().map(|s| &s.visual).collect();
        crate::palette::resolve(project.palette.as_ref(), &vis, &paths.root.join("studio/public"))
    };

    // Credits next to the project, ready to paste into the post description.
    if !credits.is_empty() {
        let txt: String = credits
            .iter()
            .map(|c| {
                format!(
                    "{} \"{}\" by {} ({}{}) {}\n",
                    c.kind,
                    c.title,
                    c.creator.as_deref().unwrap_or("unknown"),
                    c.license,
                    c.license_url.as_ref().map(|u| format!(", {u}")).unwrap_or_default(),
                    c.source_url.as_deref().unwrap_or("")
                )
            })
            .collect();
        std::fs::write(paths.project_dir.join("credits.txt"), txt)?;
    }

    let timeline = Timeline {
        id: project.id.clone(),
        mode: project.mode.clone(),
        format: project.format.clone(),
        template: project.template.clone(),
        fps,
        width,
        height,
        duration_in_frames: frames,
        theme: if photos && project.palette.is_none() { Some(crate::scenery::theme_for(&key)) } else { project.theme.clone() },
        palette,
        style: project.style.clone(),
        narration: narration_file.as_ref().map(|f| rel(&paths, f)),
        music,
        background,
        avatar: project.avatar.clone(),
        fx: project.fx.clone(),
        mouth,
        words,
        scenes,
        credits,
    };
    let out = paths.public_dir.join("timeline.json");
    std::fs::write(&out, serde_json::to_vec(&timeline)?)?;
    log(format!("timeline: {} ({duration:.1}s, {frames} frames) in {:.1}s", out.display(), t0.elapsed().as_secs_f32()));
    Ok(out)
}

fn rel(paths: &Paths, f: &Path) -> String {
    format!("{}/{}", paths.public_rel, f.file_name().unwrap().to_string_lossy())
}

/// Volume that puts a track of `lufs` loudness `under` dB below the -14 LUFS narration. Video.tsx plays the bed
/// at 0.6 of its volume while the narrator speaks.
fn bed_volume(lufs: f32, under: f32) -> f32 {
    (10f32.powf((-14.0 - under.clamp(8.0, 40.0) - lufs) / 20.0) / 0.6).clamp(0.01, 1.0)
}

/// Any `"imageQuery": "..."` inside a visual becomes `"image": "p/<id>/img-N.jpg"`: a real photo from
/// Wikimedia Commons when one is free to use, otherwise Openverse.
fn resolve_images(v: &mut Value, ov: Option<&openverse::Client>, aspect: &str, paths: &Paths, credits: &mut Vec<Credit>, n: &mut usize) {
    match v {
        Value::Object(map) => {
            if let Some(Value::String(q)) = map.get("imageQuery").cloned() {
                if !map.contains_key("image") {
                    *n += 1;
                    let stem = format!("img-{n}");
                    let found = crate::realmedia::commons_photo(&paths.cache, &q, &paths.public_dir, &stem, &Default::default())
                        .map(|(p, c, _, _)| (p, c))
                        .or_else(|| ov.and_then(|ov| ov.image(&q, aspect, &paths.public_dir, &stem).map_err(|e| log(format!("image {q:?} skipped: {e}"))).ok()));
                    if let Some((p, c)) = found {
                        credits.push(c);
                        map.insert("image".into(), Value::String(rel(paths, &p)));
                    }
                }
            }
            // A toon scene's `photo` names one exact Commons file: a wrong picture is worse than none, so no fallback.
            if let Some(Value::String(f)) = map.get("commons").cloned() {
                *n += 1;
                let found = f.starts_with("File:").then(|| crate::realmedia::commons_photo(&paths.cache, &f, &paths.public_dir, &format!("img-{n}"), &Default::default())).flatten();
                match found {
                    Some((p, c, _, _)) => {
                        credits.push(c);
                        map.insert("image".into(), Value::String(rel(paths, &p)));
                    }
                    None => log(format!("photo {f:?} skipped: not a free Commons file of 600 px or more")),
                }
            }
            for (_, child) in map.iter_mut() {
                resolve_images(child, ov, aspect, paths, credits, n);
            }
        }
        Value::Array(items) => items.iter_mut().for_each(|c| resolve_images(c, ov, aspect, paths, credits, n)),
        _ => {}
    }
}

/// `"videoQuery"` on a visual becomes `"video"` (+ `videoDur`, seconds): a Pexels clip copied into the
/// public dir. Without a key or a match the scene falls back to a real photo (`imageQuery`).
/// Picks are kept in `.cache/footage.json` per scene, so re-renders and language versions match.
fn resolve_footage(scenes: &mut [TimedScene], key: &str, aspect: &str, paths: &Paths, credits: &mut Vec<Credit>) {
    let ledger_path = paths.root.join(".cache/footage.json");
    let mut ledger: Value = std::fs::read(&ledger_path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_else(|| json!({}));
    let mut used: std::collections::HashSet<String> = ledger.as_object().into_iter().flat_map(|m| m.values()).filter_map(|v| v["id"].as_str().map(String::from)).collect();
    let mut changed = false;
    for (i, s) in scenes.iter_mut().enumerate() {
        let Some(q) = s.visual["videoQuery"].as_str().map(String::from) else { continue };
        if s.visual.get("video").is_some() {
            continue;
        }
        let slot = format!("{key}:{i}:{q}");
        let kept = ledger[&slot]["file"].as_str().map(PathBuf::from).filter(|f| f.exists());
        let got = match kept {
            Some(f) => serde_json::from_value::<Credit>(ledger[&slot]["credit"].clone()).ok().map(|c| (f, c, ledger[&slot]["secs"].as_f64().unwrap_or(0.0))),
            None => match crate::realmedia::pexels_video(&paths.cache, &q, aspect, (s.end - s.start) as f64, &used) {
                Ok(fx) => {
                    used.insert(fx.id.clone());
                    ledger[&slot] = json!({ "id": fx.id, "file": fx.file, "credit": fx.credit, "secs": fx.secs, "query": q });
                    changed = true;
                    Some((fx.file, fx.credit, fx.secs))
                }
                Err(e) => {
                    log(format!("scene {}: no footage for {q:?} ({e:#}), using a photo", i + 1));
                    None
                }
            },
        };
        let Some(map) = s.visual.as_object_mut() else { continue };
        match got {
            Some((file, mut credit, secs)) => {
                let name = format!("footage-{i}.mp4");
                if std::fs::create_dir_all(&paths.public_dir).and_then(|_| std::fs::copy(&file, paths.public_dir.join(&name))).is_ok() {
                    credit.file = name.clone();
                    credits.push(credit);
                    map.insert("video".into(), json!(format!("{}/{name}", paths.public_rel)));
                    map.insert("videoDur".into(), json!(secs));
                }
            }
            None => {
                map.entry("imageQuery").or_insert_with(|| json!(q));
            }
        }
    }
    if changed {
        if let Err(e) = std::fs::write(&ledger_path, serde_json::to_vec_pretty(&ledger).unwrap_or_default()) {
            log(format!("footage ledger not saved: {e}"));
        }
    }
}

pub struct RenderOpts {
    pub concurrency: Option<usize>,
    pub draft: bool,
    pub frames: Option<String>,
    /// Target integrated loudness in LUFS for the final mix (None: leave as rendered). Skipped for drafts.
    pub loudness: Option<f32>,
}

pub fn render(target: &str, o: &RenderOpts) -> Result<PathBuf> {
    let t0 = Instant::now();
    let (project, paths) = resolve(target)?;
    if !paths.public_dir.join("timeline.json").exists() {
        bail!("no timeline yet, run `vs build {target}` first");
    }
    let out_dir = paths.project_dir.join("out");
    std::fs::create_dir_all(&out_dir)?;
    let out = out_dir.join(if o.draft { format!("{}-draft.mp4", project.id) } else { format!("{}.mp4", project.id) });
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    let concurrency = o.concurrency.unwrap_or(threads.saturating_sub(1).max(1));
    let studio = paths.root.join("studio");
    let mut cmd = Command::new("npx");
    cmd.current_dir(&studio)
        // Root.tsx registers one composition per built project, named by its id.
        .args(["remotion", "render", "src/index.ts", &project.id])
        .arg(&out)
        // @remotion/media otherwise reserves 50% of free RAM per tab; with N tabs Chrome runs out of memory.
        .arg("--media-cache-size-in-bytes=300000000")
        .args(["--codec=h264", "--image-format=jpeg", "--audio-codec=aac", "--audio-bitrate=192k"]);
    // three.js scenes need a WebGL backend in headless Chrome.
    if project.scenes.iter().any(|s| s.visual["type"] == "scene3d" || s.visual["type"] == "toon") {
        cmd.arg("--gl=angle");
    }
    if o.draft {
        // Half resolution, fast encode: for checking timing and layout.
        cmd.args(["--scale=0.5", "--jpeg-quality=70", "--x264-preset=ultrafast", "--crf=28"]);
    } else {
        cmd.args(["--jpeg-quality=95", "--x264-preset=slow", "--crf=16"]);
    }
    if let Some(f) = &o.frames {
        cmd.arg(format!("--frames={f}"));
    }
    log(format!("rendering {} with {concurrency} parallel tabs{}", out.display(), if o.draft { " (draft)" } else { "" }));
    cmd.arg(format!("--concurrency={concurrency}"));
    let run = |c: &mut Command| c.status().context("running npx remotion render (did you run `npm install` in studio/?)");
    let mut st = run(&mut cmd)?;
    if !st.success() && concurrency > 2 {
        // Mostly Chrome running out of memory when other apps are busy: a later --concurrency wins.
        log("render failed, trying once more with 2 parallel tabs".to_string());
        st = run(cmd.arg("--concurrency=2"))?;
    }
    if !st.success() {
        bail!("remotion render failed");
    }
    if let (Some(lufs), false, None) = (o.loudness, o.draft, &o.frames) {
        match normalize_loudness(&out, lufs) {
            Ok(()) => log(format!("loudness: normalized to {lufs} LUFS")),
            Err(e) => log(format!("loudness skipped: {e}")),
        }
    }
    match write_srt(&paths, &out.with_extension("srt")) {
        Ok(true) => log(format!("subtitles: {}", out.with_extension("srt").display())),
        Ok(false) => {}
        Err(e) => log(format!("subtitles skipped: {e}")),
    }
    log(format!("done in {:.1}s: {}", t0.elapsed().as_secs_f32(), out.display()));
    Ok(out)
}

/// Two-pass EBU R128 loudnorm (linear, so no pumping): measure, then apply. Video is copied untouched.
/// Social platforms play back around -14 LUFS; a quieter mix just sounds weak next to other posts.
fn normalize_loudness(video: &Path, lufs: f32) -> Result<()> {
    let ff = util::ffmpeg()?;
    let filter = format!("loudnorm=I={lufs}:TP=-1.5:LRA=11");
    let probe = Command::new(&ff)
        .args(["-hide_banner", "-nostats", "-i"])
        .arg(video)
        .args(["-vn", "-af", &format!("{filter}:print_format=json"), "-f", "null", "-"])
        .output()?;
    let err = String::from_utf8_lossy(&probe.stderr);
    let json = err.rfind('{').and_then(|a| err[a..].find('}').map(|b| &err[a..a + b + 1])).context("no loudnorm measurement (no audio track?)")?;
    let m: Value = serde_json::from_str(json)?;
    let g = |k: &str| m[k].as_str().map(str::to_string).with_context(|| format!("loudnorm: missing {k}"));
    let second = format!(
        "{filter}:measured_I={}:measured_TP={}:measured_LRA={}:measured_thresh={}:offset={}:linear=true,aresample=48000",
        g("input_i")?,
        g("input_tp")?,
        g("input_lra")?,
        g("input_thresh")?,
        g("target_offset")?
    );
    let tmp = video.with_extension("loud.mp4");
    util::run_ffmpeg(&[
        "-i", video.to_str().unwrap(),
        "-map", "0", "-c:v", "copy", "-af", &second, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
        tmp.to_str().unwrap(),
    ])?;
    std::fs::rename(&tmp, video)?;
    Ok(())
}

/// True when every word is a single capital letter (a spelled-out acronym), trailing punctuation aside.
fn is_spelled(words: &[&str]) -> bool {
    words.iter().all(|w| {
        let core = w.trim_end_matches(|c: char| c.is_ascii_punctuation());
        core.len() == 1 && core.chars().all(|c| c.is_ascii_uppercase())
    }) && words[..words.len() - 1].iter().all(|w| !w.ends_with(|c: char| c.is_ascii_punctuation()))
}

/// Words as they should read: letter runs spelled out for the voice ("H T T P") become "HTTP".
fn subtitle_text(words: &[&str]) -> String {
    let mut out: Vec<String> = Vec::new();
    let mut run = String::new();
    let is_letter = |w: &str| w.len() == 1 && w.chars().all(|c| c.is_ascii_uppercase());
    for (i, w) in words.iter().enumerate() {
        // A spelled run: single capitals next to each other ("I" alone stays a word).
        let core = w.trim_end_matches(|c: char| c.is_ascii_punctuation());
        let neighbour = |j: Option<usize>| j.and_then(|j| words.get(j)).map(|n| is_letter(n.trim_end_matches(|c: char| c.is_ascii_punctuation()))).unwrap_or(false);
        if is_letter(core) && (neighbour(i.checked_sub(1)) || neighbour(Some(i + 1))) {
            run.push_str(w);
            if core.len() != w.len() {
                out.push(std::mem::take(&mut run));
            }
            continue;
        }
        if !run.is_empty() {
            out.push(std::mem::take(&mut run));
        }
        out.push(w.to_string());
    }
    if !run.is_empty() {
        out.push(run);
    }
    out.join(" ")
}

/// SubRip subtitles from the word timings in timeline.json: short lines (<= 7 words / 38 chars), broken
/// after punctuation and at scene changes. Upload them next to the video for accessibility and search.
fn write_srt(paths: &Paths, out: &Path) -> Result<bool> {
    let tl: Value = serde_json::from_slice(&std::fs::read(paths.public_dir.join("timeline.json"))?)?;
    let words = tl["words"].as_array().cloned().unwrap_or_default();
    if words.is_empty() {
        return Ok(false);
    }
    // Tokens: words, with letter runs spelled out for the voice ("H T T P") merged back into "HTTP".
    let raw: Vec<&str> = words.iter().map(|w| w["text"].as_str().unwrap_or("")).collect();
    let mut toks: Vec<(f64, f64, String, &Value)> = Vec::new();
    let mut i = 0;
    while i < words.len() {
        let mut j = i + 1;
        while j < words.len() && words[j]["scene"] == words[i]["scene"] && is_spelled(&raw[i..=j]) {
            j += 1;
        }
        let w = &words[i];
        let text = if j - i > 1 { subtitle_text(&raw[i..j]) } else { raw[i].to_string() };
        toks.push((w["start"].as_f64().unwrap_or(0.0), words[j - 1]["end"].as_f64().unwrap_or(0.0), text, &words[j - 1]));
        i = j;
    }
    // Phrases end at punctuation and scene changes; a long phrase is split into evenly sized lines
    // (no orphan "chip?" on its own).
    let mut phrases: Vec<&[(f64, f64, String, &Value)]> = Vec::new();
    let mut start = 0;
    for (k, t) in toks.iter().enumerate() {
        let scene_change = toks.get(k + 1).map(|n| n.3["scene"] != t.3["scene"]).unwrap_or(true);
        if scene_change || t.2.ends_with(['.', '?', '!', ',', ':', ';']) {
            phrases.push(&toks[start..=k]);
            start = k + 1;
        }
    }
    let mut cues: Vec<(f64, f64, String)> = Vec::new();
    for ph in phrases {
        let text_of = |ts: &[(f64, f64, String, &Value)]| ts.iter().map(|t| t.2.as_str()).collect::<Vec<_>>().join(" ");
        let lines = text_of(ph).len().div_ceil(38).max(ph.len().div_ceil(7)).max(1);
        for chunk in ph.chunks(ph.len().div_ceil(lines)) {
            cues.push((chunk[0].0, chunk[chunk.len() - 1].1, text_of(chunk)));
        }
    }
    let ts = |t: f64| {
        let ms = (t.max(0.0) * 1000.0).round() as u64;
        format!("{:02}:{:02}:{:02},{:03}", ms / 3_600_000, ms / 60_000 % 60, ms / 1000 % 60, ms % 1000)
    };
    let mut srt = String::new();
    for (n, (a, b, text)) in cues.iter().enumerate() {
        // Hold each cue until the next starts (max +0.6 s) so lines don't flicker off between words.
        let end = cues.get(n + 1).map(|c| c.0.min(b + 0.6)).unwrap_or(b + 0.6).max(*b);
        srt.push_str(&format!("{}\n{} --> {}\n{}\n\n", n + 1, ts(*a), ts(end), text));
    }
    std::fs::write(out, srt)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::subtitle_text;

    #[test]
    fn music_bed_sits_under_the_voice() {
        assert!((super::bed_volume(-14.0, 16.0) - 0.264).abs() < 0.002);
        assert!(super::bed_volume(-30.0, 16.0) > super::bed_volume(-14.0, 16.0));
        assert_eq!(super::bed_volume(-60.0, 16.0), 1.0);
    }

    #[test]
    fn spelled_letters_become_acronyms() {
        assert_eq!(subtitle_text(&["What", "does", "H", "T", "T", "P", "stand", "for?"]), "What does HTTP stand for?");
        assert_eq!(subtitle_text(&["I", "love", "S", "Q", "L."]), "I love SQL.");
        assert_eq!(subtitle_text(&["A", "B", "test"]), "AB test");
        assert_eq!(subtitle_text(&["I", "think", "so"]), "I think so");
    }
}
