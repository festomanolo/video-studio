# Supervising Antigravity (agy): what to check every time

How I run it: the GUI (`vs gui`, Create tab, agent "Antigravity", engine "Studio scenes", mode Explainer, avatar on,
quality **Draft** first). The job API is `POST /api/jobs` with the same fields (see the example below).

## Before you run
- agy needs a Google login once: run `~/.local/bin/antigravity` in Terminal and sign in. Headless runs can't log in, so they time out after 60 s.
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
6. Then run the draft, `vs sheet <id> --draft`, look at the PNG, and only then run the final with the cloned voice.

## Brief template that works
```
<Topic>. CHANNEL: inspiring tech for everyone (non-tech viewers must follow every word).
Length 30-40 s, 7-8 scenes, 8-16 words per line. Scene 1 hook under 3 s: "<hook>".
Facts (use these, no other numbers): <facts>.
One everyday analogy. Visuals: title, stat, diagram, bullets, at most one scene3d, outro.
End on an inspiring line + "Follow for the magic hiding in your everyday tech". Caption with 3-5 hashtags.
```
