---
name: make-video
description: Make a short video end to end in this repo - write the script and scenes as projects/<id>/project.json, narrate it with the user's cloned voice, render React frames to MP4 and optionally post it through AutoPost. Use when the user asks for a video, a short, a reel, a TikTok, an explainer, a tutorial clip, a quiz/trivia/would-you-rather/story/top-list/facts video, or "make a video about X".
---

# Make a video

Two kinds of video, picked with `mode`:

| mode | for | look |
| --- | --- | --- |
| `explainer` | the user's own tech/programming account | the owner's talking video avatar (real footage of them gesturing, lip-synced to the cloned voice) teaches; code, terminals, diagrams, bullets on top; clean captions |
| `trend` | growth accounts | faceless viral formats (hook, quiz, would-you-rather, story card, countdown list, facts), Openverse photo backgrounds, big pop captions, progress bar, SFX |

**Third kind: a cinematic film** (one continuous camera over a designed board of photos, documents, maps,
stamps and big numbers; Python/Skia, not Remotion). Use the `cinematic-film` skill instead of this one when
the request is a documentary, history, true crime, biography, founder/brand story or a "Vox-style" piece.
Run its scripts through `scripts/cine <script> ...` (venv, ffmpeg and ffprobe set up) and keep films in
`films/<id>/`. For the narration in the owner's cloned voice: `scripts/cine voice --project films/<id>`
(`--sample sw` for Swahili); `scripts/cine tts_say --project films/<id>` is the fast macOS scratch voice.

## Workflow

1. **Pick the angle.** For trend videos, run `vs trends` (Google Trends + Reddit top posts) for topics. Use titles as inspiration only: write the script fresh, never copy someone's post text.
2. **Write `projects/<id>/project.json`** (id: lowercase letters, digits, dashes). Schema below; examples in `projects/how-hashmaps-work` and `projects/quiz-tech-trivia`.
3. **Draft first:** `vs make <id> --draft` (macOS voice + half-res render, ~2 min). Then `vs sheet <id> --draft` and Read the PNG it prints (a frame every 2 s). Fix layout/timing in the JSON, repeat.
4. **Final:** `vs make <id>` (cloned voice, full res). The voice is slow on this Intel Mac (roughly 1 min of compute per second of speech), so run it in the background; every sentence is cached, so later edits only re-voice the lines that changed. The final render is normalized to -14 LUFS (`--loudness -16` or `off` to change) and writes `out/<id>.srt` subtitles next to the MP4 (spelled-out letters like "H T T P" read as "HTTP").
5. **Auto-publish:** a finished final render is scheduled in AutoPost by itself (`content/publish.json`): the owner's avatar + cloned voice videos go to Instagram `_festomanolo`, every other video to Instagram `florah_vista` + YouTube, each at its best time with its own caption. Always write the `social` block so the post is hand-written, not templated. `vs publish <id> --dry-run` shows the plan (accounts, times, captions) without posting; set `"publish": {"skip": true}` in project.json to keep a video off social.
6. **Post by hand (only when the user asks):** `vs channels` then `vs post <id> -c <integrationId> [--when now|2026-11-20T15:00:00Z]`. Default is a draft in AutoPost. Credits from credits.txt are appended to the caption automatically.

`vs studio` opens Remotion Studio with every built project for live preview.

## Writing rules

- Script: spoken, short sentences, 8-16 words. One idea per scene. Explainers: 30-60 s (6-10 scenes). Trend: 15-35 s, the first scene is a `hook` under 2 s.
- Spell out what TTS would mangle: "H T T P", "S Q L", "O of one", "x eighty six".
- `cue` on bullets/diagram nodes = a word from that scene's `say`; the item appears when the voice says it.
- Code in vertical videos: keep lines under ~32 characters and 4-10 lines, or it gets small.
- `imageQuery` on any visual (or `backgroundQuery` on the project) fetches an openly licensed photo from Openverse (CC0/PD/CC BY only). `music.query` fetches a music bed. Check what came back in `projects/<id>/credits.txt`; pin a better track with `vs search audio "<query>"` then `music.file`.

