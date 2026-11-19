import * as W from './engine/wb.js';
const cv = document.getElementById('c');
const w = innerWidth, h = innerHeight; cv.width = w; cv.height = h;
W.setScreen(w, h, w / 1080);                 // world is laid out for a 1080-wide view at zoom 1
await document.fonts.load('40px AD');
const mod = await import('./film.js');
const F = await mod.build();
const ctx = cv.getContext('2d');
window.DUR = F.dur; window.EV = [...F.ev, { t: 0, type: 'cues', ...F.cues, subs: F.subs }]; window.SUBS = F.subs;
window.render = t => F.render(ctx, t);
window.READY = true;
