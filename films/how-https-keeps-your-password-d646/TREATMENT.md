# How HTTPS keeps your password secret — treatment

## Brief (questions I would have asked, decided)

- **Style**: Whiteboard Explainer (`whiteboard`), chosen in the GUI.
- **Language**: English, voice and on-screen text.
- **Length**: ~25 s (test video). Frame 540×960 vertical (draft = half of 1080×1920), 24 fps.
- **Voice**: the owner's cloned voice via `vs say` (draft quality: the macOS draft voice). No ASR check: the library's voice tier is not installed.
- **Material**: none from the user; everything is drawn in code. No brands, no real site names ("bank.com"-style stand-ins only: I use a generic "site").
- **Storyboard review**: no (headless).
- **Music**: synthesized, no samples (synth arpeggio, the style's "tech topic" option), well under the voice.
- **Facts**: simplified TLS 1.3 / Diffie–Hellman key exchange: each side keeps a private value, swaps a public value, both compute the same shared key; a passive listener who sees only the public values can't compute it. Password then travels encrypted. The padlock also means the site's certificate was checked; the film keeps to "the padlock = this secure connection" in plain words.

## Three candidate structures

1. **A single journey** (chosen): the password travels from the phone on the left to the server on the right along one drawn line; the eavesdropper sits under the line. First pass it's readable, then the key exchange happens above the line, then the second pass turns it to gibberish. Before/after on the same line, so the eye compares for free.
2. **A debate**: two pens (browser, site) on two halves of the board, each drawing its private colour, meeting in the middle as the shared key. Lovely for the key exchange but 25 s can't also hold the Wi-Fi setup and the gibberish payoff.
3. **A proof**: the question "can they read it?" at the top, the board fills down with steps, last step boxed "NO". Too static for vertical, reads like a slide.

Chose 1: one spine (password journey), and the ending echoes the opening (the same line, the same eavesdropper, a different result).

## Logline and arc

A password crosses café Wi-Fi in plain sight; two machines agree on a secret over the same open line; the password crosses again, and the eavesdropper sees only scribbles.
Setup (exposed) → turn (key exchange, padlock) → ending (same journey, gibberish).

## Benchmark

- **minutephysics**: one sentence = one drawing, simplest geometry. Learn: economy. Don't take: drawings, hand.
- **RSA Animate**: continuous board, camera travels instead of cutting. Learn: regions and camera rides. Don't take: characters, hand, look.

## Board layout (world 1080 wide × 2600 tall, vertical camera rides)

- Region A (top): title "HTTPS" small, phone (left) — dashed wavy Wi-Fi line — server (right); eavesdropper (an ear with eyes / spy face) under the line.
- Region B (middle): key exchange: two paint pots (private colours) + one shared public colour → mixed key glyphs on both sides (the classic colour-mixing analogy, drawn in marker: private = orange blob each side, public = blue blob, result = same key icon).
- Region C: padlock drawn big, then the line again with gibberish.

## Shot list

| # | t | framing | move | why |
|---|---|---|---|---|
| 1 | 0–5 | medium on region A | slow push in toward line as "password" written | hook: the password is visible |
| 2 | 5–8.5 | medium | ride the pen up/down to region B (track) | one idea leads to the next |
| 3 | 8.5–15.5 | wide on B | hold, then slight push on the key | read the exchange |
| 4 | 15.5–17.5 | close | slow push into the padlock | "this is the point" |
| 5 | 17.5–23 | pull back to region A's line (return) | callback: same line, gibberish | ending echoes |
| 6 | 23–25.5 | pull back full board | the whole lesson as one picture | summary |

Four+ moves: push, track, hold, push-in, return/pull-back.

## Beat sheet (driven from dur.json, not hard-coded)

Lines s01..s05 placed back to back with 0.45 s gaps, 0.4 s lead-in, 1.6 s tail. Each drawing job's deadline window is the line it belongs to; words like "password", "secret key", "padlock", "gibberish" finish writing on their spoken words (estimated by word position within the take).

## Cue map / sound

- Synth arpeggio 104 bpm, A minor pentatonic plucks; tension pad during s01, arpeggio enters at s02, drops to **silence** right before s04 ("padlock"), first sound after the silence is the padlock click (magnet-like clack). Resolves to a major chord under s05.
- Silences: before the padlock (0.45 s), and the final beat after "nothing" before the outro chord.
- Sound transitions: marker squeak of the next region begins before the camera arrives (J-cut) on s02 and s05.

| section | ambience | foley | music |
|---|---|---|---|
| s01 | low room tone + faint café murmur (filtered noise) | marker strokes | pad, low |
| s02–s03 | room tone | marker strokes, magnet clack on key | arpeggio |
| s04 | room tone | silence → padlock clack | stop, then hit |
| s05 | room tone | marker strokes (gibberish scribble) | major resolve |

## Subtitles and type

- Board text: single-line handwriting font from the engine, written in stroke order.
- Burned subtitles: off-white rounded label, handwriting face, accent dash, bottom 12 % free; split at clauses.
- Colours: black `#23262c` (things), blue `#2a5cb3` (signals/public), orange `#d97757` (the accent: the secret/key).

## Not the demo again (checked after reading DEMO.md)

| | demo | this film |
|---|---|---|
| structure | hook on an object → scale reveal → mechanism → twist → joke → fix | one journey shown twice (before / after) on the same line |
| opening | a map pin on a phone | a café Wi-Fi title and a phone, pushed in |
| signature shot | final pull-back to the wall and pen tray | whip back up in the silence to the padlock, then the same line in gibberish |
| camera path | horizontal board, 8000 × 4500 | vertical board, one ride down and one whip back up |
| score | clockwork minimalism, sampled marimba / pizzicato | synth plucks, A minor → silence → bell → A major |
| ending | end card under the title | padlock circled twice, pen capped, pull back over the whole board |

Six of six differ. Shared on purpose: the style's own grammar (eraser, pens, subtitle label).
