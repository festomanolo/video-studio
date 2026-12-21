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
