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
