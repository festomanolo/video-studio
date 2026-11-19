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
