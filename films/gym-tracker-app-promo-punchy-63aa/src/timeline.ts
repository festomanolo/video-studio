// Single source of truth for timing: beat grid (analysis/beat_data.json), voice durations
// (public/voice/dur.json, rewritten by `vs say --split`), shot table, VO cues and the SFX table.
import dur from '../public/voice/dur.json';

export const FPS = 30;
export const W = 1080;
export const H = 1920;

// ── Beat grid (librosa grid fit, analysis/beat_data.json) ──
// g-eazy-nba-type.mp3: 86.67 BPM, T = 0.692309 s, beat n at 0.48119 + n*T.
// The film starts the music at source beat 20 (14.3273 s): film beat 0 = source beat 20.
export const SOURCE_BEAT0 = 0.48119;
export const BEAT_INT = 0.692309;
export const MUSIC_FIRST_BEAT = 20;
export const MUSIC_START_SEC = SOURCE_BEAT0 + MUSIC_FIRST_BEAT * BEAT_INT; // 14.3273
export const OUTPUT_AUDIO_OFFSET_SEC = 0.0366; // measured: AAC priming, render audio vs source BGM cross-correlation (+1.1f)
export const beatT = (n: number) => OUTPUT_AUDIO_OFFSET_SEC + n * BEAT_INT;
export const beatF = (n: number) => Math.round(beatT(n) * FPS);

// ── Voice ──
type LineId = 's01' | 's02' | 's03' | 's04' | 's05';
const D = dur as Record<LineId, number>;
export const voF = (id: LineId) => Math.ceil(D[id] * FPS);

// Each shot: card minimum (beats) and where its line starts inside the shot (frames).
// The shot gets max(card minimum, beats needed for its line) so a longer final voice stretches
// the shot by whole beats instead of overlapping the next one.
const PAD = Math.round(0.15 * FPS);
const plan: { key: string; minBeats: number; vo: LineId; voAt: number }[] = [
  { key: 'hook', minBeats: 6, vo: 's01', voAt: 50 },
  { key: 'log', minBeats: 6, vo: 's02', voAt: 6 },
  { key: 'progress', minBeats: 7, vo: 's03', voAt: 6 },
  { key: 'timers', minBeats: 5, vo: 's04', voAt: 4 },
  { key: 'outro', minBeats: 6, vo: 's05', voAt: 42 },
];

export type Shot = { key: string; b0: number; b1: number; from: number; dur: number; vo: LineId; voAt: number };
export const SHOTS: Record<string, Shot> = {};
{
  let b = 0;
  for (const p of plan) {
    const need = Math.ceil((p.voAt + voF(p.vo) + PAD) / (BEAT_INT * FPS));
    const beats = Math.max(p.minBeats, need);
    const from = beatF(b);
    SHOTS[p.key] = { key: p.key, b0: b, b1: b + beats, from, dur: beatF(b + beats) - from, vo: p.vo, voAt: p.voAt };
    b += beats;
  }
}
export const ORDER = plan.map((p) => SHOTS[p.key]);
export const TOTAL = beatF(ORDER[ORDER.length - 1].b1);
/** frames from the start of `shot` to film beat n */
export const localBeat = (shot: Shot, n: number) => beatF(shot.b0 + n) - shot.from;

// ── In-shot anchors (all derived from beats) ──
export const HOOK_LAND = localBeat(SHOTS.hook, 3); // card freezes on the strongest early kick (src beat 23)
export const LOG_HIT = localBeat(SHOTS.log, 3); // crash-zoom arrival (whole-frame hit #1)
export const PROG_FLING = localBeat(SHOTS.progress, 1); // slider fling starts on the beat
export const TIMER_LOCK = localBeat(SHOTS.timers, 2); // reticle bite (src beat 41, strong kick)
export const OUTRO_CTA = localBeat(SHOTS.outro, 3); // CTA lock-up lands (src beat 47, strong kick; hit #2)

// ── SFX table: from = film frame of the sound's energy peak; offset by the file's peak ──
// Peaks from public/audio/sfx/audio-manifest.json (energy_peak_seconds).
const PEAK: Record<string, number> = {
  'fs-715067': 0.295, 'fs-683096': 0.955, 'fs-877978': 0.295, 'fs-812742': 0.095, 'fs-108333': 0.125,
  'fs-384187': 0.075, 'fs-60007': 0.055, 'fs-668383': 0.145, 'fs-807976': 0.645, 'fs-754771': 1.075, 'fs-412595': 0.115,
};
export type Sfx = { at: number; src: string; volume: number; note: string };
const sfx = (at: number, src: string, volume: number, note: string): Sfx => ({ at: at - Math.round(PEAK[src] * FPS), src, volume, note });

const h = SHOTS.hook.from, l = SHOTS.log.from, p = SHOTS.progress.from, t = SHOTS.timers.from, o = SHOTS.outro.from;
export const SFX: Sfx[] = [
  sfx(h + 8, 'fs-715067', 0.35, 'hook: star flash'),
  sfx(h + HOOK_LAND - 4, 'fs-683096', 0.5, 'hook: card spins in (peak just before the freeze)'),
  sfx(l + LOG_HIT - 30, 'fs-384187', 0.35, 'log: corner brackets bite on the list'),
  sfx(l + LOG_HIT - 1, 'fs-877978', 0.55, 'log: crash push'),
  sfx(l + LOG_HIT, 'fs-812742', 0.6, 'log: arrival impact'),
  sfx(p + PROG_FLING + 6, 'fs-60007', 0.5, 'progress: slider fling'),
  sfx(p + PROG_FLING + 14, 'fs-384187', 0.25, 'progress: bounce tick'),
  sfx(t + TIMER_LOCK - 24, 'fs-412595', 0.4, 'timers: reticle flies in'),
  sfx(t + TIMER_LOCK, 'fs-108333', 0.5, 'timers: reticle bite'),
  sfx(o + 12, 'fs-668383', 0.55, 'outro: tap on Start training'),
  sfx(o + 26, 'fs-807976', 0.35, 'outro: UI evaporates'),
  sfx(o + OUTRO_CTA, 'fs-754771', 0.5, 'outro: riser into CTA hit'),
];

// ── Narration cues (for audio + .srt) ──
export const TEXT: Record<LineId, string> = {
  s01: 'Stop guessing what you lifted last week.',
  s02: 'Every set, every rep, logged as you train.',
  s03: 'Then watch it add up. Sixteen tonnes this month, about three elephants.',
  s04: 'Every run is timed to the second, so you know when you beat it.',
  s05: 'Download it now, and start your next session.',
};
export const VO = ORDER.map((s) => ({ id: s.vo, from: s.from + s.voAt, dur: voF(s.vo), text: TEXT[s.vo] }));
