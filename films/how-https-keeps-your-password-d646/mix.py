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
    x = (band(n, 2200 * br, 7500 * br) * (.55 + .45 * v / 1.8) + band(n, 500 * br, 1500 * br) * .45) * a
    if kind != 'dash' and length > 140 and rng.random() < .25:              # dry-erase squeak
        s0 = rng.uniform(.15, .5) * d; sd = min(d - s0, rng.uniform(.06, .14))
        if sd > .03:
            m = int(sd * SR); ts = np.arange(m) / SR; f = rng.uniform(1500, 2500) * br * (1 + .03 * np.sin(2 * np.pi * 10 * ts))
            sq = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * ts / sd) ** 1.5 * .3
            i0 = int(s0 * SR); x[i0:i0 + m] += sq[:len(x) - i0]
    k = int(.004 * SR); x[:k] += bp(rng.standard_normal(k), 2500, 6500) * np.linspace(1, 0, k) * 1.4
    return x * .32 * min(1.3, z ** .5)
def eraser(d):
    n = int(d * SR); t = tt(d)
    x = bp(rng.standard_normal(n), 250, 2600) * .6 + bp(rng.standard_normal(n), 2500, 6000) * .15
    return x * (.45 + .55 * np.abs(np.sin(np.pi * t / d * 5))) * np.minimum(1, t / .04) * np.minimum(1, (d - t) / .06) * .5
def whoosh(d, v=1.):
    t = tt(d); return bp(rng.standard_normal(len(t)), 300, 2400) * np.sin(np.pi * t / d) ** 2 * .35 * v
def cap_on():
    x = np.zeros(int(.2 * SR))
    for k, o in enumerate([0, .045]):
        i = int(o * SR); c = bp(rng.standard_normal(int(.006 * SR)), 2500, 9000) * np.linspace(1, 0, int(.006 * SR)); x[i:i + len(c)] += c * (1 - .4 * k)
    return x * .7

for e in E:
    ty, t = e['type'], e['t']; pan = e.get('pan', 0); z = e.get('z', 1); off = db(-9) if e.get('on', 1) == 0 else 1
    if ty in ('stroke', 'write', 'dash'): put(fol, marker(e['dur'], e['len'], ty, e.get('pen'), z), t, off * (.8 if ty == 'write' else 1.), pan)
    elif ty == 'tap': put(fol, bp(rng.standard_normal(int(.03 * SR)), 1800, 6000) * np.exp(-tt(.03) / .004) * .35, t, off, pan)
    elif ty == 'erase': put(fol, eraser(e['dur']), t, 1.1, 0)
    elif ty == 'capOn': put(fol, cap_on(), t, 1, .4)
by_pen = {}
for e in E:
    if e['type'] in ('stroke', 'write', 'dash', 'tap'): by_pen.setdefault(e['pen'], []).append(e)
for pen, L in by_pen.items():                                   # pens flying in from / out to their parking spot
    L.sort(key=lambda e: e['t']); put(fol, whoosh(.42, .4), L[0]['t'] - .42, 1, .4)
    for a, b in zip(L, L[1:]):
        if b['t'] - (a['t'] + a['dur']) > .75: put(fol, whoosh(.38, .3), a['t'] + a['dur'], 1, .5); put(fol, whoosh(.42, .4), b['t'] - .42, 1, .4)
w0, w1 = C['whip']; put(fol, whoosh(w1 - w0 + .2, 1.2), w0 - .05, 1, 0)       # the whip back up
p0, p1 = C['pull']; put(fol, whoosh(p1 - p0, .5), p0, 1, 0)

# ───────── room tone + a faint café murmur in the first section (J-cut out under s02)
room_tone = lp(rng.standard_normal(NS), 900) * .010 + lp(rng.standard_normal(NS), 180) * .012
room[:, 0] += room_tone; room[:, 1] += np.roll(room_tone, 311)
caf = bp(rng.standard_normal(NS), 250, 1400) * .02 * (1 + .5 * lp(rng.standard_normal(NS), 3) * 30)
cenv = np.clip(1 - (np.arange(NS) / SR - VO['s02'] + .6) / 1.2, 0, 1)
room[:, 0] += caf * cenv; room[:, 1] += np.roll(caf, 997) * cenv

# ───────── score: synth plucks, 104 bpm
BPM = 104; Q = 60 / BPM; E8 = Q / 2
mf = lambda m: 440 * 2 ** ((m - 69) / 12)
def pluck(m, d=.45, v=1.):
    t = tt(d); f = mf(m); x = sum(np.sin(2 * np.pi * f * h * t * (1 + .0015 * h)) / h ** 1.4 * np.exp(-t * (5 + 3 * h)) for h in range(1, 7))
    return x * np.minimum(1, t / .003) * v
