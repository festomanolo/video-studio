// One theme object for the film. Palette and type come from the app itself (see NOTES.md, design spec):
// near-black navy surfaces, one electric-blue accent, white ink, rounded geometric sans.
import React from 'react';
import { Img, staticFile, useCurrentFrame } from 'remotion';
import { LOOKS, alpha } from './_fixtures/Look';
import { EASE } from './_fixtures/Polish';
import { W, H } from './timeline';

export const LOOK = {
  ...LOOKS.midnight,
  bg: ['#0b1224', '#070b18', '#03050b'] as [string, string, string],
  light: '#2f5cff', // app's primary button blue
  accent: '#4f7dff',
  accent2: '#5aa0ff', // fill light stays in the blue family (app has no second hue)
};
export const T = {
  look: LOOK,
  ink: '#f3f6ff',
  ink2: '#a3b0d2',
  accent: LOOK.accent,
  font: '"Manrope", -apple-system, "Helvetica Neue", Arial, sans-serif',
  ease: EASE,
  spring: { land: { damping: 14, stiffness: 120 }, pop: { damping: 12, stiffness: 220 } },
};

export const FontFace: React.FC = () => (
  <style>{`@font-face{font-family:"Manrope";src:url(${staticFile('fonts/manrope-latin-wght-normal.woff2')}) format("woff2");font-weight:200 800;font-display:block;}`}</style>
);

// The phone mockups (finished Galaxy S24 Ultra renders from the Ads folder, cropped to the device).
export const PW = 1579;
export const PH = 3229;
export const PR = 104; // device corner radius in image px
export type ScreenName = 'log' | 'progress-week' | 'progress-month' | 'running' | 'workouts' | 'power';
export const screen = (n: ScreenName) => staticFile(`screens/${n}.png`);

/** The device image at image-px coordinates (place it inside a scaled parent). */
export const PhoneImg: React.FC<{ name: ScreenName; style?: React.CSSProperties }> = ({ name, style }) => (
  <Img src={screen(name)} style={{ position: 'absolute', left: 0, top: 0, width: PW, height: PH, ...style }} />
);

/** Headline: sentence case, one line, rises from a mask (TextReveal 'rise' equivalent per word). */
export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// Dust for a vertical frame (the fixture's Dust assumes 1920×1080).
export const VDust: React.FC<{ count?: number; seed?: number; drift?: number; opacity?: number }> = ({ count = 26, seed = 3, drift = 0.25, opacity = 0.5 }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity }}>
      {Array.from({ length: count }, (_, i) => {
        const z = hash(seed * 31 + i * 7.1);
        const size = 2 + z * z * 14;
        const x = ((hash(seed * 13 + i * 3.7) * (W + 200) + frame * drift * (0.4 + z)) % (W + 200)) - 100;
        const y = (((hash(seed * 17 + i * 5.3) * (H + 100) - frame * drift * 0.6 * (0.5 + z)) % (H + 100)) + H + 100) % (H + 100) - 50;
        const tw = 0.5 + 0.5 * Math.sin(frame / (14 + z * 20) + i);
        return (
          <div key={i} style={{
            position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: '50%',
            background: `radial-gradient(circle, ${alpha(LOOK.light, 0.9)} 0%, ${alpha(LOOK.light, 0)} 70%)`,
            opacity: (0.25 + 0.75 * tw) * (0.3 + z * 0.7),
          }} />
        );
      })}
    </div>
  );
};
