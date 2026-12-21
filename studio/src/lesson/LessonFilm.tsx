// A visual lesson: one continuous board for the whole video (scenes only decide what is said and what moves).
// Used by Video.tsx when every scene's visual is "lesson".
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { paginate } from '../components/Captions';
import { Sfx, type SfxName } from '../effects/Sfx';
import type { Timeline } from '../types';
import { BOARD, boardAt, compileLesson, defAt, envAt, fillText, type Placed } from './core';
import { INK, outlined, Rich, ROUND } from './ink';
import { Label, Mascot, reader, Shape, U } from './objects';
import { ROOMS } from './rooms';

const BW = BOARD.x * 2 * U, BH = BOARD.y * 2 * U; // 920 x 1012
const BX = (1080 - BW) / 2, BY = 556;
const back = (k: number) => { const q = Math.min(1, Math.max(0, k)) - 1; return 1 + 2.8 * q ** 3 + 1.8 * q ** 2; };

const Captions: React.FC<{ tl: Timeline; t: number }> = ({ tl, t }) => {
  const pages = React.useMemo(() => paginate(tl.words, 3), [tl.words]);
  const page = pages.find((p) => t >= p[0].start - 0.06 && t <= p[p.length - 1].end + 0.25);
  if (!page) return null;
  const chars = page.reduce((n, w) => n + w.text.length + 1, 0), size = Math.min(84, 1500 / Math.max(1, chars));
  return (
    <div style={{ position: 'absolute', left: 0, width: 1080, top: 288, transform: `translateY(-50%) scale(${0.92 + 0.08 * back((t - page[0].start + 0.06) / 0.18)})`, textAlign: 'center', whiteSpace: 'pre', fontFamily: ROUND, fontSize: size, ...outlined(size) }}>
      {page.map((w, i) => <span key={i} style={{ color: t >= w.start && t < w.end + 0.05 ? '#FFC23D' : '#fff' }}>{i ? ' ' : ''}{w.text}</span>)}
    </div>
  );
};

const Card: React.FC<{ text: string; age: number; env: Record<string, number> }> = ({ text, age, env }) => {
  const plain = fillText(text, env).replace(/\[[a-z]+:|[\]{}^_]/g, '');
  const size = Math.min(84, 1330 / Math.max(1, plain.length));
  return (
    <div style={{ position: 'absolute', left: 130, width: 820, top: 366, height: 132, background: '#FCFBF9', border: `6px solid ${INK}`, borderRadius: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: ROUND, fontSize: size, color: INK, whiteSpace: 'pre', transform: `scale(${0.94 + 0.06 * back(age / 0.3)})` }}>
      <span><Rich s={fillText(text, env)} /></span>
    </div>
  );
};

export const LessonFilm: React.FC<{ timeline: Timeline }> = ({ timeline: tl }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const lesson = React.useMemo(() => {
    const c = compileLesson(tl);
    if (c.problems.length) throw new Error(`lesson ${tl.id}:\n${c.problems.join('\n')}`);
    return c;
  }, [tl]);
  const Room = ROOMS[lesson.room] ?? ROOMS.class;
  const env = envAt(lesson, t);
