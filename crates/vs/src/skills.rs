//! External video skills (skills.json): engines (specific: each makes a whole video of one kind of
//! content with its own pipeline, output in films/<id>/) and layers (general craft rules that stack
//! on any engine they apply to). The GUI reads the catalog from here and sends `brief()` to the
//! writer agent; `scripts/skills-sync.sh` vendors the repos and installs each engine's tools.

use anyhow::{Context, Result};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub fn registry(root: &Path) -> Result<Value> {
    let p = root.join("skills.json");
    serde_json::from_str(&std::fs::read_to_string(&p).with_context(|| format!("reading {}", p.display()))?).context("skills.json is not valid JSON")
}

pub fn engine<'a>(reg: &'a Value, id: &str) -> Option<&'a Value> {
    reg["engines"].as_array()?.iter().find(|e| e["id"] == id)
}

fn arr(v: &Value) -> Vec<Value> {
    v.as_array().cloned().unwrap_or_default()
}

fn exists(root: &Path, rel: &str) -> bool {
    let p = Path::new(rel);
    if p.is_absolute() { p.exists() } else { root.join(p).exists() }
}

/// Everything the GUI shows: engines + layers with install state, the Lemo style list, the Shotcraft cards.
pub fn catalog(root: &Path) -> Result<Value> {
    let mut reg = registry(root)?;
    let repos = arr(&reg["repos"]);
    let repo_of = |id: &str| repos.iter().find(|r| r["id"] == id).cloned();
    let installed = |r: &Value| root.join("vendor/ext").join(r["dir"].as_str().unwrap_or("-")).join(".git").exists();
    for r in reg["repos"].as_array_mut().into_iter().flatten() {
        let ok = installed(r);
        r["installed"] = json!(ok);
    }
    for e in reg["engines"].as_array_mut().into_iter().flatten() {
        let repo = e["repo"].as_str().and_then(repo_of);
        let skill_ok = e["skill"].as_str().is_some_and(|s| exists(root, s));
        e["installed"] = json!(skill_ok && repo.as_ref().map(installed).unwrap_or(true));
        e["depsOk"] = json!(e["deps"]["check"].as_str().map(|c| exists(root, c)).unwrap_or(true));
        if let Some(r) = repo {
            e["source"] = json!({ "by": r["by"], "license": r["license"], "use": r["use"], "url": r["url"], "nc": r["nc"] });
        }
        if let Some(b) = e.as_object_mut() {
            b.remove("brief"); // prompt text, not UI
        }
    }
    for l in reg["layers"].as_array_mut().into_iter().flatten() {
        let ok = arr(&l["read"]).iter().all(|f| f.as_str().is_some_and(|f| exists(root, f)));
        l["installed"] = json!(ok);
        if let Some(r) = l["from"].as_str().and_then(repo_of) {
            l["source"] = json!({ "by": r["by"], "license": r["license"], "use": r["use"], "url": r["url"], "nc": r["nc"] });
        }
    }
    reg["lemoStyles"] = json!(lemo_styles(root));
    reg["shotCards"] = json!(shot_cards(root));
    Ok(reg)
}

/// Lemo-Opuscar styles from styles/*/style.json. ✦ styles need an image generator; Mascot Screencast
/// draws a character that is not licensed: both are marked so the GUI can't pick them.
pub fn lemo_styles(root: &Path) -> Vec<Value> {
    let dir = root.join("vendor/ext/lemo-opuscar/styles");
    let readme = std::fs::read_to_string(dir.join("README.md")).unwrap_or_default();
    let needs_image: Vec<String> = readme
        .lines()
        .filter(|l| l.starts_with('|') && l.contains('✦'))
        .filter_map(|l| l.split("[`").nth(1)?.split('`').next().map(String::from))
        .collect();
    let mut out: Vec<Value> = std::fs::read_dir(&dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| !e.file_name().to_string_lossy().starts_with(['_', '.']))
        .filter_map(|e| {
            let v: Value = serde_json::from_str(&std::fs::read_to_string(e.path().join("style.json")).ok()?).ok()?;
            let dir = e.file_name().to_string_lossy().to_string();
            let slug = v["slug"].as_str()?.to_string();
            let blocked = if slug == "living-screencast" {
                Some("its mascot is Anthropic's character and is not licensed")
            } else if needs_image.contains(&slug) {
                Some("draws with an image generator, which this machine doesn't have")
            } else {
                None
            };
            Some(json!({
                "slug": slug, "num": v["num"], "name": v["en"], "cn": v["cn"], "category": v["category_en"],
                "film": v["film"], "line": v["line"], "uses": v["uses"], "dur": v["dur"],
                "poster": e.path().join("poster.jpg").exists().then(|| format!("/files/skill-media/lemo/{dir}/poster.jpg")),
                "blocked": blocked,
            }))
        })
        .collect();
    out.sort_by(|a, b| a["num"].as_str().unwrap_or("").cmp(b["num"].as_str().unwrap_or("")));
    out
}

