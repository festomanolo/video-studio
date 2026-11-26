#!/usr/bin/env python3
"""Instagram feed card (1080x1350) from the owner's template: same artwork and size, new large text.

  scripts/post-card.py plate                       # rebuild assets/post-card/plate.png (template minus its text)
  scripts/post-card.py render --top "..." --bottom "..." --out card.jpg

The template (assets/post-card/template.png) has two text blocks on dark per-line bars over the illustration:
an upright block top-left (the hook) and an italic block right-aligned below it (the payoff). `plate` removes
them (sky fill, frame border and spear blade redrawn); `render` sets new text in the same style, as large as it
fits: the font shrinks from 76 px only until both blocks fit the text zone beside the characters.
"""
import argparse, json, os, sys
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "..", "assets", "post-card")
TEMPLATE = os.path.join(ASSETS, "template.png")
PLATE = os.path.join(ASSETS, "plate.png")

BAR = (79, 76, 61)          # the template's text bars
INK = (243, 239, 229)       # text
ZONE_TOP, ZONE_BOTTOM = 334, 672   # between the frame's top edge and the guard's helmet
RIGHT_EDGE = 922            # inside the frame's right border
FONTS = [
    "~/Library/Fonts/Poppins-SemiBold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
]
FONTS_ITALIC = [
    "~/Library/Fonts/Poppins-SemiBoldItalic.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf",
]


def font(paths, size):
    for p in paths:
        p = os.path.expanduser(p)
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def build_plate():
    im = cv2.imread(TEMPLATE)
    rgb = im[:, :, ::-1].astype(int)
    H, W = rgb.shape[:2]
    zone = np.zeros((H, W), np.uint8)
    zone[322:672, 0:940] = 1
    box = ((np.abs(rgb - np.array(BAR)).max(axis=2) < 14) & (zone > 0)).astype(np.uint8)
    hull = cv2.morphologyEx(box, cv2.MORPH_CLOSE, np.ones((41, 41), np.uint8))
    bright = (rgb.min(axis=2) > 110).astype(np.uint8)
    M = cv2.dilate(box | (bright & hull), np.ones((5, 5), np.uint8)) * zone
    M[332:472, 0:170] = 1  # bar over the arch: colours differ, erase the whole strip
    sky = np.median(rgb[345:360, 700:900].reshape(-1, 3), axis=0)
    out = rgb.copy()
    ys, xs = np.where(M > 0)
    out[ys, xs] = sky
    for y, x in zip(ys, xs):
        if y < 336 and x < 915:  # the frame's inner top line: copy it from a clean column
            out[y, x] = rgb[y, 700]
        elif x >= 915:  # the bar covered the frame's right border: copy it from above
            out[y, x] = rgb[515, x]
    # the spear blade sat under the text: redraw it
    blade = np.array([(499.7, 593), (505.8, 606.7), (512.5, 630), (518.3, 648), (501.7, 667), (499.2, 663.3), (490.8, 650), (493.3, 623.3)])
    big = cv2.resize(out.astype(np.uint8), (W * 4, H * 4), interpolation=cv2.INTER_NEAREST)
    cv2.fillPoly(big, [np.round(blade * 4).astype(np.int32)], (44, 22, 33), lineType=cv2.LINE_AA)
    out = cv2.resize(big, (W, H), interpolation=cv2.INTER_AREA)
    Image.fromarray(out).save(PLATE)
    print("wrote", os.path.normpath(PLATE))


def wrap(draw, text, fnt, max_w):
    """Greedy wrap, then the narrowest width that keeps the same line count (balanced lines)."""
    words = text.split()
    if not words:
        return []

    def greedy(w):
        lines, cur = [], ""
        for word in words:
            t = (cur + " " + word).strip()
            if draw.textlength(t, font=fnt) <= w or not cur:
                cur = t
            else:
                lines.append(cur)
                cur = word
        lines.append(cur)
        return lines

    base = greedy(max_w)
    lo, hi = 80, max_w
    while hi - lo > 6:
        mid = (lo + hi) // 2
        if len(greedy(mid)) <= len(base) and max(draw.textlength(l, font=fnt) for l in greedy(mid)) <= max_w:
            hi = mid
        else:
            lo = mid
    return greedy(hi)


def layout(draw, top, bottom, size, max_w):
    fa, fb = font(FONTS, size), font(FONTS_ITALIC, size)
    la, lb = wrap(draw, top, fa, max_w), wrap(draw, bottom, fb, max_w) if bottom else []
    lh = round(size * 1.34)
    gap = round(size * 0.55) if lb else 0
    h = (len(la) + len(lb)) * lh + gap
    return fa, fb, la, lb, lh, gap, h


def save(img, out):
    if out.lower().endswith((".jpg", ".jpeg")):
        img.save(out, quality=92, subsampling=0)  # Instagram's API takes JPEG only
    else:
        img.save(out)


def paper(w, h, ref_rows, seed=7):
    """Paper background: the plate's own edge colour per column, plus matching grain, so it blends into the art."""
    rng = np.random.default_rng(seed)
    base = np.asarray(ref_rows, float).mean(axis=0)               # (W,3)
    base = cv2.GaussianBlur(base[None, :, :], (0, 0), 25)[0]
    xs = np.linspace(0, len(base) - 1, w)
    col = np.stack([np.interp(xs, np.arange(len(base)), base[:, c]) for c in range(3)], axis=1)
    grain = cv2.GaussianBlur(rng.normal(0, 6.5, (h, w)).astype(np.float32), (0, 0), 1.1)[:, :, None]
    return np.clip(col[None, :, :] + grain, 0, 255).astype(np.uint8)


