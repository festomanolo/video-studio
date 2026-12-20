"""THE GREAT MOLASSES FLOOD: Hidden History, about 64 s, 1920x1080.

One dark cork wall, read left to right like the wave itself:
  A (x 0)      cold open: the aftermath photograph, 1919, the title; a first tongue of syrup creeps in under it
  B (x 10500)  SLOW, with a thick drip that barely moves (the idiom set-up)
  C (x 20000)  the date, the tank photograph, 8.7 M litres, BURST
  D (x 30000)  the wave towers over a two-storey house (7.6 m), then races on (56 km/h)
  B again      SLOW gets struck out (the turn)
  E (x 45500)  the cost: two quiet counters over the wreckage; the syrup rises and clings
  F (x 56500)  the street afterwards; 'smelled sweet for decades', labelled local lore
Close: pull back over D-F with the brown flood lying across the bottom of the board.

Every time comes from the voice: doc.L(i) line start, doc.E(i) line end, doc.W(i, word) a spoken word.
World units are 4K px at zoom 1.
"""
import math

import numpy as np
import skia

from engine import (HILITE, WHITE, CREAM, BigText, Counter, Film, Item, PenMark, Print, Stamp,
                    draw_text, ease_in_out, ease_out_cubic, paint, ramp, text_width)

AMBER = (196, 128, 52)        # the film's one accent: molasses
DEEP = (34, 16, 5)
MID = (104, 54, 16)
INK = (30, 24, 18)

AX, BX, CX, DX, EX, FX = 0, 10500, 20000, 30000, 45500, 56500
FLOOR = 3600                   # the wave's base line (world y)
M = 300                        # world px per metre, for the house and the 7.6 m wave


# ---------------------------------------------------------------- custom items
def interp_keys(keys, t):
    """keys [(t, a, b, ...)] -> values at t, eased between keys, held outside."""
    if t <= keys[0][0]:
        return keys[0][1:]
    for k0, k1 in zip(keys, keys[1:]):
        if t <= k1[0]:
            u = ease_in_out((t - k0[0]) / max(1e-6, k1[0] - k0[0]))
            return tuple(a + (b - a) * u for a, b in zip(k0[1:], k1[1:]))
    return keys[-1][1:]


class Wave(Item):
    """A body of molasses: glossy dark-amber fluid whose front (xf) and height (h) follow keys
    [(t, xf, h, crest)] (crest = how much taller the leading crest is than the body, 0..1).
    Drawn from t alone: ripples are sines of x and t."""
    z = 40

    def __init__(self, keys, x_back, base_y=FLOOR, t_out=None, seed=0, sfx=True):
        super().__init__(keys[0][0], t_out, None, sfx)
        self.keys, self.x_back, self.base_y, self.seed = keys, x_back, base_y, seed
        self.hmax = max(k[2] for k in keys) * 1.6
        self.xmax = max(k[1] for k in keys)

    def bounds(self, res):
        return skia.Rect.MakeLTRB(self.x_back - 500, self.base_y - self.hmax - 600, self.xmax + self.hmax + 800, self.base_y + 1400)

    def surface(self, x, xf, h, crest, t):
        d = (xf - x) / max(800.0, h * 1.6)
        body = 1.0 + crest * math.exp(-d * d) - 0.12 * (1 - math.exp(-abs(d) * 0.4))
        rip = 0.035 * math.sin(x / 640 - t * 2.1 + self.seed) + 0.022 * math.sin(x / 270 + t * 3.3 + 2 * self.seed)
        return self.base_y - h * (body + rip)

    def draw(self, c, res, t):
        if t < self.t_in:
            return
        xf, h, crest = interp_keys(self.keys, t)
        a = self.fade(t)
        if xf <= self.x_back + 10 or h < 5 or a <= 0:
            return
        n = max(24, int((xf - self.x_back) / 90))
        xs = np.linspace(self.x_back, xf, n)
        ys = [self.surface(x, xf, h, crest, t) for x in xs]
        top = skia.Path()
        top.moveTo(xs[0], ys[0])
        for x, y in zip(xs[1:], ys[1:]):
            top.lineTo(x, y)
        yf = ys[-1]
        # the leading lip curls forward, then falls to the floor
        lip = h * 0.55
        top.cubicTo(xf + lip * 0.7, yf - h * 0.04, xf + lip, yf + h * 0.35, xf + lip * 0.55, self.base_y + 1400)
        body = skia.Path(top)
        body.lineTo(self.x_back, self.base_y + 1400)
        body.close()
        shader = skia.GradientShader.MakeLinear(
            [skia.Point(0, self.base_y - h * (1 + crest)), skia.Point(0, self.base_y + 600)],
            [skia.Color4f(MID[0] / 255, MID[1] / 255, MID[2] / 255, a), skia.Color4f(DEEP[0] / 255, DEEP[1] / 255, DEEP[2] / 255, a)])
        p = skia.Paint(AntiAlias=True); p.setShader(shader)
        # soft dark shadow on the board just ahead of the syrup
        c.drawPath(body, paint((0, 0, 0), 0.35 * a, blur=120))
        c.drawPath(body, p)
        # gloss: a warm line along the surface and a fainter one just under it
        c.drawPath(top, paint(AMBER, 0.75 * a, stroke=max(14, h * 0.018)))
        c.save(); c.translate(0, h * 0.06)
        c.drawPath(top, paint((232, 176, 104), 0.22 * a, stroke=max(6, h * 0.008)))
        c.restore()


