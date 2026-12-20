"""THE MAN WHO SURVIVED TWICE: Hidden History, about 64 s, 1920x1080.

One dark cork wall with a printed 1945-style map of southern Japan pinned in the middle:
  title     on the cork above the map
  H         Hiroshima: marker, ON BUSINESS tag, 6 AUGUST 1945, the cloud photograph, SURVIVED
  route     Hiroshima -> Nagasaki draws on as he goes home (the through-line of the film)
  N         Nagasaki: marker, 9 AUGUST 1945, the cloud photograph, a second SURVIVED
  R         the record, on the cork right of the map: 'the only one?', 2009, BOTH, 1945 -> 2010, 93
Close: back over the map (a ring on each stamp, one per "twice"), then the whole wall.

Every time comes from the voice: doc.L(i) line start, doc.E(i) line end, doc.W(i, word) a spoken word.
World units are 4K px at zoom 1.
"""
from engine import (CREAM, HILITE, WHITE, BigText, Card, Counter, Film, GeoMap, PenMark, Print, Route, Stamp,
                    XMarker)

K = 110000                      # map scale: Hiroshima and Nagasaki about 5,200 px apart
INK = (34, 26, 20)
RED = (168, 26, 22)
LBL = dict(size=3.0, label_size=150, label_rgb=INK, shadow=False)


