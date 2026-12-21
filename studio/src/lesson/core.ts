// Visual lessons, the pure part: expressions, live variables and what is on the board at time t.
// No React in here, so scripts/lesson-check.mjs can run the same code under Node and prove a lesson
// is sound (cues exist, expressions evaluate, nothing leaves the board) before a frame is rendered.
//
// The idea: a lesson declares variables ("a": the angle) and objects whose properties are expressions
// of them ("y": "3*sin(a)"). The narration then only moves the variables, on the spoken word, and
// everything that depends on them (the climber, the bar, the ruler, the number) moves together.

import type { Timeline } from '../types.ts';

export type Env = Record<string, number>;
export type Expr = (env: Env) => number;
export type Num = number | string;

// ---- Expressions: + - * / ^ comparisons, functions, variables. Angles are in degrees. ----

const RAD = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const FUNCS: Record<string, (...a: number[]) => number> = {
  sin: (d) => Math.sin(d * RAD),
  cos: (d) => Math.cos(d * RAD),
  tan: (d) => Math.tan(d * RAD),
  atan2: (y, x) => Math.atan2(y, x) / RAD,
  sqrt: (x) => Math.sqrt(x),
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  floor: Math.floor,
  ceil: Math.ceil,
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  mod: (a, b) => ((a % b) + b) % b,
  exp: Math.exp,
  sign: Math.sign,
  clamp: (x, a = 0, b = 1) => clamp(x, a, b),
  mix: (a, b, k) => a + (b - a) * k,
  /** 0 before `at`, 1 after `at + width`, linear between: staggers copies of a repeated object. */
  ramp: (x, at, width = 1) => clamp((x - at) / width, 0, 1),
  smooth: (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); },
  if: (c, a, b) => (c ? a : b),
  /** Repeatable noise in [0,1) from one or two numbers. */
  rand: (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453; return s - Math.floor(s); },
};

const cache = new Map<string, Expr>();

export const compile = (src: string): Expr => {
  const hit = cache.get(src);
  if (hit) return hit;
  const toks = src.match(/\d+\.?\d*|\.\d+|[A-Za-z_][A-Za-z_0-9]*|<=|>=|==|!=|&&|\|\||[-+*/^(),<>]|\S/g) ?? [];
  let i = 0;
  const fail = (m: string): never => { throw new Error(`expression "${src}": ${m}`); };
  const eat = (t: string) => (toks[i] === t ? (i++, true) : false);
