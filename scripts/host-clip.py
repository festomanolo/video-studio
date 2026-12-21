#!/usr/bin/env python3
"""Lip-match a Gemini host clip to the cloned voice.

The clip shows the owner saying a line; the clone says the same line with its own timing.
Both audios are aligned sound by sound (DTW over MFCCs) and the video is re-timed to the clone.
Prints a JSON report; the output video is silent (the narration track carries the voice).

  host-clip.py clip.mp4 voice.wav out.mp4 --fps 30 --lead 0.18 --dur 4.6 [--mux] [--ffmpeg PATH]

--lead  seconds of picture before the voice starts, --dur  total length of the scene,
--mux   add the voice (for review only).
