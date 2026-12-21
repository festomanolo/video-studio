#!/usr/bin/env node
// Proves a visual lesson is sound without rendering it:
//   node scripts/lesson-check.mjs <id> [<id>...]
// Uses the built timeline when there is one (real word timings), otherwise estimates 0.36 s per word.
// Errors stop a lesson from being rendered; warnings are things to look at on the stills.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOARD, boardAt, compile, compileLesson, envAt, fillText, num } from '../studio/src/lesson/core.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NEED = {
  circle: ['x', 'y', 'r'], dot: ['x', 'y'], line: ['x1', 'y1', 'x2', 'y2'], arc: ['x', 'y', 'r', 'from', 'to'], rect: ['x', 'y', 'w', 'h'], poly: ['points'],
  plot: ['fn', 'from', 'to'], ruler: ['x', 'y', 'min', 'max', 'value'], axes: ['x', 'y'], spring: ['x1', 'y1', 'x2', 'y2'], prop: ['x', 'y', 'kind'], label: ['x', 'y', 'text'], mascot: ['x', 'y'],
};
const objSrc = fs.readFileSync(path.join(ROOT, 'studio/src/lesson/objects.tsx'), 'utf8');
const KINDS = [...objSrc.slice(objSrc.indexOf('const props:'), objSrc.indexOf('export const PROP_KINDS')).matchAll(/^ {2}(\w+): \(/gm)].map((m) => m[1]);
const inkSrc = fs.readFileSync(path.join(ROOT, 'studio/src/lesson/ink.tsx'), 'utf8');
const COLOR = new Set([...inkSrc.slice(inkSrc.indexOf('COLORS'), inkSrc.indexOf('export const color')).matchAll(/(\w+): (?:'|INK)/g)].map((m) => m[1]));
const WORDS = new Set(['id', 'type', 'cue', 'text', 'color', 'fill', 'stroke', 'fn', 'head', 'dir', 'kind', 'mood', 'align', 'style', 'enter', 'negative', 'dash', 'open', 'hidden', 'points', 'at', 'repeat']);

const fakeTimeline = (p) => {
  let t = 0;
  const words = [], scenes = p.scenes.map((s, index) => {
    const start = t; t += 0.18;
    for (const text of (s.say ?? '').split(/\s+/).filter(Boolean)) { words.push({ text, start: t, end: t + 0.32, scene: index }); t += 0.36; }
    t = Math.max(t + 0.42, start + (s.hold ?? 0));
    return { index, start, end: t, say: s.say, visual: s.visual };
  });
  return { scenes, words };
};
const plain = (s) => s.replace(/\{([^{}/]+)\/([^{}]+)\}/g, (_, a, b) => (a.length > b.length ? a : b)).replace(/\[[a-z]+:|[\]{}^_]/g, '');
/** Rough box of a label in board units: [x0, y0, x1, y1]. */
const labelBox = (d, env) => {
  const size = num(d.size, env, 0.5), text = plain(fillText(String(d.text), env)), lines = text.split('\n');
  const w = Math.max(...lines.map((l) => l.replace(/ /g, '..').length)) * size * 0.58 + (d.style === 'chip' ? size * 0.9 : 0), h = size * 1.1 * lines.length;
  const x = num(d.x, env), y = num(d.y, env), a = d.align ?? 'center', x0 = a === 'left' ? x : a === 'right' ? x - w : x - w / 2;
  return [x0, y - h / 2, x0 + w, y + h / 2];
};
const extent = (d, env) => {
  const n = (k, f = 0) => num(d[k], env, f);
  switch (d.type) {
    case 'label': return labelBox(d, env);
    case 'circle': return [n('x') - n('r', 1), n('y') - n('r', 1), n('x') + n('r', 1), n('y') + n('r', 1)];
    case 'line': case 'spring': return [Math.min(n('x1'), n('x2')), Math.min(n('y1'), n('y2')), Math.max(n('x1'), n('x2')), Math.max(n('y1'), n('y2'))];
    case 'poly': { const xs = d.points.map((p) => num(p[0], env) + n('x')), ys = d.points.map((p) => num(p[1], env) + n('y')); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
    case 'mascot': { const r = (n('rot') * Math.PI) / 180, cx = n('x') - Math.sin(r) * 0.7, cy = n('y') + Math.cos(r) * 0.7; return [cx - 0.6, cy - 0.6, cx + 0.6, cy + 0.6]; }
    case 'prop': { const s = n('size', 1) * 0.75; return [n('x') - s, n('y') - s, n('x') + s, n('y') + s]; }
    default: return d.x === undefined ? null : [n('x'), n('y'), n('x'), n('y')];
  }
};

/** Equal as data: the Rust build writes object keys in another order. */
const same = (a, b) => (a && b && typeof a === 'object' && typeof b === 'object' ? Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => same(a[k], b[k])) : a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9));

export const check = (id) => {
  const errors = new Set(), warns = new Set();
  const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', id, 'project.json'), 'utf8'));
  const L = p.lesson ?? {};
  for (const k of ['title', 'subject', 'level', 'topic', 'summary']) if (!L[k]) errors.add(`lesson.${k} is missing`);
  if ((p.format ?? 'vertical') !== 'vertical') errors.add('lessons are vertical');
  if (p.photos !== false) errors.add('"photos": false is required');
  if (p.publish?.skip !== true) errors.add('"publish": {"skip": true} is required: lessons go to Sphere, never to social accounts');
  if (!L.quiz?.length) errors.add('lesson.quiz is empty');
  for (const [i, q] of (L.quiz ?? []).entries()) {
    if (!q.q || !(q.options?.length >= 2) || !q.why) errors.add(`quiz ${i + 1}: needs q, options, answer, why`);
    if (!(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < (q.options?.length ?? 0))) errors.add(`quiz ${i + 1}: answer is not one of the options`);
    if (new Set(q.options).size !== q.options?.length) errors.add(`quiz ${i + 1}: two options are the same`);
  }
  if (!L.facts?.length) warns.add('lesson.facts is empty: write every number the lesson claims as an expression, e.g. "sin(30) == 0.5"');
  for (const f of L.facts ?? []) { try { if (!compile(f)({})) errors.add(`fact is false: ${f}`); } catch (e) { errors.add(e.message); } }
  if (p.scenes.some((s) => s.visual?.type !== 'lesson')) errors.add('every scene must be a lesson scene');
  p.scenes.forEach((s, i) => { const o = s.visual?.objects; if (o && !Array.isArray(o)) errors.add(`scene ${i + 1}: objects must be a list of { "id": ..., "type": ... }`); else for (const x of o ?? []) if (!x.id) errors.add(`scene ${i + 1}: an object has no id`); });
  if (errors.size) return { errors: [...errors], warns: [...warns] };

  const built = path.join(ROOT, 'studio/public/p', id, 'timeline.json');
  let tl = fakeTimeline(p), real = false;
  if (fs.existsSync(built)) { const b = JSON.parse(fs.readFileSync(built, 'utf8')); if (same(b.scenes.map((s) => [s.say, s.visual]), p.scenes.map((s) => [s.say, s.visual]))) { tl = b; real = true; } }
  const c = compileLesson(tl);
  c.problems.forEach((x) => errors.add(x));
  if (!['class', 'lab', 'field'].includes(c.room)) errors.add(`unknown room ${c.room}`);
  for (const o of c.insts) {
    const who = `${o.id} (scene ${Number(o.key.split(':')[0]) + 1})`, need = NEED[o.def.type];
    if (!need) { errors.add(`${who}: unknown type ${o.def.type}`); continue; }
    need.filter((k) => o.def[k] === undefined).forEach((k) => errors.add(`${who}: ${o.def.type} needs ${k}`));
    if (o.def.type === 'prop' && !KINDS.includes(o.def.kind)) errors.add(`${who}: no drawing called ${o.def.kind} (${KINDS.join(' ')})`);
    for (const k of ['color', 'fill', 'stroke', 'negative']) if (typeof o.def[k] === 'string' && !COLOR.has(o.def[k]) && !/^#[0-9a-f]{3,8}$/i.test(o.def[k])) errors.add(`${who}: unknown colour ${o.def[k]}`);
  }
  if (errors.size) return { errors: [...errors], warns: [...warns] };

  const end = tl.scenes.at(-1).end;
  let last = '', since = 0;
  for (let t = 0; t < end; t += 0.1) {
    const sc = tl.scenes.findIndex((s) => t < s.end) + 1, at = `scene ${sc}, ${t.toFixed(1)} s`;
    try {
      const env = envAt(c, t), board = boardAt(c, t, env), boxes = [], sig = [c.cards.filter((x) => x.t <= t).at(-1)?.text ?? ''];
      const card = c.cards.filter((x) => t >= x.t).at(-1); if (card?.text) sig.push(fillText(card.text, env));
      for (const b of board) {
        if (b.pulse > 0.05) sig.push(`p${b.pulse.toFixed(1)}`);
        const d = b.def, count = d.repeat === undefined ? 1 : Math.round(num(d.repeat, { ...env, i: 0 }));
        for (let i = 0; i < count; i++) {
          const e = { ...env, i };
          for (const [k, v] of Object.entries(d)) if (!WORDS.has(k) && (typeof v === 'number' || typeof v === 'string') && !Number.isFinite(num(v, e))) errors.add(`${at}: ${b.inst.id}.${k} is not a number`);
          if (d.type === 'plot') for (const x of [num(d.from, e), num(d.to, e)]) if (!Number.isFinite(compile(d.fn)({ ...e, x }))) errors.add(`${at}: ${b.inst.id}.fn breaks at x = ${x}`);
          if (num(d.opacity, e, 1) < 0.05 || num(d.scale, e, 1) < 0.05) continue;
          const x = extent(d, e);
          if (!x) continue;
          sig.push(x.map((q) => q.toFixed(1)).join());
          const zoomed = (env.zoom ?? 1) !== 1;
          if (!zoomed && (x[0] < -BOARD.x - 0.05 || x[2] > BOARD.x + 0.05 || x[1] < -BOARD.y - 0.05 || x[3] > BOARD.y + 0.05)) warns.add(`scene ${sc}: ${b.inst.id} runs off the board`);
          if (d.type === 'label' && b.left > 0.3 && b.age > 0.3) boxes.push([b.inst.id, x]);
        }
      }
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const [a, p] = boxes[i], [b, q] = boxes[j];
        const w = Math.min(p[2], q[2]) - Math.max(p[0], q[0]), h = Math.min(p[3], q[3]) - Math.max(p[1], q[1]);
        if (w > 0.12 && h > 0.12) warns.add(`scene ${sc}: labels ${a} and ${b} overlap`);
      }
      const s = sig.join('|');
      if (s !== last) { last = s; since = t; } else if (t - since > 3.5) { warns.add(`scene ${sc}: nothing moves for more than 3.5 s (from ${since.toFixed(1)} s)`); since = t; }
    } catch (e) { errors.add(`${at}: ${e.message}`); break; }
  }
  return { errors: [...errors], warns: [...warns], seconds: end, real };
};

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  let bad = false;
  for (const id of process.argv.slice(2)) {
    let r;
    try { r = check(id); } catch (e) { r = { errors: [e.message], warns: [] }; }
    console.log(`${r.errors.length ? 'FAIL' : 'ok  '} ${id}${r.seconds ? `  ${r.seconds.toFixed(0)} s${r.real ? '' : ' (estimated)'}` : ''}`);
    r.errors.forEach((e) => console.log(`  error: ${e}`));
    r.warns.forEach((w) => console.log(`  look:  ${w}`));
    bad ||= r.errors.length > 0;
  }
  process.exit(bad ? 1 : 0);
}