class Drip(Item):
    """Syrup coating the base of a word, with one thick drop stretching down by keys [(t, length)]."""
    z = 72

    def __init__(self, x, y, w, keys, sfx=True):
        super().__init__(keys[0][0], None, None, sfx)
        self.x, self.y, self.w, self.keys = x, y, w, keys

    def bounds(self, res):
        L = max(k[1] for k in self.keys)
        return skia.Rect.MakeLTRB(self.x - self.w, self.y - 400, self.x + self.w, self.y + L + 600)

    def cues(self):
        return [("drop", self.keys[-1][0], 0.5, {})]

    def draw(self, c, res, t):
        u = ease_out_cubic(ramp(t, self.t_in, 0.8))
        if u <= 0:
            return
        (L,) = interp_keys(self.keys, t)
        x, y, w = self.x, self.y, self.w
        # the coat along the bottom of the letters, growing outward from the drip
        coat = skia.Path()
        coat.addRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(x - w / 2 * u, y - 70, x + w / 2 * u, y + 60), 60, 60))
        c.drawPath(coat, paint(MID, 0.96))
        c.drawLine(x - w / 2 * u + 60, y - 40, x + w / 2 * u - 60, y - 40, paint(AMBER, 0.6, stroke=14))
        if L < 5:
            return
        r = 95 + 25 * min(1, L / 900)
        neck = 46 + 30 * math.exp(-L / 500)
        d = skia.Path()
        d.moveTo(x - 150, y + 30)
        d.cubicTo(x - 90, y + 80, x - neck, y + L * 0.35, x - neck * 0.8, y + L - r * 0.6)
        d.cubicTo(x - r * 1.05, y + L - r * 0.2, x - r, y + L + r, x, y + L + r)
        d.cubicTo(x + r, y + L + r, x + r * 1.05, y + L - r * 0.2, x + neck * 0.8, y + L - r * 0.6)
        d.cubicTo(x + neck, y + L * 0.35, x + 90, y + 80, x + 150, y + 30)
        d.close()
        sh = skia.GradientShader.MakeLinear([skia.Point(x - r, 0), skia.Point(x + r, 0)],
                                            [skia.Color(*MID), skia.Color(*DEEP)])
        p = skia.Paint(AntiAlias=True); p.setShader(sh)
        c.drawPath(d, paint((0, 0, 0), 0.4, blur=40))
        c.drawPath(d, p)
        c.drawCircle(x - r * 0.38, y + L + r * 0.15, r * 0.2, paint((240, 196, 130), 0.55))


