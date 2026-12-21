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
  const bin = (next: () => Expr, ops: Record<string, (a: number, b: number) => number>) => (): Expr => {
    let l = next();
    while (toks[i] !== undefined && Object.hasOwn(ops, toks[i])) {
      const f = ops[toks[i++]], a = l, b = next();
      l = (e) => f(a(e), b(e));
    }
    return l;
  };
  const atom = (): Expr => {
    const t = toks[i++];
    if (t === undefined) return fail('ends too early');
    if (t === '(') { const e = or(); if (!eat(')')) fail('missing )'); return e; }
    if (/^[\d.]/.test(t)) { const n = Number(t); return () => n; }
    if (!/^[A-Za-z_]/.test(t)) return fail(`unexpected "${t}"`);
    if (eat('(')) {
      const f = Object.hasOwn(FUNCS, t) ? FUNCS[t] : fail(`unknown function ${t}()`);
      const args: Expr[] = [];
      if (!eat(')')) { do args.push(or()); while (eat(',')); if (!eat(')')) fail('missing )'); }
      return (e) => f(...args.map((a) => a(e)));
    }
    if (t === 'pi') return () => Math.PI;
    return (e) => (Object.hasOwn(e, t) ? e[t] : fail(`unknown variable ${t}`));
  };
  const pow = (): Expr => { const a = atom(); if (!eat('^')) return a; const b = unary(); return (e) => a(e) ** b(e); };
  const unary = (): Expr => { if (eat('-')) { const a = unary(); return (e) => -a(e); } eat('+'); return pow(); };
  const mul = bin(unary, { '*': (a, b) => a * b, '/': (a, b) => a / b });
  const add = bin(mul, { '+': (a, b) => a + b, '-': (a, b) => a - b });
  const cmp = bin(add, { '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), '==': (a, b) => +(Math.abs(a - b) < 1e-9), '!=': (a, b) => +(Math.abs(a - b) >= 1e-9) });
  const and = bin(cmp, { '&&': (a, b) => +(!!a && !!b) });
  const or = bin(and, { '||': (a, b) => +(!!a || !!b) });
  const e = or();
  if (i < toks.length) fail(`unexpected "${toks[i]}"`);
  cache.set(src, e);
  return e;
};

export const num = (v: Num | undefined, env: Env, fallback = 0): number => (v === undefined ? fallback : typeof v === 'number' ? v : compile(v)(env));

/** `{{expr}}` or `{{expr|2}}` (decimals) inside a text becomes its live value, with a real minus sign. */
export const fillText = (s: string, env: Env) =>
  s.replace(/\{\{(.+?)(?:\|(\d))?\}\}/g, (_, e, d) => {
    const v = compile(e)(env);
    const p = Number(d ?? 0);
    return (Math.abs(v) < 0.5 / 10 ** p ? 0 : v).toFixed(p).replace('-', '−');
  });

// ---- What a scene may say (projects/<id>/project.json, visual.type = "lesson") ----

export type Obj = { id?: string; type: string; cue?: string; at?: number; z?: number; repeat?: Num; x?: Num; y?: Num; [prop: string]: unknown };
export type Step = {
  /** Spoken word this happens on ("sine", or "sine#2" for its second time). None: the scene start. */
  cue?: string;
  /** Seconds after the cue (may be negative). */
  at?: number;
  /** New values for variables ("a") or for one object's property ("ball.x"). Numbers glide, text switches. */
  set?: Record<string, Num>;
  /** Seconds the glide takes (default 0.8), or `until`: the word it must arrive on. */
  over?: number;
  until?: string;
  ease?: 'smooth' | 'linear' | 'out' | 'bounce';
  card?: string;
  show?: string[];
  hide?: string[];
  pulse?: string[];
  sfx?: string;
};
export type LessonVisual = {
  type: 'lesson';
  room?: 'class' | 'lab' | 'field';
  /** Wipes the board before this scene. */
  clear?: boolean;
  card?: string;
  vars?: Record<string, number>;
  /** Drawn in this order, later on top. A list, because `vs build` re-sorts the keys of JSON objects. */
  objects?: (Obj & { id: string })[];
  do?: Step[];
};

// ---- Compiled lesson ----

type Glide = { t0: number; t1: number; to: Num; ease: string };
export type Inst = { key: string; id: string; def: Obj; order: number; spans: { from: number; to: number }[]; pulses: number[]; props: Map<string, Glide[]> };
export type Compiled = {
  room: string;
  vars: Map<string, { init: number; since: number; glides: Glide[] }>;
  insts: Inst[];
  cards: { t: number; text: string }[];
  sounds: { t: number; name: string }[];
  problems: string[];
};

const EASE: Record<string, (k: number) => number> = {
  smooth: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
  linear: (k) => k,
  out: (k) => 1 - (1 - k) ** 4,
  bounce: (k) => { const c = 1.70158; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; },
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Properties that are words, not expressions. */
export const TEXT_PROPS = new Set(['id', 'type', 'cue', 'text', 'color', 'fill', 'stroke', 'fn', 'head', 'dir', 'kind', 'mood', 'align', 'style', 'enter', 'xlabel', 'ylabel']);

export const compileLesson = (tl: Pick<Timeline, 'scenes' | 'words'>): Compiled => {
  const out: Compiled = { room: 'class', vars: new Map(), insts: [], cards: [], sounds: [], problems: [] };
  const live = new Map<string, Inst>();
  const close = (inst: Inst, t: number) => { const s = inst.spans.at(-1); if (s && s.to > t) s.to = Math.max(t, s.from); };

  for (const scene of tl.scenes) {
    const v = scene.visual as unknown as LessonVisual;
    const where = `scene ${scene.index + 1}`;
    const words = tl.words.filter((w) => w.scene === scene.index);
    const cueTime = (cue: string | undefined, fallback: number, end = false) => {
      if (!cue) return fallback;
      const [w, n] = cue.split('#');
      // The word itself if it is spoken ("one" is not "ones"), else words that start with it.
      const exact = words.filter((x) => norm(x.text) === norm(w));
      const hits = exact.length ? exact : words.filter((x) => norm(x.text).startsWith(norm(w)));
      const hit = hits[Number(n ?? 1) - 1];
      if (!hit) { out.problems.push(`${where}: cue "${cue}" is not spoken in "${scene.say ?? ''}"`); return fallback; }
      return end ? hit.end : hit.start;
    };
    if (v.room) out.room = v.room;
    if (v.clear) { for (const i of live.values()) close(i, scene.start); live.clear(); }
    if (v.card !== undefined) out.cards.push({ t: scene.start, text: v.card });
    for (const [k, init] of Object.entries(v.vars ?? {})) {
      if (['x', 'i', 't', 'pi'].includes(k)) out.problems.push(`${where}: variable name "${k}" is reserved`);
      const old = out.vars.get(k);
      if (old) old.glides.push({ t0: scene.start, t1: scene.start, to: init, ease: 'linear' });
      else out.vars.set(k, { init, since: scene.start, glides: [] });
    }
    for (const def of v.objects ?? []) {
      const id = def.id;
      const from = cueTime(def.cue, scene.start) + (def.at ?? 0);
      const prev = live.get(id);
      if (prev) close(prev, from);
      const inst: Inst = { key: `${scene.index}:${id}`, id, def, order: out.insts.length, spans: def.hidden ? [] : [{ from, to: Infinity }], pulses: [], props: new Map() };
      out.insts.push(inst);
      live.set(id, inst);
      if (def.cue && !def.hidden) out.sounds.push({ t: from, name: 'pop' });
    }
    const find = (id: string) => live.get(id) ?? (out.problems.push(`${where}: no object "${id}" on the board`), undefined);
    for (const st of v.do ?? []) {
      const t = cueTime(st.cue, scene.start) + (st.at ?? 0);
      const t1 = st.until ? Math.max(t + 0.1, cueTime(st.until, t + 0.8, true)) : t + (st.over ?? 0.8);
      for (const [k, to] of Object.entries(st.set ?? {})) {
        const g: Glide = { t0: t, t1, to, ease: st.ease ?? 'smooth' };
        const dot = k.indexOf('.');
        if (dot > 0) {
          const inst = find(k.slice(0, dot)), p = k.slice(dot + 1);
          if (inst) inst.props.set(p, [...(inst.props.get(p) ?? []), g]);
        } else if (out.vars.has(k)) out.vars.get(k)!.glides.push(g);
        else out.problems.push(`${where}: "${k}" is set but never declared in vars`);
      }
      if (st.card !== undefined) { out.cards.push({ t, text: st.card }); if (st.card.includes('=')) out.sounds.push({ t, name: 'ding' }); }
      for (const id of st.show ?? []) { const o = find(id); if (o) { close(o, t); o.spans.push({ from: t, to: Infinity }); out.sounds.push({ t, name: 'pop' }); } }
      for (const id of st.hide ?? []) { const o = find(id); if (o) close(o, t); }
      for (const id of st.pulse ?? []) find(id)?.pulses.push(t);
      if (st.sfx) out.sounds.push({ t, name: st.sfx });
    }
  }
  for (const v of out.vars.values()) v.glides.sort((a, b) => a.t0 - b.t0);
  for (const o of out.insts) for (const g of o.props.values()) g.sort((a, b) => a.t0 - b.t0);
  out.cards.sort((a, b) => a.t - b.t);
  // One sound at a time: several things landing together make a single pop, and an explicit sound wins.
  const rank = (n: string) => (n === 'pop' ? 0 : n === 'ding' ? 1 : 2);
  out.sounds = out.sounds.sort((a, b) => a.t - b.t || rank(b.name) - rank(a.name)).filter((s, i, all) => !all.some((o, j) => j !== i && Math.abs(o.t - s.t) < 0.3 && (rank(o.name) > rank(s.name) || (rank(o.name) === rank(s.name) && j < i))));
  return out;
};

/** A glide starts from wherever the value is at that moment, so an interrupted move never jumps. */
const glideAt = (init: number, glides: Glide[], t: number, envAt: (t: number) => Env): number => {
  let v = init;
  for (let i = 0; i < glides.length; i++) {
    const g = glides[i];
    if (t < g.t0) break;
    const until = Math.min(t, glides[i + 1]?.t0 ?? Infinity);
    const k = g.t1 <= g.t0 ? 1 : clamp((until - g.t0) / (g.t1 - g.t0), 0, 1);
    const to = typeof g.to === 'number' ? g.to : compile(g.to)(envAt(g.t0 - 1e-4));
    v = v + (to - v) * EASE[g.ease](k);
  }
  return v;
};

export const envAt = (c: Compiled, t: number): Env => {
  const env: Env = { t };
  for (const [k, v] of c.vars) env[k] = glideAt(v.init, v.glides, t, (s) => envAt(c, s));
  return env;
};

/** The object's definition at time t, with its own `set` changes applied. */
export const defAt = (c: Compiled, inst: Inst, t: number, env: Env): Obj => {
  if (!inst.props.size) return inst.def;
  const def: Obj = { ...inst.def };
  for (const [p, glides] of inst.props) {
    if (TEXT_PROPS.has(p)) { for (const g of glides) if (t >= g.t0) def[p] = g.to; continue; }
    if (t < glides[0].t0) continue; // still following its expression
    const base = num(inst.def[p] as Num | undefined, { ...envAt(c, glides[0].t0), i: 0 }, p === 'opacity' || p === 'scale' ? 1 : 0);
    def[p] = glideAt(base, glides, t, (s) => ({ ...env, ...envAt(c, s) }));
  }
  return def;
};

export type Placed = { inst: Inst; def: Obj; age: number; left: number; pulse: number };
/** Everything visible at t. `age`: seconds since it appeared; `left`: seconds until it is gone (fades over the last FADE). */
export const FADE = 0.25;
export const boardAt = (c: Compiled, t: number, env: Env): Placed[] =>
  c.insts.flatMap((inst) => {
    const s = inst.spans.find((x) => t >= x.from && t < x.to + FADE && x.to > x.from);
    if (!s) return [];
    const p = inst.pulses.filter((x) => t >= x).at(-1);
    return [{ inst, def: defAt(c, inst, t, env), age: t - s.from, left: s.to + FADE - t, pulse: p === undefined ? 0 : Math.exp(-(t - p) * 3) * Math.abs(Math.sin((t - p) * 9)) }];
  }).sort((a, b) => num(a.def.z as Num, env, a.def.type === 'mascot' ? 50 : 0) - num(b.def.z as Num, env, b.def.type === 'mascot' ? 50 : 0) || a.inst.order - b.inst.order);

/** Board half-size in units: x -5..5, y -5.5..5.5, y up. */
export const BOARD = { x: 5, y: 5.5 };