/// Shotcraft shot cards from gallery/api/library.json (previews play from the public gallery).
pub fn shot_cards(root: &Path) -> Vec<Value> {
    const GALLERY: &str = "https://vincentwei1021.github.io/video-shotcraft/";
    let p = root.join("vendor/ext/video-shotcraft/gallery/api/library.json");
    let Some(v) = std::fs::read_to_string(p).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()) else { return vec![] };
    arr(&v["cards"])
        .iter()
        .map(|c| {
            let styles: Vec<Value> = arr(&c["styles"])
                .iter()
                .map(|s| {
                    let media = s["media"]["url"].as_str().map(|u| format!("{GALLERY}{}", u.trim_start_matches("./")));
                    json!({ "key": s["key"], "label": s["label"], "media": media })
                })
                .collect();
            let group = c["source"].as_str().and_then(|s| s.strip_prefix("references/shots/")).and_then(|s| s.split('/').next()).unwrap_or("");
            json!({ "name": c["name"], "summary": c["summary"], "use": c["use"], "duration": c["duration"], "energy": c["energy"], "group": group, "styles": styles })
        })
        .collect()
}

pub fn size_of(engine: &Value, format: &str, draft: bool) -> String {
    if let Some(s) = engine["sizes"][format].as_str() {
        return s.to_string();
    }
    let (w, h) = match format {
        "landscape" => (1920, 1080),
        "square" => (1080, 1080),
        _ => (1080, 1920),
    };
    if draft { format!("{}x{} (draft: half of {w}x{h})", w / 2, h / 2) } else { format!("{w}x{h}") }
}

fn voice_section(b: &Value, draft: bool) -> String {
    let lang = b["language"].as_str().unwrap_or("English").to_ascii_lowercase();
    let sw = lang.starts_with("kiswahili") || lang.starts_with("swahili");
    let kokoro = crate::gui::kokoro_of(b);
    let flags = if sw {
        " --sample sw --engine chatterbox --lang sw".to_string()
    } else if let Some(k) = &kokoro {
        format!(" --engine kokoro --speaker {k}")
    } else {
        String::new()
    };
    let mut s = format!(
        "VOICE (replaces the skill's own TTS: edge-tts, kokoro, piper, macOS say):\n\
         - Narrate in the owner's cloned voice. Write the lines as JSON [{{\"id\": \"s01\", \"text\": \"...\"}}] (or one line per row in a .txt) and run\n  `vs say --file <lines.json> --split <takes dir> -o <takes dir>/all.wav{flags}{}`\n  It writes <id>.wav per line (48 kHz mono, silence trimmed) and dur.json (seconds per id); all.wav has 650 ms between lines (--pause to change).\n\
         - Lines are cached: after editing one line only that line is synthesized again. Never change the text of finished lines casually.\n\
         - The cloned voice runs on this Intel Mac's CPU, about 40 s of compute per second of speech. Get the words right before synthesizing, then run it in the background (log to a file) while you build what doesn't depend on timing.\n",
        if draft { " --draft" } else { "" }
    );
    if draft {
        s.push_str("- DRAFT quality: --draft uses the instant macOS voice; timings move when the final voice replaces it, so keep timing derived from dur.json, never hard-coded.\n");
    }
    if let Some(k) = &kokoro {
        s = s.replace("Narrate in the owner's cloned voice.", &format!("Narrate with the natural narrator voice `{k}` (Kokoro, not the owner's clone; the flags below select it)."));
        s = s.replace("- The cloned voice runs on this Intel Mac's CPU, about 40 s of compute per second of speech.", "- This voice runs on the CPU at about 8 s of compute per second of speech.");
        s.push_str("- Every `vs say` (and `scripts/cine voice`) call must carry those --engine/--speaker flags so the whole film has one voice.\n");
    }
    if sw {
        s.push_str("- Kiswahili: the flags above select voice/sw.wav and the Chatterbox engine. Write natural, fluent everyday Kiswahili; keep code and technical names as they are.\n");
    }
    s
}