class House(Item):
    """A two-storey house drawn in chalk-cream line, for scale: ridge at `ridge_m` metres.
    A dashed yellow gauge at `gauge_m` draws on at gauge_t."""
    z = 30

    def __init__(self, x, base_y, t_in, ridge_m=7.4, gauge_m=7.6, gauge_t=None, gauge_x0=None, gauge_x1=None, sfx=True):
        super().__init__(t_in, None, None, sfx)
        self.x, self.base_y, self.ridge, self.gauge, self.gauge_t = x, base_y, ridge_m * M, gauge_m * M, gauge_t
        self.gx0, self.gx1 = gauge_x0 or x - 2600, gauge_x1 or x + 1400

    def bounds(self, res):
        return skia.Rect.MakeLTRB(self.gx0 - 400, self.base_y - self.gauge - 600, self.gx1 + 400, self.base_y + 300)

    def cues(self):
        out = [("pencil", self.t_in, 0.5, {"dur": 0.9})]
        if self.gauge_t:
            out.append(("marker", self.gauge_t, 0.6, {}))
        return out

    def draw(self, c, res, t):
        u = ease_out_cubic(ramp(t, self.t_in, 0.9))
        if u <= 0:
            return
        x, b = self.x, self.base_y
        W, eave = 2000, self.ridge - 2.2 * M
        p = skia.Path()
        p.moveTo(x - W / 2, b); p.lineTo(x - W / 2, b - eave); p.lineTo(x, b - self.ridge)
        p.lineTo(x + W / 2, b - eave); p.lineTo(x + W / 2, b); p.close()
        for row in (0, 1):                                  # two storeys of windows
            wy = b - eave + 280 + row * (eave / 2)
            for wx in (-560, 0, 560):
                if row == 1 and wx == 0:
                    continue
                p.addRect(skia.Rect.MakeXYWH(x + wx - 170, wy, 340, 420))
        p.addRect(skia.Rect.MakeXYWH(x - 170, b - 720, 340, 720))     # door
        from engine import partial_path
        c.drawPath(partial_path(p, u) if u < 1 else p, paint(CREAM, 0.9, stroke=34))
        if self.gauge_t:
            g = ease_out_cubic(ramp(t, self.gauge_t, 0.6))
            if g > 0:
                yy = b - self.gauge
                eff = skia.DashPathEffect.Make([90, 60], 0)
                gp = paint(HILITE, 0.95, stroke=26); gp.setPathEffect(eff)
                c.drawLine(self.gx0, yy, self.gx0 + (self.gx1 - self.gx0) * g, yy, gp)


class Dec(Counter):
    """Counter with one decimal (8.7, 7.6)."""

    def draw(self, c, res, t):
        a = ramp(t, self.t_in, 0.3) * self.fade(t)
        if a <= 0:
            return
        u = ease_out_cubic(ramp(t, self.t_in, self.dur))
        v = self.start + (self.value - self.start) * u
        txt = f"{self.prefix}{v:.1f}{self.suffix}"
        draw_text(c, res, txt, self.x + 6, self.y + 14, self.size, self.font, (0, 0, 0), 0.5 * a, 0.03, "center")
        draw_text(c, res, txt, self.x, self.y, self.size, self.font, self.rgb, a, 0.03, "center")
        if self.caption:
            ca = ramp(t, self.t_in + self.dur * 0.6, 0.4) * self.fade(t)
            draw_text(c, res, self.caption, self.x, self.y + self.size * 0.42, self.size * 0.24, "cond", self.rgb, 0.85 * ca, 0.12, "center")


