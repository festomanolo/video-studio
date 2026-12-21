#!/usr/bin/env python3
"""Lip-match a Gemini host clip to the cloned voice.

The clip shows the owner saying a line; the clone says the same line with its own timing.
Both audios are aligned sound by sound (DTW over MFCCs) and the video is re-timed to the clone.
Prints a JSON report; the output video is silent (the narration track carries the voice).

  host-clip.py clip.mp4 voice.wav out.mp4 --fps 30 --lead 0.18 --dur 4.6 [--mux] [--ffmpeg PATH]

--lead  seconds of picture before the voice starts, --dur  total length of the scene,
--mux   add the voice (for review only).
"""
import argparse, json, os, subprocess, sys
for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(k, "1")
import numpy as np
from scipy.fftpack import dct

SR, HOP, WIN = 16000, 160, 400


def pcm(ff, path):
    raw = subprocess.run([ff, "-nostdin", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], check=True, capture_output=True).stdout