fn layers_section(reg: &Value, engine: &str, picked: Option<&Vec<Value>>) -> String {
    let ids: Vec<String> = match picked {
        Some(p) => p.iter().filter_map(|v| v.as_str().map(String::from)).collect(),
        None => arr(&reg["layers"]).iter().filter(|l| arr(&l["on"]).iter().any(|e| e == engine)).filter_map(|l| l["id"].as_str().map(String::from)).collect(),
    };
    let lines: Vec<String> = arr(&reg["layers"])
        .iter()
        .filter(|l| l["id"].as_str().is_some_and(|i| ids.iter().any(|x| x == i)) && arr(&l["applies"]).iter().any(|e| e == engine))
        .map(|l| {
            let read: Vec<String> = arr(&l["read"]).iter().filter_map(|f| f.as_str().map(|f| format!("`{f}`"))).collect();
            format!("- {}: read {}. {}", l["label"].as_str().unwrap_or(""), read.join(", "), l["note"].as_str().unwrap_or(""))
        })
        .collect();
    if lines.is_empty() {
        String::new()
    } else {
        format!("CRAFT LAYERS (general skills chosen in the GUI, on top of the engine's own rules):\n{}\n", lines.join("\n"))
    }
}

/// Craft layers for the studio engine (make-video), appended to the existing script prompt.
pub fn studio_layers(root: &Path, b: &Value) -> String {
    registry(root).map(|reg| layers_section(&reg, "studio", b["layers"].as_array())).unwrap_or_default()
}

fn opt_text(engine: &Value, b: &Value, key: &str) -> String {
    let o = arr(&engine["options"]).into_iter().find(|o| o["key"] == key);
    let v = b["options"][key].as_str().map(String::from).filter(|s| !s.trim().is_empty());
    let v = v.or_else(|| o.as_ref().and_then(|o| o["default"].as_str().map(String::from)));
    match (v, o) {
        (Some(v), Some(o)) => {
            let label = arr(&o["choices"]).iter().find(|c| c[0] == v.as_str()).and_then(|c| c[1].as_str().map(String::from));
            match label {
                Some(l) if l != v => format!("{v} ({l})"),
                _ => v,
            }
        }
        (Some(v), None) => v,
        (None, _) => "not given (decide from the request)".into(),
    }
}