# ---------------------------------------------------------------- the film
def build_film(doc):
    L, E, W = doc.L, doc.E, doc.W
    res = doc.res()
    film = Film(doc.duration, fps=30, look="wall")
    film.fade_in = 0.25                                   # the hook has to read inside 1.5 s
    cam, foc, shot, cue = film.cam, film.focus, film.shot, film.cue

    # ============================================================ A  COLD OPEN (1-2)
    p01 = film.add(Print("P01", AX, 500, 3600, rot=-1.0, t_in=0.05, label="BOSTON, 1919", label_t=W(1, "Boston") + 0.1))
    film.add(BigText("1919", AX, -1750, 1150, -0.4, t_out=L(2) + 0.15, rgb=WHITE, hit=0.7))
    film.add(PenMark("underline", AX, -1600, 2300, 40, t_in=W(1, "syrup") - 0.1, dur=0.45, width=40, rgb=AMBER))
    # the first tongue of syrup slides in along the bottom of the board under the photo
    film.add(Wave([(W(1, "wave") - 0.2, AX - 6200, 380, 0.5), (E(2) + 0.6, AX + 2600, 820, 0.35),
                   (L(3) + 1.2, AX + 3200, 760, 0.2)], x_back=AX - 9000, base_y=2900, seed=1))
    title_t = W(2, "Molasses") + 0.05
    film.add(BigText("THE GREAT MOLASSES FLOOD", AX, -1800, 560, title_t, rgb=WHITE, rules=True, hit=0.8))
    film.add(BigText("HIDDEN HISTORY", AX, -2500, 170, title_t + 0.35, rgb=(30, 24, 18), bar=HILITE, bar_h=0.92, shadow=False, grunge=False))
    cue("boom", title_t, 0.5)

    cam(0.0, AX, -1300, 0.62, -0.8)
    cam(W(1, "wave") - 0.3, AX, -1150, 0.6, -0.5)
    foc(0.0, AX, -1300, 3200, 0.4)
    shot(W(1, "wave") + 0.15, AX - 300, 400, 0.52, -0.3, radius=5200, strength=0.35)
    shot(E(1) + 0.1, AX, 600, 0.56, 0.2, radius=5200, strength=0.35)
    shot(title_t + 0.2, AX, -800, 0.46, 0.0, radius=8000, strength=0.25)
    shot(E(2) + 0.7, AX + 200, -750, 0.44, 0.3, radius=8000, strength=0.25)

    # ============================================================ B  SLOW (3-4)
    slow_y, slow_size = -200, 1250
    film.add(BigText("SLOW", BX, slow_y, slow_size, W(3, "slow") - 0.05, rgb=CREAM, shadow=True))
    tw = text_width(res, "SLOW", slow_size, "cond", 0.04)
    film.add(Drip(BX + tw * 0.08, slow_y + 70, tw * 0.95,
                  [(W(3, "molasses") - 0.1, 0), (E(3) + 0.3, 520), (E(4), 760), (L(6), 860), (L(10), 900)]))

    shot(L(3) + 0.35, BX, -350, 0.66, -0.5)
    shot(W(3, "reason") + 0.1, BX + 150, 0, 0.72, -0.2)
    shot(L(4) + 0.3, BX + tw * 0.08, 100, 0.72, 0.4, radius=2000, strength=0.5)
    shot(E(4) + 0.2, BX + tw * 0.08, 200, 0.76, 0.6, radius=1900, strength=0.5)

    # ============================================================ C  THE TANK (5-7)
    film.add(BigText("15 JANUARY 1919", CX - 300, -1950, 520, W(5, "fifteenth") - 0.1, type_on=0.6, bar=HILITE, bar_h=0.92,
                     rgb=(30, 24, 18), shadow=False))
    tank = film.add(Print("P02", CX - 700, 150, 2600, rot=1.4, t_in=W(5, "January") - 0.1))
    film.add(Dec(CX + 2350, 200, 820, 8.7, W(6, "eight") - 0.05, dur=1.1, suffix=" M", caption="LITRES", rgb=WHITE, t_out=W(7, "burst") + 0.2))
    film.add(PenMark("ellipse", CX - 1050, 0, 1500, 1100, t_in=W(6, "sitting") - 0.1, dur=0.6, width=24, rgb=AMBER, seed=6, t_out=L(7) - 0.3))
    film.add(Stamp("BURST", CX - 700, 250, size=460, rot=-9, t_in=W(7, "burst") - 0.02))

    shot(L(5) + 0.4, CX - 300, -1700, 0.74, -0.4)
    shot(W(5, "nineteen") + 0.3, CX - 300, -1500, 0.66, -0.1)
    shot(W(5, "giant") + 0.25, CX - 500, -500, 0.52, 0.2)
    shot(L(6) + 0.3, CX + 900, 100, 0.54, 0.0)
    shot(W(6, "sitting") + 0.2, CX + 500, 50, 0.52, -0.2)
    shot(E(6) + 0.2, CX + 300, 100, 0.5, 0.0)
    shot(L(7) + 0.3, CX - 700, 200, 0.74, -0.6, radius=2000)
    shot(W(7, "burst") + 0.25, CX - 700, 250, 0.8, 0.4, radius=2000)

    # ============================================================ D  THE WAVE (8-9)
    burst = W(7, "burst") + 0.1
    hw = 7.6 * M / 1.35                                    # body height so the crest tops out at 7.6 m
    film.add(Wave([(burst, CX - 1200, 300, 0.2),
                   (L(8) + 0.2, CX + 2500, hw * 0.75, 0.35),
                   (W(8, "seven") + 0.3, DX - 1500, hw, 0.35),
                   (E(8) - 0.2, DX - 1100, hw, 0.35),
                   (E(9), EX - 3500, hw * 0.7, 0.3),
                   (L(11), EX - 2600, 760, 0.15),
                   (L(13), EX + 2600, 820, 0.12),
                   (E(13), EX + 3000, 1500, 0.08),
                   (E(15), EX + 3400, 1550, 0.08)], x_back=CX - 3200, seed=3))
    film.add(House(DX + 600, FLOOR, t_in=L(8) + 0.4, gauge_t=W(8, "seven") - 0.1, gauge_x0=DX - 2400, gauge_x1=DX + 2000))
    film.add(Dec(DX + 3300, FLOOR - 7.6 * M + 250, 760, 7.6, W(8, "seven") - 0.05, dur=1.0, suffix=" M", rgb=HILITE))
    cue("riser", L(8) - 0.2, 0.5, dur=1.6)
    cue("boom", W(8, "seven"), 0.45)
    film.add(Counter(DX + 7600, 300, 900, 56, W(9, "fifty") - 0.1, dur=1.0, suffix=" KM/H", rgb=WHITE))
    film.shake(L(8) + 0.3, 16, 0.6)

    shot(L(8) + 0.25, CX + 3500, 1300, 0.42, 0.6, radius=6000, strength=0.35)
    shot(W(8, "seven") + 0.2, DX + 600, 1500, 0.5, -0.3, radius=5500, strength=0.35)
    shot(W(8, "tall") + 0.2, DX + 900, 1700, 0.56, 0.2, radius=5000, strength=0.35)
    shot(L(9) + 0.35, DX + 4500, 300, 0.48, -0.4, radius=5500, strength=0.35)
    shot(W(9, "fifty") + 0.4, DX + 7600, 1000, 0.5, 0.0, radius=4600, strength=0.35)
    shot(E(9) + 0.1, DX + 8600, 1100, 0.5, 0.4, radius=4600, strength=0.35)

    # ============================================================ B again  THE TURN (10)
    film.add(PenMark("strike", BX, slow_y - slow_size * 0.36, tw * 1.15, 120, t_in=W(10, "Not") - 0.05, dur=0.22, width=70, rgb=(176, 28, 22)))
    shot(L(10) + 0.55, BX + 300, -300, 0.62, -0.6, radius=3000)
    shot(W(10, "Not") + 0.3, BX + 200, -350, 0.7, 0.3, radius=3000)
    shot(E(10) + 0.3, BX + 150, -350, 0.72, 0.0, radius=3000)

    # ============================================================ E  THE COST (11-13)
    p03 = film.add(Print("P03", EX - 2100, 300, 3100, rot=-1.6, t_in=L(11) - 0.6))
    p05 = film.add(Print("P05", EX + 2100, 450, 2700, rot=1.8, t_in=L(11) - 0.4))
    film.add(Counter(EX - 2100, -1750, 820, 21, W(11, "Twenty") - 0.1, dur=0.9, caption="DIED", rgb=CREAM, sfx=False))
    film.add(Counter(EX + 2100, -1750, 820, 150, W(12, "hundred") - 0.15, dur=1.0, prefix="~", caption="INJURED", rgb=CREAM, sfx=False))

    shot(L(11) + 0.45, EX - 1700, -800, 0.56, -0.3, radius=3600)
    shot(E(11) + 0.2, EX - 1500, -700, 0.6, 0.0, radius=3600)
    shot(L(12) + 0.35, EX + 1700, -750, 0.58, 0.3, radius=3600)
    shot(E(12) + 0.2, EX, -400, 0.44, 0.0, radius=6000, strength=0.3)
    shot(L(13) + 0.3, EX, 1300, 0.46, -0.3, radius=6000, strength=0.3)
    shot(E(13) + 0.2, EX + 300, 1500, 0.52, 0.2, radius=5200, strength=0.3)

    # ============================================================ F  SWEET (14) + CLOSE (15)
    p06 = film.add(Print("P06", FX, 350, 3300, rot=1.2, t_in=L(14) - 0.5))
    film.add(BigText("smelled sweet for decades", FX, -1750, 500, W(14, "decades") - 0.1, font="hand", rgb=CREAM,
                     grunge=False, type_on=0.9, track=0.0))
    film.add(BigText("LOCAL LORE", FX, -1250, 210, W(14, "say") - 0.05, rgb=(30, 24, 18), bar=HILITE, bar_h=0.92,
                     shadow=False, grunge=False))

    shot(L(14) + 0.5, FX - 200, -500, 0.5, -0.4, radius=4200)
    shot(W(14, "sweet") + 0.2, FX, -1000, 0.6, 0.2, radius=3800)
    shot(E(14) + 0.2, FX + 100, -1100, 0.6, 0.0, radius=3800)
    shot(L(15) + 0.8, EX + 2500, 300, 0.24, 0.0, radius=14000, strength=0.2)
    shot(E(15) + 0.6, EX - 1500, 500, 0.13, -0.2, radius=22000, strength=0.12)
    shot(film.duration, EX - 2800, 600, 0.108, -0.3, radius=26000, strength=0.1)
    return film
