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
const WORDS = new Set(['type', 'cue', 'text', 'color', 'fill', 'stroke', 'fn', 'head', 'dir', 'kind', 'mood', 'align', 'style', 'enter', 'negative', 'dash', 'open', 'hidden', 'points', 'at', 'repeat']);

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
const plain = (s) => s.replace(/\[[a-z]+:|[\]{}^_]/g, '');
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
