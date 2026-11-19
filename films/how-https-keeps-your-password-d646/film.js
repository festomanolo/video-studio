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
  const PH = { x: 790, y: 730, w: 220, h: 400 }, SV = { x: 1390, y: 730, w: 220, h: 400 };
  const LINE_Y = 930, EAV = [1200, 1260], LOCK = [1200, 650];
  const B_Y = 2080;                                  // key-exchange row
  const PW = 'sunflower7', GIB = 'Xq9fZ7kwR2';

  // ═════ s01 · café Wi-Fi: the password in plain sight
  const s1 = 's01';
  D(K, T('café Wi-Fi', 880, 600, { h: 66 }), .2, wt(s1, 'Wi-Fi', 1));
  D(B, wifi(1060, 640), .7, wt(s1, 'Wi-Fi', 1) + .15);
  D(K, [W.roundRect(PH.x, PH.y, PH.w, PH.h, 30, { w: 10 }), W.line(PH.x + 80, PH.y + PH.h - 30, PH.x + 140, PH.y + PH.h - 30, { w: 8 })], wt(s1, 'Wi-Fi', 1) + .05, wt(s1, 'type', 1));
  D(K, W.roundRect(PH.x + 18, PH.y + 140, PH.w - 36, 70, 12, { w: 6 }), wt(s1, 'type', 1) + .02, wt(s1, 'your', 1));
  D(O, T(PW, PH.x + PH.w / 2, PH.y + 192, { h: 30, align: 'center' }), wt(s1, 'your'), wt(s1, 'password', 1));
  D(K, [...W.rect(SV.x, SV.y, SV.w, SV.h, { w: 10 }), ...[0, 1, 2].flatMap(i => [W.line(SV.x + 30, SV.y + 80 + i * 110, SV.x + 150, SV.y + 80 + i * 110, { w: 7 }), W.circle(SV.x + 185, SV.y + 80 + i * 110, 9, { w: 7 })])],
    wt(s1, 'and'), wt(s1, 'network', 1));
  D(K, [T('you', PH.x + PH.w / 2, PH.y + PH.h + 70, { h: 44, align: 'center' }), T('site', SV.x + SV.w / 2, SV.y + SV.h + 70, { h: 44, align: 'center' })], wt(s1, 'network', 1) + .05, wt(s1, 'watch'));
  D(B, W.dashed([[PH.x + PH.w + 15, LINE_Y], [1100, LINE_Y - 22], [1200, LINE_Y + 10], [1300, LINE_Y - 20], [SV.x - 15, LINE_Y]], { w: 8, dash: 30, gap: 20 }), wt(s1, 'anyone'), wt(s1, 'network', 1));
  D(K2, face(EAV[0], EAV[1], 70), wt(s1, 'anyone'), wt(s1, 'network', 1) + .1);
  D(O, T(PW, 1200, LINE_Y - 30, { h: 40, align: 'center' }), wt(s1, 'watch'), wt(s1, 'by', 1));
  D(B, W.dashed([[1200, LINE_Y + 30], [1185, 1080], [1200, EAV[1] - 110]], { w: 6, dash: 16, gap: 14 }), wt(s1, 'watch'), wt(s1, 'go', 1));
  D(K2, T(PW, EAV[0], EAV[1] + 140, { h: 40, align: 'center', color: INK.orange }), wt(s1, 'it'), wt(s1, 'by', 1) + .25);

  // ═════ s02 · the pen leads the camera down to the handshake
  const s2 = 's02';
  const ride = [[SV.x + SV.w + 40, 1000], [1700, 1300], [1650, 1550], [1560, 1700]];
  D(B, W.curve(ride, { w: 8 }), VO.s02, wt(s2, 'browser', 1));
  D(K, T('browser', 900, B_Y - 170, { h: 44, align: 'center' }), wt(s2, 'browser') - .1, wt(s2, 'browser', 1) + .25);
  D(K, T('website', 1500, B_Y - 170, { h: 44, align: 'center' }), wt(s2, 'website') - .05, wt(s2, 'website', 1) + .2);
  D(O, T('a secret key', 1200, 1760, { h: 64, align: 'center' }), wt(s2, 'agree'), wt(s2, 'key', 1));

  // ═════ s03 · private + public → the same key; the listener can't
  const s3 = 's03';
  const hatchC = (x, y, r) => W.hatch([...Array(10)].map((_, i) => [x + Math.cos(i / 10 * TAU) * r * .8, y + Math.sin(i / 10 * TAU) * r * .8]), { spacing: 16, w: 7 });
  D(O, [W.circle(900, B_Y, 46, { w: 9 }), hatchC(900, B_Y, 46), W.circle(1500, B_Y, 46, { w: 9 }), hatchC(1500, B_Y, 46)], wt(s3, 'mixes'), wt(s3, 'number', 1));
  D(K, [T('private', 900, B_Y + 100, { h: 32, align: 'center' }), T('private', 1500, B_Y + 100, { h: 32, align: 'center' })], wt(s3, 'private'), wt(s3, 'number', 1) + .2);
  D(B, [W.circle(1200, B_Y, 46, { w: 9 }), hatchC(1200, B_Y, 46), ...W.arrow(1150, B_Y - 4, 965, B_Y - 4, { w: 7, head: 22 }), ...W.arrow(1250, B_Y - 4, 1435, B_Y - 4, { w: 7, head: 22 })], wt(s3, 'with'), wt(s3, 'one', 1));
  D(K2, T('public', 1200, B_Y + 100, { h: 32, align: 'center' }), wt(s3, 'public'), wt(s3, 'one', 1) + .15);
  D(K, [...W.arrow(900, B_Y + 130, 900, B_Y + 230, { w: 7, head: 22 }), ...W.arrow(1500, B_Y + 130, 1500, B_Y + 230, { w: 7, head: 22 })], wt(s3, 'Both'), wt(s3, 'up', 1));
  D(O, [...key(905, B_Y + 290), ...key(1505, B_Y + 290)], wt(s3, 'with', 0, 1), wt(s3, 'key', 1));
  D(K2, face(1200, B_Y + 470, 56), wt(s3, 'Someone') - .1, wt(s3, 'listening', 1));
  D(B, W.dashed([[1200, B_Y + 60], [1200, B_Y + 360]], { w: 5, dash: 14, gap: 12 }), wt(s3, 'Someone'), wt(s3, 'listening', 1));
  D(B, key(1215, B_Y + 640, .9, { alpha: .5 }), wt(s3, 'listening', 1), wt(s3, 'rebuild'));
  D(K, [W.line(1110, B_Y + 590, 1310, B_Y + 690, { w: 10 }), W.line(1310, B_Y + 590, 1110, B_Y + 690, { w: 10 })], wt(s3, 'rebuild'), wt(s3, 'it', 1));

  // ═════ s04 · whip back up: the padlock
  const s4 = 's04';
  D(O, padlock(...LOCK), VO.s04 - .05, wt(s4, 'padlock', 1));
  tl.cue(wt(s4, 'padlock', 1), 'lock');

  // ═════ s05 · the same journey, now gibberish
  const s5 = 's05';
  const er1 = VO.s05 + .05;
  tl.erase(W.zigzag(1070, LINE_Y - 85, 260, 80, 5), er1, .55, { width: 70 });
  const er2 = wt(s5, 'They') - .05;
  tl.erase(W.zigzag(1070, EAV[1] + 85, 260, 80, 5), er2, .5, { width: 70 });
  D(K, T(GIB, 1200, LINE_Y - 30, { h: 40, align: 'center' }), er1 + .6, wt(s5, 'gibberish', 1));
  D(K2, T(GIB, EAV[0], EAV[1] + 140, { h: 40, align: 'center' }), er2 + .55, wt(s5, 'everything', 1) + .1);
  D(B, T('?', EAV[0] + 130, EAV[1] - 30, { h: 110 }), wt(s5, 'learn'), wt(s5, 'nothing', 1));
  const ringT = wt(s5, 'nothing', 1) + .25;
  D(O, [W.circle(LOCK[0], LOCK[1] + 30, 110, { w: 9, lap: .5 }), W.circle(LOCK[0], LOCK[1] + 30, 122, { w: 8, lap: .3, a0: -1.6 })], ringT, ringT + .9);
  tl.cue(ringT + 1.1, 'capOn');
  tl.end();

  // ───────── camera (world centre x, y, zoom). 1080-wide view at zoom 1.
  const zA = 1.25;
  const cam = new W.Camera([
    [0, 920, 900, 1.75],
    [wt(s1, 'password', 1) - .2, 930, 910, 1.62, 0, 's'],                // slow push on the phone
    [wt(s1, 'watch'), 1200, 1000, zA, 0, 'io'],                           // pull back: the whole café line
    [VO.s02 + .2, 1200, 1010, zA * 1.02, 0, 'l'],
    [wt(s2, 'website'), 1300, 1650, zA * .98, -.015, 'io'],               // ride the blue line down
    [wt(s2, 'key', 1) + .2, 1200, 2290, zA, 0, 'io'],
    [VO.s03 + dur.s03 + .1, 1200, 2330, zA * 1.08, 0, 's'],               // hold and slow push: read the exchange
    [VO.s04 - .12, 1200, 860, 1.5, 0, 'io'],                              // whip back up in the silence
    [VO.s04 + dur.s04 + .2, 1200, 830, 1.62, 0, 's'],                     // slow push into the padlock
    [wt(s5, 'They'), 1200, 1000, zA, 0, 'io'],                            // return: same line, now gibberish
    [ringT + .5, 1200, 960, zA * 1.04, 0, 's'],
    [END - .3, 1200, 1650, .6, 0, 'io'],                                  // pull back: the whole lesson
  ]);

  const board = new W.Board(tl, { ghosts, W: 2400, H: 3400 });
  board.objs.push({ draw: (ctx, tt, c) => { for (const e of tl.erasers) W.drawEraser(ctx, e, tt, c); } });
  if (!new URLSearchParams(location.search).has('nopens')) board.objs.push({ draw: (ctx, tt, c) => { for (const p of PENS) W.drawMarker(ctx, p, W.penPose(p, tt, cam), c, tt); } });

  // ───────── subtitles: clauses, ≤ 28 chars a row, two rows max, bottom 12 % kept free
  const subs = [];
  for (const L of lines) {
    const parts = L.text.match(/[^,.]+[,.]*\s*/g).reduce((acc, p) => {
      const last = acc[acc.length - 1];
      if (last != null && (last + p).trim().length <= 34) acc[acc.length - 1] += p; else acc.push(p); return acc; }, []);
    let c0 = 0;
    for (const p of parts) {
      const f0 = c0 / L.text.length, f1 = (c0 + p.trimEnd().length) / L.text.length; c0 += p.length;
      subs.push({ t0: VO[L.id] + dur[L.id] * f0 - .05, t1: VO[L.id] + dur[L.id] * f1 + .35, text: p.trim() });
    }
  }
  for (let i = 0; i < subs.length; i++) {           // hold ≥ 1.8 s unless the next caption needs the slot
    const nx = subs[i + 1]?.t0 ?? END;
    subs[i].t1 = Math.min(Math.max(subs[i].t1, subs[i].t0 + 1.8), nx - .04);
  }
  const noSubs = new URLSearchParams(location.search).has('nosubs');
  if (!noSubs) board.overlays.push({
    draw: (ctx, tt) => {
      const s = subs.find(s => tt >= s.t0 && tt < s.t1); if (!s) return;
      const a = Math.min(1, (tt - s.t0) / .12, (s.t1 - tt) / .12), k = SCR.k, fs = 50 * k;
      ctx.font = `${fs}px AD`;
      let rows = [s.text];
      if (ctx.measureText(s.text).width > SCR.w * .82) {
        const ws = s.text.split(' '); let best = 1, bd = 1e9;
        for (let i = 1; i < ws.length; i++) { const d = Math.abs(ctx.measureText(ws.slice(0, i).join(' ')).width - ctx.measureText(ws.slice(i).join(' ')).width); if (d < bd) { bd = d; best = i; } }
        rows = [ws.slice(0, best).join(' '), ws.slice(best).join(' ')];
      }
      const lh = fs * 1.2, w = Math.max(...rows.map(r => ctx.measureText(r).width)) + 70 * k, h = lh * rows.length + 34 * k;
      const y0 = SCR.h * .965 - h, cx = SCR.w / 2;
      ctx.globalAlpha = a * .9; ctx.fillStyle = '#fdfcf8'; ctx.shadowColor = 'rgba(30,30,40,.18)'; ctx.shadowBlur = 18 * k; ctx.shadowOffsetY = 4 * k;
      ctx.beginPath(); ctx.roundRect(cx - w / 2, y0, w, h, 16 * k); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.globalAlpha = a;
      ctx.fillStyle = INK.orange; ctx.fillRect(cx - w / 2 + 24 * k, y0 + h - 12 * k, 40 * k, 4 * k);
      ctx.fillStyle = '#23262c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      rows.forEach((r, i) => ctx.fillText(r, cx, y0 + 17 * k + lh * (i + .5)));
    }
  });

  // ───────── render with camera motion blur on fast moves
  const off = new OffscreenCanvas(SCR.w, SCR.h), oc = off.getContext('2d');
  function render(ctx, tt) {
    const dt = 1 / 24, a = cam.at(tt), b = cam.at(Math.max(0, tt - dt)), zk = a.z * SCR.k;
    const sp = Math.hypot((a.x - b.x) * zk, (a.y - b.y) * zk) + Math.abs(Math.log(a.z / b.z)) * SCR.w * .5;
    const N = sp > 14 * SCR.k ? Math.min(10, Math.ceil(sp * .5 / (4 * SCR.k))) : 1;
    if (N === 1) { board.render(ctx, tt, cam); return; }
    const ov = board.overlays; board.overlays = [];
    for (let i = 0; i < N; i++) {
      board.render(oc, tt - dt * .5 * i / (N - 1), cam);
      ctx.globalAlpha = 1 / (i + 1); ctx.drawImage(off, 0, 0);
    }
    ctx.globalAlpha = 1; board.overlays = ov;
    for (const o of ov) { ctx.save(); o.draw(ctx, tt); ctx.restore(); }
  }

  const ev = [...tl.ev, ...Object.entries(VO).map(([id, t]) => ({ t, type: 'vo', id }))].sort((a, b) => a.t - b.t);
  for (const e of ev) if (e.x != null) {
    const c = cam.at(e.t), [px, py] = W.toScreen(c, e.x, e.y);
    e.pan = +clamp((px - SCR.w / 2) / SCR.w, -.6, .6).toFixed(2); e.z = +c.z.toFixed(2);
    e.on = px > -50 && px < SCR.w + 50 && py > -50 && py < SCR.h + 50 ? 1 : 0;
  }
  return { dur: END, render, ev, subs, cues: { VO, END, whip: [VO.s03 + dur.s03 + .1, VO.s04 - .12], pull: [ringT + .5, END - .3], silence: [VO.s03 + dur.s03, VO.s04], lock: wt(s4, 'padlock', 1) } };
}
