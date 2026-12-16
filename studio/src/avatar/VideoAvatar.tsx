import React, { useMemo } from 'react';
import { Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { noise2D } from '@remotion/noise';
import { useStudio } from '../context';
import { E, prog, spr, SPR } from '../lib/anim';
import { hostEnabled, planHost, type Appearance } from './host';
import meta from './video-meta.json';

/**
 * The owner as the talking host, from a 10 s clip of them talking with their hands
 * (assets/avatar-video, background removed per frame by scripts/avatar-frames.swift,
 * packed by scripts/avatar-pack.py).
 *
 * Lip-sync by frame selection: every source frame has a measured mouth openness (Vision face
 * landmarks). A playhead runs through the clip at natural speed (ping-ponging at the ends) and,
 * for each output frame, picks the nearby source frame whose mouth best matches the narration.
 * Each appearance restarts the playhead at its own offset, so the same gestures don't repeat.
 *
 * Presentation per scene comes from host.ts (full / corner / bubble / closeup / side / hidden).
 */

// Several clips share one frame pool (meta.clips = where each starts). The playhead stays inside one
// clip per appearance, ping-ponging at its ends, so it never jumps between takes mid-gesture.
const CLIPS: number[] = (meta as { clips?: number[] }).clips ?? [0];
const clipOf = (i: number) => {
  let c = 0;
  while (c + 1 < CLIPS.length && i >= CLIPS[c + 1]) c++;
  return c;
};
const at = (i: number, c: number) => {
  const first = CLIPS[c];
  const n = (CLIPS[c + 1] ?? meta.frames.length) - first;
  const p = 2 * (n - 1);
  const k = ((Math.round(i) % p) + p) % p;
  return first + (k < n ? k : p - k);
};

const shapeOpen = (t: number, level: number, words: { text: string; start: number; end: number }[]) => {
  const w = words.find((x) => t >= x.start && t < x.end);
  if (!w) return level * 0.5;
  const letters = w.text.toLowerCase().replace(/[^a-z]/g, '');
  if (!letters) return level;
  const p = (t - w.start) / Math.max(0.01, w.end - w.start);
  const ch = letters[Math.min(letters.length - 1, Math.floor(p * letters.length))];
  if ('mbp'.includes(ch)) return level * 0.1;
  if ('fv'.includes(ch)) return level * 0.35;
  if ('ao'.includes(ch)) return Math.min(1, level * 1.2);
  return level;
};

export const useHostPlan = () => {
  const { timeline, layout } = useStudio();
  const { fps } = useVideoConfig();
  return useMemo(() => (hostEnabled(timeline) ? planHost(timeline, fps, layout) : []), [timeline, fps, layout]);
};

/** Source frame per output frame. The playhead jumps to each appearance's offset when it starts. */
const useSchedule = (plan: Appearance[]) => {
  const { timeline } = useStudio();
  const { fps } = useVideoConfig();
  return useMemo(() => {
    const total = timeline.durationInFrames;
    const step = meta.fps / fps;
    const out = new Array<number>(total).fill(0);
    const starts = new Map(plan.map((a) => [a.start, a.offset]));
    let head = 0;
    let clip = 0;
    for (let f = 0; f < total; f++) {
      if (starts.has(f)) {
        const o = starts.get(f)!;
        clip = clipOf(o);
        head = o - CLIPS[clip] - step;
      }
      const lv = (((timeline.mouth[f] ?? 0) + (timeline.mouth[f + 1] ?? 0)) / 2) / 100;
      const target = Math.min(1, shapeOpen(f / fps, lv, timeline.words) * 1.1);
      const expect = head + step;
      let best = expect;
      let cost = Infinity;
      for (let d = -3; d <= 5; d++) {
        const j = Math.round(expect) + d;
        const c = 4 * (meta.frames[at(j, clip)] - target) ** 2 + 0.012 * (j - expect) ** 2;
        if (c < cost) {
          cost = c;
          best = j;
        }
      }
      head = expect + (best - expect) * 0.7;
      out[f] = at(best, clip);
    }
    return out;
  }, [timeline, fps, plan]);
};

const ENTER = 12;
const EXIT = 9;
const SRC_W = meta.w;
const SRC_H = meta.h;
const RATIO = SRC_W / SRC_H;

const frameSrc = (i: number) => staticFile(`avatar-video/${String(i).padStart(3, '0')}.webp`);

export const Host: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { layout, theme } = useStudio();
  const plan = useHostPlan();
  const schedule = useSchedule(plan);
  const a = plan.find((x) => frame >= x.start && frame < x.end);
  if (!a || a.p === 'hidden') return null;

  const { w, h, u, vertical } = layout;
  const landscape = !vertical && w !== h;
  const src = schedule[Math.min(frame, schedule.length - 1)] ?? 0;
  const local = frame - a.start;
  const dur = a.end - a.start;
  const t = frame / fps;
  const enter = a.p === 'bubble' ? spr(frame, a.start, fps, SPR.pop) : prog(local, 0, ENTER, E.out);
  const exit = prog(local, dur - EXIT, dur, E.in);
  const vis = enter * (1 - exit);
  if (vis <= 0.001) return null;

  // Gentle camera drift, different per appearance.
  const dx = noise2D('hx' + a.seed, t * 0.18, 0) * u * 0.8;
  const dz = 1 + noise2D('hz' + a.seed, t * 0.15, 1) * 0.012;
  const grade = a.grade === 'none' ? undefined : a.grade;
  const mirror = a.mirror ? 'scaleX(-1)' : '';

  if (a.p === 'bubble') {
    // Circular face crop that follows the face through the clip.
    const D = landscape ? h * 0.27 : w * 0.3;
    const x = a.side === 'left' ? u * 5 : w - D - u * 5;
    const y = h - D - (landscape ? u * 6 : u * 8);
    const [mx0, my] = meta.mouth[src] ?? [600, 330];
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
        <Img
          src={frameSrc(src)}
          style={{
            position: 'absolute',
            width: SRC_W * k,
            height: SRC_H * k,
            left: D / 2 - cx * k,
            top: D / 2 - cy * k,
            filter: grade,
            transform: `${mirror} scale(${dz})`,
          }}
        />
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
  return (
    <div
      style={{
        position: 'absolute',
        left: x + dx,
        top: y,
        width: W,
        height: H,
        opacity: Math.min(1, vis * 1.6),
        transform: `translate(${from.x * (1 - vis)}px, ${from.y * (1 - vis)}px) scale(${dz})`,
        transformOrigin: '50% 100%',
      }}
    >
      <Img src={frameSrc(src)} style={{ width: '100%', height: '100%', filter: grade, transform: mirror || undefined }} />
    </div>
  );
};
