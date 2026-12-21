import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { useScene, useStudio } from '../context';
import { E, mix, prog, rand } from '../lib/anim';
import type { Timeline } from '../types';
import { Sfx, type SfxName } from './Sfx';
import { isLibraryTransition, LibraryTransition } from './Library';

/**
 * Scene transitions. Each scene gets one kind, picked deterministically from the project id and scene
 * index (never the same kind twice in a row), or forced with `"transition": "<kind>"` in its visual.
 * A transition is two cheap parts: an entrance transform on the scene (SceneFrame) and an optional
 * overlay at the cut (TransitionOverlay). Only transforms/opacity/gradients: no blur, no copies of the scene.
 *
 * 'lib' = a page from OpenFilm's transition library (public/fx/transitions, see Library.tsx): it covers
 * the cut at its middle, so the scene itself just cuts underneath. Force one by name:
 * `"transition": "ink-drop"`. About a third of the automatic picks come from the curated pools below.
 */
export type TransitionKind = 'push' | 'slide' | 'zoom' | 'wipe' | 'whip' | 'flash' | 'cut' | 'lib';

const CALM: TransitionKind[] = ['push', 'slide', 'zoom', 'wipe'];
const PUNCHY: TransitionKind[] = ['whip', 'zoom', 'flash', 'wipe', 'push'];
/** Library transitions that suit each mode (tech explainers: clean, graphic; trend: loud). */
const CALM_LIB = ['pixels', 'scan-tear', 'dots', 'light-sweep', 'slats', 'hex-tiles', 'circle-zoom', 'ink-drop'];
const PUNCHY_LIB = ['glitch', 'rgb-split', 'speed-lines', 'flare-whip', 'shock', 'comic-bam', 'swipe-blur', 'light-leak', 'datamosh', 'exposure', 'circles-burst', 'vhs'];
const LIB_SHARE = 0.35;

const libSound = (name: string): SfxName[] => {
  if (/glitch|rgb|static|datamosh|scan|vhs|crt/.test(name)) return ['glitch'];
  if (/bam|shock|burst|shards/.test(name)) return ['impact', 'whip'];
  if (/flare|exposure|leak|sweep|prism|sparkle|sun|projector|cue/.test(name)) return ['whoosh', 'swoosh-deep'];
  if (/page/.test(name)) return ['page-turn'];
  if (/shutter|blinds|doors|slats|iris/.test(name)) return ['shutter', 'swoosh-soft'];
  if (/pixel|dots|hex|checker|tiles/.test(name)) return ['switch', 'swoosh-air'];
  return ['swoosh-air', 'whoosh'];
};

const SOUNDS: Record<TransitionKind, SfxName[]> = {
  push: ['swoosh-soft', 'swoosh-air'],
  slide: ['swoosh-air', 'swoosh-soft'],
  zoom: ['swoosh-deep', 'whoosh'],
  wipe: ['whoosh', 'swoosh-soft'],
  whip: ['whip', 'swoosh-air'],
  flash: ['glitch', 'shutter'],
  cut: [],
  lib: [],
};

export type Plan = { kind: TransitionKind; lib?: string; sound: SfxName | null }[];

