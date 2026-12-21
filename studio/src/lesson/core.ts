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
