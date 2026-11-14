#!/usr/bin/env node
// Imports OpenFilm's transition and effect pages (CC0) into studio/public/fx and writes the manifest
// studio/src/effects/library.json that `Library.tsx`, `planTransitions` and `vs fx` read.
//
//   git clone --depth 1 https://github.com/openfilm/openfilm /tmp/openfilm
//   node scripts/import-openfilm.mjs /tmp/openfilm
//
// Each page draws any moment from t alone (`window.film.frame(t)`, CSS animations held at t). We inject a
// small host shim at the top of <head> so the page doesn't start its own clock and so Math.random / Date /
// performance.now / rAF are pinned to t: the same t always renders the same pixels, in any Remotion tab.
// The shim is adapted from FILM_CLOCK in openfilm/packages/openfilm/src/host.mjs (MIT, OpenFilm contributors).
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2];
if (!src) {
  console.error('usage: node scripts/import-openfilm.mjs <path to openfilm checkout>');
  process.exit(1);
}
const lib = path.join(src, 'packages/openfilm/library');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outPublic = path.join(root, 'studio/public/fx');

const SHIM = `<script>/* vs host shim, from OpenFilm FILM_CLOCK (MIT) */(()=>{const H=window.filmHost={};const P=performance,now=P.now.bind(P),D=Date,raf=window.requestAnimationFrame.bind(window),EPOCH=D.UTC(2026,0,1);let v=null,seed=0x2545f491;P.now=()=>v==null?now():v;function FilmDate(...a){const d=a.length||v==null?new D(...a):new D(EPOCH+v);return new.target?d:d.toString()}FilmDate.prototype=D.prototype;FilmDate.now=()=>v==null?D.now():EPOCH+v;FilmDate.parse=D.parse;FilmDate.UTC=D.UTC;window.Date=FilmDate;window.requestAnimationFrame=(cb)=>raf((ts)=>cb(v==null?ts:v));Math.random=()=>{seed=seed+0x6d2b79f5|0;let x=Math.imul(seed^seed>>>15,1|seed);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296};H.time=(t)=>{v=t*1000;seed=(Math.round(t*1e6)^0x2545f491)|0};H.settle=(t)=>{for(const a of document.getAnimations?.()??[]){if(typeof CSSTransition!=='undefined'&&a instanceof CSSTransition){a.finish();continue}a.pause();a.currentTime=t*1000}}})();</script>`;

/** First sentence of the page's leading comment: what it looks like. */
const describe = (html) => {
  // The page's own description is the first block comment that isn't a list of its knobs.
  for (const m of html.matchAll(/\/\*([\s\S]*?)\*\//g)) {
    const text = m[1].replace(/^\s*\*\s?/gm, ' ').replace(/\s+/g, ' ').trim();
    if (text.length < 25 || /^what a clip/i.test(text)) continue;
    return (text.match(/^.*?\.(\s|$)/)?.[0] ?? text).trim();
  }
  return '';
};

const manifest = { source: 'https://github.com/openfilm/openfilm (library: CC0 1.0)', transitions: {}, effects: {} };

for (const kind of ['transitions', 'effects']) {
  const dir = path.join(lib, kind);
  const dest = path.join(outPublic, kind);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(dir).sort()) {
    const savedPath = path.join(dir, name, 'saved.json');
    if (!fs.existsSync(savedPath)) continue;
    const saved = JSON.parse(fs.readFileSync(savedPath, 'utf8'));
    const file = path.join(dir, name, 'files', saved.clip?.src ?? `${name}.html`);
    if (!fs.existsSync(file)) continue;
    // Pages must be self-contained: we copy one file per entry.
    const siblings = fs.readdirSync(path.dirname(file)).filter((f) => f !== path.basename(file));
    if (siblings.length) {
      console.warn(`skip ${kind}/${name}: has extra files (${siblings.join(', ')})`);
      continue;
    }
    let html = fs.readFileSync(file, 'utf8');
    if (!/<head[^>]*>/i.test(html)) {
      console.warn(`skip ${kind}/${name}: no <head>`);
      continue;
    }
    html = html.replace(/<head[^>]*>/i, (h) => `${h}\n${SHIM}`);
    fs.writeFileSync(path.join(dest, `${name}.html`), html);
    let vars = [];
    try {
      vars = JSON.parse(saved.clip?.attrs?.['data-props'] ?? '[]').filter((p) => p.type === 'var').map((p) => p.var.replace(/^--/, ''));
    } catch {}
    const entry = { about: describe(fs.readFileSync(file, "utf8")) };
    if (kind === 'transitions') entry.duration = (saved.durationMs ?? 800) / 1000;
    if (vars.length) entry.vars = vars;
    manifest[kind][name] = entry;
  }
}

fs.writeFileSync(path.join(outPublic, 'LICENSE.md'), fs.readFileSync(path.join(lib, 'LICENSE.md'), 'utf8').split('\nThe emoji stickers')[0]);
fs.writeFileSync(path.join(root, 'studio/src/effects/library.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`imported ${Object.keys(manifest.transitions).length} transitions, ${Object.keys(manifest.effects).length} effects into ${outPublic}`);
