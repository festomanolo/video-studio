# Gym tracker app promo (punchy, 20 s, vertical): design record

Engine: video-shotcraft, **autonomous route** (自主自由创作, stages 0–7, no pauses). Quality: DRAFT (macOS draft voice,
540×960 render = 1080×1920 composition at `--scale=0.5`, one review pass). Headless run: every point where a skill
says "ask" was decided here.

## Stage 0: product brief

- **Product**: a dark-mode gym tracker for Android (Galaxy S24 Ultra mockups in `/Volumes/MacX/Ads/gym`, 13 screens:
  Home, Progress week/month, Workouts gym/run, Food, AI coach, Profile, Running, workout detail Glute Builder /
  Lower Power). No live URL, so the product check was read-only on the mockups (`vs product --sheets`).
- **Visual system (from the screens)**: near-black navy surfaces (#05070e → #0b1224), glassy cards with hairline
  borders, one electric-blue accent (primary buttons ≈ #2f5cff), white ink, dot-matrix digits for big numbers,
  rounded geometric sans, large radii. The film reuses this: `src/theme.tsx` (midnight look recoloured to the app's
  blue, no second hue), Manrope (closest open geometric sans; the app's own font is not identifiable).
- **Data safety**: Home (screen 1) and Profile (screen 6) show a personal name ("Namaste"); both are left out.
  The six screens used (workouts, log, progress week/month, running, power) contain no personal, customer or secret
  data (exercise names, generic run names, demo numbers). Nothing was edited.
- **No app name or logo exists in the material**, so the end card is a call to action, not a wordmark.

### Requirement → execution

| Requirement | Decision |
|---|---|
| Punchy, 20 s, vertical | 1080×1920 @30fps, 31 beats of an 86.67 BPM hip-hop bed = 21.5 s; five shots, one move each |
| Real screens: workout log, progress, timers | Log = Glute Builder exercise list (crash zoom); progress = Progress Week vs Month (before/after slider); timers = Running bests, half-marathon 1:52:10 (reticle lock) |
| Clear call to download | Strip-away outro: tap "Start training" → UI evaporates → button survives → "Download now" + pill |
| English, cloned voice | 5 lines via `vs say --split` (`--draft` = macOS voice here); shot lengths derive from dur.json |
| Music auto | `g-eazy-nba-type.mp3` (Arulo, Mixkit free licence): gym/hip-hop energy, drop lands in the first beats. Tech-house track not used |
| SFX | Freesound, all CC0 (11 files, `public/audio/sfx/audio-manifest.json`) |

## Stage 1: direction

Three text directions considered: (A) **"Midnight lab"**: the app's own navy + electric blue, light as the only
ornament, phone as hero object; (B) "Chalk & iron": warm gym photography, chalk textures (off-brand: the app has no
warm palette); (C) "Scoreboard": dot-matrix numbers as the main graphic (too close to a data explainer for a 20 s
promo). **Chosen: A**, because it grows from the product's own tokens. Motion tokens: preset "活力大胆" (energetic/bold):
~18f entrances, `EASE.snappy` bezier(0.16,1,0.3,1), overshoot only where a card's landing calls for it.
Styleframe step skipped: the product's own screens fix palette/material/type, and the cards' gallery look (midnight)
already matches; QA stills from the real render were used instead (out/qa/).

## Story (director's three structures)

1. *Countdown*: 3-2-1 features into the CTA. Rejected: a template skeleton (bang-motion ban 8).
2. *Before/after*: guessing vs knowing. Partly used inside S3 only.
3. **One object's journey (chosen)**: the phone is conjured from a flash, the camera dives into it, its numbers
   change, a target is locked, and finally everything on it evaporates except the one button that matters. One
   subject on screen >90% of the time; the ending reframes the opening ("Stop guessing" → "Start your next session").

## Stage 2: feature → shot mapping (cards read in full + exact demo TSX in `ref/demos/`)

| Feature | Card · style | Demo source | Why |
|---|---|---|---|
| Hook / reveal the app | opening/magician-card-flourish | MagicianCardFlourish.tsx | one-off "conjured" burst; high energy in the first second |
| Workout log | camera/crash-zoom-punch · bounce (CrashZoomReal) | CrashZoomReal.tsx | "look at this" on the set/rep list |
| Progress | data/before-after-slider-scrub | BeforeAfterSliderScrub.tsx | same screen, Week (0.0 t) → Month (16.8 t): the change itself is the message |
| Timers | effects/fui-hud-moves · A reticle-lock-on | ReticleLockOn.tsx | names one timed best while the picture keeps moving |
| CTA | outro/ui-strip-away-outro | UiStripAwayOutro.tsx | "one tap and the complexity disappears" = start training/download |

Each technique is used once. Adaptations and kept "known pit" parameters are listed at the top of every
`src/shots/S*.tsx`. Deviations: S1 card height 68% (not 86%) because 9:16 needs the copy under the card; S3 end stop
84% (not 40%) so "16.8 tonnes / Lifted this month" stays fully revealed; S5 hand-over 8–9f shorter than the demo so the lock-up lands on the
beat and still holds 2 s; tap ripple instead of a desktop cursor.

## Stage 3: storyboard (frame table; source of truth `src/timeline.ts`)

Beat grid: `analysis/beat_data.json` (librosa on the percussive part; T = 0.692309 s, 86.67 BPM, grid residual
large because of hip-hop swing, 1× grid chosen: match 86.6%, mean error 8.2 ms; 0.5×/2× scored lower). The film
starts the track at source beat 20 (14.327 s) so the build-up drop lands in the hook. Output audio offset measured
on the render (cross-correlation vs source) = +36.6 ms (1.1f, AAC priming), stored as `OUTPUT_AUDIO_OFFSET_SEC`.

| # | Beats | Frames | Shot | Key motion | VO | SFX |
|---|---|---|---|---|---|---|
| 1 | 0–6 | 1–126 | Workouts screen conjured | flash 9f → spin flight 48f → hard freeze on beat 3 (src beat 23, strongest early kick) → pulse, sheen; "Stop guessing" rises | s01 at +50 | sparkle, woosh |
| 2 | 6–12 | 126–250 | Glute Builder log | match cut from S1 freeze; lean-back hold, brackets lock, 6f crash push arriving on beat 9 (**whole-frame hit 1**: exposure flash), rebound, follow up; "Every rep, logged" | s02 at +6 | tick, whoosh, impact |
| 3 | 12–19 | 250–396 | Progress Week → Month | rises in (carry from S2's upward exit); slider fling starts on beat 13, bounce, hold, slow scrub, 41f still; "That's 3 elephants" | s03 at +6 | swipe, tick |
| 4 | 19–24 | 396–499 | Running bests | cut on beat; camera settles in; reticle flies in, bites on beat 21 (src beat 41, strong kick); "Personal best" label; "Timed to the second" | s04 at +4 | swipe, lock click |
| 5 | 24–31 | 499–645 | Lower Power → CTA | cut on beat; tap Start training, 6 blocks evaporate outer→centre, button glides to centre ×1.5, lock-up "Download now" + pill lands on beat 27 (src beat 47, kick); holds ~2.7 s, ~0.9 s of silence after the last word | s05 at +42 | glass tap, deep whoosh, riser-hit |

Whole-frame impacts: one (S2 arrival flash). Others are element-level (card pulse, reticle bite, CTA spring).
Transitions: match cut (1→2), carry-up (2→3), two cuts on the beat into a camera settle (3→4, 4→5).

## Stage 6: sound

Three layers: music bed (ducked from 0.5 to 0.24 under every line, 6f ramps, 18f fade-out), voice, foley/SFX pinned
relative to the shot anchors in `SFX` (`src/timeline.ts`, each offset by the sample's measured energy peak). Final
mix normalised to −14 LUFS (two-pass loudnorm, `build.sh`). SFX choices were made from metadata and measurements,
not auditioned by ear (headless run).

## Narration (pre-flight)

Opens in a situation ("Stop guessing what you lifted last week"), one spine (log → see it add up → beat it → start),
the only number converted to felt scale (16.8 t ≈ three elephants: an African elephant is ~5–6 t), no line describes
the picture, ending answers the opening. Draft voice = macOS; final cloned voice will change durations and the shot
table re-flows from `public/voice/dur.json` (copy new takes there).

## Decisions taken without asking (headless)

- Mode: autonomous (set by the GUI). Ink Press template not used.
- No captions track burned in: each shot carries one short on-screen line instead (two text levels max per frame);
  the full narration is in `out/gym-tracker-app-promo-punchy-63aa.srt`.
- Delivery chatter, workbench, JianYing export and publishing skipped as instructed. `src/workbench.ts` not written.
- Demo/library sources kept for reference in `ref/` (not compiled).

## Final review (independent subagent, one round: draft)

Verdict on the first render was "ship after fixes". Fixed, then re-rendered and re-checked on frames and audio:
1. S3 end stop 66% split the "16.8 tonnes / Lifted this month" read-out → fling 96, settle 91, scrub to 84.
2. S4 reticle box sat ~25px left of the Half marathon card → `IMG_CARD` re-measured from the render; box now centred.
3. S4 caption on busy rows → bottom scrim fades in with the lock.
4. Last word ended 0.25 s before the cut → outro +1 beat (now 31 beats, 645f); voice ends 20.56 s, film 21.5 s.
5. First 5 frames nearly black → flash starts at frame 0.

Not fixed (decided):
- **No app name/store badge on the end card**: the material has no app name or logo, and a store badge would claim
  a listing we cannot verify. The owner should add the name (one line under "Download now" in `S5Outro.tsx`) before
  a real post.
- Nits kept: S4 full-bleed (cropped title) is a deliberate push-in; the small "Start training" label during the
  glide and the ghosted tiles at the end of S2 are passing frames (<1 s).
- SFX not auditioned by ear (headless). The macOS draft voice will be replaced; shot lengths re-flow from dur.json.

Checks: motion-craft checklist (one subject per frame, eased entrances, motion blur only while moving, holds ≥1 s
on every headline, no settled blur); anti-PPT bans 1–8 (no bullet slides, no centred title cards between shots,
no fade-only cuts, no template countdown, camera always moving). Loudness −14.1 LUFS integrated. Delivered:
`out/gym-tracker-app-promo-punchy-63aa.mp4` and `-nobgm.mp4` at 540×960.
