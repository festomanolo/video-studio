import React, { useMemo } from 'react';
import { Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { noise2D } from '@remotion/noise';
import { useStudio } from '../context';
import { E, prog, rand, spr, SPR } from '../lib/anim';
import type { Theme } from '../theme';
import type { Timeline } from '../types';
import { hostEnabled, planHost, type Appearance } from './host';
import rawMeta from './video-meta.json';

/**
 * The owner as the talking host, from a 10 s clip of them talking with their hands
 * (assets/avatar-video; cut out by scripts/avatar-frames.swift, landmarks by
 * scripts/avatar-landmarks.swift, packed by scripts/avatar-pack.py).
 *
 * Each output frame is a small rig:
 * - Body: plays forward at natural speed. At jump points (the motion graph in the meta) it may move
 *   to another part of the clip, choosing parts whose hand movement fits the speech: calm in
 *   pauses, gestures on stressed words. It never plays backwards. Near-identical jumps get a
 *   2-frame dissolve; others are edited like a talking-head video: a jump cut with a punch-in.
 * - Mouth: a feathered patch from whichever source frame best matches the narration's openness
 *   and lip shape (spread "ee" / rounded "oo"), aligned to the body's face by lip centre, head
 *   roll and face size. The mouth leads the sound by two frames, as real speech does.
 * - Eyes: when the body hasn't blinked for a few seconds, a real blink from the clip is laid over.
 * - Life: slow breathing, and a small nod on stressed words.
 *
 * Presentation per scene comes from host.ts (full / corner / bubble / closeup / side / hidden).
 */

type Meta = {
  w: number;
  h: number;
  fps: number;
  frames: number[]; // mouth openness 0..1
  wide: number[]; // lip spread 0..1
  eye: number[]; // eye openness 0..1
  yaw: number[];
  motion: number[]; // gesture energy 0..1
  mouth: [number, number][]; // smoothed mouth centre (bubble crop)
  geo: number[][]; // mouth x, y, lip angle, eye x, y, eye angle, eye distance
  mpatch: number[][]; // x, y, w, h
  epatch: Record<string, number[]>;
  blinks: number[][];
  jumps: [number, number][][];
};
const M = rawMeta as unknown as Meta;
const N = M.frames.length;
const SRC_W = M.w;
const SRC_H = M.h;
const RATIO = SRC_W / SRC_H;

const ENTER = 12;
const EXIT = 9;
const LEAD = 2; // output frames the mouth runs ahead of the audio
const MIN_DWELL = 16; // output frames between body jumps
const pad = (i: number) => String(i).padStart(3, '0');
const bodySrc = (i: number) => staticFile(`avatar-video/${pad(i)}.webp`);
const clampI = (i: number) => Math.max(0, Math.min(N - 1, Math.floor(i)));

/* ---------- speech analysis ---------- */

const STRESS = new Set(
  'never always only every all key important must not no huge fast slow why how best worst first zero exactly really actually instead secret biggest simple'.split(' '),
);

/** Start times (s) of stressed words: numbers, strong words, long words, or the loudest words. */
export const emphasis = (tl: Timeline, fps: number): number[] => {
  const peak = (a: number, b: number) => {
    let m = 0;
    for (let f = Math.floor(a * fps); f <= Math.ceil(b * fps); f++) m = Math.max(m, tl.mouth[f] ?? 0);
    return m;
  };
  const peaks = tl.words.map((w) => peak(w.start, w.end));
  const sorted = [...peaks].sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.85)] ?? 101;
  const out: number[] = [];
  let last = -9;
  tl.words.forEach((w, i) => {
    const bare = w.text.toLowerCase().replace(/[^a-z0-9]/g, '');
    const lexical = /\d/.test(w.text) || STRESS.has(bare) || bare.length >= 8 || /^[A-Z]{2,}/.test(w.text);
    if ((lexical || peaks[i] >= loud) && w.start - last > 1.1) {
      out.push(w.start);
      last = w.start;
    }
  });
  return out;
};

type Vis = { open?: number; wide?: number; boost?: number };

