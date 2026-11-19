import React from 'react';
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { useStudio } from '../context';
import { E, mix, prog, rand } from '../lib/anim';

/**
 * Whole-frame finishing layers. All cheap: a static tiled PNG for grain (no SVG turbulence), gradients for the vignette and light leaks, transforms for particles.
 */

/**
 * Film texture + vignette on top of everything. The grain is deliberately static: per-frame noise
 * roughly doubles JPEG capture + x264 cost and bloats bitrate (platform re-encodes smear it anyway).
 */
export const Grain: React.FC<{ strength?: number }> = ({ strength = 0.035 }) => (
  <>
    <AbsoluteFill style={{ backgroundImage: `url(${staticFile('fx/grain.png')})`, opacity: strength, pointerEvents: 'none' }} />
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse 75% 70% at 50% 45%, transparent 55%, rgba(0,0,0,0.42) 100%)', pointerEvents: 'none' }} />
  </>
);

/** Slow geometric accents drifting behind the content: rings, a dot grid patch and plus signs. */
export const BgAccent: React.FC<{ a: string; b: string; strength?: number }> = ({ a, b, strength = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { layout } = useStudio();
  // Slow drift: step every 2 frames so consecutive frames can reuse the painted layer.
  const t = (Math.floor(frame / 2) * 2) / fps;
  const { w, h, u } = layout;
  const rings = [
    { x: w * 0.88, y: h * 0.18, r: u * 34, c: a },
    { x: w * 0.08, y: h * 0.62, r: u * 24, c: b },
  ];
  return (
    <AbsoluteFill style={{ opacity: 0.55 * strength, pointerEvents: 'none', willChange: 'transform' }}>
      <svg width={w} height={h} style={{ position: 'absolute' }}>
        {rings.map((g, i) => (
          <g key={i} transform={`translate(${g.x + Math.sin(t * 0.25 + i) * u * 2} ${g.y + Math.cos(t * 0.2 + i) * u * 2}) rotate(${t * (i ? -6 : 8)})`}>
            <circle r={g.r} fill="none" stroke={g.c} strokeOpacity={0.22} strokeWidth={2} strokeDasharray={`${u * 1.2} ${u * 1.6}`} />
            <circle r={g.r * 0.72} fill="none" stroke={g.c} strokeOpacity={0.12} strokeWidth={1.5} />
          </g>
        ))}
        {Array.from({ length: 7 }, (_, i) => {
          const px = rand(`px${i}`) * w;
          const py = rand(`py${i}`) * h;
          const s = u * (0.8 + rand(`ps${i}`) * 0.8);
          const drift = Math.sin(t * 0.4 + i * 1.7) * u * 1.5;
          return (
            <g key={`p${i}`} transform={`translate(${px} ${py + drift}) rotate(${t * 20 + i * 30})`} opacity={0.25}>
              <path d={`M ${-s} 0 H ${s} M 0 ${-s} V ${s}`} stroke={i % 2 ? a : b} strokeWidth={2.2} strokeLinecap="round" />
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

/** Warm light leaks that bloom in and drift (titles, hooks, outros). */
export const LightLeak: React.FC<{ color: string; from?: number; strength?: number }> = ({ color, from = 0, strength = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { layout } = useStudio();
  const p = prog(frame, from, from + fps * 0.9, E.out);
  const t = (frame - from) / fps;
  const x1 = mix(-10, 15, Math.min(1, t / 4));
  const x2 = mix(105, 80, Math.min(1, t / 4));
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: p * 0.75 * strength }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 45% 30% at ${x1}% 12%, rgba(255,170,90,0.35), transparent 70%)` }} />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 40% 35% at ${x2}% ${mix(70, 60, Math.min(1, t / 4))}%, ${color}44, transparent 70%)` }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: layout.h * 0.08, height: layout.u * 0.4, background: `linear-gradient(90deg, transparent, rgba(255,220,180,0.25), transparent)`, transform: `translateX(${mix(-60, 60, Math.min(1, t / 3))}%)` }} />
    </AbsoluteFill>
  );
};

/** Diagonal glow band sweeping across a block (put inside a position:relative, overflow:hidden box). */
export const Shine: React.FC<{ at: number; dur?: number; opacity?: number }> = ({ at, dur = 22, opacity = 0.32 }) => {
  const frame = useCurrentFrame();
  const x = prog(frame, at, at + dur, E.inOut);
  if (frame < at || frame > at + dur) return null;
  return (
    <div
      style={{
        position: 'absolute',
        top: '-30%',
        bottom: '-30%',
        width: '35%',
        left: `${mix(-45, 115, x)}%`,
        transform: 'skewX(-18deg)',
        background: `linear-gradient(90deg, transparent, rgba(255,255,255,${opacity}), transparent)`,
        mixBlendMode: 'overlay',
        pointerEvents: 'none',
      }}
    />
  );
};

/** Confetti burst from a point. `at` is the burst frame in the surrounding Sequence. */
export const Confetti: React.FC<{ at: number; colors: string[]; count?: number; x?: number; y?: number; spread?: number }> = ({ at, colors, count = 70, x, y, spread = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { layout } = useStudio();
  const f = frame - at;
  if (f < 0 || f > fps * 2.6) return null;
  const t = f / fps;
  const ox = x ?? layout.w / 2;
  const oy = y ?? layout.h * 0.45;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {Array.from({ length: count }, (_, i) => {
        const ang = -Math.PI / 2 + (rand(`ca${i}`) - 0.5) * Math.PI * 1.5 * spread;
        const v = layout.h * (0.55 + rand(`cv${i}`) * 0.75);
        const drag = Math.exp(-t * 1.6);
        const dx = Math.cos(ang) * v * (1 - drag) / 1.6 + Math.sin(t * 6 + i) * layout.u * 1.2;
        const dy = Math.sin(ang) * v * (1 - drag) / 1.6 + layout.h * 0.45 * t * t;
        const s = layout.u * (0.9 + rand(`cs${i}`) * 1.1);
        const fade = 1 - prog(f, fps * 1.8, fps * 2.6);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: ox + dx,
              top: oy + dy,
              width: s,
              height: s * (i % 3 === 0 ? 1 : 0.45),
              borderRadius: i % 3 === 0 ? 99 : 2,
              background: colors[i % colors.length],
              opacity: fade,
              transform: `rotate(${t * 540 * (rand(`cr${i}`) - 0.5) + i * 37}deg) scaleX(${Math.cos(t * 9 + i)})`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

/** Emoji/icon burst radiating from the centre (hooks). */
export const EmojiBurst: React.FC<{ at: number; emojis: string[]; count?: number; y?: number }> = ({ at, emojis, count = 12, y }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { layout } = useStudio();
  const f = frame - at;
  if (f < 0 || f > fps * 1.8) return null;
  const p = prog(f, 0, fps * 1.1, E.out);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {Array.from({ length: count }, (_, i) => {
        const ang = (i / count) * Math.PI * 2 + rand(`ea${i}`) * 0.5;
        const dist = layout.w * (0.3 + rand(`ed${i}`) * 0.25) * p;
        const s = layout.u * (6 + rand(`es${i}`) * 5);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: layout.w / 2 + Math.cos(ang) * dist - s / 2,
              top: (y ?? layout.h * 0.42) + Math.sin(ang) * dist * 1.2 - s / 2,
              fontSize: s,
              lineHeight: 1,
              opacity: 1 - prog(f, fps * 1.0, fps * 1.8),
              transform: `scale(${mix(0.2, 1, Math.min(1, p * 1.6))}) rotate(${(rand(`er${i}`) - 0.5) * 60 * p}deg)`,
            }}
          >
            {emojis[i % emojis.length]}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/** Decaying screen shake after `at`: returns a CSS translate+rotate string (empty when settled). */
export const shake = (frame: number, at: number, mag: number, dur = 12) => {
  const f = frame - at;
  if (f < 0 || f > dur) return '';
  const k = Math.exp(-f / (dur / 3.5)) * mag;
  return `translate(${Math.sin(f * 2.9) * k}px, ${Math.cos(f * 3.7) * k}px) rotate(${Math.sin(f * 2.1) * k * 0.02}deg)`;
};

/** Cinematic finish: edge vignette and letterbox bars (style "cinematic", "editorial"...). */
export const Finish: React.FC<{ vignette: number; letterbox: number; dark?: boolean }> = ({ vignette, letterbox, dark = true }) => (
  <>
    {vignette > 0 && (
      <AbsoluteFill style={{ pointerEvents: 'none', background: dark ? `radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(0,0,0,${vignette}) 100%)` : `radial-gradient(ellipse at 50% 45%, transparent 55%, rgba(60,45,30,${vignette * 0.35}) 100%)` }} />
    )}
    {letterbox > 0 && (
      <>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: `${letterbox * 100}%`, background: '#000' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${letterbox * 100}%`, background: '#000' }} />
      </>
    )}
  </>
);