## project.json

```jsonc
{
  "id": "rust-ownership",
  "mode": "explainer",            // explainer | trend
  "format": "vertical",           // vertical 1080x1920 | landscape 1920x1080 | square
  "fps": 30,
  "theme": "midnight",            // palette: see "Look" below (midnight, ocean, paper, studio, night...)
  "palette": "auto",              // optional: colours from the screenshots (auto | auto-dark | auto-light) or {bg, accent, ...}
  "style": "clean",               // optional: glow | clean | editorial | bold | tech | cinematic
  "voice": { "timesteps": 10, "clone": "fast" },   // clone: fast (10 s reference) | full (whole sample + transcript, slower, closer)
                                                   // non-English: add "engine": "chatterbox", "lang": "sw" (Chatterbox Multilingual, MIT, same cloned voice; 23 languages incl. sw, fr, ar, hi; "preset": "fast" = 3x faster but sounds synthetic)
                                                   // "sample": "sw" clones voice/sw.wav (native Swahili recording) instead of me.wav; use it for Swahili videos with either engine
                                                   // "tempo": 1.1 speeds narration up (pitch kept); avoid big values, it sounds processed
  "music": { "query": "lofi chill", "volume": 0.08 },   // "query": "id:<openverse id>" pins one track; "under": 16 instead of volume = 16 dB below the voice
    // or { "file": "track.mp3" }
  "backgroundQuery": "neon city night",                 // trend: full-frame photo
  "caption": "post text #hashtags",
  "social": {                                           // how it is posted (crates/vs/src/social.rs fills any gap from the script)
    "hook": "first line, <=110 chars, a curiosity gap or bold claim, no hashtags",
    "caption": "1-3 short lines that pay off the hook, then ONE question that invites a comment (no hashtags)",
    "hashtags": ["#specific", "#topic", "#tags"],       // 4-5, most specific first; Instagram favours few
    "ytTitle": "<=90 chars, curiosity or number, no #Shorts (added automatically)",
    "ytDescription": "2 sentences + what to watch next",
    "ytTags": ["keyword", "phrases"],
    "card": { "top": "<=70 chars hook for the feed card", "bottom": "<=78 chars complete payoff sentence" }   // owner videos only
  },
  "scenes": [ { "say": "spoken line", "hold": 2.0, "visual": { "type": "title", ... } } ],
  "translations": {                                     // optional: a second video in another language, posted with the main one
    "sw": {
      "scenes": [ { "say": "Swahili line", "visual": { "title": "Swahili on-screen text" } } ],   // SAME count and order as scenes
      "social": { "hook": "...", "caption": "...", "hashtags": ["#..."] },                         // Swahili caption, same rules
      "voice": { }                                      // optional overrides; default is Chatterbox cloning voice/sw.wav
    }
  }
}
```

**Language versions.** When the channel brief asks for Swahili, write `translations.sw` in the same project.json. Each entry matches the scene at the same index: `say` is the spoken line in natural, everyday Kiswahili (not word-for-word, and say numbers the way people say them), and `visual` holds only the on-screen text keys you translate (title, subtitle, label, bullets, ...), which replace the English ones. Items and nodes with a `cue` need it translated too: the cue is the start of a word in that scene's Swahili `say` (it times the animation). Leave code, product names and units as they are. `vs make` renders it as `out/<id>-sw.mp4` from a generated `project.sw.json`, and the publisher posts it to the same account at the same time as the English video.