/** Mouth shape implied by the letter being spoken at time t (rough, but it knows m/b/p close the lips). */
const viseme = (t: number, words: Timeline['words']): Vis | null => {
  const w = words.find((x) => t >= x.start && t < x.end);
  if (!w) return null;
  const s = w.text.toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return {};
  const p = (t - w.start) / Math.max(0.01, w.end - w.start);
  const i = Math.min(s.length - 1, Math.floor(p * s.length));
  const ch = s[i];
  const nx = s[i + 1] ?? '';
  const pv = s[i - 1] ?? '';
  if ('mbp'.includes(ch)) return { open: 0.04 };
  if ('fv'.includes(ch)) return { open: 0.14, wide: 0.55 };
  if ((ch === 's' || ch === 'c') && nx === 'h') return { open: 0.22, wide: 0.25 };
  if (ch === 'h' && 'sc'.includes(pv)) return { open: 0.22, wide: 0.25 };
  if ('jw'.includes(ch) || ch === 'q') return { open: 0.25, wide: 0.12 };
  if (ch === 'o' && nx === 'o') return { wide: 0.08 };
  if (ch === 'u' || (ch === 'o' && 'uw'.includes(nx))) return { wide: 0.15 };
  if (ch === 'o') return { wide: 0.3, boost: 1.1 };
  if ('eiy'.includes(ch)) return { wide: 0.85 };
  if (ch === 'a') return { wide: 0.55, boost: 1.15 };
  if ('tdnlszkgr'.includes(ch)) return { open: 0.3, wide: 0.6 };
  return {};
};

/* ---------- the rig schedule ---------- */

type RigFrame = {
  body: number; // source frame on top
  old: number; // outgoing source frame during a crossfade, -1 otherwise
  mix: number; // opacity of `body` over `old`
  m: number; // mouth patch source frame
  e: number; // eye patch source frame (blink), -1 for none
  nod: number; // 0..1
  punch: number; // jump-cut zoom, 1 or slightly more
};

const avg = (arr: ArrayLike<number>, a: number, b: number) => {
  let s = 0;
  let n = 0;
  for (let i = Math.max(0, a); i < Math.min(arr.length, b); i++) {
    s += arr[i];
    n++;
  }
  return n ? s / n : 0;
};

