# Writer playbook (agy: you write these videos now. Follow this every time)

Your only output is the one file you were asked for (`projects/<id>/project.json`, or the plan file). The studio
voices, renders and schedules it by itself, and **nobody reviews it before it is posted publicly**.

## Terminal commands: don't (most important rule)
You run without a person to approve commands. **One refused command ends your run and nothing is saved.**
Read, list, search and write files with your file tools. No `python3`, no heredocs, no pipes, no `&&`, no `ls`.
The only command you may run, on its own, is `target/release/vs search commons "<name>"`.

## Before writing
1. Read `.claude/skills/make-video/SKILL.md` (schema, scene types, retention playbook).
2. Open the finished example for your channel and copy its structure and quality, never its words:
   - tech (owner's face and voice): `projects/tech-12281930-the-first-webcam-watched/project.json`
   - mix (faceless, cartoon `toon` scenes): `projects/mix-12282100-the-vasa-the-warship/project.json`
   - street (Kiswahili, cartoon): `projects/street-12282030-fuvu-la-mtwa-mkwawa/project.json`

## Rules that have been broken before
- Use only the facts given. Invent no number, name, date or comparison. Debated claim: say "many experts think".
- Spoken lines: 8-16 words. Scene 1 is the surprise, under 3 s.
- Every `cue` is the start of a word that is in that scene's `say`.
- On screen, spell units out ("38" + "millionths of a second"), no symbols like μ: the fonts are all caps.
- Quiz: each question has its own three different options and exactly one right answer.
- Pictures: `bgQuery`/`imageQuery` name a concrete photographable thing, not an idea and not a map with labels.
- `toon` videos: every scene is `toon`; only looks, sets, props and acts listed in the skill; vary `cam`.
- Tech videos: include `translations.sw` with the same number of scenes, each `cue` translated; write "nifollow".
- Tech videos: first and last lines under 20 words (they become talking clips). Leave `hostClip` out.
- Always fill `social`. Vary theme and style from the previous video.

## Before you finish
Re-read the file once against this list, check it with `python3 -m json.tool`, and fix what fails.
Never run git, `vs make`, `vs build`, `vs render`, `vs publish` or `vs post`.

---

# Supervising Antigravity (agy): what to check every time

How I run it: the GUI (`vs gui`, Create tab, agent "Antigravity", engine "Studio scenes", mode Explainer, avatar on,
quality **Draft** first). The job API is `POST /api/jobs` with the same fields (see the example below).

## Before you run
- agy needs a Google login once: run `~/.local/bin/agy` in Terminal and sign in. Headless runs can't log in, so they time out after 60 s.
- agy talks to Google's servers. On a shaky connection it retries by itself (`cli.log`: "Run: attempt N failed"). Sometimes it ends with "Antigravity stopped: ERROR"
  even after it has written the file. The GUI still carries on when `project.json` is valid, so check the file rather than trusting that error.
- Log: `~/.gemini/antigravity-cli/cli.log`.

## Review checklist (agy's script, before the final render)
1. **Numbers it made up.** Anything you didn't give it in the brief is suspect.
   - Video 1: it wrote "thirty times higher than a plane". Satellites are at 20,000 km and planes at about 10 km, so it's **2,000×**. Fixed by hand.
   - Lesson: put every number in the brief (the calendar's "Facts to use" column) and tell it "use no other numbers".
2. **Line length.** The skill says 8-16 spoken words. agy wrote a 22-word line. Long lines feel rushed and the captions get crowded.
3. **Cues.** Every bullet/diagram `cue` must be a word from that scene's `say` (video 1: all OK).
4. **Hook.** The first scene must say the surprise in under 3 s (video 1: OK).
5. **Look.** It picks a palette and style itself. Vary them across the week so the feed doesn't look repetitive.
6. **Symbols in big text.** `bold`/`cinematic` styles use an all-caps font: "38 μs" rendered as "38 MS" (milliseconds, 1000×
   wrong). Spell units out in `stat` values ("38" + "millionths of a second").
7. **Don't run two builds of one project at once.** A second `vs make` rewrites narration.wav under the first render (416 errors,
   delayRender timeout). Wait for the GUI job to finish before rebuilding.
8. Then run the draft, `vs sheet <id> --draft`, look at the PNG, and only then run the final with the cloned voice.

## Brief template that works
```
<Topic>. CHANNEL: inspiring tech for everyone (non-tech viewers must follow every word).
Length 30-40 s, 7-8 scenes, 8-16 words per line. Scene 1 hook under 3 s: "<hook>".
Facts (use these, no other numbers): <facts>.
One everyday analogy. Visuals: title, stat, diagram, bullets, at most one scene3d, outro.
End on an inspiring line + "Follow for the magic hiding in your everyday tech". Caption with 3-5 hashtags.
```

## Weekly planner (Calendar tab → "Plan next week now", or automatic on the planning night)
First run (week of 2026-11-30): it filled exactly the 10 empty slots, with a good mix of formats and mostly correct facts. What I fixed:
- A quiz where two of the three answers were the same (Venus), and one question had two right answers (Uranus also spins backwards).
  Check that quiz questions have one clear answer each and different answers.
- A popular science story stated as settled fact (Yellowstone wolves "changed the rivers", which scientists still debate). Add a note
  telling the writer to say "many scientists think" for claims like that.
- Spend 5 minutes every Sunday reading next week's items in the Calendar tab. That is your quality gate: the autopilot
  makes whatever is planned.

## Night 1 (2026-11-24) autopilot log
- Jokes (mix): agy's script was clean (original wordplay, kind, ends with a question for comments). It took 27 min end to end.
- **The render had a caption bug, not an agy bug:** the highlighted word scaled up and covered the spaces next to it ("MYDICTIONARY").
  Fixed in `studio/src/components/Captions.tsx` (each word now has room for its pop), and the video was re-rendered.
  Lesson: always open the contact sheet. Some bugs come from the studio's code, not from the agent.
- Undersea cables (tech): agy used only the facts it was given and spelled the stat out ("99" + "percent of intercontinental data").
  The rules in the channel brief work.
- **agy's login lapsed partway through the night.** Five scripts failed with "Authentication required… timed out", and later
  ones worked again. The autopilot now treats this as temporary: it retries the item after 10 min and doesn't count it
  as a failed try (it gives up after 6 lapses). If the Calendar keeps showing "login lapsed", run `~/.local/bin/antigravity` once and sign in.
- Country quiz (mix): agy reused the same three options (France, Vatican City, Italy) for every question, so viewers could
  guess by elimination. It also hid the question in a bracket ("Most time zones (12, incl. …)?"), and its background
  search ("world map travel") found a map labelled SCOTLAND. Fixed by hand. Lessons: tell it "each question gets its own three
  options", and always check the background in the contact sheet.

## Voices (from 2026-11-24)
- **tech** channel: your cloned voice + your avatar (`"voice": "clone"` in channels.json).
- **mix** and other faceless channels: a natural narrator voice, Kokoro-82M (Apache-2.0, local, `/Volumes/MacX/Apps/Kokoro`),
  `"voice": "kokoro:af_heart"`. It's about 25× faster than the clone (7 lines in 50 s instead of about 20 min). Change it per channel
  in the Calendar tab (Voice ▶ to listen), per video in the item editor, or per one-off video on the Create tab.
- In project.json: `"voice": {"engine": "kokoro", "speaker": "am_michael"}`; on the CLI: `vs say … --engine kokoro --speaker bf_emma`.
  Kokoro speaks English only, so Kiswahili videos keep the cloned voice (Chatterbox).

## Long videos
- Length is set per channel or per video: short 30-60 s, medium 1.5-3 min, long 5-8 min, xl 10-15 min (Create tab: Length).
- In the cloned voice a 10-min video needs about 10 hours of voice. The autopilot starts it when 45+ min are left in
  the window, the voice pauses at 06:00 (`VS_DEADLINE`, exit code 75, every finished line is cached), and it carries on the
  next night until the video renders. Short videos due today or tomorrow are always made first.

## Supervisor loop (Antigravity or any agent) - production + AutoPost
Run `vs status` (JSON): AutoPost reachability and what is scheduled ahead, calendar counts, failed items with their errors, per-video publish state.
- Nightly window 01:00-06:00 makes the planned items; `vs gui` publishes each finished video to AutoPost by itself.
- A failed item "the agent finished but project.json is missing or invalid" with a log line "no output produced - a tool required the command permission" means the headless agent ran a shell command that was auto-denied (2026-11-26: newer Antigravity builds verify their writes with `test`/`cat`). The GUI now passes a session-only read-only allow list with `--settings`; if a new command is denied, add it there (never git, vs make/render/build/publish).
- Fix an item: set `status` to `planned` and `tries` to 0 in content/calendar.json. Re-queue a publish: `POST /api/publish/retry/<id>`.
- Talk to the AutoPost session: it owns AutoPost (backend :3000, UI :4200, R2 storage); it must be asked to restart it. The studio never edits AutoPost code.
