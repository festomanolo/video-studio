mod audio;
mod gui;
mod hostclip;
mod mockup;
mod openverse;
mod palette;
mod pipeline;
mod post;
mod product;
mod project;
mod publish;
mod realmedia;
mod scenery;
mod skills;
mod supervisor;
mod social;
mod trends;
mod tts;
mod util;

use anyhow::{Context, Result};
use clap::{Parser, Subcommand};
use std::path::PathBuf;
use tts::Engine;

/// Video Studio: React-frame videos with your cloned voice.
#[derive(Parser)]
#[command(name = "vs", version)]
struct Cli {
    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Narrate, lip-sync, caption and fetch assets: project -> studio/public/p/<id>/timeline.json
    Build {
        /// Project id (projects/<id>), folder or project.json path
        project: String,
        /// Use macOS `say` instead of the cloned voice (instant, for checking visuals)
        #[arg(long)]
        draft_voice: bool,
        /// Parallel voice jobs (each VoxCPM2 process needs ~4.7 GB RAM)
        #[arg(long, short, default_value_t = 2)]
        jobs: usize,
        /// Skip Openverse downloads
        #[arg(long)]
        offline: bool,
    },
    /// Render the built timeline to projects/<id>/out/<id>.mp4
    Render {
        project: String,
        /// Half resolution, fast encode
        #[arg(long)]
        draft: bool,
        /// Parallel Chromium tabs (default: CPU threads - 1)
        #[arg(long, short)]
        concurrency: Option<usize>,
        /// Frame range, e.g. 0-90
        #[arg(long)]
        frames: Option<String>,
        /// Final mix loudness in LUFS, or "off" (drafts are never normalized)
        #[arg(long, default_value = "-14")]
        loudness: String,
    },
    /// Build + render in one go
    Make {
        project: String,
        #[arg(long)]
        draft: bool,
        #[arg(long, short, default_value_t = 2)]
        jobs: usize,
        #[arg(long, short)]
        concurrency: Option<usize>,
        #[arg(long)]
        offline: bool,
        /// Final mix loudness in LUFS, or "off"
        #[arg(long, default_value = "-14")]
        loudness: String,
    },
    /// List the OpenFilm library: transitions (`"transition": "<name>"`) and effects (`"fx": "<name>"`)
    Fx {
        /// transitions | effects (default: both)
        kind: Option<String>,
    },
    /// Open Remotion Studio (live preview of every built project)
    Studio,
    /// Contact sheet of a rendered video (PNG grid, one frame every N seconds) for quick review
    Sheet {
        project: String,
        #[arg(long)]
        draft: bool,
        #[arg(long, default_value_t = 2.0)]
        every: f32,
    },
    /// Speak a line with the cloned voice into a WAV (voice test)
    ///
    /// `--file takes.txt` speaks every non-empty line, with `--pause` ms of silence between lines
    /// (what cinematic-skill's tts_say.py --cmd expects). Lines are cached like project narration.
    /// `--file lines.json` takes `[{"id": "s01", "text": "..."}]` (Lemo-Opuscar's tts.py format) or
    /// a list of strings; `--split DIR` also writes one DIR/<id>.wav per line plus DIR/dur.json
    /// (seconds per id), which is how the skill engines get per-line takes in the owner's voice.
    Say {
        text: Option<String>,
        #[arg(long, short, default_value = "say.wav")]
        out: PathBuf,
        /// Read the text from a file, one line per utterance
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long, default_value_t = 10)]
        timesteps: u32,
        /// Voice sample name ("sw" -> voice/sw.wav) or path
        #[arg(long)]
        sample: Option<String>,
        /// voxcpm (default, cloned voice), chatterbox (cloned, multilingual) or kokoro (natural stock voice, fast)
        #[arg(long)]
        engine: Option<String>,
        /// Language for chatterbox (sw, en, fr...)
        #[arg(long)]
        lang: Option<String>,
        /// Kokoro voice (with --engine kokoro): af_heart, am_michael, bf_emma... or a blend "af_heart:0.7,af_bella:0.3"
        #[arg(long)]
        speaker: Option<String>,
        /// Silence between lines, ms
        #[arg(long, default_value_t = 650)]
        pause: u32,
        /// Also write one WAV per line into this folder (<id>.wav, or 001.wav... for text files) + dur.json
        #[arg(long)]
        split: Option<PathBuf>,
        /// macOS `say` instead of the cloned voice (instant; for timing drafts)
        #[arg(long)]
        draft: bool,
    },
    /// Search Openverse: vs search audio "lofi beat" / vs search images "server room" / vs search commons "Mkwawa" (exact files for a toon `photo`)
    Search { kind: String, query: String },
    /// Trending topics for idea generation: Google Trends, Hacker News, top posts of subreddits
    Trends {
        /// Google Trends region
        #[arg(long, default_value = "US")]
        geo: String,
        /// Subreddits, comma separated
        #[arg(long, default_value = "todayilearned,AskReddit,programming,technology,interestingasfuck")]
        reddit: String,
        /// Reddit window: hour, day, week
        #[arg(long, default_value = "day")]
        window: String,
    },
    /// Local web app: type a prompt, watch script → voice → render, publish (http://127.0.0.1:4317)
    Gui {
        #[arg(long, default_value_t = 4317)]
        port: u16,
        /// Don't open the browser
        #[arg(long)]
        no_open: bool,
    },
    /// List AutoPost channels (integration ids for `vs post`)
    Channels,
    /// Schedule a rendered video in AutoPost by the routing rules in content/publish.json
    /// (own avatar + voice -> Instagram _festomanolo; everything else -> Instagram florah_vista + YouTube),
    /// each at its best time with a platform-specific caption. --dry-run only prints the plan.
    Publish {
        project: String,
        #[arg(long)]
        dry_run: bool,
        /// swap the already scheduled post for the current render, same time slot
        #[arg(long)]
        replace: bool,
    },
    /// Render the Instagram feed card (template artwork + large text) for a video, or for every owner video
    Cards {
        /// one project id; omit for every project that posts to the owner account
        project: Option<String>,
        /// re-render even when the text is unchanged
        #[arg(long)]
        force: bool,
    },
    /// Health report (JSON) of production and publishing, for a supervising agent
    Status,
    /// The standalone supervisor: agy watches production and AutoPost, and the services are restarted if down
    Supervise {
        /// check once now and exit
        #[arg(long)]
        once: bool,
    },
    /// File every finished video under output/festomanolo (own voice + avatar) or output/general
    Shelve,
    /// Upload the rendered video to AutoPost as a draft (or --when now / ISO date)
    Post {
        project: String,
        #[arg(long = "channel", short = 'c')]
        channels: Vec<String>,
        #[arg(long, default_value = "draft")]
        when: String,
        /// Caption; defaults to the project's `caption`
        #[arg(long)]
        caption: Option<String>,
        /// Provider settings JSON, e.g. '{"title":"...","type":"public"}'
        #[arg(long, default_value = "{}")]
        settings: String,
    },
    /// Put screenshots into a 3D device (mockup-core): transparent PNG with a soft shadow
    Mockup {
        screenshots: Vec<PathBuf>,
        #[arg(long, short = 'd', default_value = "galaxy-s24-ultra")]
        device: String,
        #[arg(long = "orientation", short = 'r', default_value = "portrait")]
        orientation: String,
        /// Output file (one screenshot) or directory (several); default next to the screenshot
        #[arg(long, short = 'o')]
        out: Option<PathBuf>,
        /// Long side of the device in pixels
        #[arg(long, default_value_t = 2000)]
        size: u32,
    },
    /// Product screenshot folders (/Volumes/MacX/Ads or $VS_ADS_DIR): list them, or scan one
    /// (groups angles, mobile/desktop, contact sheets for Claude, brief status)
    Product {
        /// Folder name under the Ads root (or an absolute path); omit to list folders
        folder: Option<String>,
        /// Write contact sheets and print their paths
        #[arg(long)]
        sheets: bool,
        /// Store a brief JSON file into <folder>/.studio/brief.json (merged with what is there)
        #[arg(long)]
        brief: Option<PathBuf>,
    },
    /// List mockup devices and their orientations
    Devices {
        #[arg(long)]
        json: bool,
    },
}

