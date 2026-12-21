#!/usr/bin/env node
// Renders built visual lessons (`vs build <id> --offline` first). One slim bundle and one browser for all of them:
// it holds only these lessons' assets, not every project the way `vs render` does.
//   node scripts/lesson-render.mjs <id>... --stills [--every 3 | --at 1.5,8,20]   -> projects/<id>/out/stills/sheet.jpg (key moments, fast)
//   node scripts/lesson-render.mjs <id>... [--tabs 2]                             -> projects/<id>/out/<id>.mp4 (720x1280, for phones) + <id>.jpg
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(path.join(ROOT, 'studio/node_modules/@remotion/cli/package.json'));
const { bundle } = req('@remotion/bundler');
const { renderMedia, renderStill, selectComposition, openBrowser } = req('@remotion/renderer');
const ff = process.env.FFMPEG ?? '/Volumes/MacX/Apps/VoxCPM2/ffmpeg';
const args = process.argv.slice(2), cut = args.findIndex((a) => a.startsWith('--'));
const ids = cut < 0 ? args : args.slice(0, cut), rest = cut < 0 ? [] : args.slice(cut);
const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const stills = rest.includes('--stills'), tabs = Number(opt('tabs', 2));
if (!ids.length) { console.error('usage: lesson-render.mjs <id>... [--stills] [--every s] [--at s,s] [--tabs n]'); process.exit(2); }

process.chdir(path.join(ROOT, 'studio')); // Remotion finds its installed Chrome from here
const pub = fs.mkdtempSync(path.join(os.tmpdir(), 'lesson-pub-'));
let serveUrl, browser;
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { fs.rmSync(pub, { recursive: true, force: true }); if (serveUrl) fs.rmSync(serveUrl, { recursive: true, force: true }); process.exit(1); });

const stillSheet = async (id, tl, composition) => {
  const end = tl.durationInFrames / tl.fps, every = Number(opt('every', Math.max(2, end / 24)));
  const times = opt('at') ? opt('at').split(',').map(Number) : Array.from({ length: Math.ceil(end / every) }, (_, i) => (i + 0.9) * every).filter((t) => t < end);
  const out = path.join(ROOT, 'projects', id, 'out/stills'); // only ever holds this script's own stills
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const queue = times.map((t, i) => ({ t, i }));
  await Promise.all(Array.from({ length: tabs }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      await renderStill({ serveUrl, composition, puppeteerInstance: browser, frame: Math.min(tl.durationInFrames - 1, Math.round(job.t * tl.fps)), scale: 0.33, imageFormat: 'jpeg', jpegQuality: 85, output: path.join(out, `${String(job.i).padStart(2, '0')}.jpg`) });
    }
  }));
  const cols = Math.min(8, times.length);
  execFileSync(ff, ['-v', 'error', '-y', '-i', path.join(out, '%02d.jpg'), '-vf', `tile=${cols}x${Math.ceil(times.length / cols)}:padding=6`, '-frames:v', '1', '-update', '1', path.join(out, 'sheet.jpg')]);
  console.log(path.join(out, 'sheet.jpg'), times.map((t) => t.toFixed(1)).join(' '));
};

const video = async (id, tl, composition) => {
  const dir = path.join(ROOT, 'projects', id, 'out'), mp4 = path.join(dir, `${id}.mp4`), part = path.join(dir, `${id}.part.mp4`);
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', id, 'project.json'), 'utf8'));
  fs.mkdirSync(dir, { recursive: true });
  await renderStill({ serveUrl, composition, puppeteerInstance: browser, frame: Math.round((spec.lesson?.cover ?? (tl.durationInFrames / tl.fps) * 0.6) * tl.fps), scale: 0.5, imageFormat: 'jpeg', jpegQuality: 82, output: path.join(dir, `${id}.jpg`) });
  let shown = 0;
  await renderMedia({
    serveUrl, composition, puppeteerInstance: browser, scale: 2 / 3, codec: 'h264', crf: 23, x264Preset: 'medium', audioCodec: 'aac', audioBitrate: '96k', imageFormat: 'jpeg', jpegQuality: 90,
    concurrency: tabs, mediaCacheSizeInBytes: 1e8, outputLocation: part,
    onProgress: ({ progress }) => { if (progress - shown >= 0.1) { shown = progress; console.log(`${id} ${Math.round(progress * 100)}%`); } },
  });
  // Index at the front, so a phone starts playing at once over the school Wi-Fi.
  execFileSync(ff, ['-v', 'error', '-y', '-i', part, '-c', 'copy', '-movflags', '+faststart', mp4]);
  fs.rmSync(part);
  console.log(mp4, `${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`);
};