/// The whole prompt for an engine run: settings, the engine's brief, voice, craft layers, house rules.
pub fn brief(root: &Path, engine_id: &str, id: &str, prompt: &str, b: &Value) -> Result<String> {
    let reg = registry(root)?;
    let e = engine(&reg, engine_id).with_context(|| format!("unknown engine {engine_id}"))?;
    anyhow::ensure!(e["output"] == "films", "{engine_id} is not a film engine");
    let draft = b["quality"].as_str() == Some("draft");
    let formats = arr(&e["formats"]);
    let mut format = b["format"].as_str().unwrap_or("landscape").to_string();
    if !formats.iter().any(|f| f == format.as_str()) {
        format = formats.first().and_then(|f| f.as_str()).unwrap_or("landscape").to_string();
    }
    let size = size_of(e, &format, draft);
    let dir = format!("films/{id}");
    let language = b["language"].as_str().unwrap_or("English").to_string();
    let cards: Vec<String> = b["options"]["cards"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect()).unwrap_or_default();
    let cards_line = if cards.is_empty() {
        "Shot cards: none picked in the GUI; choose them yourself from references/shots/ by the energy curve.".to_string()
    } else {
        format!("Shot cards picked by the user (the skill's 'exception 2': resolve each name in gallery/api/library.json, read the whole card and its exact demo TSX, and use them): {}.", cards.join(", "))
    };

    let fill = |s: &str| -> String {
        let mut s = s
            .replace("{id}", id)
            .replace("{dir}", &dir)
            .replace("{root}", &root.display().to_string())
            .replace("{format}", &format)
            .replace("{size}", &size)
            .replace("{language}", &language)
            .replace("{cards}", &cards_line);
        while let Some(i) = s.find("{opt.") {
            let Some(j) = s[i..].find('}') else { break };
            let key = s[i + 5..i + j].to_string();
            s.replace_range(i..i + j + 1, &opt_text(e, b, &key));
        }
        s
    };

    let revise = b["revise"].as_bool() == Some(true);
    let mut p = format!("You are producing one video for the video-studio repo (the current directory) with the {} engine.\n\n", e["label"].as_str().unwrap_or(engine_id));
    if revise {
        p.push_str(&format!(
            "REVISION of the existing film in {dir}/. Read its notes first ({dir}/film.json, NOTES.md, TREATMENT.md or BRIEF.md, whatever exists) and change only what this asks; keep everything else, re-voice only changed lines, and re-render to {dir}/out/{id}.mp4:\n{prompt}\n\n"
        ));
    } else {
        p.push_str(&format!("USER REQUEST:\n{prompt}\n\n"));
    }
    p.push_str(&format!(
        "SETTINGS (chosen in the GUI; they answer the skill's questions):\n\
         - Film id: {id}. Work only inside {dir}/ (create it). Final video: {dir}/out/{id}.mp4.\n\
         - Format: {format}, frame size {size}. Language of every spoken and on-screen word: {language}.\n\
         - Quality: {}.\n",
        if draft { "DRAFT: draft voice, half-size render, one review pass, no second QC round" } else { "FINAL: cloned voice, full size, every review the skill asks for" }
    ));
    let uploads: Vec<String> = b["uploads"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(|u| format!("studio/public/{u}"))).collect()).unwrap_or_default();
    if !uploads.is_empty() {
        p.push_str(&format!("- The user uploaded screenshots: {}. Look at them (Read) and use them as the product's real screens.\n", uploads.join(", ")));
    }
    if let Some(folder) = b["product"]["folder"].as_str().filter(|f| !f.is_empty()) {
        if let Ok(d) = crate::product::folder_path(folder) {
            p.push_str(&format!("- Product screenshots folder: {} ({}/.studio/brief.json describes the screens if it exists; read it before opening any image).\n", d.display(), d.display()));
        }
    }
    p.push_str("\nENGINE:\n");
    for l in arr(&e["brief"]) {
        if let Some(s) = l.as_str() {
            p.push_str(&format!("- {}\n", fill(s)));
        }
    }
    p.push('\n');
    p.push_str(&voice_section(b, draft));
    p.push('\n');
    let layers = layers_section(&reg, engine_id, b["layers"].as_array());
    if !layers.is_empty() {
        p.push_str(&layers);
        p.push('\n');
    }
    p.push_str(&format!(
        "HOUSE RULES:\n\
         - You run headless from the GUI: nobody can answer. Never ask a question or wait for approval. Where a skill says to ask or confirm, decide, write the decision and why in {dir}/NOTES.md, and continue.\n\
         - Never run git, gh, `vs post`, or anything that publishes or commits. Don't install system software (brew, sudo); npm/pip packages go into the engine's shared folder or a venv.\n\
         - The disk is nearly full: check `df -h .` before big steps, never copy node_modules, delete frame dumps and superseded renders when done.\n\
         - ffmpeg and ffprobe are on PATH (bundled builds); `vs` is on PATH.\n\
         - Images, footage and music: CC0, public domain or CC BY only (`vs search images|audio \"...\"` searches Openverse with that filter); no share-alike or noncommercial material. Every credit goes in {dir}/credits.txt.\n\
         - Write the social caption to {dir}/caption.txt: line 1 a hook under 110 characters (curiosity gap, no hashtags), then 1-2 short lines that pay it off, then one question that invites a comment, then 4-5 specific hashtags. It is auto-published (Instagram + YouTube), so write it fresh and make it worth stopping for.\n\
         - Finish with one short line describing the video and where it is.\n"
    ));
    Ok(p)
}

/// PATH and variables the engine tools expect (same as scripts/cine): `vs`, ffmpeg, ffprobe, Lemo's library.
pub fn env(root: &Path) -> Vec<(String, String)> {
    let bin = root.join(".cache/bin");
    let c = root.join("studio/node_modules/@remotion/compositor-darwin-x64");
    let _ = std::fs::create_dir_all(&bin);
    for tool in ["ffmpeg", "ffprobe"] {
        let w = bin.join(tool);
        if !w.exists() && c.join(tool).exists() {
            let _ = std::fs::write(&w, format!("#!/bin/sh\nDYLD_LIBRARY_PATH=\"{0}\" exec \"{0}/{tool}\" \"$@\"\n", c.display()));
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&w, std::fs::Permissions::from_mode(0o755));
            }
        }
    }
    let ff = std::env::var("VOXCPM_DIR").unwrap_or_else(|_| "/Volumes/MacX/Apps/VoxCPM2".into());
    let path = format!("{}:{ff}:{}:{}", root.join("target/release").display(), bin.display(), std::env::var("PATH").unwrap_or_default());
    vec![
        ("PATH".into(), path),
        ("LEMO_OPUSCAR_HOME".into(), root.join("vendor/ext/lemo-opuscar").display().to_string()),
        ("FORCE_COLOR".into(), "0".into()),
    ]
}