fn main() -> Result<()> {
    match run() {
        Err(e) if e.chain().any(|c| c.to_string() == tts::PAUSED) => {
            util::log(tts::PAUSED);
            std::process::exit(75)
        }
        r => r,
    }
}

fn run() -> Result<()> {
    let cli = Cli::parse();
    match cli.cmd {
        Cmd::Build { project, draft_voice, jobs, offline } => {
            pipeline::build(&project, engine(draft_voice), jobs, offline)?;
        }
        Cmd::Render { project, draft, concurrency, frames, loudness } => {
            let loudness = parse_lufs(&loudness)?;
            pipeline::render(&project, &pipeline::RenderOpts { concurrency, draft, frames, loudness })?;
        }
        Cmd::Make { project, draft, jobs, concurrency, offline, loudness } => {
            let loudness = parse_lufs(&loudness)?;
            let main_secs = timeline_secs(&pipeline::build(&project, engine(draft), jobs, offline)?);
            pipeline::render(&project, &pipeline::RenderOpts { concurrency, draft, frames: None, loudness })?;
            // Language versions (project.json `translations`) render next to it as `<id>-<lang>.mp4`.
            // A failed translation is logged, never fatal: the main video still gets published.
            match pipeline::write_variants(&project) {
                Ok(files) => {
                    for f in files {
                        let t = f.to_string_lossy().to_string();
                        let made = pipeline::build(&t, engine(draft), jobs, offline)
                            .and_then(|tl| match_length(&f, &tl, main_secs, || pipeline::build(&t, engine(draft), jobs, offline)))
                            .and_then(|_| pipeline::render(&t, &pipeline::RenderOpts { concurrency, draft, frames: None, loudness }));
                        if let Err(e) = made {
                            util::log(format!("language version {} failed: {e:#}", f.display()));
                        }
                    }
                }
                Err(e) => util::log(format!("translations skipped: {e:#}")),
            }
        }
        Cmd::Fx { kind } => {
            let root = util::root()?;
            let m: serde_json::Value = serde_json::from_slice(&std::fs::read(root.join("studio/src/effects/library.json"))?)?;
            for k in ["transitions", "effects"] {
                if kind.as_deref().is_some_and(|x| x != k) {
                    continue;
                }
                println!("{k}:");
                for (name, e) in m[k].as_object().into_iter().flatten() {
                    let dur = e["duration"].as_f64().map(|d| format!("{d:.1}s")).unwrap_or_default();
                    let vars = e["vars"].as_array().map(|v| v.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(",")).unwrap_or_default();
                    println!("  {name:18} {dur:5} {:22} {}", if vars.is_empty() { String::new() } else { format!("[{vars}]") }, e["about"].as_str().unwrap_or(""));
                }
            }
        }
        Cmd::Studio => {
            let root = util::root()?;
            std::process::Command::new("npx").current_dir(root.join("studio")).args(["remotion", "studio"]).status()?;
        }
        Cmd::Sheet { project, draft, every } => {
            let (p, paths) = pipeline::resolve(&project)?;
            let name = if draft { format!("{}-draft", p.id) } else { p.id.clone() };
            let video = paths.project_dir.join("out").join(format!("{name}.mp4"));
            let out = paths.project_dir.join("out").join(format!("{name}-sheet.png"));
            let vf = format!("fps=1/{every},scale=240:-1,tile=8x3");
            util::run_ffmpeg(&["-i", video.to_str().unwrap(), "-vf", &vf, "-frames:v", "1", out.to_str().unwrap()])?;
            println!("{}", out.display());
        }
        Cmd::Say { text, out, file, timesteps, sample, engine, lang, speaker, pause, split, draft } => {
            let root = util::root()?;
            let src = match (&file, text) {
                (Some(f), _) => std::fs::read_to_string(f)?,
                (None, Some(t)) => t,
                (None, None) => anyhow::bail!("give a text or --file"),
            };
            let is_json = file.as_ref().is_some_and(|f| f.extension().is_some_and(|x| x == "json"));
            let items: Vec<(String, String)> = if is_json {
                let v: serde_json::Value = serde_json::from_str(&src).context("lines.json is not valid JSON")?;
                v.as_array()
                    .context("lines.json must be a list")?
                    .iter()
                    .enumerate()
                    .filter_map(|(i, x)| {
                        let id = x["id"].as_str().map(String::from).or_else(|| x["id"].as_u64().map(|n| n.to_string())).unwrap_or_else(|| format!("{:03}", i + 1));
                        let t = x.as_str().or(x["text"].as_str())?.trim().to_string();
                        (!t.is_empty()).then_some((id, t))
                    })
                    .collect()
            } else if file.is_some() {
                src.lines().map(str::trim).filter(|l| !l.is_empty()).enumerate().map(|(i, l)| (format!("{:03}", i + 1), l.to_string())).collect()
            } else {
                vec![("001".into(), src)]
            };
            anyhow::ensure!(!items.is_empty(), "nothing to say");
            for (id, _) in &items {
                anyhow::ensure!(!id.is_empty() && !id.contains(['/', '\\']) && id != ".." && id != ".", "bad line id {id:?}");
            }
            let lines: Vec<Option<String>> = items.iter().map(|(_, t)| Some(t.clone())).collect();
            let voice = tts::Voice::with_sample(if draft { Engine::Draft } else { Engine::Clone }, &root.join(".cache"), sample.as_deref())?;
            let settings = project::VoiceSettings { timesteps, engine, lang, sample, speaker, ..Default::default() };
            let bufs = voice.narrate(&lines, &settings, 1)?;
            let gap = vec![0.0f32; (audio::SR as u64 * pause as u64 / 1000) as usize];
            let mut all: Vec<f32> = vec![];
            for (i, b) in bufs.iter().enumerate() {
                if i > 0 {
                    all.extend_from_slice(&gap);
                }
                if let Some(b) = b {
                    all.extend_from_slice(b);
                }
            }
            audio::write_mono(&out, &all)?;
            util::log(format!("wrote {}", out.display()));
            if let Some(dir) = split {
                std::fs::create_dir_all(&dir)?;
                let mut dur = serde_json::Map::new();
                for ((id, _), b) in items.iter().zip(&bufs) {
                    let b = b.as_deref().unwrap_or(&[]);
                    audio::write_mono(&dir.join(format!("{id}.wav")), b)?;
                    dur.insert(id.clone(), serde_json::json!((b.len() as f64 / audio::SR as f64 * 1000.0).round() / 1000.0));
                }
                std::fs::write(dir.join("dur.json"), serde_json::to_string_pretty(&dur)? + "\n")?;
                util::log(format!("wrote {} takes + dur.json into {}", items.len(), dir.display()));
            }
        }
        Cmd::Search { kind, query } => {
            let root = util::root()?;
            if kind == "commons" {
                for l in realmedia::commons_list(&root.join(".cache"), &query)? {
                    println!("{l}");
                }
                return Ok(());
            }
            let kind = if kind.starts_with("im") { "images" } else { "audio" };
            for i in openverse::Client::new(&root.join(".cache"))?.search(kind, &query, "")? {
                println!(
                    "{}  {}  by {}  [{}]  {}{}",
                    i.id,
                    i.title.unwrap_or_default(),
                    i.creator.unwrap_or_default(),
                    i.license,
                    i.duration.map(|d| format!("{}s  ", d / 1000)).unwrap_or_default(),
                    i.url
                );
            }
        }
        Cmd::Trends { geo, reddit, window } => {
            let mut all = Vec::new();
            match trends::google(&geo) {
                Ok(v) => all.extend(v),
                Err(e) => util::log(format!("google trends: {e}")),
            }
            match trends::hackernews(12) {
                Ok(v) => all.extend(v),
                Err(e) => util::log(format!("hacker news: {e}")),
            }
            for sub in reddit.split(',').map(str::trim).filter(|s| !s.is_empty()) {
                match trends::reddit(sub, &window) {
                    Ok(v) => all.extend(v),
                    Err(e) => util::log(format!("r/{sub}: {e}")),
                }
            }
            for i in all {
                println!("[{}] {}  ({})  {}", i.source, i.title, i.score, i.url);
            }
        }
        Cmd::Gui { port, no_open } => gui::serve(port, !no_open)?,
        Cmd::Channels => {
            let v = post::integrations()?;
            for i in v.as_array().cloned().unwrap_or_default() {
                println!("{}  {}  {}", i["id"].as_str().unwrap_or(""), i["identifier"].as_str().unwrap_or(""), i["name"].as_str().unwrap_or(""));
            }
        }
        Cmd::Cards { project, force } => {
            let root = std::env::var("VS_ROOT").map(PathBuf::from).or_else(|_| std::env::current_dir())?;
            for (id, r) in publish::make_all_cards(&root, project.as_deref(), force) {
                match r {
                    Ok(p) => println!("{id}  {}", p.display()),
                    Err(e) => println!("{id}  FAILED: {e:#}"),
                }
            }
        }
        Cmd::Status => {
            let root = std::env::var("VS_ROOT").map(PathBuf::from).or_else(|_| std::env::current_dir())?;
            println!("{}", serde_json::to_string_pretty(&publish::status(&root))?);
        }
        Cmd::Supervise { once } => {
            let root = std::env::var("VS_ROOT").map(PathBuf::from).or_else(|_| std::env::current_dir())?;
            supervisor::serve(root, once);
        }
        Cmd::Shelve => {
            let root = std::env::var("VS_ROOT").map(PathBuf::from).or_else(|_| std::env::current_dir())?;
            for (id, shelf, d) in publish::shelve_all(&root) {
                println!("{shelf:<12} {id}  {}", d.display());
            }
        }
        Cmd::Publish { project, dry_run, replace } => {
            let root = std::env::var("VS_ROOT").map(PathBuf::from).or_else(|_| std::env::current_dir())?;
            if replace && !dry_run {
                let n = publish::mark_replace(&root, &project)?;
                if n == 0 {
                    anyhow::bail!("{project} has no scheduled post to replace");
                }
            }
            // a replacement runs here and now; queueing it would also hand it to a running GUI's publisher
            if !dry_run && !replace {
                publish::enqueue(&root, &project, true)?;
            }
            let r = publish::publish_one(&root, &project, dry_run)?;
            println!("{}", serde_json::to_string_pretty(&r)?);
        }
        Cmd::Post { project, channels, when, caption, settings } => {
            let (p, paths) = pipeline::resolve(&project)?;
            let file = paths.project_dir.join("out").join(format!("{}.mp4", p.id));
            let mut text = caption.or(p.caption.clone()).unwrap_or_default();
            if let Ok(credits) = std::fs::read_to_string(paths.project_dir.join("credits.txt")) {
                text.push_str("\n\nCredits:\n");
                text.push_str(&credits);
            }
            let settings: serde_json::Value = serde_json::from_str(&settings).context("--settings must be JSON")?;
            let r = post::post(&file, &text, &channels, &when, &settings)?;
            println!("{}", serde_json::to_string_pretty(&r)?);
        }
        Cmd::Mockup { screenshots, device, orientation, out, size } => {
            anyhow::ensure!(!screenshots.is_empty(), "give at least one screenshot");
            for shot in &screenshots {
                let stem = shot.file_stem().unwrap_or_default().to_string_lossy();
                let name = format!("{stem}-{device}-{orientation}.png");
                let dest = match &out {
                    Some(o) if screenshots.len() == 1 && o.extension().is_some() => o.clone(),
                    Some(o) => o.join(&name),
                    None => shot.with_file_name(&name),
                };
                let (w, h) = mockup::render_png(shot, &device, &orientation, size, true, &dest)?;
                println!("{} ({w}x{h})", dest.display());
            }
        }
        Cmd::Product { folder, sheets, brief } => match folder {
            None => {
                println!("{}", product::ads_root().display());
                for f in gui::ads_folders()? {
                    println!("  {:28} {:>4} images{}", f["name"].as_str().unwrap_or(""), f["images"], if f["brief"].as_bool() == Some(true) { "  brief ✓" } else { "" });
                }
            }
            Some(name) => {
                let dir = product::folder_path(&name)?;
                if let Some(b) = brief {
                    let v: serde_json::Value = serde_json::from_slice(&std::fs::read(&b)?).context("brief must be JSON")?;
                    product::store_brief(&dir, &v)?;
                    println!("brief stored: {}", product::brief_path(&dir).display());
                }
                let idx = product::scan(&dir)?;
                let brief = product::load_brief(&dir);
                println!("{}", product::summary(&idx, brief.as_ref(), None));
                println!("brief: {}", if brief.is_some() { product::brief_path(&dir).display().to_string() } else { "none yet".into() });
                if sheets {
                    let list: Vec<&product::Screen> = idx.screens.iter().filter(|s| !s.skip).collect();
                    for (p, ns) in product::sheets(&dir, &list)? {
                        println!("sheet {} -> screens {:?}", p.display(), ns);
                    }
                }
            }
        },
        Cmd::Devices { json } => {
            let d = mockup::devices();
            if json {
                println!("{}", serde_json::to_string_pretty(&d)?);
            } else {
                for x in d {
                    println!("{:20} {:28} {:8} {}", x.id, x.name, x.category, x.orientations.join(", "));
                }
            }
        }
    }
    Ok(())
}