const buildRig = (tl: Timeline, fps: number, plan: Appearance[]): RigFrame[] => {
  const total = tl.durationInFrames;
  const step = M.fps / fps;
  const emph = emphasis(tl, fps);
  const shape = tl.mouthShape;

  // Gesture energy the speech asks for, and the nod curve.
  const desire = new Float32Array(total);
  const nod = new Float32Array(total);
  let k = 0;
  for (let f = 0; f < total; f++) {
    const t = f / fps;
    while (k < emph.length && emph[k] < t - 1.5) k++;
    let e = 0;
    let n = 0;
    for (let j = k; j < emph.length && emph[j] < t + 1.5; j++) {
      e = Math.max(e, Math.exp(-(((t - emph[j] + 0.1) / 0.45) ** 2)));
      const x = t - emph[j] + 0.08;
      if (x > 0 && x < 0.55) n = Math.max(n, Math.sin((Math.PI * x) / 0.55) ** 2);
    }
    desire[f] = Math.min(1, ((tl.mouth[f] ?? 0) > 12 ? 0.42 : 0.1) + 0.6 * e);
    nod[f] = n;
  }

  const out: RigFrame[] = new Array(total);
  const idle: RigFrame = { body: 0, old: -1, mix: 1, m: 0, e: -1, nod: 0, punch: 1 };
  out.fill(idle);

  for (const a of plan) {
    if (a.p === 'hidden') continue;
    let head = Math.min(a.offset, N - 30);
    let since = MIN_DWELL;
    let fade: { from: number; left: number; len: number } | null = null;
    const recent: [number, number][] = [];
    let lastBlink = a.start;
    let gap = (2.4 + 2.6 * rand(`${tl.id}:blink:${a.start}`)) * fps;
    let blink: { run: number[]; t0: number } | null = null;
    let prevM = -1;
    let punch = 1;

    for (let f = a.start; f < a.end && f < total; f++) {
      /* body */
      const prevI = Math.floor(head);
      head += step;
      if (fade) fade.from += step;
      const i = Math.floor(head);
      since++;
      if (i !== prevI && !fade) {
        const must = i >= N - 2;
        if (must || since >= MIN_DWELL) {
          const L = 14;
          const want = avg(desire, f, f + Math.round(L / step));
          const fit = (s: number) => Math.abs(avg(M.motion, s, s + L) - want) + Math.max(0, s + L - (N - 1)) * 0.06;
          const stay = must ? Infinity : fit(i);
          let best = -1;
          let bestScore = Infinity;
          let bestCost = 0;
          for (const [j, c] of M.jumps[prevI] ?? []) {
            if (j >= N - 3) continue;
            const seen = recent.some(([rj, rf]) => Math.abs(rj - j) < 14 && f - rf < 8 * fps) ? 0.25 : 0;
            const sc = fit(j) + 0.08 + 0.1 * c + seen;
            if (sc < bestScore) {
              bestScore = sc;
              best = j;
              bestCost = c;
            }
          }
          const cut = () => {
            punch = punch > 1 ? 1 : 1.05 + 0.03 * rand(`${tl.id}:punch:${f}`);
          };
          if (best >= 0 && bestScore < stay) {
            if (bestCost <= 0.8) fade = { from: head, left: 2, len: 2 };
            else cut();
            head = best + (head - i);
            recent.push([best, f]);
            since = bestCost <= 0.8 ? 0 : -MIN_DWELL; // cuts are rarer
          } else if (must) {
            cut();
            head = a.offset % (N - 40);
            since = -MIN_DWELL;
          }
        }
      }
      const body = clampI(head);
      let old = -1;
      let mix = 1;
      if (fade) {
        old = clampI(fade.from);
        mix = 1 - fade.left / (fade.len + 1);
        if (--fade.left <= 0) fade = null;
      }

      /* eyes */
      if (M.eye[body] < 0.22) lastBlink = f;
      let e = -1;
      if (!blink && f - lastBlink > gap && desire[f] < 0.8) {
        let bestRun = M.blinks[0];
        let d = Infinity;
        for (const run of M.blinks) {
          const dy = Math.abs(M.yaw[run[Math.floor(run.length / 2)]] - M.yaw[body]);
          if (dy < d) {
            d = dy;
            bestRun = run;
          }
        }
        if (bestRun && d < 0.09) blink = { run: bestRun, t0: f };
        else lastBlink = f;
      }
      if (blink) {
        const idx = Math.floor((f - blink.t0) * step * 1.6); // real blinks are quick
        if (idx < blink.run.length) e = blink.run[idx];
        else {
          blink = null;
          lastBlink = f;
          gap = (2.4 + 2.8 * rand(`${tl.id}:blink:${f}`)) * fps;
        }
      }

      /* mouth */
      const fl = f + LEAD;
      const lv = ((tl.mouth[fl] ?? 0) + (tl.mouth[fl + 1] ?? 0)) / 200;
      const vis = viseme(fl / fps, tl.words);
      const audioWide = shape ? (shape[fl] ?? 50) / 100 : 0.5;
      let tOpen: number;
      let tWide: number;
      if (lv < 0.06 && !vis) {
        tOpen = 0;
        tWide = 0.4;
      } else {
        tOpen = Math.min(1, lv * 1.1 * (vis?.boost ?? 1));
        if (vis?.open !== undefined) tOpen = Math.min(tOpen, vis.open);
        tWide = vis?.wide !== undefined ? 0.55 * audioWide + 0.45 * vis.wide : audioWide;
      }
      const yb = M.yaw[body];
      const ob = M.frames[body];
      const cost = (j: number) => {
        const dy = Math.abs(M.yaw[j] - yb);
        if (dy > 0.07) return Infinity;
        return 4 * (M.frames[j] - tOpen) ** 2 + 1.5 * (M.wide[j] - tWide) ** 2 + 0.6 * (M.frames[j] - ob) ** 2 + 2 * dy * dy;
      };
      let m = body;
      let mc = Infinity;
      for (let j = 0; j < N; j++) {
        const c = cost(j) - (j === prevM + 1 ? 0.01 : 0);
        if (c < mc) {
          mc = c;
          m = j;
        }
      }
      // Hold the previous mouth when it's nearly as good: less texture flicker.
      if (prevM >= 0 && cost(prevM) - mc < 0.006) m = prevM;
      prevM = m;

      out[f] = { body, old, mix, m, e, nod: nod[f], punch };
    }
  }
  return out;
};

/* ---------- colour ---------- */

const hexRgb = (h: string) => {
  const s = h.trim().replace('#', '');
  const v = s.length === 3 ? s.split('').map((c) => c + c).join('') : s.slice(0, 6);
  const out = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  return out.some((x) => Number.isNaN(x)) ? null : out;
};