/** One entry per scene: its entrance kind and the sound at its cut (null = none). */
export const planTransitions = (tl: Timeline): Plan => {
  const pool = tl.mode === 'trend' ? PUNCHY : CALM;
  const out: Plan = [];
  let lastSound: SfxName | null = null;
  const libPool = tl.mode === 'trend' ? PUNCHY_LIB : CALM_LIB;
  const usedLib = new Set<string>();
  tl.scenes.forEach((s, i) => {
    const raw = (s.visual as { transition?: string }).transition;
    const forcedLib = raw && raw !== 'lib' && isLibraryTransition(raw) ? raw : undefined;
    const forced = forcedLib ? 'lib' : (raw as TransitionKind | undefined);
    let kind: TransitionKind = forced ?? pool[Math.floor(rand(`${tl.id}:t:${i}`) * pool.length)];
    if (!forced && i > 0 && kind === out[i - 1].kind) kind = pool[(pool.indexOf(kind) + 1) % pool.length];
    let lib = forcedLib;
    // Library pick: never two in a row, never the same page twice in one video.
    if (!forced && i > 0 && out[i - 1].kind !== 'lib' && rand(`${tl.id}:lib:${i}`) < LIB_SHARE) {
      const free = libPool.filter((n) => !usedLib.has(n));
      if (free.length) {
        kind = 'lib';
        lib = free[Math.floor(rand(`${tl.id}:libn:${i}`) * free.length)];
      }
    }
    if (kind === 'lib' && !lib) kind = 'cut';
    if (i === 0 && !forced) kind = tl.mode === 'trend' ? 'zoom' : 'push';
    // cartoon scenes cut like film
    if (!forced && s.visual.type === 'toon') kind = 'cut';
    if (kind !== 'lib') lib = undefined;
    if (lib) usedLib.add(lib);
    const opts = lib ? libSound(lib) : SOUNDS[kind];
    let sound: SfxName | null = opts.length ? opts[Math.floor(rand(`${tl.id}:s:${i}`) * opts.length)] : null;
    if (sound && sound === lastSound) sound = opts.find((o) => o !== lastSound) ?? null;
    out.push({ kind, lib, sound });
    lastSound = sound;
  });
  return out;
};

/**
 * Wraps a scene: entrance move for its transition kind plus a slow camera push-in/drift for the
 * whole scene so nothing is ever perfectly static. `calm` halves the amplitudes (explainers).
 */
export const SceneFrame: React.FC<{ kind: TransitionKind; calm: boolean; children: React.ReactNode }> = ({ kind, calm, children }) => {
  const { frame, fps, dur, scene } = useScene();
  const { layout } = useStudio();
  const k = calm ? 0.5 : 1;
  const toon = scene.visual.type === 'toon'; // full frame with its own 3D camera: no drift that would show its edges
  const p = prog(frame, 0, kind === 'whip' ? 8 : 13, E.out);
  let tx = 0;
  let ty = 0;
  let sc = 1;
  let rot = 0;
  if (kind === 'push') ty = (1 - p) * layout.h * 0.06 * k * 2;
  if (kind === 'slide') tx = (1 - p) * layout.w * 0.12 * k * 2;
  if (kind === 'zoom') sc = mix(1 + 0.22 * k, 1, p);
  if (kind === 'whip') {
    tx = (1 - p) * layout.w * 0.45;
    rot = (1 - p) * 2.5;
  }
  if (kind === 'flash') sc = mix(1.06, 1, p);
  // Camera: slow push-in over the scene + a gentle sideways drift (seeded per scene).
  const t = frame / Math.max(1, dur);
  const dir = rand(`drift:${scene.index}`) > 0.5 ? 1 : -1;
  const cam = 1 + 0.035 * k * 2 * t;
  const dx = dir * layout.u * 0.9 * k * 2 * (t - 0.5);
  const dy = Math.sin((frame / fps) * 0.6 + scene.index) * layout.u * 0.25;
  if (toon && kind === 'cut') return <AbsoluteFill>{children}</AbsoluteFill>;
  return (
    <AbsoluteFill style={{ transform: `translate(${tx + dx}px, ${ty + dy}px) scale(${sc * cam}) rotate(${rot}deg)`, transformOrigin: '50% 45%', willChange: 'transform' }}>
      {children}
    </AbsoluteFill>
  );
};

