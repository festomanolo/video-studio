---
name: visual-lesson
description: Write an animated visual lesson for Scholar's Sphere - one continuous board where a small character lives inside the diagram and every movement lands on the spoken word, so an 11 year old can follow a hard idea (sine, pressure, balancing equations, binary...). Use when the user asks for a visual lesson, a maths/science concept video for students, or a lesson for Sphere. Not for social media videos (make-video).
---

# Visual lesson

About 45-70 seconds, vertical, for students aged 11-16 in Tanzania, many reading English as a second language.
Good examples to copy from: `projects/lesson-sine-cosine`, `lesson-pythagoras`, `lesson-pressure`,
`lesson-balancing-equations`, `lesson-photosynthesis`, `lesson-binary-numbers`. Read two before writing.

## What makes it work (do these, in this order)

1. **One physical picture.** Find the thing the idea *is*: sine is a height on a big wheel, pressure is arrows sharing
   squares, a balanced equation is a level scale. One picture for the whole lesson, not a new one per scene.
2. **One live variable drives it.** Declare `a` (the angle), then write positions, bars, rulers and numbers as
   expressions of `a`. The narration only moves `a`; everything moves together. That is the explanation.
3. **Ask before telling.** Open with a question the picture raises. The first frame already shows the picture.
4. **Name things late.** Show it, then give its name, then the formula. The `card` above the board is built up piece by
   piece and gets its answer only when the voice says it.
5. **Easy, easier-looking, surprising.** Three worked cases: an obvious one, a second to confirm it, one that breaks a
   wrong guess (below zero, one square, a missing atom).
6. **Say what it is for,** with something from daily life here (a school bag, a mango, a big tree), then one closing line.

Script: spoken, 5-12 words a sentence, one idea per scene, 8-12 scenes. Everyday words. Spell numbers out ("thirty
degrees"). No jokes about the student, no "simply", no "as you can see". Every claim must be true and hold for the exact
numbers shown. If a simplification is used, it must not be something a teacher would have to correct later.

## project.json

```jsonc
{ "id": "lesson-osmosis", "mode": "trend", "format": "vertical", "fps": 30, "style": "clean",
  "photos": false, "avatar": { "style": "none" }, "publish": { "skip": true },          // all required
  "voice": { "engine": "kokoro", "speaker": "af_heart", "sentenceGap": 0.35 },
  "caption": "one sentence",
  "lesson": { "title": "Topic: the idea in a few words", "subject": "Physics", "level": "Form 1", "topic": "Pressure",
    "summary": "One sentence a student reads before watching.", "cover": 27,             // cover = second with the clearest picture
    "facts": ["12/4 == 3", "sin(30) == 0.5"],                                            // EVERY number claimed, as an expression that must be true
    "quiz": [ { "q": "...", "options": ["...", "..."], "answer": 0, "why": "..." } ] },   // 3 questions; new cases, not repeats of the video
  "scenes": [ { "say": "Now ride a quarter turn.", "visual": { "type": "lesson",
      "room": "class",                    // first scene only: class | lab | field
      "clear": true,                      // wipes the board first
      "card": "sin 90°",                  // text above the board from the start of the scene ("" removes it)
      "vars": { "a": 0 },                 // declare variables (names: letters; not x, i, t, pi)
      "objects": [ { "id": "me", "type": "mascot", "x": "3*cos(a)", "y": "3*sin(a)", "rot": "a-90" } ],  // a LIST: later = on top
      "do": [ { "cue": "Ride", "set": { "a": 90 }, "until": "turn" } ] } } ] }
```

**Board:** x -5..5, y -5.5..5.5, y up, (0,0) in the middle. Objects stay until `hide` or a scene with `clear`.

**Timing.** `cue` is a word spoken in that scene ("one#2" = its second time; an exact word wins over a longer one).
An object with a `cue` appears then, otherwise at the scene start. `at` adds seconds.
**`do` steps:** `set` { variable or "object.property": number or expression } with `over` seconds (0 = jump, default 0.8) or
`until` a word; `ease` smooth | linear | out | bounce; `card`; `show` / `hide` / `pulse` [ids]; `sfx` (chime sparkle tick
switch swoosh-soft swoosh-air swoosh-deep impact). Pops and dings are automatic. Text switches at once:
`"set": { "me.mood": "happy", "label.text": "ON" }`.

**Expressions** (any numeric property): + - * / ^, comparisons, && ||, `sin cos tan atan2` (degrees), `sqrt abs min max
floor ceil round mod exp sign clamp(x,a,b) mix(a,b,k) ramp(x,at,width) smooth(k) if(c,a,b) rand(n)`, your variables,
`t` (seconds, for endless motion), `i` (copy number when the object has `repeat`).

**Objects** (all take `x y rot scale opacity z color fill width repeat cue`, sizes in board units)
- `mascot` { x, y = where the feet stand; rot leans it; size; mood calm|happy|wow|think|sad; lookx, looky }: Tufe, the student's
  stand-in. It should *do* the thing: ride, walk, measure. Needs about 1.3 units above its feet.
- `label` { text, size 0.5, align, style sticker|plain|chip }: sticker = light colours with a dark edge; plain = `ink` text.
- `circle` { r }, `dot` { r }, `line` { x1 y1 x2 y2, head end|both, dash }, `arc` { r, from, to }, `rect` { w, h, align "bottom"/"left" to grow
  from its base, r }, `poly` { points [[x,y],...], open }, `spring` { x1 y1 x2 y2, w, coils }
- `ruler` { dir up|right, min, max, step, unit, value }: a gauge that fills to `value`; add its numbers as plain labels.
- `plot` { fn "sin(x)", from, to, x0, y0, sx, sy }: animate `to` to draw it. `axes` { left right up down }
- `prop` { kind, size, level 0..1 }: sun bulb leaf plant battery drop cloud flame beaker weight mango knife car tree
- `repeat: 12` draws copies; place them with `i`: tiles `"mod(i,3)"`, rows `"floor(i/3)"`; flow `"mix(-4,4,mod(t*0.3+i/6,1))"`.

**Text** (labels and cards): `{1/2}` fraction, `x^2`, `x^{10}`, `H_2`, `[amber:word]` colour, `{{a}}` live value, `{{a|1}}` one decimal.
A live sum must be true at every moment, not only at the end: work out the answer from the rounded number that is shown,
`12 ÷ {{w|1}} = {{12/(round(w*10)/10)|1}}`. Never have two mascots on the board at once: `hide` one as the other arrives.
**Colours:** ink grey line teal deepteal softteal amber deepamber softamber coral softcoral blue softblue green softgreen purple
softpurple brown white paper. One colour per idea for the whole lesson, in the picture and in the formula. On cards use
deepamber / deepteal / coral / blue (amber and soft colours are too pale there); on the board, stickers use the light ones.

## Check, then look

```sh
node scripts/lesson-check.mjs <id>                   # must say ok; read every "look:" line
scripts/vs build <id> --offline                      # voice + word timings
node scripts/lesson-render.mjs <id> --stills         # projects/<id>/out/stills/sheet.jpg: look at it
node scripts/lesson-render.mjs <id>                  # the video
```

On the sheet check: is anything covered or cut off; do labels sit clear of moving things; is the board ever empty for more than
a moment; does each picture alone make its sentence true? Moving things leave the board on purpose only for endless flows.