**Current rule (2026-12-21): every `_festomanolo` video gets its own Gemini host clips; the stock clips described below are off unless a project sets `avatar.style: "video"`.**
- The owner appears full screen in the first scene (hook) and the last (outro). The scenes between show no host.
- Put `"hostClip": "assets/avatar-video/gemini/<project id>/hook.mp4"` (and `outro.mp4`) in those scenes' `visual`. The clip must say exactly the scene's `say`. `vs build` converts its speech to the owner's voice with the timing unchanged (`crates/vs/src/hostclip.rs`, `scripts/host-voice.py`), so the lips stay in sync. A missing file stops the build.
- Clips are made on gemini.google.com in the owner's signed-in Chrome, always in the same chat, with `assets/avatar-video/gemini/reference.png` attached, Videos tool, portrait. Save the request next to the clip as `<name>.prompt.txt`; copy the wording of an existing one and change only place, prop, mood and line. A writer without that browser leaves `hostClip` out: the studio server makes the missing clips before the voice step (`crates/vs/src/hostmaker.rs`), so keep the first and last lines speakable in one clip.
- Keep each line under about 20 words (clips are 10 s).

The host is the owner's talking clip (`studio/src/avatar/VideoAvatar.tsx`, frames in `studio/public/avatar-video/`). Each output frame picks the nearby source frame whose mouth openness matches the narration, so hands and head move naturally. It is not always on screen: `src/avatar/host.ts` picks a presentation per scene, seeded by project id + scene index: `closeup` or `full` on the title and outro; mostly `hidden`, `bubble` or `corner` on code/terminal/diagram/compare scenes; a mix of `full`, `corner` and `bubble` elsewhere. It never hides more than 2 scenes in a row and never repeats a look back to back. Each appearance also varies its start point in the clip, mirroring, zoom, colour grade and drift, so it doesn't read as one loop. In landscape, `full` and `closeup` become `side`. To force a look, set `"host": "full" | "corner" | "bubble" | "closeup" | "side" | "hidden"` inside a scene's `visual`. `"avatar": {"style": "none"}` makes a faceless explainer. Trend videos are faceless unless `"avatar": {"style": "video"}`, and then they only use `bubble` and `corner`. To replace the clip: extract frames to `assets/avatar-video/frames`, run `swiftc -O scripts/avatar-frames.swift -o /tmp/af && /tmp/af assets/avatar-video/frames assets/avatar-video/cut`, then `python3 scripts/avatar-pack.py`.


### Retention playbook (apply to every short video)
Taken from a storytelling reference the owner chose (Dec 2026). It shapes the script and the first seconds; facts rules still apply.
1. **Stakes:** someone to root for, something at risk, a time limit. Make it personal to the viewer ("your phone", not "phones").
2. **Big question:** open one question in the first 3 s and answer it only near the end ("Did I hit 10,000?" beats "I started an account.").
3. **Head fake:** lead the viewer to expect A, then show B.
4. **Re-hook:** open the next question before closing the current one, about every 8-10 s.
- **First frame:** the hook headline is fully visible, large and high-contrast at frame 0. No fade-in, no empty screen.
- **Always moving:** something on screen changes every 1-2 s; a headline never sits unchanged for more than 3 s.
- **Fill the frame:** large visual and large captions in the middle; avoid wide empty areas.
- **End:** tease nothing new; ask for a save or a send, and let the last line lead back into the first so it loops.
- **Real things on screen:** viewers must see the actual object or event, not only icons and cards: 3-4 real-photo `fact` scenes (see Explainer visuals). Video clips and music are optional.
- **Pictures:** give every scene a `visual.bgQuery` of 1-3 words naming a concrete, photographable thing from that line ("barcode scanner", "old telephone"), never an idea ("progress"). The build puts that photo behind the scene (`"photos": false` turns it off) and rotates the dark theme per video.
- Only true facts. Stakes and questions must come from the real story, never invented.

