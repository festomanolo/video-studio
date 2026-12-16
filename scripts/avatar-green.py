"""Turn green-screen clips of the owner into the host's frame pool (their audio is never read).

  /Volumes/MacX/Apps/Cinematic/.venv/bin/python scripts/avatar-green.py assets/avatar-video/green/*.mp4

Writes studio/public/avatar-video/NNN.webp and studio/src/avatar/video-meta.json (mouth openness,
mouth position and where each clip starts). Mouth landmarks come from scripts/avatar-frames.swift.
"""
import glob, json, os, shutil, subprocess, sys, tempfile
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageFilter

FFMPEG = os.environ.get('FFMPEG', '/Volumes/MacX/Apps/VoxCPM2/ffmpeg')
OUT = 'studio/public/avatar-video/'
BOX = (100, 0, 1180, 720)  # from 1280x720, centred on the speaker

def key(job):
    i, src = job
    a = np.asarray(Image.open(src).convert('RGB').crop(BOX)).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    other = np.maximum(r, b)
    alpha = np.clip((55 - (g - other)) / 40, 0, 1)      # how much greener than anything else
    a[..., 1] = np.minimum(g, other)                    # take the green spill off the edges
    mask = Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    img = Image.fromarray(a.astype(np.uint8)).convert('RGBA')
    img.putalpha(mask)
    img.save(f'{OUT}{i:03d}.webp', quality=88, method=4)

if __name__ == '__main__':
    clips = sys.argv[1:]
    tmp = tempfile.mkdtemp()
    tool = os.path.join(tmp, 'af')
    subprocess.run(['swiftc', '-O', 'scripts/avatar-frames.swift', '-o', tool], check=True)
    frames, rows, starts = [], [], []
    for n, clip in enumerate(clips):
        raw, cut = f'{tmp}/{n}/raw', f'{tmp}/{n}/cut'
        os.makedirs(raw); os.makedirs(cut)
        subprocess.run([FFMPEG, '-v', 'error', '-i', clip, '-an', '-vf', 'fps=24', f'{raw}/%03d.png'], check=True)
        subprocess.run([tool, raw, cut, '--mouth-only'], check=True, stdout=subprocess.DEVNULL)
        m = json.load(open(f'{cut}/mouth.json'))
        starts.append(len(frames))
        frames += [f'{raw}/{r["file"]}' for r in m]
        rows += m
        print(clip, len(m), 'frames', flush=True)
    os.makedirs(OUT, exist_ok=True)
    for f in glob.glob(OUT + '*.webp'):
        os.remove(f)
    with Pool(8) as p:
        p.map(key, list(enumerate(frames)))
    o = sorted(r['open'] for r in rows); lo, hi = o[int(len(o) * .08)], o[int(len(o) * .95)]
    pts = [(r.get('cx', 640) - BOX[0], r.get('cy', 200)) for r in rows]
    smooth = []
    for c, s in enumerate(starts):
        e = starts[c + 1] if c + 1 < len(starts) else len(rows)
        for i in range(s, e):
            w = pts[max(s, i - 4): min(e, i + 5)]
            smooth.append([round(sum(p[0] for p in w) / len(w)), round(sum(p[1] for p in w) / len(w))])
    json.dump({'w': BOX[2] - BOX[0], 'h': BOX[3] - BOX[1], 'fps': 24, 'clips': starts,
               'frames': [round(min(1, max(0, (r['open'] - lo) / (hi - lo))), 3) for r in rows],
               'mouth': smooth}, open('studio/src/avatar/video-meta.json', 'w'))
    shutil.rmtree(tmp)
    print('packed', len(frames), 'frames from', len(clips), 'clips')
