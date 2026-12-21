#!/usr/bin/env python3
"""Turn the speech of a Gemini host clip into the owner's voice, keeping its exact timing (so the lips stay in sync).
Chatterbox voice conversion (MIT), run with /Volumes/MacX/Apps/Chatterbox/.venv/bin/python.

  host-voice.py in.wav out.wav --ref .cache/voice/ref-<key>-10s.wav [--threads 2]
"""
import argparse, glob, logging, os, time, warnings
warnings.filterwarnings("ignore"); logging.disable(logging.WARNING)
ap = argparse.ArgumentParser()
ap.add_argument("src"); ap.add_argument("out"); ap.add_argument("--ref", required=True); ap.add_argument("--threads", type=int, default=2)
a = ap.parse_args()
os.environ["OMP_NUM_THREADS"] = str(a.threads); os.environ["HF_HUB_OFFLINE"] = "1"
import torch, soundfile as sf
torch.set_num_threads(a.threads); torch.manual_seed(0)
from chatterbox.models.s3gen import S3Gen
from chatterbox.vc import ChatterboxVC

t = time.time()
pt = glob.glob(os.path.expanduser("~/.cache/huggingface/hub/models--ResembleAI--chatterbox/snapshots/*/s3gen.pt"))[0]
g = S3Gen(); g.load_state_dict(torch.load(pt, map_location="cpu", weights_only=True), strict=False); g.eval()
vc = ChatterboxVC(g, "cpu"); vc.set_target_voice(a.ref)
print(f"load {time.time() - t:.0f}s", flush=True); t = time.time()
wav = vc.generate(a.src).squeeze(0).numpy()
peak = abs(wav).max()
if peak > 0.89:
    wav = wav * (0.89 / peak)
sf.write(a.out, wav, vc.sr)
print(f"convert {time.time() - t:.0f}s, {len(wav) / vc.sr:.2f}s audio, peak {peak:.2f}")