def pad(ms, d, v=1.):
    t = tt(d); x = sum(np.sin(2 * np.pi * mf(m) * t) + .3 * np.sin(4 * np.pi * mf(m) * t + .5) for m in ms)
    return lp(x * np.minimum(1, t / .6) * np.minimum(1, (d - t) / .5), 1600) * .12 * v
def bell(m, d=2.5, v=1.):
    t = tt(d); f = mf(m); return sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / tau) for r, a, tau in [(1, 1, .9), (2.76, .4, .4), (5.4, .2, .2), (.5, .5, 1.4)]) * v * .5
sil0, sil1 = C['silence']; lock = C['lock']
put(mus, pad([45, 52, 57, 60], VO['s02'] + .4, .8), .0)                      # tension pad under the café
chords = [[57, 60, 64], [53, 57, 60], [48, 55, 60], [55, 59, 62]]           # Am F C G
t = VO['s02'] - E8 * 2; k = 0
while t < sil0 - .15:                                                        # arpeggio, one chord per bar
    ch = chords[(k // 8) % 4]; m = ch[[0, 1, 2, 1, 0, 2, 1, 2][k % 8]] + 12
    put(mus, pluck(m, .5, .55 + .15 * (k % 2 == 0)), t, 1, -.25 + .5 * ((k % 4) / 3))
    if k % 8 == 0: put(mus, pluck(ch[0] - 12, 1.2, .8), t, 1, 0); put(mus, pad(ch, 8 * E8 + .2, .6), t)
    t += E8; k += 1
put(mus, bell(69, 2.8, 1.0), lock - .02); put(mus, bell(76, 2.4, .5), lock - .02, 1, .2)   # padlock hit after the silence
t = VO['s05'] - .2; k = 0
maj = [[57, 61, 64], [62, 66, 69], [57, 61, 64], [64, 68, 71]]              # A D A E
while t < DUR - 2.4:
    ch = maj[(k // 8) % 4]; m = ch[[0, 1, 2, 1, 0, 2, 1, 2][k % 8]] + 12
    put(mus, pluck(m, .5, .55), t, 1, -.25 + .5 * ((k % 4) / 3))
    if k % 8 == 0: put(mus, pluck(ch[0] - 12, 1.2, .8), t, 1, 0)
    t += E8; k += 1
put(mus, pad([45, 57, 61, 64, 69], 2.6, 1.1), DUR - 2.6); put(mus, bell(81, 2.4, .35), DUR - 2.4)   # final chord on the pull-back

# ───────── VO
vo_mono = np.zeros(NS, np.float32)
for i, vid in enumerate(VO):
    y, sr = sf.read(os.path.join(HERE, 'voice', vid + '.wav'), dtype='float32')
    if y.ndim > 1: y = y.mean(1)
    if sr != SR: y = soxr.resample(y, sr, SR)
    j = int(VO[vid] * SR); vo_mono[j:j + len(y)] += y[:NS - j]
vo_mono = hp(vo_mono, 70); vo_mono = compress(vo_mono / (np.abs(vo_mono).max() + 1e-9) * .8, thr=.2, ratio=3.0, att=.004, rel=.1)
vo = np.stack([vo_mono, vo_mono], 1)

# duck the score under speech
env = np.convolve(np.abs(vo_mono), np.ones(int(.05 * SR)) / int(.05 * SR), 'same'); on = (env > .02).astype(np.float32)
dk = np.zeros(NS, np.float32); g = 0.
for j in range(0, NS, 240):
    tgt = on[j]; g += (tgt - g) * (240 / (.06 * SR) if tgt > g else 240 / (.35 * SR)); dk[j:j + 240] = g
mus *= (1 - (1 - db(-8)) * dk)[:, None]

def rms(x): m = np.abs(x).max(1) > 1e-4; return float(np.sqrt(np.mean(x[m] ** 2))) if m.any() else 1.
vr, mr, fr = rms(vo), rms(mus), rms(fol)
mix = vo + mus * (vr / mr) * db(-9) + fol * (vr / fr) * db(-11) + room
mix = np.stack([limit(mix[:, c], .95) for c in range(2)], 1)
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
sf.write(os.path.join(HERE, 'out', 'mix.wav'), mix[:int(DUR * SR)].astype(np.float32), SR)
print('rms dB vo/music/foley', round(20 * np.log10(vr), 1), round(20 * np.log10(mr), 1), round(20 * np.log10(fr), 1))
