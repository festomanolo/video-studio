// "How HTTPS keeps your password secret" — Whiteboard Explainer, vertical. One board, no hands.
// Every time derives from voice/dur.json: VO start times are laid back to back, visual beats hang off spoken words.
import * as W from './engine/wb.js';
import { clamp, lerp, TAU, mulberry } from '/core/lib.js';

const { INK, SCR } = W;
const LEAD = .5, GAP = .45, SILENCE = .75, TAIL = 2.2;   // silence before "padlock"

export async function build() {
  await W.loadFont('tech', 'fonts/EMSTech.json');
  const dur = await (await fetch('voice/dur.json')).json();
  const lines = await (await fetch('lines.json')).json();
  const TXT = Object.fromEntries(lines.map(l => [l.id, l.text]));

  // ───────── VO placement (from dur.json)
  const VO = {}; let t = LEAD;
  for (const L of lines) { if (L.id === 's04') t += SILENCE - GAP; VO[L.id] = t; t += dur[L.id] + GAP; }
  const END = VO.s05 + dur.s05 + TAIL;
  // word time estimate: position of the word in the line's characters × line length (draft: no ASR word timings)
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const wt = (id, w, edge = 0, k = 0) => {
    const txt = TXT[id], toks = [...txt.matchAll(/\S+/g)]; let n = 0;
    for (const m of toks) if (norm(m[0]).startsWith(norm(w)) && n++ === k) {
      const c = edge ? m.index + m[0].replace(/[,.]$/, '').length : m.index;
      return VO[id] + dur[id] * (.03 + .94 * c / txt.length);
    }
    throw new Error(`word ${w} not in ${id}`);
  };

  const tl = new W.Timeline();
  const park = (fx, fy) => [SCR.w * fx, SCR.h * fy];
  const K = new W.Pen('black', INK.black, { park: park(1.35, .78) });
  const K2 = new W.Pen('black2', INK.black, { park: park(-.35, .85) });
  const B = new W.Pen('blue', INK.blue, { park: park(1.3, .95) });
  const O = new W.Pen('orange', INK.orange, { park: park(1.4, .62) });
  const PENS = [K, K2, B, O];
  const T = W.text;
  const D = (pen, shapes, a, b, o = {}) => tl.draw(pen, shapes, a, { by: b, ...o });

  // ───────── ghosts of old lessons
  const ghosts = [], gR = mulberry(31);
  for (let i = 0; i < 28; i++) {
    const x = gR() * 2200 + 100, y = gR() * 3200 + 100, k = gR();
    const o = { w: 11, alpha: .05 + gR() * .05, color: gR() < .25 ? '#8aa0c8' : '#9aa0a8' };
    if (k < .3) ghosts.push(...T(['mon', 'x = 3', 'todo', 'ch. 4', '2 + 2', 'p.17', 'ok', '→ db'][i % 8], x, y, { h: 40 + gR() * 30, ...o }));
    else if (k < .55) ghosts.push(W.circle(x, y, 30 + gR() * 90, o));
    else if (k < .8) ghosts.push(...W.arrow(x, y, x + (gR() - .5) * 400, y + (gR() - .5) * 250, o));
    else ghosts.push(W.line(x, y, x + 150 + gR() * 350, y + (gR() - .5) * 60, o));
  }

  // ───────── drawings
  const face = (x, y, r, look = -1) => [          // the eavesdropper: a head in a spy hat, eyes up toward the line
    W.circle(x, y, r, { w: 8 }),
    W.line(x - r * 1.35, y - r * .55, x + r * 1.35, y - r * .6, { w: 8 }),          // hat brim
    ...W.rect(x - r * .75, y - r * 1.25, r * 1.5, r * .68, { w: 8, over: 4 }),      // crown
    W.circle(x - r * .36, y - r * .05, r * .2, { w: 6 }), W.circle(x + r * .36, y - r * .05, r * .2, { w: 6 }),
    W.circle(x - r * .36, y - r * .05 + look * r * .08, r * .06, { w: 7 }), W.circle(x + r * .36, y - r * .05 + look * r * .08, r * .06, { w: 7 }),
    W.arc(x, y + r * .42, r * .25, .3, Math.PI - .3, { w: 6 }),
  ];
  const key = (x, y, s = 1, o = {}) => [
    W.circle(x - 46 * s, y, 26 * s, { w: 9, ...o }),
    W.line(x - 20 * s, y, x + 66 * s, y, { w: 9, ...o }),
    W.line(x + 44 * s, y, x + 44 * s, y + 24 * s, { w: 8, bow: 0, ...o }), W.line(x + 62 * s, y, x + 62 * s, y + 18 * s, { w: 8, bow: 0, ...o }),
  ];
  const padlock = (x, y) => [
    W.arc(x, y, 40, Math.PI, TAU, { w: 10 }),
    W.roundRect(x - 62, y, 124, 96, 16, { w: 10 }),
    W.circle(x, y + 40, 10, { w: 8 }), W.line(x, y + 50, x, y + 72, { w: 9 }),
  ];
  const wifi = (x, y) => [0, 1, 2].map(i => W.arc(x, y, 22 + i * 26, -Math.PI * .78, -Math.PI * .22, { w: 8 })).concat([W.circle(x, y + 4, 5, { w: 8 })]);

  // layout
