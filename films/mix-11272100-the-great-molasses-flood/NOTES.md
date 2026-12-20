# The Great Molasses Flood: decisions (headless run)

Engine: cinematic-film, `wall` look, sepia archive photos, molasses amber as the one accent. 1920x1080, 63.8 s.
Voice: Kokoro `af_heart` (`scripts/cine voice ... --engine kokoro --speaker af_heart`), per the GUI VOICE settings.

## Gates the skill asks the user to approve (decided here instead)
- **Beat table (`beats.md`)**: 15 lines in 5 takes. `make_beats.py` lint has 0 warnings. Facts checked against the brief:
  only Boston, 15 Jan 1919, about 8.7 million litres, up to about 7.6 m, about 56 km/h, 21 dead, about 150 injured, and
  "people say it smelled sweet for decades" (spoken as "people say", labelled LOCAL LORE on screen). No other names, numbers or dates.
- **Felt-scale comparisons**: "about as tall as a two-storey house" (first draft said "taller than"; a two-storey roof
  ridge is often around 7-8 m, so I softened it to "about as tall") and "faster than anyone could run" (56 km/h is
  faster than any human sprint). Neither adds a new number.
- **Look test / draft**: probe stills for every line and a 30-frame strip of the whole film. Fixed: the hook year cut off
  at the top, the title dimmed by the spotlight, SLOW cropped in the drip close-up, an empty frame on the date, the ellipse
  hiding the BURST stamp, a stray 8.7 counter at the frame edge, and the pull-back cutting off both ends.
- **Length**: the natural read was 60.3 s. I widened the pauses (0.6 s and 1.3 s) and set `--target 64` (tempo 0.96, within the
  skill's 0.90-1.15 range) for a calmer documentary pace, in the series' 60-90 s window.

## Images
- Openverse returned HTTP 429 (rate limited, no API credentials) on every try, with no cached results. I used the skill's own
  `fetch_commons.py` (Wikimedia Commons, which Openverse also indexes) and kept only public-domain files.
  `File:MolassesDisaster.jpg` was CC BY-SA 4.0, so I rejected and deleted it (house rule: no share-alike).
- The downloads ran through the engine's fetcher (small image files the pipeline needs), not NeatDownloadManager.
- Photo labels say only "BOSTON, 1919", so nothing beyond the brief appears on screen.

## Structure (anti-PPT check)
One continuous camera over one cork wall. A molasses wave (a code-drawn `Wave` item) is the through-line: it creeps in under
the cold open, bursts from the tank, towers over a house at 7.6 m, races on at 56 km/h, rises and clings under the wreckage,
and lies across the whole board in the closing pull-back. The turn whips back to the opening SLOW and strikes it out.
At most two text levels per frame (one big word or number plus one label). No section fades; every change is a camera move.

## Sound
Synthesised effects from the cue list, mixed under the voice at -15 LUFS. No music: Openverse audio was rate-limited too.