### Explainer visuals
- `title` { kicker?, title, subtitle? }: last word of the title gets the accent colour
- `code` { code, lang (rust, typescript, python, go, bash...), filename?, highlight?: [line numbers], typing?: true }: types out over the first 70% of the line, then highlights
- `terminal` { lines: ["$ command", "output", "✓ ok", "error: ..."], title? }
- `bullets` { title?, items: [string | { text, cue?, icon? }] }
- `diagram` { title?, nodes: [{ id, label, sub?, cue? }], edges?: [[from, to, label?]] }: defaults to a chain; packets flow along edges
- `compare` { title?, left: { title, items }, right: { title, items } }: left = bad/old, right = good/new
- `stat` { value: "98%", label, sub? }: numbers count up
- `footage` { videoQuery, imageQuery?, label?, caption? }: optional full-frame Pexels clip (needs `PEXELS_API_KEY`; without it, a full-frame real photo for `imageQuery`). Not required: the owner prefers real photos.
- **Real photos of the actual things talked about:** every video has 3-4 `fact` { imageQuery, label, text } scenes (or `image`) showing the real object, machine, person or place ("television remote control", "ENIAC Penn", "Parker Solar Probe heat shield"). Photos come from Wikimedia Commons first (real archive and object photos), then Openverse. Check credits.txt that each photo shows the right thing.
- `image` { imageQuery | image, caption? }, `device` { screen | imageQuery, caption? } (phone mockup), `quote` { text, author? }
- `mockup` { screens: ["path.png", ...], device?: "galaxy-s24-ultra", orientations?: ["right","portrait","left"], caption? }: **use whenever the user uploaded screenshots of an app or website.** `vs build` renders each screen into a real 3D device (13 devices from the mockup app: `vs devices`; phones/tablets have portrait/landscape/right/left, laptops and iMac front/right/left) and the scene floats it in, pushes the camera in and whips between screens/angles. Several screens: one angle each, cycling; one screen: every listed angle. Paths are relative to studio/public, to the project dir, or absolute. Give it ~3–4 s per screen of narration. Prefer it over `device` for real screenshots.
- `outro` { title, cta?, handle? }
- `scene3d` { preset: "hero" | "orbit" | "cubes" | "globe", kicker?, title?, subtitle?, image? | imageQuery? }: real-time three.js. `hero` puts `image` (a screenshot, product shot) on a floating glossy device slab; `orbit` a glossy knot with orbiting lights (launches, "the future of", AI); `cubes` a wave over a field of columns (scale, data, servers); `globe` a wireframe globe with arcs (networks, global reach, latency). Use it **only when the topic fits** and at most twice per video: it renders slower than 2D scenes. Works in trend videos too.

### Look: palette + style

Pick both from the topic and audience; don't default to midnight every time. The GUI may already set them (the prompt says so).
- **Palettes** (`theme`, studio/src/themes.json). Dark: midnight (violet), neon (lime/pink), sunset, ocean (cyan), forest (gold/green), ember (orange), aurora (teal/pink), graphite (blue, sober), royal (gold/violet), night, charcoal (red), blueprint (navy/yellow), slate. Light: paper (cream/coral), studio (warm grey/amber), wall (kraft/red), mono (white/blue), corporate (pale blue), mint, cream.
- **`"palette": "auto"`** derives the colours from the screenshots the scenes show (product, mockup, scene3d hero): the brand accent becomes the accent. Use it for product ads and app tours. `auto-dark` / `auto-light` force the mode.
- **Styles** (`style`): `glow` (default: drifting colour fields), `clean` (flat, product-site, Manrope), `editorial` (Fraunces serif headlines, ruled paper, vignette: essays, history, opinion), `bold` (Bebas condensed caps over colour blocks: hype, trend lists), `tech` (Space Grotesk, engineering grid: programming, infra), `cinematic` (letterbox, spotlight, grain, Bebas caps: trailers, dramatic stories).
- Good pairs: product ad → `auto` + `clean`; programming explainer → graphite/ocean/midnight + `tech`; history or essay → paper/wall/cream + `editorial`, or night/charcoal + `cinematic`; quiz/trend list → neon/sunset/ember + `bold`; corporate/B2B → corporate/mono + `clean`.

