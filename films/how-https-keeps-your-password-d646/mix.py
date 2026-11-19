"""Score + foley + VO -> out/mix.wav. Run with $LIB/.venv/bin/python; reads events.json (from core/render/events.mjs).
Score: an original synth-pluck arpeggio (A minor -> silence -> padlock hit -> A major resolve), synthesized here.
Foley: every marker stroke sounds (felt on gloss, nib tick, occasional squeak), eraser rub, pen fly-ins, camera whip."""
import os, sys, json, numpy as np, soundfile as sf, soxr
LIB = os.environ['LIB']; sys.path.insert(0, LIB)
from core.audio.sfx import SR, bp, lp, hp, add, compress, limit
HERE = os.path.dirname(os.path.abspath(__file__))
ev = json.load(open(os.path.join(HERE, 'events.json'))); E = ev['ev']; DUR = ev['dur']
C = next(e for e in E if e['type'] == 'cues'); VO = C['VO']
rng = np.random.default_rng(7)
NS = int((DUR + 1) * SR)
tt = lambda d: np.arange(int(d * SR)) / SR
db = lambda x: 10 ** (x / 20)
def put(buf, x, t, g=1., pan=0.):
    if 0 <= t < DUR: add(buf, np.asarray(x, np.float32), t, g, pan)
fol, mus, room = (np.zeros((NS, 2), np.float32) for _ in range(3))

# ───────── foley: marker on a glossy board
_band = {}
def band(n, lo, hi):
    k = (lo, hi)
    if k not in _band: _band[k] = bp(rng.standard_normal(SR * 6), lo, hi, 2).astype(np.float32)
    b = _band[k]; i = int(rng.integers(0, len(b) - n - 1)); return b[i:i + n]
def marker(dur, length, kind, pen, z=1.):
    d = max(.03, dur); n = int(d * SR); u = np.linspace(0, 1, n)
    v = np.ones(n) * 1.2 if kind == 'dash' else 1 - .8 * np.cos(2 * np.pi * u)
    a = (v / 1.8) ** .8 * np.minimum(1, u * d / .006) * np.minimum(1, (1 - u) * d / .012)
    br = {'orange': 1.12, 'blue': .92}.get(pen, 1.)
