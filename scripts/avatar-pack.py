"""Pack the cut-out avatar clip (assets/avatar-video/cut) for the studio.

Inputs:  assets/avatar-video/cut/NNN.png        RGBA frames (scripts/avatar-frames.swift)
         assets/avatar-video/cut/landmarks.json  face landmarks (scripts/avatar-landmarks.swift)
Outputs: studio/public/avatar-video/NNN.webp     body frames: cleaned matte edges + a soft baked shadow
         studio/public/avatar-video/m/NNN.webp   feathered mouth patch per frame (lip-sync layer)
         studio/public/avatar-video/e/NNN.webp   feathered eye patch for blink frames
         studio/src/avatar/video-meta.json       per-frame features, patch geometry, gesture energy,
                                                 and the motion graph (smooth jumps between frames)

    python3 scripts/avatar-pack.py [--meta-only]
"""
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import gaussian_filter

SRC = 'assets/avatar-video/cut/'
OUT = 'studio/public/avatar-video/'
BOX = (40, 0, 1120, 720)  # crop of the 1280x720 source
FPS = 24

# Patch boxes in units of eye distance, around the lip-corner midpoint / the eye midpoint.
MOUTH_BOX = (-0.8, -0.34, 0.8, 0.9)  # left, top, right, bottom; clipped to the jawline too
EYE_BOX = (-1.0, -0.34, 1.0, 0.30)


def load(i, files):
    return np.asarray(Image.open(SRC + files[i]).convert('RGBA')).astype(np.float32)[BOX[1]:BOX[3], BOX[0]:BOX[2]]


def blur(a, r):
    return gaussian_filter(np.asarray(a, np.float32), r)


def clean(px):
    """Shrink the matte by a pixel, soften it, pull interior colour into the edge (no background
    fringe), and bake a soft shadow under the silhouette so the host doesn't look pasted on."""
    rgb, a = px[..., :3], px[..., 3] / 255
    a2 = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))) / 255
    a2 = np.minimum(a, blur(a2, 0.8))
    solid = (a > 0.97).astype(np.float32)
    w = blur(solid, 3)
    fill = np.stack([blur(rgb[..., c] * solid, 3) for c in range(3)], -1) / np.maximum(w, 1e-3)[..., None]
    edge = ((a2 < 0.97) & (w > 0.02))[..., None]
    rgb = np.where(edge, fill, rgb)
    sh = np.zeros_like(a2)
    sh[8:] = blur(a2, 16)[:-8] * 0.30  # shifted down, no wrap-around
    out_a = a2 + sh * (1 - a2)
    out_rgb = rgb * (a2 / np.maximum(out_a, 1e-4))[..., None]  # shadow is black
    return np.dstack([np.clip(out_rgb, 0, 255), np.clip(out_a * 255, 0, 255)]).astype(np.uint8)


def feather(w, h, box, soft=0.36):
    """Rounded-rectangle mask that fades to 0 at the edges (soft = fraction of the half-size)."""
    l, t, r, b = box
    xs = np.linspace(l, r, w)[None, :]
    ys = np.linspace(t, b, h)[:, None]
    hx, hy = (r - l) / 2, (b - t) / 2
    dx = np.abs(xs - (l + r) / 2) / hx
    dy = np.abs(ys - (t + b) / 2) / hy
    d = np.sqrt(np.maximum(dx, 0) ** 4 + np.maximum(dy, 0) ** 4) ** 0.5  # superellipse
    m = np.clip((1 - d) / soft, 0, 1)
    return m * m * (3 - 2 * m)


def geom(r):
    """Lip corners, eye centres -> features and alignment geometry (crop coords)."""
    o = np.array(r['outer']) - [BOX[0], BOX[1]]
    inner = np.array(r['inner'])
    le = np.array(r['leye']).mean(0) - [BOX[0], BOX[1]]
    re = np.array(r['reye']).mean(0) - [BOX[0], BOX[1]]
    L, R = o[o[:, 0].argmin()], o[o[:, 0].argmax()]
    ed = float(np.linalg.norm(re - le))
    mc = (L + R) / 2
    ec = (le + re) / 2

    def eo(e):
        e = np.array(e)
        return (e[:, 1].max() - e[:, 1].min()) / max(1e-3, e[:, 0].max() - e[:, 0].min())

    return {
        'open': (inner[:, 1].max() - inner[:, 1].min()) / ed,
        'wide': float(np.linalg.norm(R - L)) / ed,
        'eye': (eo(r['leye']) + eo(r['reye'])) / 2,
        'yaw': float((mc[0] - ec[0]) / ed),
        'mouthAngle': float(np.degrees(np.arctan2(R[1] - L[1], R[0] - L[0]))),
        'eyeAngle': float(np.degrees(np.arctan2(re[1] - le[1], re[0] - le[0]))),
        'mc': mc, 'ec': ec, 'ed': ed,
    }


