// Everything a lesson can put on the board. SVG in pixels, y down; props are in board units, y up.
import React from 'react';
import { color, INK, outlined, Rich, ROUND } from './ink';
import { FADE, fillText, num, compile, type Env, type Num, type Obj, type Placed } from './core';

export const U = 92;
const W = 5;
const px = (x: number) => x * U;
const py = (y: number) => -y * U;
const back = (k: number) => { const c = 2.2, q = Math.min(1, Math.max(0, k)) - 1; return 1 + (c + 1) * q ** 3 + c * q ** 2; };
const out = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

type Draw = { d: Obj; env: Env; n: (key: string, fallback?: number) => number; k: number; t: number };

const Head: React.FC<{ x: number; y: number; a: number; c: string; s: number }> = ({ x, y, a, c, s }) => (
  <path d={`M0 0 L${-s * 3.4} ${-s * 2} L${-s * 3.4} ${s * 2} Z`} transform={`translate(${x} ${y}) rotate(${a})`} fill={c} stroke={c} strokeWidth={s * 0.6} strokeLinejoin="round" />
);

const drawn: Record<string, (p: Draw) => React.ReactNode> = {
  circle: ({ d, n, k }) => (
    <>
      <circle cx={px(n('x'))} cy={py(n('y'))} r={Math.max(0, px(n('r', 1)))} fill={color(d.fill, 'none')} opacity={k} />
      <circle cx={px(n('x'))} cy={py(n('y'))} r={Math.max(0, px(n('r', 1)))} fill="none" stroke={color(d.color)} strokeWidth={n('width', W)} pathLength={1} strokeDasharray={k < 1 ? `${k} 1` : undefined} />
    </>
  ),
  dot: ({ d, n }) => <circle cx={px(n('x'))} cy={py(n('y'))} r={Math.max(0, px(n('r', 0.09)))} fill={color(d.color)} stroke={d.stroke ? color(d.stroke) : 'none'} strokeWidth={W * 0.7} />,
  line: ({ d, n, k }) => {
    const x1 = px(n('x1')), y1 = py(n('y1')), x2 = px(n('x1') + (n('x2') - n('x1')) * k), y2 = py(n('y1') + (n('y2') - n('y1')) * k);
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.5) return null;
    const a = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI, w = n('width', W), c = color(d.color), head = d.head as string | undefined;
    const hs = Math.min(w * 1.05, len / 5), ux = (x2 - x1) / len, uy = (y2 - y1) / len, gap = hs * 2.6;
    const s = head === 'both' ? gap : 0, e = head === 'end' || head === 'both' ? gap : 0;
    return (
      <>
        <line x1={x1 + ux * s} y1={y1 + uy * s} x2={x2 - ux * e} y2={y2 - uy * e} stroke={c} strokeWidth={w} strokeLinecap={d.dash ? 'butt' : 'round'} strokeDasharray={d.dash ? `${w * 2.4} ${w * 1.8}` : undefined} />
        {e > 0 && <Head x={x2} y={y2} a={a} c={c} s={hs} />}
        {s > 0 && <Head x={x1} y={y1} a={a + 180} c={c} s={hs} />}
      </>
    );
  },
  arc: ({ d, n, k }) => {
    const x = n('x'), y = n('y'), r = n('r', 1), a = n('from'), b = a + (n('to', 90) - a) * k;
    if (Math.abs(b - a) < 0.2) return null;
    const steps = Math.max(2, Math.ceil(Math.abs(b - a) / 4));
    const pts = Array.from({ length: steps + 1 }, (_, i) => { const q = ((a + ((b - a) * i) / steps) * Math.PI) / 180; return `${px(x + r * Math.cos(q))} ${py(y + r * Math.sin(q))}`; });
    return <path d={`M${pts.join('L')}${d.fill ? `L${px(x)} ${py(y)}Z` : ''}`} fill={color(d.fill, 'none')} stroke={color(d.color)} strokeWidth={n('width', W)} strokeLinecap="round" strokeLinejoin="round" />;
  },
  /** x, y = centre by default; `anchor` left/bottom lets a bar grow from its base, also below it when h < 0. */
  rect: ({ d, n }) => {
    const w = n('w', 1), h = n('h', 1), a = String(d.align ?? 'center');
    const x0 = a.includes('left') ? n('x') : n('x') - w / 2, y0 = a.includes('bottom') ? n('y') : n('y') - h / 2;
    const X = px(Math.min(x0, x0 + w)), Y = py(Math.max(y0, y0 + h)), ww = Math.abs(px(w)), hh = Math.abs(px(h));
    if (ww < 0.5 || hh < 0.5) return null;
    return <rect x={X} y={Y} width={ww} height={hh} rx={Math.min(px(n('r', 0.06)), ww / 2, hh / 2)} fill={color(d.fill, 'none')} stroke={color(d.color)} strokeWidth={n('width', W)} />;
  },