try {
  fs.mkdirSync(path.join(pub, 'p'));
  fs.cpSync(path.join(ROOT, 'studio/public/sfx'), path.join(pub, 'sfx'), { recursive: true });
  for (const id of ids) fs.cpSync(path.join(ROOT, 'studio/public/p', id), path.join(pub, 'p', id), { recursive: true });
  serveUrl = await bundle({ entryPoint: path.join(ROOT, 'studio/src/index.ts'), publicDir: pub, rootDir: path.join(ROOT, 'studio') });
  browser = await openBrowser('chrome', { chromiumOptions: { gl: 'angle' } });
  const composition = await selectComposition({ serveUrl, id, puppeteerInstance: browser });
  if (stills) {
    const queue = times.map((t, i) => ({ t, i }));
    await Promise.all([0, 1].map(async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        await renderStill({ serveUrl, composition, puppeteerInstance: browser, frame: Math.min(tl.durationInFrames - 1, Math.round(job.t * tl.fps)), scale, imageFormat: 'jpeg', jpegQuality: 85, output: path.join(out, `${String(job.i).padStart(2, '0')}.jpg`) });
      }
    }));
  } else {
    const mp4 = path.join(outDir, `${id}.mp4`), part = path.join(outDir, `${id}.part.mp4`), cover = Number(opt('cover', JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', id, 'project.json'), 'utf8')).lesson?.cover ?? end * 0.6));
    await renderStill({ serveUrl, composition, puppeteerInstance: browser, frame: Math.round(cover * tl.fps), scale: 0.5, imageFormat: 'jpeg', jpegQuality: 82, output: path.join(outDir, `${id}.jpg`) });
    let shown = 0;
    await renderMedia({
      serveUrl, composition, puppeteerInstance: browser, scale, codec: 'h264', crf: 23, x264Preset: 'medium', audioCodec: 'aac', audioBitrate: '96k', imageFormat: 'jpeg', jpegQuality: 90,
      concurrency: Number(opt('tabs', 2)), offthreadVideoCacheSizeInBytes: 1e8, mediaCacheSizeInBytes: 1e8, outputLocation: part,
      onProgress: ({ progress }) => { if (progress - shown >= 0.1) { shown = progress; console.log(`${id} ${Math.round(progress * 100)}%`); } },
    });
    // Index at the front, so a phone starts playing at once over the school Wi-Fi.
    execFileSync(ff, ['-v', 'error', '-y', '-i', part, '-c', 'copy', '-movflags', '+faststart', mp4]);
    fs.rmSync(part);
    console.log(mp4, `${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`);
  }
} finally {
  await browser?.close({ silent: true });
  fs.rmSync(pub, { recursive: true, force: true });
  if (serveUrl) fs.rmSync(serveUrl, { recursive: true, force: true });
}
if (stills) {
  const cols = Math.min(8, times.length);
  execFileSync(ff, ['-v', 'error', '-y', '-i', path.join(out, '%02d.jpg'), '-vf', `tile=${cols}x${Math.ceil(times.length / cols)}:padding=6`, '-frames:v', '1', '-update', '1', path.join(out, 'sheet.jpg')]);
  console.log(path.join(out, 'sheet.jpg'), times.map((t) => t.toFixed(1)).join(' '));
}