def inside_jaw(contour, x0, y0, w, h, ed):
    """Mask of the face inside the jawline (Vision face contour, ear to ear), pulled in a little
    so the patch never carries this frame's jaw edge onto a face that sits elsewhere."""
    from PIL import ImageDraw
    c = np.array(contour) - [BOX[0] + x0, BOX[1] + y0]
    poly = [tuple(p) for p in c] + [(c[-1][0], -h), (c[0][0], -h)]  # close over the top
    im = Image.new('L', (w, h), 0)
    ImageDraw.Draw(im).polygon(poly, fill=255)
    m = np.asarray(im, np.float32) / 255
    m = gaussian_filter(m, 0.05 * ed)
    return np.clip((m - 0.5) * 2.2 + 0.5 - 0.35, 0, 1)  # shrink, then soften


def patch(px, centre, ed, box, contour=None):
    l, t, r, b = box
    x0, y0 = int(round(centre[0] + l * ed)), int(round(centre[1] + t * ed))
    x1, y1 = int(round(centre[0] + r * ed)), int(round(centre[1] + b * ed))
    H, W = px.shape[:2]
    cx0, cy0, cx1, cy1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    out = np.zeros((y1 - y0, x1 - x0, 4), np.float32)
    out[cy0 - y0:cy1 - y0, cx0 - x0:cx1 - x0] = px[cy0:cy1, cx0:cx1]
    # No shirt: the collar of another frame must never land on this frame's body (dark blue only,
    # so teeth and lips stay).
    r_, g_, b_ = out[..., 0], out[..., 1], out[..., 2]
    shirt = np.clip((b_ - r_ - 4) / 14, 0, 1) * ((r_ + g_ + b_) / 3 < 150)
    keep = 1 - np.clip(gaussian_filter(shirt.astype(np.float32), 2.0) * 1.6, 0, 1)
    out[..., 3] *= feather(x1 - x0, y1 - y0, box) * keep
    if contour:
        out[..., 3] *= inside_jaw(contour, x0, y0, x1 - x0, y1 - y0, ed)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA'), [x0, y0, x1 - x0, y1 - y0]


def work(job):
    i, files, g, blink, meta_only, contour = job
    px = load(i, files)
    res = {}
    res['m'] = patch(px, g['mc'], g['ed'], MOUTH_BOX, contour)
    if blink:
        res['e'] = patch(px, g['ec'], g['ed'], EYE_BOX)
    if not meta_only:
        Image.fromarray(clean(px), 'RGBA').save(f'{OUT}{i:03d}.webp', quality=90, method=4)
        res['m'][0].save(f'{OUT}m/{i:03d}.webp', quality=92, method=4)
        if blink:
            res['e'][0].save(f'{OUT}e/{i:03d}.webp', quality=92, method=4)
    # Small grey thumbnail for the motion graph (subject over mid-grey) and the hand region.
    a = px[..., 3:] / 255
    grey = (px[..., :3].mean(-1, keepdims=True) * a + 128 * (1 - a))[..., 0]
    thumb = np.asarray(Image.fromarray(grey.astype(np.uint8)).resize((72, 48), Image.BILINEAR), np.float32)
    return i, {k: v[1] for k, v in res.items()}, thumb


def norm(v, lo=5, hi=95):
    v = np.asarray(v, float)
    a, b = np.percentile(v, lo), np.percentile(v, hi)
    return np.clip((v - a) / max(1e-6, b - a), 0, 1)


