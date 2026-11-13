import React, { useMemo } from 'react';
import { Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { useStudio } from '../context';
import meta from './video-meta.json';

/**
 * The owner as a full talking host, from a 10 s clip of them talking with their hands
 * (assets/avatar-video, background removed per frame by scripts/avatar-frames.swift).
 *
 * Lip-sync by frame selection: every source frame has a measured mouth openness (Vision face
 * landmarks). For each output frame a playhead runs through the clip at natural speed, ping-ponging
 * at the ends, and picks the nearby source frame whose mouth best matches the narration. Small
 * look-ahead/behind keeps hands and head moving naturally while the mouth follows the voice.
 */

const N = meta.frames.length;
const at = (i: number) => {
  // ping-pong index: 0..N-1..0..
  const p = 2 * (N - 1);
  const k = ((Math.round(i) % p) + p) % p;
  return k < N ? k : p - k;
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

export const useAvatarSchedule = () => {
  const { timeline } = useStudio();
  const { fps } = useVideoConfig();
  return useMemo(() => {
    const total = timeline.durationInFrames;
    const step = meta.fps / fps;
    const out = new Array<number>(total);
    let head = 0; // continuous playhead in source frames
    for (let f = 0; f < total; f++) {
      const lv = (((timeline.mouth[f] ?? 0) + (timeline.mouth[f + 1] ?? 0)) / 2) / 100;
      const target = Math.min(1, shapeOpen(f / fps, lv, timeline.words) * 1.1);
      const expect = head + step;
      let best = expect;
      let cost = Infinity;
      for (let d = -3; d <= 5; d++) {
        const j = Math.round(expect) + d;
        const c = 4 * (meta.frames[at(j)] - target) ** 2 + 0.012 * (j - expect) ** 2;
        if (c < cost) {
          cost = c;
          best = j;
        }
      }
      // Drift toward the chosen frame instead of jumping, so motion stays fluid.
      head = expect + (best - expect) * 0.7;
      out[f] = at(best);
    }
    return out;
  }, [timeline, fps]);
};

export const VideoAvatar: React.FC<{ height: number; x: number; y: number; flip?: boolean }> = ({ height, x, y, flip }) => {
  const frame = useCurrentFrame();
  const schedule = useAvatarSchedule();
  const i = schedule[Math.min(frame, schedule.length - 1)] ?? 0;
  const w = (meta.w / meta.h) * height;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, height, transform: flip ? 'scaleX(-1)' : undefined }}>
      <Img src={staticFile(`avatar-video/${String(i).padStart(3, '0')}.webp`)} style={{ width: '100%', height: '100%' }} />
    </div>
  );
};
