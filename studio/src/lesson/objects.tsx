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
  poly: ({ d, env, n, k }) => {
    const pts = (d.points as [Num, Num][]).map(([x, y]) => `${px(num(x, env) + n('x'))} ${py(num(y, env) + n('y'))}`);
    const p = `M${pts.join('L')}${d.open ? '' : 'Z'}`;
    return (
      <>
        {!d.open && <path d={p} fill={color(d.fill, 'none')} opacity={k} />}
        <path d={p} fill="none" stroke={color(d.color)} strokeWidth={n('width', W)} strokeLinejoin="round" strokeLinecap="round" pathLength={1} strokeDasharray={k < 1 ? `${k} 1` : undefined} />
      </>
    );
  },
  /** y = fn(x) for x in from..to, placed with its origin at (x0, y0) and scaled by sx, sy. */
  plot: ({ d, env, n, k }) => {
    const a = n('from'), b = a + (n('to', 1) - a) * k, f = compile(d.fn as string), x0 = n('x0'), y0 = n('y0'), sx = n('sx', 1), sy = n('sy', 1);
    if (Math.abs(b - a) < 1e-6) return null;
    const pts = Array.from({ length: 121 }, (_, i) => { const x = a + ((b - a) * i) / 120; return `${px(x0 + x * sx)} ${py(y0 + f({ ...env, x }) * sy)}`; });
    return <path d={`M${pts.join('L')}`} fill="none" stroke={color(d.color, '#0FA3B5')} strokeWidth={n('width', W * 1.4)} strokeLinejoin="round" strokeLinecap="round" />;
  },
  /** A measuring strip with ticks and a level that fills from zero to `value`. dir: up | right. */
  ruler: ({ d, n, k }) => {
    const up = d.dir !== 'right', min = n('min'), max = n('max', 1), s = n('unit', 1), v = n('value') * k, w = n('w', 0.7), x = n('x'), y = n('y');
    const step = n('step', 1), ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
    const at = (q: number): [number, number] => (up ? [x, y + q * s] : [x + q * s, y]);
    const box = (lo: number, hi: number) => { const [ax, ay] = at(Math.min(lo, hi)), l = Math.abs(hi - lo) * s; return up ? { x: px(ax - w / 2), y: py(ay + l), width: px(w), height: px(l) } : { x: px(ax), y: py(ay + w / 2), width: px(l), height: px(w) }; };
    return (
      <>
        <rect {...box(min, max)} fill="#fff" stroke={INK} strokeWidth={W * 0.8} />
        {Math.abs(v) > 0.001 && <rect {...box(0, v)} fill={v < 0 ? color(d.negative, '#FBC9BF') : color(d.fill, '#FFE3A6')} />}
        {ticks.map((q) => { const [tx, ty] = at(q); return up ? <line key={q} x1={px(tx - w / 2)} x2={px(tx - w / 2) + px(w) * 0.24} y1={py(ty)} y2={py(ty)} stroke={INK} strokeWidth={W * 0.7} /> : <line key={q} x1={px(tx)} x2={px(tx)} y1={py(ty + w / 2)} y2={py(ty + w / 2) + px(w) * 0.24} stroke={INK} strokeWidth={W * 0.7} />; })}
        <rect {...box(min, max)} fill="none" stroke={INK} strokeWidth={W * 0.8} />
      </>
    );
  },
  axes: ({ d, n, k }) => {
    const x = n('x'), y = n('y'), l = n('left'), r = n('right', 4), t = n('up', 3), b = n('down');
    const L = (x1: number, y1: number, x2: number, y2: number, i: number) => <React.Fragment key={i}>{drawn.line({ d: { type: 'line', head: 'end', color: d.color ?? 'ink' }, env: {}, k, t: 0, n: (q, f = 0) => ({ x1, y1, x2, y2 } as Env)[q] ?? f })}</React.Fragment>;
    return [L(x - l, y, x + r, y, 0), L(x, y - b, x, y + t, 1)];
  },
  spring: ({ d, n }) => {
    const x1 = n('x1'), y1 = n('y1'), x2 = n('x2'), y2 = n('y2'), len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len, w = n('w', 0.3), c = n('coils', 8);
    const pts = [[0, 0], [0.08, 0], ...Array.from({ length: c * 2 }, (_, i) => [0.08 + (0.84 * (i + 0.5)) / (c * 2), i % 2 ? -w : w]), [0.92, 0], [1, 0]];
    return <path d={`M${pts.map(([q, s]) => `${px(x1 + ux * len * q - uy * s)} ${py(y1 + uy * len * q + ux * s)}`).join('L')}`} fill="none" stroke={color(d.color)} strokeWidth={n('width', W)} strokeLinejoin="round" strokeLinecap="round" />;
  },
};