def main():
    meta_only = '--meta-only' in sys.argv
    rows = json.load(open(SRC + 'landmarks.json'))
    files = [r['file'] for r in rows]
    n = len(rows)
    gs = [geom(r) for r in rows]
    eye = np.array([g['eye'] for g in gs])
    # Blink frames: eyes clearly closing. Keep their neighbours too, for half-closed in/out frames.
    closed = eye < np.percentile(eye, 25) * 0.62
    blinkset = set()
    for i in np.nonzero(closed)[0]:
        blinkset.update([max(0, i - 1), i, min(n - 1, i + 1)])
    os.makedirs(OUT + 'm', exist_ok=True)
    os.makedirs(OUT + 'e', exist_ok=True)
    jobs = [(i, files, gs[i], i in blinkset, meta_only, rows[i].get('contour')) for i in range(n)]
    with Pool(8) as p:
        res = sorted(p.map(work, jobs), key=lambda x: x[0])
    thumbs = np.stack([r[2] for r in res])

    # Gesture energy: frame-to-frame change below the face (hands, shoulders), smoothed.
    hand = thumbs[:, 20:, :]
    motion = np.zeros(n)
    motion[1:] = np.abs(np.diff(hand, axis=0)).mean((1, 2))
    motion[0] = motion[1]
    motion = np.convolve(np.pad(motion, 4, mode='edge'), np.ones(9) / 9, 'valid')
    motion = norm(motion)

    # Motion graph: jumping from i to j looks like i -> i+1 when frames (i, i+1, i+2) resemble
    # (j-1, j, j+1). Keep the best few smooth jumps per frame, at least half a second away.
    flat = thumbs.reshape(n, -1)
    d = np.abs(flat[:, None, :] - flat[None, :, :]).mean(-1)
    cost = np.full((n, n), np.inf)
    for i in range(n - 2):
        for j in range(1, n - 1):
            if abs(j - (i + 1)) < FPS // 2:
                continue
            cost[i, j] = (d[i, j - 1] + 2 * d[i + 1, j] + d[i + 2, j + 1]) / 4
    finite = cost[np.isfinite(cost)]
    thr = float(np.percentile(finite, 3))
    jumps = []
    for i in range(n):
        order = np.argsort(cost[i])
        near = [j for j in order[:6] if cost[i, j] <= thr]
        # Plus the two best long jumps (> 2 s away) at any cost, so playback can always travel
        # across the clip; the player gives costlier jumps a longer crossfade.
        far = [j for j in order if np.isfinite(cost[i, j]) and abs(j - i) > 2 * FPS and j not in near][:2]
        jumps.append([[int(j), round(float(cost[i, j] / thr), 3)] for j in near + far])

    open_ = norm([g['open'] for g in gs], 8, 95)
    wide = norm([g['wide'] for g in gs])
    eyen = norm(eye, 3, 90)
    mouth_track = []
    for g in gs:  # kept for the bubble crop (mouth centre, smoothed below)
        mouth_track.append([float(g['mc'][0]), float(g['mc'][1])])
    k = 9
    sm = []
    for i in range(n):
        w = mouth_track[max(0, i - k // 2): i + k // 2 + 1]
        sm.append([round(sum(p[0] for p in w) / len(w)), round(sum(p[1] for p in w) / len(w))])

    blinks = []  # runs of closed frames, padded by one half-closed frame each side
    run = []
    for i in range(n):
        if closed[i]:
            run.append(i)
        elif run:
            blinks.append([max(0, run[0] - 1)] + run + [min(n - 1, run[-1] + 1)])
            run = []

    meta = {
        'w': BOX[2] - BOX[0], 'h': BOX[3] - BOX[1], 'fps': FPS,
        'frames': [round(float(x), 3) for x in open_],
        'mouth': sm,
        'wide': [round(float(x), 3) for x in wide],
        'eye': [round(float(x), 3) for x in eyen],
        'yaw': [round(g['yaw'], 3) for g in gs],
        'motion': [round(float(x), 3) for x in motion],
        # Alignment: mouth centre x/y, lip-line angle (deg), eye centre x/y, eye-line angle, eye distance.
        'geo': [[round(float(g['mc'][0]), 1), round(float(g['mc'][1]), 1), round(g['mouthAngle'], 2),
                 round(float(g['ec'][0]), 1), round(float(g['ec'][1]), 1), round(g['eyeAngle'], 2),
                 round(g['ed'], 2)] for g in gs],
        # Patch rectangles in crop coords: x, y, w, h (eye patches only for blink frames).
        'mpatch': [r[1]['m'] for r in res],
        'epatch': {str(r[0]): r[1]['e'] for r in res if 'e' in r[1]},
        'blinks': blinks,
        'jumps': jumps,
    }
    json.dump(meta, open('studio/src/avatar/video-meta.json', 'w'), separators=(',', ':'))
    print('frames', n, 'blinks', blinks, 'frames with jumps', sum(1 for j in jumps if j))


if __name__ == '__main__':
    main()
