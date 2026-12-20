# The Man Who Survived Twice: decisions (headless run)

Engine: cinematic-film, `wall` look (dark cork) with a `period` parchment map of southern Japan pinned in the middle,
black-and-white archive photos. 1920x1080, 61.9 s. Accent: highlighter yellow for dates and rings, red for the stamps.
Voice: Kokoro `af_heart` (`scripts/cine voice ... --engine kokoro --speaker af_heart`), per the GUI VOICE settings.

## Gates the skill asks the user to approve (decided here instead)
- **Beat table (`beats.md`)**: 14 lines in 5 takes, `make_beats.py` lint 0 warnings. Facts checked against the brief:
  only Tsutomu Yamaguchi, Hiroshima on business on 6 Aug 1945, Nagasaki bombed 9 Aug 1945, officially recognised as a
  survivor of both in 2009, died 2010 aged 93. No other names, numbers or dates.
- **Derived wording**: "three days later" (6 to 9 August) and "decades" (1945 to 2010) follow from the brief's dates; they
  are not new facts. "Home" comes from the owner's hook. No job, employer, injuries, travel mode or quotes are claimed.
- **Myth**: he is popularly called "the only person to survive both". The brief supports only "officially recognised as a
  survivor of both", so line 10 says plainly "The record is more careful" and the film adds no count of other survivors.
  Who did the recognising is not in the brief, so it is not named.
- **Length**: the first draft estimated 51 s, so I added one line ("Two cities. Two bombs. And the same man, in both.")
  and lengthened two ("away from home"; "He lived on for decades..."). Natural read 61 s with wider pauses. A first fit to 64 s (tempo 0.94) stretched
  the hook past 3 s, so the final is fitted to 61.9 s (tempo 0.97) with a 0.3 s lead: the hook is spoken from 0.3 s to
  3.5 s, and "He survived Hiroshima" lands within the first 1.5 s over the Hiroshima marker.
- **Look test / draft**: probe stills for every line plus strips of the opening and the route move. Fixed: an empty map for
  the first 1.5 s (the Hiroshima marker now pops at 0.25 s), city labels running over the photos (moved to the far side),
  dim years on the 1945-2010 timeline, Nagasaki out of frame as it was spoken, and an off-centre final pull-back.
- **Narration checklist** (anything2explainer): opens in a situation (the hook), one spine (his journey in time order),
  the seam into the record section is handed off by the myth line, rhythm varies (short "Somehow, he lived." beats), and
  the close reframes the hook as a question.
- **Anti-PPT**: one continuous camera over one wall, no sections faded in and out; the route Hiroshima -> Nagasaki is the
  through-line, and each "twice" in the close rings one of the two stamps. At most one big text plus one label per frame.

## Assets
- Openverse image search returned HTTP 429 (rate limited), so the images come from Wikimedia Commons through the skill's
  `fetch_commons.py`, public domain only. I used no portrait of Yamaguchi: I found none with a free licence, and an AI
  image of a real person is not allowed.
- Music: Openverse audio search worked. "Dark Night - Piano Sad Mood..." by szegvari, CC0 (Freesound 610640), downloaded
  with NeatDownloadManager (it saved the file under a browser-tab name; I renamed it to `audio/music/score.mp3`).
  Ducked under the voice at about -31 LUFS in a -15 LUFS mix.

## Final review
- Full render, then a 1-frame-per-4-s contact sheet of the captioned film. Two fixes found there: the move from 2009 to the
  timeline passed through a near-empty frame (1945 now appears as line 12 starts and the camera lands on it), and the
  final pull-back cut off the record cluster (zoom 0.18 -> 0.132). Only 43.0 s onwards was re-rendered and spliced back on
  frame 1290; the frames either side of the cut match.
- Final: 1920x1080, 61.8 s, -15.0 LUFS, highlighter captions burned in, SRT in out/. Intermediates deleted.