/** Little drawings, about 1.6 units tall at size 1, centred on (x, y). `level` 0..1 fills or lights the ones that can. */
const S = { vectorEffect: 'non-scaling-stroke' as const, stroke: INK, strokeWidth: 5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
const props: Record<string, (level: number, c: string | undefined, t: number) => React.ReactNode> = {
  sun: (l, _, t) => <>{Array.from({ length: 10 }, (_, i) => <path key={i} d="M-8 -58 L0 -84 L8 -58 Z" transform={`rotate(${i * 36 + t * 8}) scale(${0.85 + 0.15 * l})`} fill="#F5A81C" {...S} />)}<circle r={46} fill="#FFD25E" {...S} /></>,
  bulb: (l) => <>{l > 0.02 && <circle cy={-14} r={74} fill="#FFD25E" opacity={0.38 * l} />}<path d="M-20 34 L-20 18 C-46 2 -46 -58 0 -60 C46 -58 46 2 20 18 L20 34 Z" fill={l > 0.5 ? '#FFD25E' : '#EDEFF1'} {...S} /><path d="M-10 16 L-10 -8 L0 -18 L10 -8 L10 16" fill="none" stroke={l > 0.5 ? '#C77A06' : '#8D9299'} strokeWidth={5} strokeLinejoin="round" /><rect x={-20} y={34} width={40} height={26} rx={6} fill="#8D9299" {...S} /></>,
  leaf: () => <><path d="M0 72 C-74 30 -62 -44 0 -76 C62 -44 74 30 0 72 Z" fill="#58B368" {...S} /><path d="M0 92 L0 -52 M0 34 L-34 8 M0 34 L34 8 M0 -2 L-30 -26 M0 -2 L30 -26" fill="none" stroke="#2E7A44" strokeWidth={5} strokeLinecap="round" /></>,
  plant: (l) => <><path d="M0 72 C-4 30 4 0 0 -30" fill="none" stroke="#2E7A44" strokeWidth={10} strokeLinecap="round" />{[[-1, 26], [1, 4], [-1, -18]].map(([s, y], i) => <path key={i} d="M0 0 C16 -34 54 -34 66 -20 C52 6 22 12 0 0 Z" transform={`translate(0 ${y}) scale(${s * (0.75 + 0.25 * l)} 1)`} fill="#58B368" {...S} />)}<path d="M0 -26 C-26 -44 -14 -76 0 -84 C14 -76 26 -44 0 -26 Z" fill="#7CCB7F" {...S} /></>,
  battery: () => <><rect x={-66} y={-30} width={120} height={60} rx={10} fill="#23262A" {...S} /><rect x={10} y={-30} width={44} height={60} rx={8} fill="#F5A81C" {...S} /><rect x={54} y={-13} width={14} height={26} rx={4} fill="#C9CED3" {...S} /></>,
  drop: (_, c) => <path d="M0 -58 C26 -20 42 0 42 22 A42 42 0 0 1 -42 22 C-42 0 -26 -20 0 -58 Z" fill={c ?? '#5AA9F0'} {...S} />,
  cloud: (_, c) => <path d="M-62 34 A30 30 0 0 1 -56 -24 A40 40 0 0 1 18 -40 A32 32 0 0 1 62 -6 A22 22 0 0 1 58 34 Z" fill={c ?? '#fff'} {...S} />,
  flame: (_, __, t) => <g transform={`scale(${1 + 0.04 * Math.sin(t * 17)} ${1 + 0.06 * Math.sin(t * 13)})`}><path d="M0 66 C-56 62 -52 6 -22 -14 C-20 6 -8 4 -8 -16 C-10 -42 2 -62 14 -74 C12 -46 52 -20 48 20 C46 48 26 66 0 66 Z" fill="#EE6148" {...S} /><path d="M2 58 C-24 54 -22 26 0 6 C6 22 26 26 24 42 C22 54 12 58 2 58 Z" fill="#FFD25E" /></g>,
  beaker: (l, c) => <><path d={`M-50 ${62 - 116 * l} L50 ${62 - 116 * l} L50 54 Q50 66 38 66 L-38 66 Q-50 66 -50 54 Z`} fill={c ?? '#5AA9F0'} opacity={0.75} /><path d="M-60 -72 L-50 -62 L-50 54 Q-50 66 -38 66 L38 66 Q50 66 50 54 L50 -62 L60 -72" fill="none" {...S} />{[-30, 0, 30].map((y) => <path key={y} d={`M50 ${y} L30 ${y}`} {...S} strokeWidth={4} />)}</>,
  weight: (_, c) => <><path d="M-18 -44 A18 18 0 1 1 18 -44" fill="none" {...S} strokeWidth={9} /><path d="M-36 -44 L36 -44 L58 58 Q58 66 48 66 L-48 66 Q-58 66 -58 58 Z" fill={c ?? '#5B626B'} {...S} /></>,
  mango: () => <><path d="M-46 14 C-54 -34 -6 -60 26 -46 C62 -28 58 30 18 50 C-14 64 -42 44 -46 14 Z" fill="#F5A81C" {...S} /><path d="M10 -46 C48 -40 56 14 26 42 C40 6 34 -26 10 -46 Z" fill="#EE6148" opacity={0.75} /><path d="M20 -48 C22 -62 30 -70 36 -72" fill="none" {...S} /><path d="M24 -56 C2 -78 -24 -72 -34 -62 C-16 -48 6 -46 24 -56 Z" fill="#58B368" {...S} /></>,
  knife: () => <><path d="M-8 -78 C26 -56 28 0 24 30 L-8 30 Z" fill="#E3E7EA" {...S} /><rect x={-14} y={30} width={36} height={62} rx={10} fill="#8A5A33" {...S} /></>,
  car: (_, c) => <><path d="M-84 24 L-84 -4 L-52 -10 L-32 -44 L34 -44 L56 -10 L84 0 L84 24 Z" fill={c ?? '#EE6148'} {...S} /><path d="M-36 -12 L-22 -34 L-2 -34 L-2 -12 Z M10 -12 L10 -34 L28 -34 L40 -12 Z" fill="#DDF1F7" {...S} strokeWidth={4} />{[-46, 46].map((x) => <g key={x}><circle cx={x} cy={26} r={20} fill="#23262A" /><circle cx={x} cy={26} r={8} fill="#C9CED3" /></g>)}</>,
  tree: () => <><path d="M-13 80 L-9 14 L-40 -24 L-26 -28 L0 0 L28 -28 L42 -24 L10 14 L14 80 Z" fill="#8A5A33" {...S} /><path d="M-88 -26 C-78 -66 -30 -62 -14 -74 C26 -82 78 -60 88 -26 C40 -12 -40 -12 -88 -26 Z" fill="#58B368" {...S} /></>,
};
export const PROP_KINDS = Object.keys(props);

const DRAW_IN = new Set(['circle', 'line', 'arc', 'plot', 'poly', 'axes']);
/** Objects whose own coordinates are not `x`,`y`: they pop around this point instead. */
const centre = (d: Obj, n: Draw['n']): [number, number] => {
  if (d.x1 !== undefined) return [(n('x1') + n('x2')) / 2, (n('y1') + n('y2')) / 2];
  if (d.points) { const e = d.points as [Num, Num][]; return [n('x') + (typeof e[0][0] === 'number' ? (e.reduce((s, p) => s + Number(p[0]), 0) / e.length || 0) : 0), n('y') + (typeof e[0][1] === 'number' ? (e.reduce((s, p) => s + Number(p[1]), 0) / e.length || 0) : 0)]; }
  return [n('x'), n('y')];
};

/** One reader for a property at one copy of a repeated object. */
export const reader = (d: Obj, env: Env) => (key: string, fallback = 0) => num(d[key] as Num | undefined, env, fallback);
export const copies = (d: Obj, env: Env): Env[] => (d.repeat === undefined ? [{ ...env, i: 0 }] : Array.from({ length: Math.max(0, Math.round(num(d.repeat, { ...env, i: 0 }))) }, (_, i) => ({ ...env, i })));

const appear = (p: Placed, i: number) => {
  const age = p.age - i * Math.min(0.06, 0.9 / Math.max(1, i + 1));
  return { age, gone: Math.min(1, Math.max(0, p.left / FADE)) };
};

/** All non-text objects. */
export const Shape: React.FC<{ p: Placed; env: Env; t: number; settled: boolean }> = ({ p, env, t, settled }) => {
  const d = p.def;
  return (
    <>
      {copies(d, env).map((e, i) => {
        const n = reader(d, e);
        const { age, gone } = appear(p, i);
        if (age < 0 && !settled) return null;
        const draw = DRAW_IN.has(d.type) && d.enter !== 'pop';
        const k = settled ? 1 : draw ? out(age / (d.type === 'plot' ? 1 : 0.55)) : 1;
        const pop = settled || draw || d.enter === 'fade' ? 1 : back(age / 0.38);
        const op = n('opacity', 1) * gone * (d.enter === 'fade' && !settled ? Math.min(1, age / 0.4) : 1);
        if (op <= 0.001) return null;
        const [cx, cy] = centre(d, n);
        const s = Math.max(0, pop * n('scale', 1) * (1 + 0.16 * p.pulse)), rot = -n('rot');
        const X = px(cx), Y = py(cy);
        const tf = s === 1 && rot === 0 ? undefined : `translate(${X} ${Y}) rotate(${rot}) scale(${s}) translate(${-X} ${-Y})`;
        const body = d.type === 'prop'
          ? <g transform={`translate(${X} ${Y}) scale(${(U / 92) * n('size', 1)})`}>{props[d.kind as string]?.(n('level', 1), d.color ? color(d.color) : undefined, t)}</g>
          : drawn[d.type]?.({ d, env: e, n, k, t });
        return <g key={i} transform={tf} opacity={op}>{body}</g>;
      })}
    </>
  );
};

/** Text on the board. style: sticker (default: coloured, ink edge), plain, chip. */
export const Label: React.FC<{ p: Placed; env: Env; w: number; h: number; settled: boolean }> = ({ p, env, w, h, settled }) => {
  const d = p.def;
  return (
    <>
      {copies(d, env).map((e, i) => {
        const n = reader(d, e);
        const { age, gone } = appear(p, i);
        if (age < 0 && !settled) return null;
        const size = n('size', 0.5) * U, style = d.style ?? 'sticker', align = String(d.align ?? 'center');
        const s = (settled ? 1 : back(age / 0.36)) * n('scale', 1) * (1 + 0.2 * p.pulse);
        const op = n('opacity', 1) * gone;
        if (op <= 0.001 || s <= 0) return null;
        const shift = align === 'left' ? '0%' : align === 'right' ? '-100%' : '-50%';
        return (
          <div key={i} style={{ position: 'absolute', left: w / 2 + px(n('x')), top: h / 2 + py(n('y')), transform: `translate(${shift}, -50%) rotate(${-n('rot')}deg) scale(${s})`, transformOrigin: align === 'left' ? 'left center' : align === 'right' ? 'right center' : 'center', opacity: op, fontFamily: ROUND, fontSize: size, lineHeight: 1.08, whiteSpace: 'pre', textAlign: align as 'left',
            color: color(d.color, style === 'sticker' ? '#fff' : INK), ...(style === 'sticker' ? outlined(size) : {}), ...(style === 'chip' ? { background: color(d.fill, '#fff'), border: `4px solid ${INK}`, borderRadius: size * 0.4, padding: `${size * 0.18}px ${size * 0.42}px` } : {}) }}>
            <Rich s={fillText(String(d.text ?? ''), e)} />
          </div>
        );
      })}
    </>
  );
};

/**
 * Tufe, the guide: a small teal globe in a kofia. (x, y) is where the feet stand, so it can walk along any
 * line or circle; `rot` leans it (degrees, anticlockwise). mood: calm happy wow think sad.
 */
export const Mascot: React.FC<{ p: Placed; env: Env; t: number; speed: [number, number]; settled: boolean }> = ({ p, env, t, speed, settled }) => {
  const d = p.def, n = reader(d, { ...env, i: 0 }), mood = String(d.mood ?? 'calm');
  const v = Math.hypot(...speed), walking = Math.min(1, v / 0.6);
  const pop = settled ? 1 : back(p.age / 0.4), gone = Math.min(1, Math.max(0, p.left / FADE));
  const bob = walking * Math.abs(Math.sin(t * 13)) * 9 + (1 - walking) * (2 + 2 * Math.sin(t * 2.6));
  const hop = p.pulse * 46, sway = walking * Math.sin(t * 13) * 5;
  const size = n('size', 1) * pop, rot = -n('rot'), r = 50;
  // Pupils lead the movement (in the mascot's own tilted frame).
  const q = (-rot * Math.PI) / 180, lx = speed[0] * Math.cos(q) + speed[1] * Math.sin(q), ly = -speed[0] * Math.sin(q) + speed[1] * Math.cos(q);
  const m = Math.max(1, Math.hypot(lx, ly)), gx = d.lookx !== undefined ? n('lookx') * 7 : (lx / m) * 7, gy = d.looky !== undefined ? -n('looky') * 7 : mood === 'think' ? -7 : (-ly / m) * 7;
  const blink = (t * 0.31) % 1 > 0.965 ? 0.12 : 1, happy = mood === 'happy';
  return (
    <g transform={`translate(${px(n('x'))} ${py(n('y'))}) rotate(${rot}) scale(${Math.max(0, size)})`} opacity={gone * n('opacity', 1)}>
      {[-1, 1].map((s) => <ellipse key={s} cx={s * 18} cy={-6 - walking * Math.max(0, Math.sin(t * 13) * s) * 12} rx={14} ry={8} fill={INK} />)}
      <g transform={`translate(0 ${-r - 9 - bob - hop}) rotate(${sway})`}>
        <circle r={r} fill="#0FA3B5" stroke={INK} strokeWidth={6} />
        <path d="M-36 -8 C-20 6 -30 22 -14 34 C-34 32 -44 12 -36 -8 Z M20 24 C28 12 40 14 42 6 C44 24 30 38 18 40 Z" fill="#58B368" opacity={0.9} />
        <path d={`M-38 -30 C-30 -76 30 -76 38 -30 C16 -40 -16 -40 -38 -30 Z`} fill="#fff" stroke={INK} strokeWidth={5.5} strokeLinejoin="round" />
        <path d="M-37 -36 C-16 -47 16 -47 37 -36" fill="none" stroke="#F5A81C" strokeWidth={6} strokeDasharray="7 5" />
        {[-1, 1].map((s) => (
          <g key={s} transform={`translate(${s * 17} -8)`}>
            {happy ? <path d="M-11 4 Q0 -12 11 4" fill="none" stroke={INK} strokeWidth={6} strokeLinecap="round" /> : (
              <g transform={`scale(1 ${blink})`}><ellipse rx={mood === 'wow' ? 15 : 13} ry={mood === 'wow' ? 18 : 15} fill="#fff" stroke={INK} strokeWidth={3.5} /><circle cx={gx * 0.7} cy={gy * 0.7} r={6.5} fill={INK} /><circle cx={gx * 0.7 + 2} cy={gy * 0.7 - 2.5} r={2} fill="#fff" /></g>
            )}
          </g>
        ))}
        {mood === 'wow' ? <ellipse cy={24} rx={7} ry={10} fill={INK} /> : mood === 'sad' ? <path d="M-11 28 Q0 17 11 28" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" /> : mood === 'think' ? <path d="M-8 23 L9 20" stroke={INK} strokeWidth={5} strokeLinecap="round" /> : happy ? <path d="M-16 13 Q0 38 16 13 Z" fill={INK} stroke={INK} strokeWidth={4} strokeLinejoin="round" /> : <path d="M-11 18 Q0 29 11 18" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />}
      </g>
    </g>
  );
};