def render_reel(top, bottom, out):
    """1080x1920 Reel cover: the feed card centred (its content sits inside Instagram's 3:4 grid crop)."""
    tmp = out + ".feed.png"
    info = render(top, bottom, tmp)
    feed = np.asarray(Image.open(tmp).convert("RGB"))
    os.remove(tmp)
    H, W = 1920, 1080
    pad = (H - 1350) // 2
    # extend the paper by mirroring the plate's own clean edge bands: same grain, no seam at the joins
    band_t = feed[0:110, 100:1080]
    top_bg = np.pad(band_t, ((pad, 0), (100, 0), (0, 0)), mode="symmetric")[:pad, :W]
    band_b = feed[1240:1350, 0:880]
    bot_bg = np.pad(band_b, ((0, H - 1350 - pad), (0, 200), (0, 0)), mode="symmetric")[-(H - 1350 - pad):, :W]
    canvas = np.concatenate([top_bg, feed, bot_bg], axis=0)
    # feather the two joins
    save(Image.fromarray(canvas), out)
    return {"kind": "reel", "size": info["size"], "out": out}


ART = (0, 305, 935, 1212)       # the framed illustration inside the plate
LINE = (112, 20, 36)            # frame line colour


def render_thumb(top, out):
    """1280x720 YouTube thumbnail: the plate's illustration on the right, the hook in big bars on the left."""
    W, H = 1280, 720
    plate = Image.open(PLATE).convert("RGB")
    ref = np.asarray(plate)[0:6]
    bg = Image.fromarray(paper(W, H, ref, seed=11))
    art = plate.crop(ART)
    ah = 648
    aw = round(art.width * ah / art.height)
    art = art.resize((aw, ah), Image.LANCZOS)
    ax, ay = W - aw - 22, (H - ah) // 2
    bg.paste(art, (ax, ay))
    d = ImageDraw.Draw(bg)
    d.rectangle([ax, ay, ax + 7, ay + ah], fill=LINE)       # the art is cut at the plate's left edge: close the frame
    left_w = ax - 60
    for size in range(96, 39, -2):
        pad = round(size * 0.28)
        fa = font(FONTS, size)
        lines = wrap(d, top, fa, left_w - 2 * pad)
        lh = round(size * 1.3)
        if len(lines) <= 4 and len(lines) * lh <= H - 90:
            break
    y = (H - len(lines) * lh) // 2
    for line in lines:
        w = d.textlength(line, font=fa)
        d.rectangle([28, y, 28 + w + 2 * pad, y + lh], fill=BAR)
        d.text((28 + pad, y + lh / 2), line, font=fa, fill=INK, anchor="lm")
        y += lh
    save(bg, out)
    return {"kind": "thumb", "size": size, "top": lines, "out": out}


def render(top, bottom, out):
    img = Image.open(PLATE).convert("RGB")
    d = ImageDraw.Draw(img)
    pad = 0
    chosen = None
    for size in range(84, 33, -2):
        pad = round(size * 0.3)
        r = layout(d, top, bottom, size, 800 - 2 * pad)
        if r[-1] <= ZONE_BOTTOM - ZONE_TOP and len(r[2]) <= 3 and len(r[3]) <= 3:
            chosen = (size, pad, r)
            break
    if not chosen:  # very long text: keep the smallest size and cut it
        size, pad = 34, 10
        r = layout(d, top[:120], bottom[:160], size, 800 - 2 * pad)
        chosen = (size, pad, r)
    size, pad, (fa, fb, la, lb, lh, gap, h) = chosen
    y = ZONE_TOP + 4  # top-aligned like the template: hook first, payoff below it

    def bar(line, fnt, y, right):
        w = d.textlength(line, font=fnt)
        bw = w + 2 * pad
        x0 = RIGHT_EDGE + 3 - bw if right else 0
        d.rectangle([x0, y, x0 + bw, y + lh], fill=BAR)
        d.text((x0 + pad, y + lh / 2), line, font=fnt, fill=INK, anchor="lm")

    for line in la:
        bar(line, fa, y, False)
        y += lh
    y += gap
    for line in lb:
        bar(line, fb, y, True)
        y += lh
    save(img, out)
    return {"size": size, "top": la, "bottom": lb, "out": out}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("plate")
    r = sub.add_parser("render")
    r.add_argument("--kind", choices=["feed", "reel", "thumb"], default="feed")
    r.add_argument("--top", required=True)
    r.add_argument("--bottom", default="")
    r.add_argument("--out", required=True)
    a = ap.parse_args()
    if a.cmd == "plate":
        build_plate()
    else:
        if not os.path.exists(PLATE):
            build_plate()
        fn = {"feed": lambda: render(a.top.strip(), a.bottom.strip(), a.out), "reel": lambda: render_reel(a.top.strip(), a.bottom.strip(), a.out), "thumb": lambda: render_thumb(a.top.strip(), a.out)}[a.kind]
        print(json.dumps(fn()))