/// Which pipeline stage a shell command belongs to (the GUI's tracker for engine runs).
pub fn stage_of(cmd: &str) -> Option<&'static str> {
    let c = cmd.to_ascii_lowercase();
    let has = |xs: &[&str]| xs.iter().any(|x| c.contains(x));
    if has(&["remotion render", "render.sh", "build.sh", "export-frames", "render/video.mjs", "cine render", "libx264"]) {
        Some("render")
    } else if has(&["remotion still", "still.sh", "still.mjs", "snap.mjs", "preview.sh", "motion_check", "frame_metrics", "selfcheck", "sheet.py", "vs sheet"]) {
        Some("timeline")
    } else if has(&["vs say", "cine voice", "tts_build"]) {
        Some("voice")
    } else if has(&["npm ", "npx ", "sfx-source", "vs search", "capture", "setup.sh", "pip ", "new_project"]) {
        Some("media")
    } else {
        None
    }
}

pub fn films_dir(root: &Path) -> PathBuf {
    root.join("films")
}

/// The film's final video: out/<id>.mp4, else the newest mp4 anywhere in the film folder (copied into out/).
pub fn settle_output(root: &Path, id: &str) -> Option<String> {
    let dir = films_dir(root).join(id);
    let want = dir.join("out").join(format!("{id}.mp4"));
    if want.is_file() {
        return Some(format!("films/{id}/out/{id}.mp4"));
    }
    fn walk(d: &Path, depth: u32, best: &mut Option<(std::time::SystemTime, PathBuf)>) {
        let Ok(rd) = std::fs::read_dir(d) else { return };
        for e in rd.flatten() {
            let p = e.path();
            let name = e.file_name().to_string_lossy().to_string();
            if name == "node_modules" || name.starts_with('.') {
                continue;
            }
            if p.is_dir() && depth < 4 {
                walk(&p, depth + 1, best);
            } else if p.extension().is_some_and(|x| x == "mp4") {
                if let Ok(t) = e.metadata().and_then(|m| m.modified()) {
                    if best.as_ref().map(|(bt, _)| t > *bt).unwrap_or(true) {
                        *best = Some((t, p));
                    }
                }
            }
        }
    }
    let mut best = None;
    walk(&dir, 0, &mut best);
    let (_, src) = best?;
    std::fs::create_dir_all(dir.join("out")).ok()?;
    std::fs::copy(&src, &want).ok()?;
    Some(format!("films/{id}/out/{id}.mp4"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stages_from_commands() {
        assert_eq!(stage_of("npx remotion render src/index.ts Promo out/a.mp4"), Some("render"));
        assert_eq!(stage_of("cd x && npx remotion still src/index.ts A out/qa/1.png --frame 30"), Some("timeline"));
        assert_eq!(stage_of("vs say --file films/a/voice/lines.json --split films/a/voice/takes"), Some("voice"));
        assert_eq!(stage_of("python3 assets/scripts/sfx-source.py search whoosh"), Some("media"));
        assert_eq!(stage_of("npx tsc --noEmit && ./build.sh 2>&1 | tail -15"), Some("render"));
        assert_eq!(stage_of("ls films"), None);
    }

    #[test]
    fn registry_briefs_fill_every_placeholder() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let reg = registry(&root).unwrap();
        for e in arr(&reg["engines"]).iter().filter(|e| e["output"] == "films") {
            let id = e["id"].as_str().unwrap();
            let b = json!({ "language": "Kiswahili", "format": "vertical", "quality": "draft", "options": { "cards": ["row-embed"] }, "layers": ["narration", "motion-craft"] });
            let p = brief(&root, id, "t-1", "test", &b).unwrap();
            assert!(!p.contains("{opt.") && !p.contains("{dir}") && !p.contains("{id}") && !p.contains("{root}") && !p.contains("{cards}"), "{id}: unfilled placeholder");
            assert!(p.contains("--draft") && p.contains("--sample sw"), "{id}: voice flags");
        }
        let b = json!({});
        assert!(brief(&root, "studio", "x", "y", &b).is_err());
    }
}
