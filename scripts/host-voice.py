#!/usr/bin/env python3
"""Turn the speech of a Gemini host clip into the owner's voice, keeping its exact timing (so the lips stay in sync).
Chatterbox voice conversion (MIT), run with /Volumes/MacX/Apps/Chatterbox/.venv/bin/python.

  host-voice.py in.wav out.wav --ref .cache/voice/ref-<key>-10s.wav [--threads 2]
"""
import argparse, glob, logging, os, time, warnings
warnings.filterwarnings("ignore"); logging.disable(logging.WARNING)
ap = argparse.ArgumentParser()
