import React from 'react';
import { AbsoluteFill, continueRender, delayRender, IFrame, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import manifest from './library.json';

/**
 * OpenFilm's library (CC0), imported by scripts/import-openfilm.mjs into public/fx: full-frame transition
 * pages that cover a cut at their middle, and effect pages (snow, light leaks, VHS, film frames...) drawn
 * over a scene. Each page draws any moment from t alone; we seek it on every frame, so renders stay
 * deterministic across Remotion's parallel tabs.
 */
type Entry = { about: string; duration?: number; vars?: string[] };
const LIB = manifest as unknown as { transitions: Record<string, Entry>; effects: Record<string, Entry> };

export const libraryTransitions = Object.keys(LIB.transitions);
export const libraryEffects = Object.keys(LIB.effects);
export const isLibraryTransition = (name: string) => name in LIB.transitions;
export const transitionDuration = (name: string) => LIB.transitions[name]?.duration ?? 0.8;

type FilmWindow = Window & {
  film?: { frame?: (t: number) => void; ready?: Promise<unknown> };
  filmHost?: { time?: (t: number) => void; settle?: (t: number) => void };
};

/** Values for a page's CSS variables. Numbers are written as-is (amount 0..1, speed multiplier...). */
export type FxVars = Record<string, string | number>;

/** One library page, held at `t` seconds of its own time. */
export const FxPage: React.FC<{ src: string; t: number; vars?: FxVars; opacity?: number; blend?: React.CSSProperties['mixBlendMode'] }> = ({ src, t, vars, opacity = 1, blend }) => {
  const ref = React.useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = React.useState(false);
  // IFrame holds the render until the document loads; this one also waits for the page's own `ready`.
  const [handle] = React.useState(() => delayRender(`fx ${src}`, { timeoutInMilliseconds: 30000 }));
  const varsKey = JSON.stringify(vars ?? {});

  const seek = React.useCallback(() => {
    const w = ref.current?.contentWindow as FilmWindow | null;
    if (!w?.film) return;
    const root = w.document.documentElement;
    for (const [k, v] of Object.entries(JSON.parse(varsKey) as FxVars)) root.style.setProperty(`--${k}`, String(v));
    w.filmHost?.time?.(t);
    w.film.frame?.(t);
    w.filmHost?.settle?.(t);
  }, [t, varsKey]);

  const onLoad = React.useCallback(() => {
    const w = ref.current?.contentWindow as FilmWindow | null;
    Promise.resolve(w?.film?.ready)
      .catch(() => undefined)
      .then(() => {
        setReady(true);
        continueRender(handle);
      });
  }, [handle]);

  // Seek before the frame is captured.
  React.useLayoutEffect(() => {
    if (ready) seek();
  }, [ready, seek]);

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity, mixBlendMode: blend }}>
      <IFrame ref={ref} src={staticFile(src)} onLoad={onLoad} style={{ width: '100%', height: '100%', border: 0, background: 'transparent', colorScheme: 'normal' }} />
    </AbsoluteFill>
  );
};

/** A library transition whose middle lands on frame `cut`. `color` fills its `--color`. */
export const LibraryTransition: React.FC<{ name: string; cut: number; color: string }> = ({ name, cut, color }) => {
  const { fps } = useVideoConfig();
  const d = transitionDuration(name);
  const len = Math.max(2, Math.round(d * fps));
  const from = cut - Math.round(len / 2);
  return (
    <Sequence from={from} durationInFrames={len} layout="none" name={`transition ${name}`}>
      <TransitionClock name={name} len={len} color={color} />
    </Sequence>
  );
};

const TransitionClock: React.FC<{ name: string; len: number; color: string }> = ({ name, len, color }) => {
  const frame = useCurrentFrame();
  const d = transitionDuration(name);
  const vars = LIB.transitions[name]?.vars?.includes('color') ? { color } : undefined;
  return <FxPage src={`fx/transitions/${name}.html`} t={(frame / Math.max(1, len - 1)) * d} vars={vars} />;
};

/** `"fx"` on a scene's visual or the project: a name, or { name, opacity?, blend?, ...vars }. */
export type FxSpec = string | ({ name: string; opacity?: number; blend?: React.CSSProperties['mixBlendMode'] } & FxVars);

export const fxList = (v: unknown): Exclude<FxSpec, string>[] => {
  const arr = Array.isArray(v) ? v : v ? [v] : [];
  return arr
    .map((s) => (typeof s === 'string' ? { name: s } : (s as Exclude<FxSpec, string>)))
    .filter((s) => s && typeof s.name === 'string' && s.name in LIB.effects);
};

/** Effect pages over the current Sequence, timed from its start. A var set to "accent" / "accent2" takes the theme's colour. */
export const Effects: React.FC<{ fx: unknown; accent: string; accent2?: string }> = ({ fx, accent, accent2 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const list = fxList(fx);
  if (!list.length) return null;
  return (
    <>
      {list.map(({ name, opacity, blend, ...rest }, i) => {
        const vars: FxVars = {};
        for (const [k, val] of Object.entries(rest as FxVars)) vars[k] = val === 'accent' ? accent : val === 'accent2' ? (accent2 ?? accent) : val;
        return <FxPage key={`${name}-${i}`} src={`fx/effects/${name}.html`} t={frame / fps} vars={vars} opacity={opacity} blend={blend} />;
      })}
    </>
  );
};
