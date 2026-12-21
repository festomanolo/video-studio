#!/usr/bin/env node
// Key moments of a built visual lesson, fast: bundles only this lesson's assets and renders a few stills.
//   node scripts/lesson-stills.mjs <id> [--every 3 | --at 1.5,8,20] [--scale 0.33]   -> projects/<id>/out/stills/*.jpg + sheet.jpg
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(path.join(ROOT, 'studio/node_modules/@remotion/cli/package.json'));
const { bundle } = req('@remotion/bundler');
const { renderStill, selectComposition, openBrowser } = req('@remotion/renderer');
const [id, ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const scale = Number(opt('scale', 0.33));

const pub = fs.mkdtempSync(path.join(os.tmpdir(), 'lesson-pub-'));
fs.mkdirSync(path.join(pub, 'p'));
fs.cpSync(path.join(ROOT, 'studio/public/p', id), path.join(pub, 'p', id), { recursive: true });
fs.cpSync(path.join(ROOT, 'studio/public/sfx'), path.join(pub, 'sfx'), { recursive: true });
const tl = JSON.parse(fs.readFileSync(path.join(pub, 'p', id, 'timeline.json'), 'utf8'));
const end = tl.durationInFrames / tl.fps;
const every = Number(opt('every', Math.max(2, end / 24)));
const times = opt('at') ? opt('at').split(',').map(Number) : Array.from({ length: Math.floor(end / every) }, (_, i) => (i + 0.9) * every).filter((t) => t < end);

const out = path.join(ROOT, 'projects', id, 'out/stills');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
let serveUrl, browser;
try {
  serveUrl = await bundle({ entryPoint: path.join(ROOT, 'studio/src/index.ts'), publicDir: pub, rootDir: path.join(ROOT, 'studio') });
  browser = await openBrowser('chrome', { chromiumOptions: { gl: 'angle' } });
  const composition = await selectComposition({ serveUrl, id, puppeteerInstance: browser });
  const queue = times.map((t, i) => ({ t, i }));
  await Promise.all([0, 1].map(async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      await renderStill({ serveUrl, composition, puppeteerInstance: browser, frame: Math.min(tl.durationInFrames - 1, Math.round(job.t * tl.fps)), scale, imageFormat: 'jpeg', jpegQuality: 85, output: path.join(out, `${String(job.i).padStart(2, '0')}.jpg`) });
    }
  }));
} finally {
  await browser?.close({ silent: true });
  fs.rmSync(pub, { recursive: true, force: true });
  if (serveUrl) fs.rmSync(serveUrl, { recursive: true, force: true });
}
const ff = process.env.FFMPEG ?? '/Volumes/MacX/Apps/VoxCPM2/ffmpeg';
const cols = Math.min(8, times.length);
execFileSync(ff, ['-v', 'error', '-y', '-i', path.join(out, '%02d.jpg'), '-vf', `tile=${cols}x${Math.ceil(times.length / cols)}:padding=6`, '-frames:v', '1', '-update', '1', path.join(out, 'sheet.jpg')]);
console.log(path.join(out, 'sheet.jpg'), times.map((t) => t.toFixed(1)).join(' '));
