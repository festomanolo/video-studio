// Host plan: which presentation the talking host uses in each scene, and how each appearance is
// varied (start point in the clip, mirror, zoom, colour grade) so viewers don't read it as one loop.
// Deterministic: seeded by project id + scene index, overridable per scene with `visual.host`.
import type { Layout } from '../context';
import { rand } from '../lib/anim';
import type { HostPresentation, Timeline } from '../types';
import meta from './video-meta.json';

export type Presentation = HostPresentation;

export type Appearance = {
  scene: number;
  p: Presentation;
  /** Frames, absolute. */
  start: number;
  end: number;
  /** Source frame the clip starts from for this appearance. */
  offset: number;
  mirror: boolean;
  zoom: number;
  grade: string;
  side: 'left' | 'right';
  seed: number;
};

/** Cheap colour grades (no blur): neutral, warm, cool-contrast, punchy, soft-matte. */
const GRADES = [
  'none',
  'sepia(0.12) saturate(1.12) brightness(1.02)',
  'contrast(1.08) saturate(0.94) hue-rotate(-5deg)',
  'contrast(1.1) saturate(1.18) brightness(1.03)',
  'contrast(0.94) saturate(1.05) brightness(1.04)',
];

const HEAVY = ['code', 'terminal', 'diagram', 'compare', 'walkthrough'];
const OPENERS = ['title', 'hook'];
const VALID: Presentation[] = ['full', 'corner', 'bubble', 'closeup', 'side', 'hidden'];

const pick = <T,>(opts: [T, number][], r: number): T => {
  const total = opts.reduce((a, [, w]) => a + w, 0);
  let x = r * total;
  for (const [o, w] of opts) {
    if ((x -= w) < 0) return o;
  }
  return opts[opts.length - 1][0];
};

/** The old stock host clips show only when a project asks for them (`avatar.style: "video"`). Videos now use their own
 *  Gemini clips instead: `hostClip` on a scene (components/HostClip.tsx). */
export const hostEnabled = (tl: Timeline) => tl.avatar?.style === 'video' && !tl.scenes.some((s) => (s.visual as { hostVideo?: string }).hostVideo);

export const planHost = (tl: Timeline, fps: number, layout: Layout): Appearance[] => {
  const landscape = !layout.vertical && layout.w !== layout.h;
  const trend = tl.mode === 'trend';
  const n = tl.scenes.length;
  const out: Appearance[] = [];
  let prevShown: Presentation | null = null;
  let hiddenRun = 0;

  tl.scenes.forEach((s, i) => {
    const R = (k: string) => rand(`${tl.id}:${i}:${k}`);
    const type = s.visual.type;
    const forced = (s.visual as { host?: string }).host as Presentation | undefined;
    const first = i === 0 || OPENERS.includes(type);
    const last = i === n - 1 || type === 'outro';
    let p: Presentation;

    if (forced && VALID.includes(forced)) p = forced;
    else if (trend) p = ['quiz', 'wyr', 'story', 'hook'].includes(type) ? pick([['bubble', 2], ['hidden', 1]], R('p')) : pick([['bubble', 5], ['corner', 3], ['hidden', 2]], R('p'));
    else if (first || last) p = pick([['closeup', 6], ['full', 4]], R('p'));
    else if (HEAVY.includes(type)) p = pick([['hidden', 45], ['bubble', 35], ['corner', 20]], R('p'));
    else p = pick([['full', 35], ['corner', 30], ['bubble', 25], ['hidden', 10]], R('p'));

    if (!forced) {
      // Title and outro always show the host; never 3 hidden scenes in a row.
      if (p === 'hidden' && (first || last || hiddenRun >= 2)) p = first || last ? 'closeup' : 'bubble';
      // Don't repeat the previous look back to back.
      if (p !== 'hidden' && p === prevShown) {
        const alt: Presentation[] = (first || last ? ['full', 'closeup'] : ['full', 'corner', 'bubble']).filter((x) => x !== p) as Presentation[];
        p = alt[Math.floor(R('alt') * alt.length)];
      }
    }
    // Landscape has no room under the content: the host stands at the side instead.
    if (landscape && (p === 'full' || p === 'closeup')) p = 'side';

    hiddenRun = p === 'hidden' ? hiddenRun + 1 : 0;
    if (p !== 'hidden') prevShown = p;
    out.push({
      scene: s.index,
      p,
      start: Math.round(s.start * fps),
      end: Math.round(s.end * fps),
      offset: Math.floor(R('offset') * meta.frames.length),
      mirror: R('mirror') < 0.4,
      zoom: 0.96 + R('zoom') * 0.1,
      grade: GRADES[Math.floor(R('grade') * GRADES.length)],
      side: landscape ? 'right' : R('side') < 0.5 ? 'left' : 'right',
      seed: Math.floor(R('seed') * 1000),
    });
  });
  return out;
};
