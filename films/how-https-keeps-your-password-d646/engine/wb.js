// Whiteboard Explainer engine — dry-erase marker ink on a glossy board, no hands.
// World units ≈ screen px at zoom 1. Everything is deterministic in t.
//   shapes  : line / poly / curve / arc / circle / rect / arrow / dashed / text / hatch → Stroke[]
//   timeline: Timeline.draw(pen, shapes, t0, opts) schedules strokes; pens float in, draw, lift, park off-frame
//   render  : Board.render(ctx, t, cam) — board, ghosts, ink (with erasers), texture, objects
import { clamp, lerp, vnoise, hash, mulberry, TAU } from '/core/lib.js';

// Screen: output px (w,h) and k = output px per world unit at zoom 1 (adapted for vertical films).
export const SCR = { w: 1920, h: 1080, k: 1 };
export function setScreen(w, h, k) { SCR.w = w; SCR.h = h; SCR.k = k; }
export const INK = { black: '#23262c', blue: '#2a5cb3', orange: '#d97757', red: '#c8413a', green: '#2e7a4d' };
const RGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

// ───────────────────────── geometry
function resample(p, step) {                       // flat [x,y,...] → evenly spaced
  const o = [p[0], p[1]]; let carry = 0;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1], d = Math.hypot(bx - ax, by - ay);
    let s = step - carry;
    while (s <= d) { o.push(ax + (bx - ax) * s / d, ay + (by - ay) * s / d); s += step; }
    carry = d - (s - step);
  }
  const n = p.length; if (Math.hypot(o[o.length - 2] - p[n - 2], o[o.length - 1] - p[n - 1]) > step * .25) o.push(p[n - 2], p[n - 1]);
  return o;
}
function chaikin(p, it = 1) {
  for (let k = 0; k < it; k++) {
    const o = [p[0], p[1]];
    for (let i = 0; i < p.length - 2; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      o.push(ax * .75 + bx * .25, ay * .75 + by * .25, ax * .25 + bx * .75, ay * .25 + by * .75);
    }
    o.push(p[p.length - 2], p[p.length - 1]); p = o;
  }
  return p;
}