def build_film(doc):
    L, E, W = doc.L, doc.E, doc.W
    film = Film(doc.duration, fps=30, look="wall")
    film.fade_in = 0.2                                   # the hook has to read inside 1.5 s
    shot, cue = film.shot, film.cue

    jp = film.add(GeoMap(doc.map("japan"), K, look="period"))
    hx, hy = jp.place("Hiroshima")
    nx, ny = jp.place("Nagasaki")
    top = jp.sheet().top()
    RX, RY = jp.sheet().right() + 5600, -300             # the record cluster, out on the cork

    # ============================================================ COLD OPEN (1-2)
    film.add(XMarker(hx, hy, "HIROSHIMA", t_in=0.25, side="left", **LBL))
    film.add(XMarker(nx, ny, "NAGASAKI", t_in=W(1, "Nagasaki") - 0.05, side="right", **LBL))
    # a faint dotted hint of the trip to come, under the hook
    film.add(Route((hx, hy), (nx, ny), t_in=W(1, "home") - 0.1, dur=0.9, bend=0.22, width=14,
                   rgb=(120, 40, 30), t_out=L(2) + 0.6, sfx=False))
    title_t = W(2, "Tsutomu") - 0.1
    ty = top - 1500
    film.add(BigText("THE MAN WHO SURVIVED TWICE", (hx + nx) / 2, ty, 640, title_t, rgb=WHITE, rules=True, hit=0.8))
    film.add(BigText("HIDDEN HISTORY", (hx + nx) / 2, ty + 620, 200, title_t + 0.35, rgb=INK, bar=HILITE, bar_h=0.92,
                     shadow=False, grunge=False))

    shot(0.0, hx - 900, hy + 100, 0.56, -0.6, radius=3200, strength=0.3)
    shot(W(1, "Hiroshima") + 0.35, hx - 800, hy + 100, 0.6, -0.3, radius=3000, strength=0.3)
    shot(W(1, "home") - 0.1, (hx + nx) / 2 - 200, (hy + ny) / 2, 0.42, 0.1, radius=5400, strength=0.3)
    shot(W(1, "Nagasaki") + 0.35, (hx + nx) / 2 - 300, (hy + ny) / 2 + 100, 0.43, 0.3, radius=5200, strength=0.3)
    shot(E(1) + 0.3, (hx + nx) / 2 - 300, (hy + ny) / 2, 0.42, 0.2, radius=5600, strength=0.3)
    shot(title_t + 0.3, (hx + nx) / 2, ty + 300, 0.48, 0.0, radius=6500, strength=0.3)
    shot(E(2) + 0.6, (hx + nx) / 2 + 100, ty + 400, 0.46, 0.3, radius=6500, strength=0.3)

    # ============================================================ HIROSHIMA (3-5)
    film.add(Card(hx - 1900, hy - 1500, 1900, 620, W(3, "Hiroshima") - 0.1, title="ON BUSINESS", rgb=(38, 30, 24),
                  text_rgb=CREAM, accent=HILITE, title_size=260, rot=-2.0))
    p01 = film.add(Print("P01", hx + 2700, hy - 600, 2300, rot=1.6, t_in=W(4, "atomic") - 0.15))
    film.add(BigText("6 AUGUST 1945", hx + 2700, hy - 2350, 420, W(4, "sixth") - 0.1, type_on=0.5, bar=HILITE, bar_h=0.92,
                     rgb=INK, shadow=False))
    s1x, s1y = doc.on(p01, 0.5, 0.8)
    film.add(Stamp("SURVIVED", s1x, s1y, size=420, rot=-8, t_in=W(5, "lived") - 0.02))

    shot(L(3) + 0.3, hx - 700, hy - 900, 0.62, -0.5, radius=2800)
    shot(W(3, "Hiroshima") + 0.35, hx - 1100, hy - 1200, 0.72, -0.2, radius=2400)
    shot(E(3), hx - 900, hy - 1100, 0.7, 0.1, radius=2400)
    shot(W(4, "sixth") + 0.25, hx + 2600, hy - 1800, 0.66, 0.3, radius=2800)
    shot(W(4, "atomic") + 0.35, hx + 2700, hy - 900, 0.58, 0.0, radius=2800)
    shot(E(4) + 0.2, hx + 2700, hy - 800, 0.56, -0.2, radius=2800)
    shot(W(5, "lived") + 0.2, s1x, s1y - 200, 0.8, 0.4, radius=1900)
    shot(E(5) + 0.4, s1x - 100, s1y - 250, 0.82, 0.2, radius=1900)

    # ============================================================ HOME (6)
    film.add(Route((hx, hy), (nx, ny), t_in=W(6, "went") - 0.1, dur=1.4, bend=0.22, width=36, rgb=(250, 246, 238)))
    shot(L(6) + 0.6, hx + 200, hy + 100, 0.56, 0.0, radius=3000, strength=0.3)
    shot(W(6, "day") + 0.1, hx - 300, hy + 400, 0.54, -0.3, radius=3200, strength=0.3)
    shot(W(6, "went") + 0.9, (hx + nx) / 2, (hy + ny) / 2 + 300, 0.5, -0.5, radius=3600, strength=0.3)
    shot(E(6) + 0.5, nx + 300, ny - 200, 0.56, -0.2, radius=3200, strength=0.3)

    # ============================================================ NAGASAKI (7-9)
    p02 = film.add(Print("P02", nx - 2900, ny - 500, 2300, rot=-1.8, t_in=W(7, "second") - 0.15))
    film.add(BigText("9 AUGUST 1945", nx - 2900, ny - 2300, 420, W(7, "later") - 0.1, type_on=0.5, bar=HILITE, bar_h=0.92,
                     rgb=INK, shadow=False))
    s2x, s2y = doc.on(p02, 0.5, 0.8)
    film.add(Stamp("SURVIVED", s2x, s2y, size=420, rot=7, t_in=W(8, "again") - 0.02))

    shot(L(7) + 0.3, nx - 300, ny - 200, 0.66, 0.3, radius=2600)
    shot(W(7, "Three") + 0.1, nx - 1600, ny - 1500, 0.62, 0.0, radius=2800)
    shot(W(7, "second") + 0.35, nx - 2800, ny - 800, 0.58, -0.3, radius=2800)
    shot(E(7) + 0.2, nx - 2800, ny - 700, 0.56, -0.1, radius=2800)
    shot(W(8, "again") + 0.15, s2x, s2y - 200, 0.8, -0.4, radius=1900)
    shot(E(8) + 0.4, s2x + 100, s2y - 250, 0.82, -0.2, radius=1900)
    # 9: both cities, both prints, the route between them
    mx, my = (nx - 2900 + hx + 2700) / 2, (hy + ny) / 2 - 600
    shot(L(9) + 0.5, mx, my, 0.3, 0.0, radius=9000, strength=0.2)
    shot(E(9) + 0.7, mx + 200, my - 100, 0.28, 0.3, radius=9500, strength=0.2)

    # ============================================================ THE RECORD (10-12)
    film.add(BigText("the only one?", RX, RY - 1500, 640, W(10, "only") - 0.1, font="hand", rgb=CREAM, grunge=False,
                     type_on=0.8, track=0.0))
    film.add(PenMark("ellipse", RX, RY - 1700, 4200, 1200, t_in=W(10, "careful") - 0.25, dur=0.55, width=26, rgb=HILITE, seed=4))
    film.add(BigText("2009", RX, RY + 900, 1200, W(11, "two") - 0.1, rgb=WHITE, hit=0.6))
    film.add(Stamp("BOTH", RX + 1900, RY + 700, size=420, rot=-10, t_in=W(11, "both") - 0.02))
    film.add(BigText("1945", RX - 2300, RY + 2700, 560, L(12) - 0.1, rgb=WHITE))
    film.add(Route((RX - 1500, RY + 2500), (RX + 1500, RY + 2500), t_in=W(12, "decades") + 0.05, dur=1.3, bend=-0.08, width=30,
                   rgb=HILITE, sfx=False))
    film.add(BigText("2010", RX + 2300, RY + 2700, 560, W(12, "twenty") - 0.1, rgb=WHITE))
    film.add(Counter(RX + 2300, RY + 3900, 620, 93, W(12, "ninety") - 0.1, dur=0.9, caption="YEARS OLD", rgb=WHITE, sfx=False))

    shot(L(10) + 0.7, RX - 200, RY - 1400, 0.56, -0.4, radius=3200)
    shot(W(10, "careful") + 0.1, RX, RY - 1500, 0.62, 0.0, radius=3000)
    shot(E(10) + 0.3, RX + 100, RY - 1300, 0.6, 0.2, radius=3000)
    shot(W(11, "two") + 0.3, RX + 400, RY + 500, 0.6, 0.3, radius=3000)
    shot(W(11, "both") + 0.2, RX + 700, RY + 500, 0.64, -0.1, radius=2900)
    shot(E(11) + 0.3, RX + 600, RY + 700, 0.6, -0.2, radius=3000)
    shot(L(12) + 0.45, RX - 900, RY + 2600, 0.52, -0.2, radius=4600, strength=0.3)
    shot(W(12, "decades") + 0.3, RX, RY + 2900, 0.5, 0.0, radius=4800, strength=0.3)
    shot(W(12, "ninety") + 0.3, RX + 200, RY + 3200, 0.52, 0.3, radius=4600, strength=0.3)
    shot(E(12) + 0.4, RX + 150, RY + 3100, 0.51, 0.1, radius=4800, strength=0.3)

    # ============================================================ CLOSE (13-14)
    film.add(PenMark("ellipse", s1x, s1y, 3600, 1300, t_in=W(13, "Twice") - 0.05, dur=0.5, width=30, rgb=HILITE, seed=8))
    film.add(PenMark("ellipse", s2x, s2y, 3600, 1300, t_in=W(13, "Twice", nth=1) - 0.05, dur=0.5, width=30, rgb=HILITE, seed=9))
    shot(L(13) + 0.3, mx, my, 0.3, -0.2, radius=9000, strength=0.2)
    shot(E(13) + 0.3, mx + 300, my, 0.29, 0.1, radius=9500, strength=0.2)
    wx = (jp.sheet().left() + RX + 3000) / 2
    shot(L(14) + 0.9, wx - 300, -100, 0.15, 0.0, radius=18000, strength=0.15)
    shot(film.duration, wx, -200, 0.132, -0.2, radius=24000, strength=0.1)
    return film