/** Overlay around a cut. Lives in a Sequence that starts PRE frames before the cut, so frame PRE = the cut. */
const PRE = 7;
const Overlay: React.FC<{ kind: TransitionKind; color: string; calm: boolean }> = ({ kind, color, calm }) => {
  const frame = useCurrentFrame();
  const { layout } = useStudio();
  if (kind === 'wipe') {
    const x = prog(frame, 0, PRE * 2, E.inOut);
    const a = calm ? ['55', '88'] : ['99', 'EE'];
    return (
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <div
          style={{
            position: 'absolute',
            top: -layout.h * 0.2,
            height: layout.h * 1.4,
            width: layout.w * 0.9,
            left: mix(-layout.w * 1.1, layout.w * 1.2, x),
            transform: 'skewX(-14deg)',
            background: `linear-gradient(90deg, transparent, ${color}${a[0]} 25%, ${color}${a[1]} 50%, ${color}${a[0]} 75%, transparent)`,
          }}
        />
      </AbsoluteFill>
    );
  }
  if (kind === 'flash') {
    const a = frame < PRE ? prog(frame, PRE - 3, PRE, E.in) : 1 - prog(frame, PRE, PRE + 7, E.out);
    return <AbsoluteFill style={{ background: '#fff', opacity: a * 0.85, pointerEvents: 'none' }} />;
  }
  if (kind === 'whip') {
    const a = frame < PRE ? prog(frame, PRE - 4, PRE) : 1 - prog(frame, PRE, PRE + 6);
    return (
      <AbsoluteFill style={{ opacity: a, pointerEvents: 'none' }}>
        {Array.from({ length: 14 }, (_, i) => {
          const y = rand(`wl${i}`) * layout.h;
          const len = layout.w * (0.3 + rand(`wlen${i}`) * 0.6);
          const x = mix(layout.w, -len, prog(frame, rand(`wd${i}`) * 4, PRE + 6, E.linear));
          return (
            <div
              key={i}
              style={{ position: 'absolute', top: y, left: x, width: len, height: 2 + rand(`wh${i}`) * layout.u * 0.6, borderRadius: 99, background: `linear-gradient(90deg, transparent, ${i % 3 ? '#ffffff' : color})`, opacity: 0.55 }}
            />
          );
        })}
      </AbsoluteFill>
    );
  }
  return null;
};

/** All transition overlays + cut sounds for the video. Render once, above the scenes. */
export const Transitions: React.FC<{ tl: Timeline; plan: Plan; accent: string }> = ({ tl, plan, accent }) => {
  const { fps } = useVideoConfig();
  const calm = tl.mode !== 'trend';
  return (
    <>
      {tl.scenes.map((s, i) => {
        const cut = Math.round(s.start * fps);
        const { kind, lib, sound } = plan[i];
        const muted = (s.visual as { sfx?: boolean }).sfx === false;
        // The hook scene brings its own impact; a scene after a hook gets riser → impact instead of a swoosh.
        const afterHook = i > 0 && tl.scenes[i - 1].visual.type === 'hook';
        const isHook = s.visual.type === 'hook';
        return (
          <React.Fragment key={i}>
            {i > 0 && ['wipe', 'flash', 'whip'].includes(kind) && (
              <Sequence from={Math.max(0, cut - PRE)} durationInFrames={22} layout="none" name={`transition ${kind}`}>
                <Overlay kind={kind} color={accent} calm={calm} />
              </Sequence>
            )}
            {i > 0 && kind === 'lib' && lib && <LibraryTransition name={lib} cut={cut} color={accent} />}
            {!muted && !isHook && (afterHook ? (
              <>
                {Math.round(s.start * fps) - Math.round(tl.scenes[i - 1].start * fps) > fps * 1.6 && <Sfx at={cut - Math.round(1.2 * fps)} name="riser" volume={0.3} />}
                <Sfx at={cut} name="impact" volume={0.45} />
              </>
            ) : (
              sound && <Sfx at={Math.max(0, cut - 3)} name={sound} volume={calm ? 0.2 : 0.32} />
            ))}
          </React.Fragment>
        );
      })}
    </>
  );
};
