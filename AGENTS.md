# Video Studio

Guide for any coding agent (Claude Code, Gemini CLI, Antigravity, OpenCode, Codex). `CLAUDE.md` imports this file and
`GEMINI.md` links to it. Skills live in `.claude/skills/`; `.agents/skills`, `.agent/skills`, `.gemini/skills` and
`.opencode/skills` link there, so every agent sees the same skills. `opencode.json` denies git/render/publish commands.

AI videos made from React frames, narrated in the owner's cloned voice. Two outputs:
**explainer** (the owner's talking video avatar teaches tech/programming) and **trend** (faceless viral formats for growth accounts).

To make a video, follow `.claude/skills/make-video/SKILL.md`, unless the content fits a skill engine better (below).
For a **visual lesson** (animated maths/science concept for Scholar's Sphere students) follow `.claude/skills/visual-lesson/SKILL.md`.

## Skill engines and craft layers (`skills.json`)

- **Engines are specific**: each one is a whole pipeline for one kind of content. `studio` (this repo's scenes, explainers and trends),
  `cinematic` (documentary/story), `shotcraft` (product promos from real page captures), `explainer2` (anything2explainer: 2-8 min
  topic explainers, 16:9), `bang` (HTML+GSAP openers, bumpers, kinetic type, explainers), `lemo` (99 art-directed film styles).
  Pick by the engine's `for` keywords. Every engine except `studio` writes `films/<id>/` and renders `films/<id>/out/<id>.mp4`.
- **Layers are general**: rules that stack on any engine listed in their `applies` field (motion craft, anti-PPT, narration,
  directing, sound design, beat sync, shot cards, final review). `on` lists the engines where a layer is on by default.
- The GUI (Create → Engine, and the Skills tab) builds the agent's brief with `skills::brief` in `crates/vs/src/skills.rs` and
  runs the whole engine as one "film" job that holds the render lock.
- Upstream repos live in `vendor/ext/` (gitignored) and are linked into `.claude/skills/`. Use `scripts/skills-sync.sh` to fetch
  them (no args), `update` to refresh them, `deps <engine>` to install an engine's tools, or `status`. Licences:
  anything2explainer is PolyForm Noncommercial, so commercial use needs the author's permission. Lemo's docs are CC BY-NC
  (films you make are yours, but the docs can't be redistributed), and its `living-screencast` style is blocked.
- Every engine narrates with the cloned voice through `vs say --file lines.json --split DIR`, which writes one `<id>.wav` per
  line plus `dur.json`.

## Layout

- `crates/vs` – Rust CLI `vs` (binary at `target/release/vs`): build, render, voice, Openverse, trends, AutoPost.
- `studio/` – Remotion 4 project (React 19). Every frame is a React render; `vs render` runs Remotion with parallel Chromium tabs.
- `projects/<id>/project.json` – one video. Outputs land in `projects/<id>/out/` (`<id>.mp4`, `<id>.srt`, `-draft` variants, contact sheets), credits in `projects/<id>/credits.txt`.
- `studio/public/p/<id>/` – generated per build (timeline.json, narration.wav, music, images). Gitignored.
- `.cache/` – voice chunks, Openverse downloads and searches. Safe to delete; costs re-synthesis time.
- `vendor/claude-launchvideo` (MIT): reference Remotion film; `studio/src/lib/anim.ts` is adapted from it.
- `../mockup/core` (sibling repo, MIT): path dependency of `vs` (feature `mockup`, default on) for `mockup` scenes; renders cached in `.cache/mockup`.
- `/Volumes/MacX/Ads/<product>/` (env `VS_ADS_DIR`): shared product screenshots, raw or finished mockups from the mockup app (`<screen>-<device>-<angle>.png`). `crates/vs/src/product.rs` groups angles per screen, classifies mobile/desktop, writes contact sheets (`.cache/ads/`) and keeps the durable part in `<product>/.studio/` (`brief.json`: what each screen shows + hotspot boxes, written once by Claude; `overrides.json`: GUI flips/hides). Scenes `walkthrough` / `duo` / `wall` in `studio/src/scenes/product.tsx`.
- Auto-publish (`crates/vs/src/publish.rs`, `social.rs`, config `content/publish.json`): when a final render finishes, `vs gui` schedules it in AutoPost. Own avatar + cloned voice -> Instagram `_festomanolo`; all other videos -> Instagram `florah_vista` + YouTube. Per target: best posting time (audience-peak curves in the config, min gap, max per day, collision check against AutoPost's own schedule), a platform-specific caption + hashtags (project.json `social` block written by the agent, composed from the script otherwise). State in `<projects|films>/<id>/publish.json`; failures retry every ~10 min. Key: `AUTOPOST_API_KEY` in the environment or `<repo>/.env` (gitignored). `vs publish <id> [--dry-run]`, GUI `/api/publish`. Owner videos also get a feed card: `assets/post-card/template.png` (1080x1350) minus its text = `plate.png`, text set large by `scripts/post-card.py render` (hook + short payoff, from project.json `social.card` {top, bottom} or the script); `vs cards [id] [--force]` renders them to `projects/<id>/out/<id>-card.jpg`, and the publisher schedules the card as its own Instagram image post at a separate best time (`cards` in content/publish.json). Every video (both accounts) also gets a Reel cover `-cover.jpg` (1080x1920, sent as the Instagram image `thumbnail` = cover_url) and a YouTube thumbnail `-thumb.jpg` (1280x720, settings.thumbnail), same plate art + hook (`covers` / `thumbnails` in content/publish.json); `vs cards` renders all of them. Finished videos are also filed under `output/festomanolo/<id>/` or `output/general/<id>/` (`vs shelve`).
- AutoPost itself (`/Volumes/MacX/projects/auto-post`) is kept alive by `scripts/autopost-up.sh` (LaunchAgent `com.autopost.stack`, log `.cache/autopost/stack.log`). It rebuilds a missing `dist` or `.next`: these are gitignored, so disk cleaners delete them.
- `studio/public/fx` + `studio/src/effects/library.json`: OpenFilm's transition/effect pages (CC0, from github.com/openfilm/openfilm), imported by `node scripts/import-openfilm.mjs <openfilm checkout>`; played by `studio/src/effects/Library.tsx`. The injected host shim is adapted from OpenFilm's FILM_CLOCK (MIT).
- Real media (`crates/vs/src/realmedia.rs`): `imageQuery` and scene `bgQuery` photos try Wikimedia Commons first (PD / CC0 / CC BY only), then Openverse; `footage` scenes fetch a Pexels clip for `videoQuery` (key `PEXELS_API_KEY` in the environment or `.env`; picks kept in `.cache/footage.json`).
- `vendor/openverse`: Openverse source; we use its public API (`crates/vs/src/openverse.rs`).
- Looks: `studio/src/themes.json` = palettes (colours) + styles (fonts, background, glow, grain, vignette, letterbox) + fonts, shared by `src/theme.ts` and the GUI (`/api/looks`). Project fields `theme` (palette id), `palette` ("auto" | "auto-dark" | "auto-light" | colour object; auto is computed from the scenes' screenshots by `crates/vs/src/palette.rs`), `style`.
- Host clips: `visual.hostClip` = a Gemini clip of the owner saying that scene's line, unique per video (`assets/avatar-video/gemini/<id>/`). `crates/vs/src/hostclip.rs` converts its speech to the owner's voice (`scripts/host-voice.py`, Chatterbox VC, timing unchanged) and `studio/src/components/HostClip.tsx` shows it full frame. `crates/vs/src/hostmaker.rs` makes missing hook/outro clips by itself before a final `make` started by the GUI or autopilot: it opens Chrome on the profile named in `content/hostclips.json` (`festomanolo`) if that profile has no window, runs `claude -p --chrome` on the one Gemini chat, checks the download for speech and writes `hostClip`. If Gemini is full, the calendar video steps aside and asks again every `retryMinutes` for up to `waitHours` (shared state `.cache/hostclips-wait.json`); after that, or on any other failure, it renders without the host and the job log says why. The old stock host (`src/avatar`) only runs with `avatar.style: "video"`.
- `scene3d` visual (`studio/src/scenes/scene3d.tsx`, @remotion/three): presets hero/orbit/cubes/globe; `vs render` adds `--gl=angle` when a project uses it. meshy-dev/threeRT (`vendor/ext/threeRT`) is a hardware ray tracer that needs Apple silicon, so it is reference only on this Intel Mac.
- `toon` visual (`studio/src/scenes/toon.tsx`, engine in `studio/src/toon/`): cel-shaded cartoon episodes for the faceless channel, all procedural (no assets). `brush.ts` = instanced shapes + ink outline + surface patterns, `actors.ts` = people (looks, acts, held things), `world.ts` = sets and props. New look/set/prop = one entry there plus its name in the make-video skill. Everything is posed from the frame time; never use a clock or Math.random.
- `lesson` visual (`studio/src/lesson/`): one continuous board for the whole video (`LessonFilm.tsx`, chosen in `Video.tsx` when every scene is `lesson`). `core.ts` is pure (expressions, live variables, what is visible at time t) and shared with `scripts/lesson-check.mjs`; `objects.tsx` draws, `rooms.tsx` is the background. `scripts/lesson-render.mjs` renders with a slim bundle. Lessons are never posted (`publish.skip`); Sphere's `scripts/lessons.py` publishes them.
- `.claude/skills/cinematic-film` (MIT, from github.com/moh4696/cinematic-skill, upstream copy in `vendor/ext/cinematic-skill`): documentary-style films in Python/Skia. Run via `scripts/cine <script>` (venv `/Volumes/MacX/Apps/Cinematic/.venv`, bundled ffmpeg, Remotion's ffprobe); `scripts/cine voice --project films/<id> [--sample sw]` narrates with the cloned voice through `vs say --file`. Films live in `films/<id>/`.
- GUI writer: `vs gui` runs the script phase with Claude Code, Gemini CLI, Antigravity, OpenCode or Codex (`Agent` in `crates/vs/src/gui.rs`; picker on the Create tab).

## Contract between Rust and React

`Timeline` in `crates/vs/src/project.rs` and `studio/src/types.ts` must match (camelCase JSON).
Scene `visual` is opaque to Rust except `type` (timing rules for quiz/wyr/outro) and `imageQuery` (resolved to `image`).
Project `fx` is passed through untouched to `Timeline.fx`; `visual.transition` / `visual.fx` / `visual.sfx` are read only by React.

## Effects pipeline (studio/src/effects)

- `Transition.tsx` plans one cut per scene, seeded by project id + scene index: built-in kinds (push, slide, zoom, wipe, whip, flash) or `lib` (an OpenFilm page centred on the cut). Curated library pools are `CALM_LIB` / `PUNCHY_LIB`; editing them or `LIB_SHARE` changes the cuts of every existing project on re-render.
- `Library.tsx` loads a page in a Remotion `<IFrame>` and seeks it on every frame (`film.frame(t)`, CSS animations held at t), so parallel tabs render identically.
- `Sfx.tsx` (synthesised kit in `public/sfx`, ducked under the voice), `Overlays.tsx` (grain, vignette, accents).

## Commands

```sh
cargo build --release                 # the CLI
cd studio && npm install              # once
vs make <id> --draft                  # fast check: macOS voice, half res
vs make <id>                          # final: cloned voice
vs build <id> / vs render <id>        # separately
vs studio                             # Remotion Studio, live preview
vs gui                                # web app on 127.0.0.1:4317: prompt → script (claude -p) → voice → render → AutoPost
vs say "text" -o test.wav             # voice test
vs say --file lines.txt -o take.wav [--sample sw] [--pause 650]   # one utterance per line (cinematic-film takes)
vs say --file lines.json --split voice/ [--draft]    # [{id,text}] -> voice/<id>.wav + dur.json (skill engines)
scripts/skills-sync.sh [update|deps <engine>|status] # external video skills (skills.json)
scripts/cine <script> [args]          # cinematic-film scripts (check_setup, new_project, voice, render...)
vs fx [transitions|effects]           # OpenFilm library: names, durations, vars
vs render <id> --loudness -14|off     # final renders: two-pass loudnorm to -14 LUFS (drafts skipped); every render writes out/<id>.srt
vs sheet <id> [--draft]               # contact sheet PNG of the render, for review
vs search audio|images "query"        # Openverse
vs trends                             # topic ideas
vs channels / vs post <id> -c <id>    # AutoPost (env AUTOPOST_URL, AUTOPOST_API_KEY)
vs product [<folder>] [--sheets] [--brief f.json]   # Ads folders; scan one (n id mobile|desktop), contact sheets, store a brief
vs devices [--json]                   # mockup devices + orientations (mockup-core from ../mockup)
vs mockup shot.png -d iphone-15-pro -r right   # screenshot -> 3D device PNG with shadow
cd studio && npx tsc --noEmit         # typecheck
cargo test --release -p vs            # Rust tests
```

## Rules

- Openverse downloads are limited to CC0 / PDM / CC BY (no share-alike or non-commercial). Keep credits.
- Trend videos: write scripts fresh, never copy post or comment text from Reddit or elsewhere. Story cards stay unbranded.
- Library pages (public/fx) must draw from t alone; re-run the import script rather than editing them by hand.
- Avoid CSS `filter: blur()` on settled elements; it costs render time (only apply it while animating).
- Product screens: look at screenshots once per product (contact sheets -> brief.json), never per video. Hotspot boxes are percent of the screen's primary image (raw screenshot, or the flat finished mockup).
- Second voice engine: `"voice": {"engine": "chatterbox", "lang": "sw"}` runs Chatterbox Multilingual (MIT) from `/Volumes/MacX/Apps/Chatterbox` (`.venv` + `say.py`, env `CHATTERBOX_DIR`), cloning the same sample; use it for Swahili and other non-English videos. Intel Mac: torch is pinned to 2.2.2 there (the last x86 macOS build), chatterbox installed `--no-deps`. `fast.py` is the optimized loop (CFG off = batch 1, SDPA except the 3 aligned-head layers, int8 transformer, Turbo `s3gen_meanflow` 2-step decoder, cached conds); Default preset is `best` (upstream decoder, fp32, CFG 0.5); `"preset": "fast"` uses the optimized path, which the owner found audibly synthetic. Voice samples: `voice/me.wav` (English), `voice/sw.wav` (Swahili, select with `"sample": "sw"`).
- Third voice engine: `"voice": {"engine": "kokoro", "speaker": "af_heart"}` runs Kokoro-82M (Apache-2.0, English only) from `/Volumes/MacX/Apps/Kokoro` (`.venv` + `say.py`, env `KOKORO_DIR`): a natural stock narrator, not the owner's clone, about 25x faster. Faceless channels use it; the tech channel keeps the clone. Job bodies take `"voice": "clone" | "kokoro:<speaker>"`; `VS_DEADLINE` (unix s) pauses narration with exit code 75 so long videos are voiced over several nights.
- The voice engine is the slow part (CPU, Intel Mac). Never invalidate the cache key casually (`chunk_key` in tts.rs).
