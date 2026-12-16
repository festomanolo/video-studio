import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { noise2D } from '@remotion/noise';
import { useSceneMaybe, useStudio } from '../context';

/**
 * Scene backdrop, chosen by the theme's style (themes.json): aurora (drifting colour fields + grid),
 * dots, paper, blocks, grid, spotlight. Cheap to render (gradients only), never fully static.
 */
export const Ambient: React.FC<{ intensity?: number }> = ({ intensity = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, layout } = useStudio();
  const t = frame / fps;
  const u = layout.u;
  const glow = theme.style.glow;
  const blob = (seed: string, color: string, r: number) => {
    const x = 50 + noise2D(seed, t * 0.05, 0) * 45;
    const y = 50 + noise2D(seed, 0, t * 0.05) * 45;
    return `radial-gradient(${r}% ${r}% at ${x}% ${y}%, ${color} 0%, transparent 70%)`;
  };
  const kind = theme.style.background;

  if (kind === 'dots') {
    return (
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${theme.bg} 0%, ${theme.bg2} 100%)` }}>
        <AbsoluteFill
          style={{
            opacity: theme.dark ? 0.35 : 0.6,
            backgroundImage: `radial-gradient(${theme.dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.16)'} ${u * 0.18}px, transparent ${u * 0.2}px)`,
            backgroundSize: `${u * 3.2}px ${u * 3.2}px`,
            backgroundPosition: `0 ${(t * 4) % (u * 3.2)}px`,
            maskImage: 'linear-gradient(180deg, black 0%, transparent 85%)',
          }}
        />
      </AbsoluteFill>
    );
  }

  if (kind === 'paper') {
    return (
      <AbsoluteFill style={{ background: theme.bg }}>
        <AbsoluteFill style={{ opacity: 0.5 * intensity, background: blob('p', `${theme.accent}22`, 70) }} />
        {/* ruled lines + margin rule, like a notebook / magazine page */}
        <AbsoluteFill
          style={{
            opacity: 0.55,
            backgroundImage: `linear-gradient(${theme.line} 1px, transparent 1px)`,
            backgroundSize: `100% ${u * 4.4}px`,
          }}
        />
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: layout.w * 0.06, width: 2, background: `${theme.accent}55` }} />
      </AbsoluteFill>
    );
  }

  if (kind === 'blocks') {
    const sway = noise2D('blk', t * 0.08, 0) * 4;
    return (
      <AbsoluteFill style={{ background: theme.bg, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: '-20%', top: `${-18 + sway}%`, width: '140%', height: '42%', background: theme.accent, opacity: 0.16 + glow * 0.1, transform: 'rotate(-8deg)' }} />
        <div style={{ position: 'absolute', left: '-20%', bottom: `${-20 - sway}%`, width: '140%', height: '36%', background: theme.accent2, opacity: 0.12 + glow * 0.08, transform: 'rotate(-8deg)' }} />
        <AbsoluteFill style={{ background: `repeating-linear-gradient(-8deg, transparent 0 ${u * 6}px, ${theme.line} ${u * 6}px ${u * 6.25}px)`, opacity: 0.6 }} />
      </AbsoluteFill>
    );
  }

  if (kind === 'spotlight') {
    const x = 50 + noise2D('spot', t * 0.04, 0) * 12;
    return (
      <AbsoluteFill style={{ background: theme.bg }}>
        <AbsoluteFill style={{ background: `radial-gradient(60% 50% at ${x}% 38%, ${theme.bg2} 0%, ${theme.bg} 75%)` }} />
        <AbsoluteFill style={{ opacity: 0.35 * glow * intensity, background: `radial-gradient(40% 30% at ${x}% 30%, ${theme.accent}55 0%, transparent 70%)` }} />
        {/* faint light shafts */}
        <AbsoluteFill
          style={{
            opacity: 0.08 * intensity,
            background: `conic-gradient(from 180deg at ${x}% -10%, transparent 0deg, ${theme.ink} 6deg, transparent 12deg, transparent 20deg, ${theme.ink} 24deg, transparent 30deg)`,
          }}
        />
      </AbsoluteFill>
    );
  }

  const grid = kind === 'grid';
  return (
    <AbsoluteFill style={{ background: theme.bg }}>
      <AbsoluteFill
        style={{
          opacity: 0.55 * intensity * (grid ? 0.5 : 1) * Math.max(0.3, glow),
          background: [blob('a', `${theme.accent}55`, 55), blob('b', `${theme.accent2}40`, 50), blob('c', `${theme.bg2}`, 80)].join(','),
        }}
      />
      <AbsoluteFill
        style={{
          opacity: grid ? 0.9 : 0.5,
          backgroundImage: grid
            ? `linear-gradient(${theme.line} 1px, transparent 1px), linear-gradient(90deg, ${theme.line} 1px, transparent 1px), linear-gradient(${theme.line} 1px, transparent 1px), linear-gradient(90deg, ${theme.line} 1px, transparent 1px)`
            : `linear-gradient(${theme.line} 1px, transparent 1px), linear-gradient(90deg, ${theme.line} 1px, transparent 1px)`,
          backgroundSize: grid ? `${u * 12}px ${u * 12}px, ${u * 12}px ${u * 12}px, ${u * 3}px ${u * 3}px, ${u * 3}px ${u * 3}px` : `${u * 8}px ${u * 8}px`,
          backgroundPosition: `0 ${(t * 6) % (u * 12)}px`,
          maskImage: 'radial-gradient(ellipse at 50% 40%, black 20%, transparent 75%)',
        }}
      />
    </AbsoluteFill>
  );
};

