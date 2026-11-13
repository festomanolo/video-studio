"""Pack cut-out avatar frames (use --meta-only to rewrite just the JSON) (assets/avatar-video/cut) into studio/public/avatar-video/*.webp
and write studio/src/avatar/video-meta.json (normalized mouth openness per frame)."""
import json
from multiprocessing import Pool
from PIL import Image
SRC = 'assets/avatar-video/cut/'; OUT = 'studio/public/avatar-video/'; BOX = (40, 0, 1120, 720)

def enc(a):
    i, f = a
    Image.open(SRC + f).crop(BOX).save(f'{OUT}{i:03d}.webp', quality=90, method=4)

def face_track(m, k=9):
    """Mouth centre per frame in cropped-frame pixels, smoothed (moving average of k frames).
    The host's bubble presentation centres its circular crop a little above this point."""
    pts = [(r.get('cx', 600 + BOX[0]) - BOX[0], r.get('cy', 320) - BOX[1]) for r in m]
    out = []
    for i in range(len(pts)):
        win = pts[max(0, i - k // 2): i + k // 2 + 1]
        out.append([round(sum(p[0] for p in win) / len(win)), round(sum(p[1] for p in win) / len(win))])
    return out

if __name__ == '__main__':
    import sys
    m = json.load(open(SRC + 'mouth.json'))
    if '--meta-only' not in sys.argv:
        with Pool(8) as p: p.map(enc, list(enumerate(r['file'] for r in m)))
    o = sorted(r['open'] for r in m); lo, hi = o[int(len(o) * .08)], o[int(len(o) * .95)]
    meta = {'w': BOX[2] - BOX[0], 'h': BOX[3] - BOX[1], 'fps': 24,
            'frames': [round(min(1, max(0, (r['open'] - lo) / (hi - lo))), 3) for r in m],
            'mouth': face_track(m)}
    json.dump(meta, open('studio/src/avatar/video-meta.json', 'w'))
    print('frames', len(m))