/** A grade that sits the host in the scene's light: brighter on light themes, warm or cool with the palette. */
export const gradeFor = (theme: Theme): string | undefined => {
  const bg = hexRgb(theme.bg);
  const ac = hexRgb(theme.accent);
  if (!bg) return undefined;
  const lum = 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2];
  const warm = bg[0] - bg[2] + (ac ? (ac[0] - ac[2]) * 0.15 : 0);
  const parts = [`brightness(${(0.98 + lum * 0.07).toFixed(3)})`, `contrast(${(1.05 - lum * 0.04).toFixed(3)})`];
  if (warm > 0.02) parts.push(`sepia(${Math.min(0.12, warm * 0.3).toFixed(3)})`);
  else if (warm < -0.02) parts.push(`hue-rotate(${Math.max(-6, warm * 25).toFixed(1)}deg)`, 'saturate(0.97)');
  return parts.join(' ');
};

/* ---------- rendering ---------- */

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Lays a patch from source frame `k` onto the visible face, aligned by anchor, roll and face size. */
const Patch: React.FC<{ kind: 'm' | 'e'; k: number; to: number[] }> = ({ kind, k, to }) => {
  const box = kind === 'm' ? M.mpatch[k] : M.epatch[String(k)];
  if (!box) return null;
  const g = M.geo[k];
  const [x0, y0, w, h] = box;
  const ax = kind === 'm' ? g[0] : g[3];
  const ay = kind === 'm' ? g[1] : g[4];
  const tx = kind === 'm' ? to[0] : to[3];
  const ty = kind === 'm' ? to[1] : to[4];
  const ox = ax - x0;
  const oy = ay - y0;
  return (
    <Img
      src={staticFile(`avatar-video/${kind}/${pad(k)}.webp`)}
      style={{
        position: 'absolute',
        left: tx - ox,
        top: ty - oy,
        width: w,
        height: h,
        transformOrigin: `${ox}px ${oy}px`,
        transform: `rotate(${(to[5] - g[5]).toFixed(2)}deg) scale(${(to[6] / g[6]).toFixed(4)})`,
      }}
    />
  );
};

/** The host at source resolution (SRC_W x SRC_H); the caller scales and places it. */
const Rig: React.FC<{ r: RigFrame; mirror: boolean; grade?: string }> = ({ r, mirror, grade }) => {
  const gb = M.geo[r.body];
  const go = r.old >= 0 ? M.geo[r.old] : gb;
  const t = r.old >= 0 ? r.mix : 1;
  const to = gb.map((v, i) => lerp(go[i], v, t));
  const full: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: SRC_W, height: SRC_H };
  return (
    <div style={{ ...full, transform: mirror ? 'scaleX(-1)' : undefined, filter: grade }}>
      {r.old >= 0 && <Img src={bodySrc(r.old)} style={full} />}
      <Img src={bodySrc(r.body)} style={{ ...full, opacity: r.old >= 0 ? r.mix : 1 }} />
      <Patch kind="m" k={r.m} to={to} />
      {r.e >= 0 && <Patch kind="e" k={r.e} to={to} />}
    </div>
  );
};

export const useHostPlan = () => {
  const { timeline, layout } = useStudio();
  const { fps } = useVideoConfig();
  return useMemo(() => (hostEnabled(timeline) ? planHost(timeline, fps, layout) : []), [timeline, fps, layout]);
};