### Product videos (screens from the shared folder)
Product screenshots live in `/Volumes/MacX/Ads/<product>/` (env `VS_ADS_DIR`), shared with the mockup app: raw screenshots and/or finished mockups (`<screen>-<device>-<angle>.png`). Set `"product": { "folder": "<product>" }` on the project, then name screens by id (`vs product <folder>` lists `n id mobile|desktop`; every angle of one screen is grouped under one id).
- **Look at screens once per product, never per video.** `<folder>/.studio/brief.json` holds what each screen shows and its hotspot boxes. If it exists, use it and open no images. If it doesn't, `vs product <folder> --sheets` writes contact sheets (8 phones or 6 desktops per ~1.5k-token image, numbered); read only those, write the brief (`{product, oneLiner, audience, screens: {<id>: {title, shows, hotspots: [{label, box: [x,y,w,h] percent of the image in its cell]}]}}}`), and store it with `vs product <folder> --brief file.json`.
- `walkthrough` { screen, title?, badge? ("NEW"), numbered?, steps: [{ cue, focus, label?, action? }] }: the screen enters as a tilted 3D device, settles flat, then on each `cue` word the camera glides to `focus` (a hotspot label from the brief, or [x,y,w,h] percent), a spotlight dims the rest, a callout chip shows `label`, and `action` adds a finger tap (`tap`, mobile) or a gliding cursor click (`click`/`point`, desktop). 1-3 steps per scene, ~1.2 s apart at least. The workhorse of product videos: one idea per scene.
- `duo` { desktop, mobile, title? }: the laptop/iMac and the phone together ("works everywhere").
- `wall` { title, subtitle?, screens? }: a tilted, scrolling wall of the product's screens behind a headline. A strong opener (defaults to the project's screens).
- Format: vertical suits phone screens; use landscape when most screens are desktop.
- Purpose shapes the script: ad (pain → wall → 2-3 highlights → duo → CTA), feature tour, tutorial / support (numbered tap/click steps in real order), onboarding / staff training, what's new (`badge: "NEW"`), pitch (stat/compare → outcomes).

### Trend visuals
- `hook` { text, emoji? }: slam-in opener with a boom
- `quiz` { question, options: [2-4], answer: index, countdown?: 3 }: the voice reads the question; countdown + reveal are added after it
- `wyr` { a, b, aPct? }: would you rather, vote bars fill after the voice
- `story` { community?, author?, title, upvotes?, comments? }: post card (generic, no platform branding); the following scenes narrate the story with pop captions (use `fact` or `captions` scenes)
- `list` { rank, title, imageQuery? }: countdown entry
- `fact` { text, label?, imageQuery? }
- `toon`: a directed cartoon scene, see "Cartoon episodes" below
- `captions`: nothing but the background + captions (story narration)

### Cartoon episodes (`toon` scenes)
Cel-shaded 3D cartoon: chunky people with ink outlines, crowds, sets, film cuts on the narrator's words (style reference the owner chose, Dec 2026). **For the faceless channel only** (stories, history, myths, "what if"), never the owner's `_festomanolo` videos. Use `"mode": "trend"`, `"photos": false`, no `backgroundQuery`, and make **every** scene `toon`: don't mix with cards or photos. Example: `projects/toon-dancing-plague-1518`. Vertical for Reels/Shorts, `landscape` for long YouTube episodes.

