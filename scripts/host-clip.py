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
    return np.frombuffer(raw, np.float32).astype(np.float64)


def spectra(x):
    x = np.append(x[0], x[1:] - 0.97 * x[:-1])
    n = 1 + max(0, (len(x) - WIN) // HOP)
    f = np.stack([x[i * HOP : i * HOP + WIN] for i in range(n)]) * np.hamming(WIN)
    p = np.abs(np.fft.rfft(f, 512)) ** 2
    mel = np.linspace(2595 * np.log10(1 + 100 / 700), 2595 * np.log10(1 + 7000 / 700), 28)
    b = np.floor(513 * 700 * (10 ** (mel / 2595) - 1) / SR).astype(int)
    fb = np.zeros((26, 257))
    for m in range(26):
        l, c, r = b[m], max(b[m + 1], b[m] + 1), max(b[m + 2], b[m + 1] + 2)
        fb[m, l:c] = (np.arange(l, c) - l) / (c - l)
        fb[m, c:r] = (r - np.arange(c, r)) / (r - c)
    return p @ fb.T


def speech(x):
    """First and last speech frame. Short isolated noises after the line (room sounds) are ignored."""
    r = np.array([np.sqrt(np.mean(x[i : i + WIN] ** 2)) for i in range(0, len(x) - WIN, HOP)])
    v = r > max(np.percentile(r, 97) * 0.12, 10 ** (-42 / 20))
    runs, i = [], 0
    while i < len(v):
        if v[i]:
            j = i
            while j < len(v) and v[j : j + 12].any():
                j += 1
            runs.append((i, j, float(np.sum(r[i:j] ** 2))))
            i = j
        else:
            i += 1
    if not runs:
        sys.exit("no speech found")
    big = max(e for *_, e in runs)
    runs = [q for q in runs if q[2] > 0.04 * big]
    return runs[0][0], runs[-1][1]


def feats(s):
    c = dct(np.log(s + 1e-8), norm="ortho", axis=1)[:, :13]
    c[:, 0] *= 0.6
    c = (c - c.mean(0)) / (c.std(0) + 1e-6)
    return np.hstack([c, np.gradient(c, axis=0)])


def loud(x, a, b):
    """0 in pauses, 1 in speech, per frame, relative to this recording's own level."""
    r = np.array([20 * np.log10(np.sqrt(np.mean(x[i * HOP : i * HOP + WIN] ** 2)) + 1e-9) for i in range(a, b)])
    return np.clip((r - np.percentile(r, 90) + 24) / 14, 0, 1)


def dtw(a, b, la, lb):
    """Pauses only match pauses: skipping or holding a pause is cheap, speaking over one is not."""
    d = np.sqrt(((a[:, None, :] - b[None, :, :]) ** 2).mean(-1))
    both = np.maximum(la[:, None], lb[None, :])
    d = d * (0.25 + 0.75 * both) + 1.5 * np.abs(la[:, None] - lb[None, :])
    n, m = d.shape
    D, B = np.full((n + 1, m + 1), np.inf), np.zeros((n + 1, m + 1), int)
    D[0, 0] = 0
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            o = (D[i - 1, j - 1] + 2 * d[i - 1, j - 1], D[i - 1, j] + d[i - 1, j - 1], D[i, j - 1] + d[i - 1, j - 1])
            k = int(np.argmin(o))
            D[i, j], B[i, j] = o[k], k
    path, i, j = [], n, m
    while i > 0 and j > 0:
        path.append((i - 1, j - 1))
        k = B[i, j]
        i, j = (i - 1, j - 1) if k == 0 else (i - 1, j) if k == 1 else (i, j - 1)
    path = path[::-1]
    return path, float(np.mean([d[p] for p in path])), float(d.mean())


ap = argparse.ArgumentParser()
ap.add_argument("clip"); ap.add_argument("voice"); ap.add_argument("out")
ap.add_argument("--fps", type=int, default=30); ap.add_argument("--lead", type=float, default=0.18)
ap.add_argument("--dur", type=float); ap.add_argument("--mux", action="store_true"); ap.add_argument("--ffmpeg", default="ffmpeg")
o = ap.parse_args()

src, ref = pcm(o.ffmpeg, o.clip), pcm(o.ffmpeg, o.voice)
s0, s1 = speech(src); r0, r1 = speech(ref)
path, cost, chance = dtw(feats(spectra(src)[s0:s1]), feats(spectra(ref)[r0:r1]), loud(src, s0, s1), loud(ref, r0, r1))
t = HOP / SR
# Source time for each voice frame, smoothed (~70 ms) and kept monotonic.
m = np.array([np.mean([i for i, j in path if j == k]) for k in range(path[-1][1] + 1)])
k = np.hanning(9)[1:-1]; k /= k.sum()
m = np.maximum.accumulate(np.convolve(np.pad(m, 3, mode="edge"), k, "valid"))
vt, st = o.lead + (r0 + np.arange(len(m))) * t, (s0 + m) * t

dur = o.dur or o.lead + len(ref) / SR + 0.42
n = int(round(dur * o.fps))
T = (np.arange(n) + 0.5) / o.fps
S = np.interp(T, vt, st)
S = np.where(T < vt[0], st[0] - (vt[0] - T), np.where(T > vt[-1], st[-1] + (T - vt[-1]), S))

info = subprocess.run([o.ffmpeg, "-hide_banner", "-i", o.clip], capture_output=True, text=True).stderr
line = next(l for l in info.splitlines() if "Video:" in l)
fps = float(line.split(" fps")[0].split()[-1])
w, h = next(tuple(map(int, p.split()[0].split("x"))) for p in line.split(", ") if "x" in p.split()[0] and p.split()[0].replace("x", "").isdigit())
raw = subprocess.run([o.ffmpeg, "-nostdin", "-v", "error", "-threads", "2", "-i", o.clip, "-t", str(S.max() + 0.5), "-pix_fmt", "yuv420p", "-f", "rawvideo", "-"], check=True, capture_output=True).stdout
size = w * h * 3 // 2
have = len(raw) // size
pick = np.clip(np.floor(S * fps).astype(int), 0, have - 1)
cmd = [o.ffmpeg, "-hide_banner", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", f"{w}x{h}", "-r", str(o.fps), "-i", "-"]
if o.mux:
    cmd += ["-itsoffset", str(o.lead), "-i", o.voice, "-c:a", "aac", "-b:a", "192k"]
cmd += ["-c:v", "libx264", "-threads", "2", "-crf", "15", "-g", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart", o.out]
p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
for i in pick:
    p.stdin.write(raw[i * size : (i + 1) * size])
p.stdin.close()
if p.wait():
    sys.exit("ffmpeg failed")
speed = np.diff(st[::10]) / np.diff(vt[::10])
print(json.dumps({"clipSpeech": [round(s0 * t, 2), round(s1 * t, 2)], "voiceSpeech": [round(r0 * t, 2), round(r1 * t, 2)], "frames": n, "sourceRange": [round(float(S.min()), 2), round(float(S.max()), 2)],
                  "match": round(cost / chance, 3), "speed": [round(float(q), 2) for q in np.percentile(speed, [5, 50, 95])], "held": int(np.sum(np.diff(pick) == 0)), "maxJump": int(np.diff(pick).max())}))