export const Host: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { layout, theme, timeline } = useStudio();
  const plan = useHostPlan();
  const rig = useMemo(() => buildRig(timeline, fps, plan), [timeline, fps, plan]);
  const grade = useMemo(() => gradeFor(theme), [theme]);
  const a = plan.find((x) => frame >= x.start && frame < x.end);
  if (!a || a.p === 'hidden') return null;

  const { w, h, u, vertical } = layout;
  const landscape = !vertical && w !== h;
  const r = rig[Math.min(frame, rig.length - 1)];
  if (!r) return null;
  const local = frame - a.start;
  const dur = a.end - a.start;
  const t = frame / fps;
  const enter = a.p === 'bubble' ? spr(frame, a.start, fps, SPR.pop) : prog(local, 0, ENTER, E.out);
  const exit = prog(local, dur - EXIT, dur, E.in);
  const vis = enter * (1 - exit);
  if (vis <= 0.001) return null;

  // Gentle camera drift, different per appearance; breathing and nods on top.
  const dx = noise2D('hx' + a.seed, t * 0.18, 0) * u * 0.8;
  const dz = 1 + noise2D('hz' + a.seed, t * 0.15, 1) * 0.012;
  const breath = Math.sin((2 * Math.PI * t) / 4.6 + a.seed);
  const tilt = (a.seed % 2 ? 1 : -1) * r.nod * 0.35;

  if (a.p === 'bubble') {
    // Circular face crop that follows the face through the clip.
    const D = landscape ? h * 0.27 : w * 0.3;
    const x = a.side === 'left' ? u * 5 : w - D - u * 5;
    const y = h - D - (landscape ? u * 6 : u * 8);
    const [mx0, my] = M.mouth[r.body] ?? [600, 330];
    const mx = a.mirror ? SRC_W - mx0 : mx0; // the image is flipped about its centre
    const S = 560 / a.zoom; // source square side shown in the circle
    const cx = Math.min(SRC_W - S / 2, Math.max(S / 2, mx));
    const cy = Math.min(SRC_H - S / 2, Math.max(S / 2, my - 110));
    const k = D / S;
    const ring = Math.max(3, u * 0.55);
    return (
      <div
        style={{
          position: 'absolute',
          left: x,
          top: y,
          width: D,
          height: D,
          borderRadius: '50%',
          overflow: 'hidden',
          transform: `scale(${vis}) rotate(${(1 - enter) * -12}deg)`,
          transformOrigin: a.side === 'left' ? '30% 80%' : '70% 80%',
          background: `radial-gradient(circle at 50% 35%, ${theme.accent}55, ${theme.bg} 75%)`,
          boxShadow: `0 0 0 ${ring}px rgba(255,255,255,0.92), 0 0 0 ${ring * 2.2}px ${theme.accent}66, 0 ${u * 1.5}px ${u * 4}px rgba(0,0,0,0.45)`,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: D / 2 - cx * k,
            top: D / 2 - cy * k + r.nod * D * 0.012,
            width: SRC_W,
            height: SRC_H,
            transformOrigin: '0 0',
            transform: `scale(${k * dz * r.punch * (1 + breath * 0.002)})`,
          }}
        >
          <Rig r={r} mirror={a.mirror} grade={grade} />
        </div>
      </div>
    );
  }

  // Standing presentations: body is cut at the bottom edge of the frame.
  let H: number;
  let x: number;
  let y: number;
  let from: { x: number; y: number };
  if (a.p === 'closeup') {
    H = h * 0.34 * a.zoom;
    x = (w - H * RATIO) / 2;
    y = h - H * 0.86;
    from = { x: 0, y: H * 0.9 };
  } else if (a.p === 'corner') {
    H = (landscape ? h * 0.42 : h * 0.19) * a.zoom;
    const W = H * RATIO;
    x = a.side === 'left' ? -W * 0.14 : w - W * 0.86;
    y = h - H;
    from = { x: (a.side === 'left' ? -1 : 1) * W * 0.7, y: 0 };
  } else if (a.p === 'side') {
    // Kept right of the content stage (which ends at ~73% of the width).
    H = h * 0.54 * a.zoom;
    const W = H * RATIO;
    x = w - W * 0.72;
    y = h - H;
    from = { x: W * 0.55, y: 0 };
  } else {
    // full
    H = h * 0.25 * a.zoom;
    x = (w - H * RATIO) / 2;
    y = h - H;
    from = { x: 0, y: H * 0.9 };
  }
  const W = H * RATIO;
  const k = H / SRC_H;
  return (
    <div
      style={{
        position: 'absolute',
        left: x + dx,
        top: y,
        width: W,
        height: H,
        opacity: Math.min(1, vis * 1.6),
        transform: `translate(${from.x * (1 - vis)}px, ${from.y * (1 - vis) + r.nod * H * 0.006}px) rotate(${tilt}deg) scale(${dz}, ${dz * (1 + breath * 0.0035)})`,
        transformOrigin: '50% 100%',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: SRC_W,
          height: SRC_H,
          transformOrigin: '0 0',
          // Jump-cut punch-in, centred on the face so the head stays put.
          transform: `scale(${k}) translate(${M.mouth[r.body][0] * (1 - r.punch)}px, ${(M.mouth[r.body][1] - 120) * (1 - r.punch)}px) scale(${r.punch})`,
        }}
      >
        <Rig r={r} mirror={a.mirror} grade={grade} />
      </div>
    </div>
  );
};