fn engine(draft: bool) -> Engine {
    if draft {
        Engine::Draft
    } else {
        Engine::Clone
    }
}

fn parse_lufs(s: &str) -> anyhow::Result<Option<f32>> {
    if s.eq_ignore_ascii_case("off") {
        return Ok(None);
    }
    let v: f32 = s.parse().map_err(|_| anyhow::anyhow!("--loudness takes LUFS like -14, or \"off\""))?;
    anyhow::ensure!((-40.0..=-5.0).contains(&v), "--loudness {v} is out of range (-40..-5 LUFS)");
    Ok(Some(v))
}

/// Seconds of video in a timeline.json written by `vs build`.
fn timeline_secs(timeline: &std::path::Path) -> Option<f64> {
    let v: serde_json::Value = serde_json::from_slice(&std::fs::read(timeline).ok()?).ok()?;
    Some(v["durationInFrames"].as_f64()? / v["fps"].as_f64()?)
}

/// A language version that runs longer than the main video gets its narration sped up (pitch kept) toward the
/// main length, at most 1.2x so it still sounds natural, then is rebuilt; the voice chunks are cached, so only
/// the time-stretch and the timing are redone. A `voice.tempo` already set in the file is left alone.
fn match_length(file: &std::path::Path, timeline: &std::path::Path, main_secs: Option<f64>, rebuild: impl FnOnce() -> anyhow::Result<std::path::PathBuf>) -> anyhow::Result<std::path::PathBuf> {
    let (Some(main), Some(this)) = (main_secs, timeline_secs(timeline)) else { return Ok(timeline.to_path_buf()) };
    let mut p: serde_json::Value = serde_json::from_slice(&std::fs::read(file)?)?;
    let ratio = this / main;
    if ratio < 1.03 || !p["voice"]["tempo"].is_null() {
        return Ok(timeline.to_path_buf());
    }
    let tempo = (ratio.min(1.2) * 100.0).round() / 100.0;
    p["voice"]["tempo"] = serde_json::json!(tempo);
    std::fs::write(file, serde_json::to_vec_pretty(&p)?)?;
    util::log(format!("{}: {this:.1}s vs {main:.1}s, narration tempo {tempo}x", file.display()));
    rebuild()
}