// ───────────────────────── stroke
let SEED = 1;
export class Stroke {
  // pts: flat world coords. o: {color, w, jitter, wav, seed, over, alpha, kind, speed, smooth}
  constructor(pts, o = {}) {
    this.color = o.color || null; this.w = o.w ?? 9; this.alpha = o.alpha ?? .94;
    this.kind = o.kind || 'line'; this.speed = o.speed; this.seed = o.seed ?? SEED++;
    const step = Math.max(3, this.w * .6);
    let p = resample(o.smooth ? chaikin(pts, o.smooth) : pts, step);
    const J = o.jitter ?? 1, wav = o.wav ?? 220;
    if (J > 0 && p.length > 4) {                   // hand wobble: low-frequency offset along the normal
      const q = p.slice(); let s = 0;
      for (let i = 0; i < p.length; i += 2) {
        const j = Math.min(i, p.length - 4), tx = p[j + 2] - p[j], ty = p[j + 3] - p[j + 1], tl = Math.hypot(tx, ty) || 1;
        if (i) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
        const off = J * 2.6 * ((vnoise(s / wav + this.seed * 7.31) - .5) * 2 + .45 * (vnoise(s / (wav * .23) + this.seed * 3.1) - .5));
        q[i] = p[i] - ty / tl * off; q[i + 1] = p[i + 1] + tx / tl * off;
      }
      p = q;
    }
    if (o.over && p.length > 4) {                  // overshoot + tiny hook at the end
      const n = p.length, tx = p[n - 2] - p[n - 4], ty = p[n - 1] - p[n - 3], tl = Math.hypot(tx, ty) || 1;
      const hk = (hash(this.seed) - .5) * .5;
      for (let k = 1; k <= 4; k++) {
        const f = o.over * k / 4, a = hk * k / 4;
        p.push(p[n - 2] + (tx / tl * Math.cos(a) - ty / tl * Math.sin(a)) * f, p[n - 1] + (ty / tl * Math.cos(a) + tx / tl * Math.sin(a)) * f);
      }
    }
    this.clip = o.clip || null;
    this.pts = Float32Array.from(p);
    const n = p.length / 2; this.cum = new Float32Array(n);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) {
      if (i) this.cum[i] = this.cum[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
      x0 = Math.min(x0, p[2 * i]); x1 = Math.max(x1, p[2 * i]); y0 = Math.min(y0, p[2 * i + 1]); y1 = Math.max(y1, p[2 * i + 1]);
    }
    this.len = this.cum[n - 1] || 0.001; this.box = [x0 - this.w, y0 - this.w, x1 + this.w, y1 + this.w];
    this.t0 = 1e9; this.t1 = 1e9;                  // set by Timeline
  }
  at(L) {                                          // point at arc length L
    const c = this.cum, p = this.pts; L = clamp(L, 0, this.len);
    let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] < L) lo = m; else hi = m; }
    const u = (L - c[lo]) / ((c[hi] - c[lo]) || 1);
    return [lerp(p[2 * lo], p[2 * hi], u), lerp(p[2 * lo + 1], p[2 * hi + 1], u)];
  }
  get start() { return [this.pts[0], this.pts[1]]; }
  get end() { const n = this.pts.length; return [this.pts[n - 2], this.pts[n - 1]]; }
  // stroke progress 0..1 at time t (hand speed: slow in, fast middle, slow out)
  prog(t) { if (t <= this.t0) return 0; if (t >= this.t1) return 1; const u = (t - this.t0) / (this.t1 - this.t0); return u - Math.sin(TAU * u) / TAU * .8; }
}

// ribbon fill of the first L units of a stroke (variable width = chisel + pressure)
function ribbon(ctx, s, L, k) {
  const p = s.pts, c = s.cum, n = c.length; if (L <= 0) return;
  let m = n; for (let i = 1; i < n; i++) if (c[i] > L) { m = i + 1; break; }
  const X = new Float32Array(m), Y = new Float32Array(m), H = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    if (i === m - 1 && c[Math.min(i, n - 1)] > L) { const q = s.at(L); X[i] = q[0]; Y[i] = q[1]; }
    else { X[i] = p[2 * i]; Y[i] = p[2 * i + 1]; }
  }
  const w = s.w * k;
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1);
    const th = Math.atan2(Y[b] - Y[a], X[b] - X[a]);
    const d = c[Math.min(i, n - 1)];
    const pr = Math.min(1, .72 + d / (s.w * 2.2)) * (1 - .12 * clamp((d - (s.len - s.w * 2)) / (s.w * 2)));
    H[i] = w * .5 * (.8 + .2 * Math.abs(Math.sin(th - 2.35))) * pr;
  }
  if (m < 2 || s.len < s.w * 1.2) { const r = s.w * .6 * k; ctx.moveTo(X[0] + r, Y[0]); ctx.arc(X[0], Y[0], r, 0, TAU); return; }   // dots
  const nx = new Float32Array(m), ny = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1); let tx = X[b] - X[a], ty = Y[b] - Y[a]; const tl = Math.hypot(tx, ty) || 1;
    nx[i] = -ty / tl; ny[i] = tx / tl;
  }
  ctx.moveTo(X[0] + nx[0] * H[0], Y[0] + ny[0] * H[0]);
  for (let i = 1; i < m; i++) ctx.lineTo(X[i] + nx[i] * H[i], Y[i] + ny[i] * H[i]);
  const ae = Math.atan2(ny[m - 1], nx[m - 1]); ctx.arc(X[m - 1], Y[m - 1], H[m - 1], ae, ae - Math.PI, true);
  for (let i = m - 2; i >= 0; i--) ctx.lineTo(X[i] - nx[i] * H[i], Y[i] - ny[i] * H[i]);
  const as = Math.atan2(-ny[0], -nx[0]); ctx.arc(X[0], Y[0], H[0], as, as - Math.PI, true);
  ctx.closePath();
}

