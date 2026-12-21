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
  const board = boardAt(lesson, t, env);
  const card = lesson.cards.filter((c) => t >= c.t).at(-1);
  // Objects there from the very first frame are simply there: the opening frame is never empty.
  const settled = (p: Placed) => p.age - t > -0.001 && p.age - t < 0.001;
  const speed = (p: Placed): [number, number] => {
    const at = (s: number) => { const e = envAt(lesson, s), n = reader(defAt(lesson, p.inst, s, e), { ...e, i: 0 }); return [n('x'), n('y')]; };
    const a = at(Math.max(0, t - 0.05)), b = at(t + 0.05);
    return [(b[0] - a[0]) / 0.1, (b[1] - a[1]) / 0.1];
  };
  // Consecutive shapes share one <svg>; text sits between them in the same stacking order.
  const layers: Placed[][] = [];
  for (const p of board) {
    const text = p.def.type === 'label', last = layers.at(-1);
    if (last && (last[0].def.type === 'label') === text) last.push(p); else layers.push([p]);
  }
  const zoom = env.zoom ?? 1, cx = env.camx ?? 0, cy = env.camy ?? 0;
  return (
    <AbsoluteFill style={{ background: '#EEEBE6' }}>
      <svg width={1080} height={1920} style={{ position: 'absolute' }}>
        <Room />
        {/* Easel: two posts, a wooden frame, squared paper. */}
        {[52, 1000].map((x) => <g key={x}><rect x={x} y={BY - 58} width={28} height={BH + 190} rx={8} fill="#A86F42" stroke={INK} strokeWidth={5} /><circle cx={x + 14} cy={BY - 60} r={20} fill="#8A5A33" stroke={INK} strokeWidth={5} /></g>)}
        <rect x={BX - 26} y={BY - 26} width={BW + 52} height={BH + 52} rx={24} fill="#B97B49" stroke={INK} strokeWidth={6} />
        <rect x={BX} y={BY} width={BW} height={BH} rx={6} fill="#FCFBF9" />
      </svg>
      <div style={{ position: 'absolute', left: BX, top: BY, width: BW, height: BH, overflow: 'hidden', borderRadius: 6 }}>
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom}) translate(${-cx * U}px, ${cy * U}px)` }}>
          <svg width={BW} height={BH} style={{ position: 'absolute', overflow: 'visible' }}>
            {Array.from({ length: 21 }, (_, i) => <path key={i} d={`M${(i * U) / 2} 0 V${BH}`} stroke={i % 2 ? '#EEF0F6' : '#DFE4EF'} strokeWidth={2} />)}
            {Array.from({ length: 23 }, (_, i) => <path key={i} d={`M0 ${(i * U) / 2} H${BW}`} stroke={i % 2 ? '#DFE4EF' : '#EEF0F6'} strokeWidth={2} />)}
          </svg>
          {layers.map((ps) => ps[0].def.type === 'label'
            ? ps.map((p) => <Label key={p.inst.key} p={p} env={env} w={BW} h={BH} settled={settled(p)} />)
            : (
              <svg key={ps[0].inst.key} width={BW} height={BH} viewBox={`${-BW / 2} ${-BH / 2} ${BW} ${BH}`} style={{ position: 'absolute', overflow: 'visible' }}>
                {ps.map((p) => p.def.type === 'mascot'
                  ? <Mascot key={p.inst.key} p={p} env={env} t={t} speed={speed(p)} settled={settled(p)} />
                  : <Shape key={p.inst.key} p={p} env={env} t={t} settled={settled(p)} />)}
              </svg>
            ))}
        </div>
      </div>
      <svg width={1080} height={1920} style={{ position: 'absolute' }}><rect x={BX} y={BY} width={BW} height={BH} rx={6} fill="none" stroke={INK} strokeWidth={6} /></svg>
      {card?.text && <Card key={card.t} text={card.text} age={t - card.t} env={env} />}
      <Captions tl={tl} t={t} />
      {lesson.sounds.map((s, i) => <Sfx key={i} at={s.t * fps} name={s.name as SfxName} volume={s.name === 'pop' ? 0.22 : 0.3} />)}
    </AbsoluteFill>
  );
};