```jsonc
{ "say": "So the city asked its doctors. Their answer? More dancing.",
  "visual": { "type": "toon", "set": "hall", "time": "day", "label": "Strasbourg, 1518",
    "cast": [ { "id": "mayor", "look": "merchant", "at": [-0.75, 0], "face": "doc", "act": "think" },
              { "id": "doc", "look": "scholar", "at": [0.75, 0], "face": "mayor", "act": "talk", "hold": "scroll" } ],
    "crowd": { "count": 40, "act": "look", "mood": "scared" },
    "props": [ { "kind": "table", "at": [2, -1] }, { "kind": "books", "at": [2, -1], "y": 0.85 } ],
    "shots": [ { "cam": "medium" }, { "cue": "Their", "cam": "close", "focus": "doc" },
               { "cue": "More", "cam": "close", "focus": "mayor", "do": { "mayor": "scared" } } ] } }
```
- `set`: gate castle street room hall church field forest city sea harbor desert temple ice cave camp tavern lab, and for Africa: kijiji (round thatched huts, baobab, snow-capped mountain) savanna pwani (Swahili coast town, palms, dhows) magofu (coral ruins with arches) zimbabwe (dry-stone walls and conical tower). `city` is an aerial model (no people). `time`: day dawn dusk night grey. `weather`: snow rain ash embers confetti. `era` (who fills crowds): medieval ancient egypt africa modern (the five African sets already use `africa`; set `"era": "africa"` on any other set with an African crowd); set `modern` for anything after about 1800.
- `cast` (1-4 people): `look`: traveller king queen pope bishop monk nun knight templar guard merchant doctor scholar peasant woman man child roman senator greek pharaoh egyptian viking sailor captain soldier explorer polar scientist gentleman sultan worker; Africa: msimulizi chief chiefess warrior elder mama mkulima mtoto trader askari officer (a colonial officer). `msimulizi` is the storyteller of the Swahili channel. `traveller` is the channel's own guide: use him to open, ask the question or close. `outfit` overrides colours and pieces ({"top": "#2f5d9b", "hat": "crown", "beard": "#333333", "skin": "#7b4a2d"}). `at` = [x, z] in metres, x -3..3 (vertical: -1.2..1.2), z 0 is the front. `to` = walks there during the scene. `face`: camera left right away, degrees, or another id.
- `act`: idle walk run talk cheer point scared angry think pray work fight give read wave kneel sit lie look laugh dance. Only the person speaking gets `talk` (lip-synced to the narrator). `mood`: calm happy sad angry scared smug. `hold`: torch sword spear book scroll coin cup candle cross lantern telescope hammer bag flag shield key staff axe ngao (African hide shield; never `shield`, which carries a crusader cross, for African characters).
- `crowd`: count up to 140, optional `look` (one look for all: `guard`, `templar`), `act`, `mood`, `face` (away = towards the set), `hold` + `holdShare` 0..1.
- `props`: table chair throne barrel crate bed chest candles fire tree pine rock cart ship tent cross bell statue well books gold cannon house tower hay gears globe sarcophagus banner map telescope pot rat column skull cake computer rocket planet coffin loom letter lantern hut baobab palm acacia dhow drum ivory; `at`, `y` (height; a table top is 0.85), `size`, `face` in degrees. Focus a prop with `"cam": "insert", "focus": "<id or kind>"`.
- `shots`: `cue` = start of a word in `say`; the camera cuts there. `cam`: establish wide medium close extreme low top over crane orbit push pull track insert. `focus` = id. `do` / `mood` change someone from that shot on; `shake` for impacts.
- `photo` (optional, one per scene): `{ "commons": "File:<exact Wikimedia Commons name>", "cue": "<word in say>", "caption": "Picha: Kilwa Kisiwani", "secs": 3.2 }` holds a framed real picture over the cartoon from its cue, then leaves. The only picture allowed in a toon scene. Find names with `vs search commons "<query>"`; the file must be that very person, place or thing. A wrong or non-free name is skipped.
- **Direct it like a film**: 2-3 shots per scene, a cut every 2-4 s, never the same `cam` twice in a row; open wide or on a crane, then faces for reactions, an insert for the object being named. Every line must be *acted*: show what the words say. Change `set` or `time` at least every second scene. One gag or reaction shot every 15 s.
- History stays true: the staging is illustrative, but names, dates and numbers come only from the facts given, and debated points are said to be debated. Violence and death stay bloodless.

### Effects and sound (automatic)
Every video gets these with no extra fields:
- **Cut transitions**: one per scene, never the same twice in a row, each with its own swoosh. Explainers use calm push, slide, zoom and wipe; trend videos use whip with motion lines, zoom-through, flash and wipe.
- **Camera**: a slow push-in and drift on every scene.
- **Finishing layers**: film grain, a vignette and drifting background accents.
- **Captions**: key words pop in the accent colour (numbers, ALL-CAPS, `code()`, snake_case, "quotes").