/** Full-bleed photo with a slow Ken Burns push and a dark scrim so captions stay readable. */
export const PhotoBg: React.FC<{ src: string; seed?: number; scrim?: number }> = ({ src, seed = 0, scrim = 0.55 }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const p = frame / Math.max(1, durationInFrames);
  const dir = seed % 2 === 0 ? 1 : -1;
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: '#000' }}>
      <Img
        src={staticFile(src)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${1.08 + p * 0.12}) translateX(${dir * (p - 0.5) * 3}%)`,
        }}
      />
      <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(0,0,0,${scrim * 0.6}) 0%, rgba(0,0,0,${scrim}) 60%, rgba(0,0,0,${scrim * 1.2}) 100%)` }} />
    </AbsoluteFill>
  );
};

/**
 * A real photograph behind one scene, always moving: push in, pull out or drift, a different move
 * from the scene before. The theme colour is washed over it so text stays readable in any palette.
 */
export const ScenePhoto: React.FC<{ src: string; move: number }> = ({ src, move }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme } = useStudio();
  const scene = useSceneMaybe();
  const dur = scene ? (scene.end - scene.start) * fps : fps * 5;
  const p = Math.min(1, frame / Math.max(1, dur));
  const [s0, s1, x0, x1, y0, y1] = [
    [1.08, 1.3, 0, 0, 1, -2],
    [1.32, 1.1, 0, 0, -2, 1],
    [1.22, 1.24, 6, -6, 0, 0],
    [1.22, 1.24, -6, 6, 0, 0],
    [1.1, 1.34, -3, 3, 3, -3],
  ][move % 5];
  const at = (a: number, b: number) => a + (b - a) * p;
  // A quick punch on the cut.
  const punch = Math.max(0, 1 - frame / 10) ** 2 * 0.12;
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Img
        src={staticFile(src)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${at(s0, s1) + punch}) translate(${at(x0, x1)}%, ${at(y0, y1)}%)` }}
      />
      <AbsoluteFill style={{ background: theme.bg, opacity: theme.dark ? 0.38 : 0.52 }} />
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${theme.bg}99 0%, transparent 30%, transparent 48%, ${theme.bg}cc 68%, ${theme.bg}f2 100%)` }} />
    </AbsoluteFill>
  );
};
