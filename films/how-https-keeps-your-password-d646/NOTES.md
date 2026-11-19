# Notes: decisions made without asking (headless run)

- **Style**: Whiteboard Explainer, as set in the GUI.
- **Brief questions**: answered in TREATMENT.md (top). No storyboard stop (not requested).
- **Voice check**: the library's voice tier (faster-whisper) is not installed, so `asr_check.py` was skipped as the GUI allows. Word timings are estimated from each take's length and the word's position in the line (`wt()` in film.js); every time derives from voice/dur.json, so the final cloned voice can replace the draft with `sh build.sh --vo` (drop `--draft` in build.sh for the cloned voice).
- **Vertical**: the library's whiteboard engine is hard-wired to 1920×1080. The project copy (engine/wb.js) gets a `SCR` screen size and scale (`setScreen`), so the page lays out a 1080-wide world and renders at any size (540×960 draft, 1080×1920 final with `sh build.sh --size 1080x1920`).