Per-scene beats:
- title: light leak and shine sweep with a sparkle;
- code: a soft typing loop while it types; terminal: typing on commands, a click per output line;
- bullets and diagram nodes: a pop as each lands;
- stat: ticks while counting, then an impact and pulse;
- outro: sparkle, light confetti and a light leak;
- hook: impact, emoji burst, shake and light leak; the next scene opens with riser → impact;
- quiz: a pop per option, a tick per countdown second, then chime, confetti and shake on the reveal;
- would-you-rather: impact and shake when the votes fill;
- list: impact and shake on the rank slam;
- story: a notification ping.

SFX duck to 55% while the narrator speaks, and at most two overlap.

Optional per-scene knobs inside `visual`:
- `"transition": "push"|"slide"|"zoom"|"wipe"|"whip"|"flash"|"cut"` forces how that scene enters, or any **library transition** by name (`"ink-drop"`, `"glitch"`, `"comic-bam"`, `"page-turn"`, `"vhs"`...).
- `"fx": "snow"` or `[{ "name": "light-leak", "color": "accent", "opacity": 0.6 }, "grain"]` lays **library effects** over that scene. Extra keys set the effect's CSS vars (`amount` 0..1, `speed`, `color`...; `"accent"`/`"accent2"` take the theme colour).
- `"sfx": false` mutes that scene's effects and its cut sound.

Project-level `"fx"` (same shape) runs effects over the whole video, under the captions: e.g. `{ "name": "vhs", "opacity": 0.35 }`, `"film-8mm"`, `"letterbox"`.

### OpenFilm library (transitions + effects)
`vs fx` lists all 58 transitions and 70 effects with what each looks like and its vars (`vs fx transitions`, `vs fx effects`). They come from OpenFilm's library (CC0), imported by `scripts/import-openfilm.mjs` into `studio/public/fx` and played by `studio/src/effects/Library.tsx`, seeked to the exact frame so renders stay deterministic.
- About a third of automatic cuts already use a curated library transition (explainers: pixels, scan-tear, dots, light-sweep, slats, hex-tiles, circle-zoom, ink-drop; trend: glitch, rgb-split, speed-lines, flare-whip, shock, comic-bam, swipe-blur, light-leak, datamosh, exposure, circles-burst, vhs), each with a matching cut sound, never two in a row or the same one twice.
- Library transitions fully cover the frame for a moment at the cut; avoid forcing them on a cut where the first word lands on a key visual.
- Good effect picks: trend hooks `speed-lines`, `focus-lines`, `shock-burst`; reveals/outros `confetti-cannon`, `fireworks`, `sparkles`; mood `snow`, `rain`, `embers`, `light-leak`, `bokeh`; retro `vhs`, `film-8mm`, `scratches`, `tv-static`; framing `letterbox`, `viewfinder`, `vlog-frame`, `phone-frame`. Effects are iframes: more than 2 at once slows renders.

The SFX kit is synthesised by `scripts/make-sfx.sh` into `studio/public/sfx/`; code is in `studio/src/effects/`.

## Where things are
- `crates/vs` (Rust): narration via VoxCPM2 (`/Volumes/MacX/Apps/VoxCPM2`, sample `voice/me.wav`), caching, lip-sync envelope, word timing, Openverse, render orchestration, AutoPost upload.
- `studio/` (Remotion, React): `src/scenes/explainer.tsx`, `src/scenes/trend.tsx`, `src/avatar/` (host), `src/components/Captions.tsx`. New visual = add a type in `src/types.ts`, a component, and a case in `src/Video.tsx`.
- Look: `studio/src/themes.json` (palettes, styles, fonts) read by `src/theme.ts` and the GUI; `"palette": "auto"` is computed in `crates/vs/src/palette.rs`. 3D: `src/scenes/scene3d.tsx` (@remotion/three; renders add `--gl=angle`).
- Other skills here: `cinematic-film` (MIT, github.com/moh4696/cinematic-skill: documentary-style Skia films), `remotion-best-practices` (Remotion API), `motion-design`, `animate`, `choreograph`, `review-animations` (animation craft), `ig-*` (captions, hooks and plans for Instagram).
