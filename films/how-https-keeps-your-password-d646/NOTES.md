# Notes: decisions made without asking (headless run)

- **Style**: Whiteboard Explainer, as set in the GUI.
- **Brief questions**: answered in TREATMENT.md (top). No storyboard stop (not requested).
- **Voice check**: the library's voice tier (faster-whisper) is not installed, so `asr_check.py` was skipped as the GUI allows. Word timings are estimated from each take's length and the word's position in the line (`wt()` in film.js); every time derives from voice/dur.json, so the final cloned voice can replace the draft with `sh build.sh --vo` (drop `--draft` in build.sh for the cloned voice).
- **Vertical**: the library's whiteboard engine is hard-wired to 1920×1080. The project copy (engine/wb.js) gets a `SCR` screen size and scale (`setScreen`), so the page lays out a 1080-wide world and renders at any size (540×960 draft, 1080×1920 final with `sh build.sh --size 1080x1920`).
- **Rendering**: the machine was heavily loaded by other jobs (load average > 100), so parallel Chrome workers timed out; build.sh renders with one worker.
- **Subtitles**: burned into the picture (the style's caption design). The GUI asks for out/<id>.srt; it is written there, and also as subtitles_en.srt per the library's delivery list. A player that auto-loads a .srt named like the video will show captions twice; turn the track off.
- **Facts**: simplified. Real HTTPS (TLS 1.3) uses an ephemeral Diffie–Hellman exchange (private value + public value each side, same shared secret), and the padlock also means the site's certificate checked out. The film says only "That's what the padlock means".
- **Music**: synthesized plucks (the style's "synth arpeggio for tech topics") rather than sampled instruments, to avoid a large sample download on a nearly full disk.
- **Review (one pass, draft)**: contact sheet from the final file, frame strip across the whip, blackdetect (0 black frames), loudness −14.1 LUFS / −1.5 dBTP. Fix round: the whip back to the padlock strobed (too few motion-blur sub-frames); the camera now gets up to 32 sub-frames and the move starts 0.25 s earlier. Known minor: the "you" / "site" labels write fast (0.23 s window) at ~4.3 s.
