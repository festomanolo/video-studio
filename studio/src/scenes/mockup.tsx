import React from 'react';
import { Img, staticFile } from 'remotion';
import { useScene, useStudio } from '../context';
import { SANS } from '../fonts';
import { E, mix, prog, spr, SPR } from '../lib/anim';
import type { Visual } from '../types';

/**
 * Product footage from uploaded screenshots. `vs build` renders each screen into a real 3D device
 * with mockup-core (sibling repo /Volumes/MacX/projects/mockup) and fills `shots`. Here the renders
 * float in, the camera pushes in with a little 3D parallax, and shots swap with a quick whip.
 */

type V = Extract<Visual, { type: 'mockup' }>;
type Shot = NonNullable<V['shots']>[number];

const WHIP = 10; // frames of a shot change

/** One render per segment: several screens cycle through the device's angles; one screen shows every angle. */
const plan = (shots: Shot[]): Shot[] => {
  const screens = Array.from(new Set(shots.map((s) => s.screen))).sort((a, b) => a - b);
  if (screens.length <= 1) return shots;
  const orients = Array.from(new Set(shots.map((s) => s.orientation)));
  return screens.map((sc, i) => {
    const want = orients[i % orients.length];
    return shots.find((s) => s.screen === sc && s.orientation === want) ?? shots.find((s) => s.screen === sc)!;
  });
};

// Renders carry ~6% transparent padding for their soft shadow; let that margin overflow the box.
const PAD = 1.12;
const fitK = (shot: Shot, boxW: number, boxH: number) => Math.min(boxW / shot.w, boxH / shot.h) * PAD;

const Device: React.FC<{ shot: Shot; boxW: number; boxH: number; style?: React.CSSProperties }> = ({ shot, boxW, boxH, style }) => {
  const k = Math.min(boxW / shot.w, boxH / shot.h);
  const w = shot.w * k;
  const h = shot.h * k;
  const mask = 'linear-gradient(to bottom, rgba(0,0,0,0.32), transparent 38%)';
  return (
    <div style={{ position: 'absolute', left: '50%', top: '50%', width: w, height: h, marginLeft: -w / 2, marginTop: -h / 2, ...style }}>
      {/* reflection on the "floor" */}
      <Img
        src={staticFile(shot.src)}
        style={{ position: 'absolute', left: 0, top: h * 0.965, width: w, height: h, transform: 'scaleY(-1)', opacity: 0.55, WebkitMaskImage: mask, maskImage: mask }}
      />
      <Img src={staticFile(shot.src)} style={{ position: 'absolute', inset: 0, width: w, height: h }} />
    </div>
  );
};

export const MockupScene: React.FC<{ v: V }> = ({ v }) => {
  const { frame, fps, dur, exit } = useScene();
  const { theme, layout } = useStudio();
  const segs = plan(v.shots ?? []);
  const s = layout.stage;
  if (!segs.length) return null;

  const segLen = dur / segs.length;
  const idx = Math.min(segs.length - 1, Math.floor(frame / segLen));
  const local = frame - idx * segLen;
  // Whip into the next shot during the last WHIP frames of a segment.
  const toNext = idx < segs.length - 1 ? prog(local, segLen - WHIP, segLen, E.inOut) : 0;

  const enter = spr(frame, 0, fps, SPR.soft);
  const q = exit(10);
  const push = mix(1, 1.09, prog(frame, 0, dur, E.smooth)); // slow camera push-in over the scene
  const t = frame / fps;
  const bob = Math.sin(t * 1.3) * layout.u * 0.6;
  const yaw = Math.sin(t * 0.55) * 4 + (1 - enter) * -18;
  const pitch = 4 + (1 - enter) * 14;

  const boxW = s.w * 0.92;
  const boxH = s.h * (v.caption ? 0.8 : 0.9);
  const cardStyle = (dir: number, p: number): React.CSSProperties => {
    const blur = Math.sin(p * Math.PI) * 10;
    return {
      opacity: 1 - Math.abs(p) * 0.9,
      transform: `translateX(${dir * p * s.w * 0.9}px) scale(${1 - Math.abs(p) * 0.12}) rotateY(${dir * p * -25}deg)`,
      filter: blur > 0.3 ? `blur(${blur}px)` : undefined,
    };
  };

  // Backdrop: two drifting colour glows over the theme background (no blur filter: gradients only).
  const gx = 50 + Math.sin(t * 0.4) * 18;
  const gy = 40 + Math.cos(t * 0.33) * 12;

  return (
    <div style={{ position: 'absolute', inset: 0, opacity: (1 - q) * Math.min(1, enter * 1.4) }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(60% 45% at ${gx}% ${gy}%, ${theme.accent}40, transparent 70%), radial-gradient(55% 40% at ${100 - gx}% ${gy + 30}%, ${theme.accent2}33, transparent 70%)`,
        }}
      />
      <div style={{ position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, perspective: 2200 }}>
        {/* ground shadow */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: s.h * (v.caption ? 0.83 : 0.93),
            width: boxW * 0.7,
            height: layout.u * 4,
            marginLeft: -boxW * 0.35,
            borderRadius: '50%',
            background: 'radial-gradient(closest-side, rgba(0,0,0,0.55), transparent)',
            opacity: enter,
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: s.w,
            height: boxH + (v.caption ? 0 : 0),
            transformStyle: 'preserve-3d',
            transform: `translateY(${(1 - enter) * layout.u * 14 + bob - q * layout.u * 6}px) scale(${push * mix(0.86, 1, enter)}) rotateX(${pitch}deg) rotateY(${yaw}deg)`,
          }}
        >
          <Device shot={segs[idx]} boxW={boxW} boxH={boxH} style={cardStyle(-1, toNext)} />
          {toNext > 0 && <Device shot={segs[idx + 1]} boxW={boxW} boxH={boxH} style={cardStyle(1, 1 - toNext)} />}
        </div>
        {v.caption && (
          <div style={{ position: 'absolute', left: 0, right: 0, top: s.h * 0.88, display: 'flex', justifyContent: 'center' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: layout.u * 1.4,
                padding: `${layout.u * 1.2}px ${layout.u * 2.6}px`,
                borderRadius: 999,
                background: `${theme.surface}E6`,
                border: `1px solid ${theme.line}`,
                fontFamily: SANS,
                fontWeight: 650,
                fontSize: layout.u * 3,
                color: theme.ink,
                transform: `translateY(${(1 - spr(frame, 8, fps, SPR.snap)) * layout.u * 4}px)`,
                opacity: spr(frame, 8, fps, SPR.snap),
              }}
            >
              <span style={{ width: layout.u * 1.3, height: layout.u * 1.3, borderRadius: 99, background: theme.accent, boxShadow: `0 0 ${layout.u * 2}px ${theme.accent}` }} />
              {v.caption}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
