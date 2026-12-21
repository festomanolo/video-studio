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