// ───────────────────────── shape builders (all return Stroke or Stroke[])
export const line = (x0, y0, x1, y1, o = {}) => {
  const bow = (o.bow ?? .012) * Math.hypot(x1 - x0, y1 - y0) * (hash(SEED * 1.7) - .5) * 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const d = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / d, ny = (x1 - x0) / d;
  return new Stroke([x0, y0, mx + nx * bow, my + ny * bow, x1, y1], { smooth: 2, ...o });
};
export const poly = (pts, o = {}) => new Stroke(pts.flat ? pts.flat() : pts, o);
export const curve = (pts, o = {}) => new Stroke(pts.flat ? pts.flat() : pts, { smooth: 3, ...o });
export function arc(cx, cy, r, a0, a1, o = {}) {
  const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r / 10)), p = [];
  const ry = o.ry ?? r;
  for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * ry); }
  return new Stroke(p, { wav: 300, ...o });
}
// a hand circle never closes exactly: it starts at a0 and overlaps by `lap`
export const circle = (cx, cy, r, o = {}) => { const a0 = o.a0 ?? -2.2; return arc(cx, cy, r, a0, a0 + (o.dir ?? 1) * (TAU + (o.lap ?? .22)), o); };
export function rect(x, y, w, h, o = {}) {        // four strokes, slight overshoot at corners
  const e = o.over ?? 6;
  return [line(x - e, y, x + w + e, y, o), line(x + w, y - e, x + w, y + h + e, o), line(x + w + e, y + h, x - e, y + h, o), line(x, y + h + e, x, y - e, o)];
}
export function roundRect(x, y, w, h, r, o = {}) {  // one continuous stroke
  const p = [], seg = (cx, cy, a0) => { for (let i = 0; i <= 8; i++) { const a = a0 + i / 8 * Math.PI / 2; p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } };
  seg(x + w - r, y + r, -Math.PI / 2); seg(x + w - r, y + h - r, 0); seg(x + r, y + h - r, Math.PI / 2); seg(x + r, y + r, Math.PI);
  p.push(p[0] + 14, p[1]);
  return new Stroke(p, { wav: 400, ...o });
}
export function arrow(x0, y0, x1, y1, o = {}) {
  const sh = o.curve ? curve([[x0, y0], o.curve, [x1, y1]], o) : line(x0, y0, x1, y1, o);
  const [ex, ey] = sh.end, [px, py] = sh.at(sh.len - 30), a = Math.atan2(ey - py, ex - px), hl = o.head ?? 34;
  const h1 = line(ex + Math.cos(a + 2.6) * hl, ey + Math.sin(a + 2.6) * hl, ex, ey, { ...o, bow: 0 });
  const h2 = line(ex, ey, ex + Math.cos(a - 2.6) * hl, ey + Math.sin(a - 2.6) * hl, { ...o, bow: 0 });
  return [sh, h1, h2];
}
export function dashed(pts, o = {}) {              // dashed polyline (one stroke per dash)
  const base = new Stroke(pts.flat ? pts.flat() : pts, { jitter: 0, smooth: o.smooth ?? 3, w: 1 });
  const dash = o.dash ?? 40, gap = o.gap ?? 26, out = [];
  for (let s = 0; s < base.len - 4; s += dash + gap) {
    const e = Math.min(base.len, s + dash), q = [];
    for (let u = s; u <= e; u += 6) q.push(...base.at(u)); q.push(...base.at(e));
    out.push(new Stroke(q, { jitter: .5, kind: 'dash', ...o }));
  }
  return out;
}
export function hatch(poly, o = {}) {             // zig-zag scribble fill inside a convex-ish polygon
