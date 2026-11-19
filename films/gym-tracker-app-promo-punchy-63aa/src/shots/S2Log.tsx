// S2 workout log — crash-zoom-punch, bounce variant (demos/camera/crash-zoom-punch/CrashZoomReal.tsx), adapted:
// the "browser window" is the phone (Glute Builder screen), the target card is the exercise log list.
// Kept: wide hold with slow creep, 4 corner brackets closing from +150px to lock the target (16f snappy),
// wind-up pull-back ~4% + extra tilt, 6f log-space ease-in push (speed peak on the arrival frame) that also
// straightens the tilt, damped-cosine rebound (peak 6% over rest), exposure flash at arrival (8f decay),
// surround darkened 86% + accent outline on the target, time-sampled motion blur on the push only
// (shutter 0.55f, echo spacing ≤6px, ≤44 layers, per-layer smear), follow move after the rebound settles.
// Adapted for 9:16: wide framing = the S1 freeze (match cut), tilt starts at 0 and leans back during the hold,
// target zoom set by width (list fills 89% of frame width), follow move goes UP and the read-out sits below.
import React from 'react';
import { AbsoluteFill, Img, useCurrentFrame } from 'remotion';
import { Stage, TextReveal, alpha, type } from '../_fixtures/Look';
import { EASE, Vignette, mix, ramp, softShadow } from '../_fixtures/Polish';
import { LOOK as L, PW, PH, PR, T, VDust, screen } from '../theme';
import { LOG_HIT } from '../timeline';

// target: the exercise list (image px)
const CARD = { x: 96, y: 1880, w: 1388, h: 1050 };
const TARGET = { cx: CARD.x + CARD.w / 2, cy: CARD.y + CARD.h / 2 };
const CARD_R = 40;
const P_C = { x: PW / 2, y: PH / 2 };

const HIT = LOG_HIT;
const PUSH = HIT - 6;
const WIND = PUSH - 6;
const LOCK0 = HIT - 32;
const Z_WIDE = 1300 / PH; // = S1 freeze size
const REST = 0.7;
const PEAK = REST * 1.06;
const SHIFT = HIT + 10;
const SY_END = 690;

const camAt = (f: number) => {
  const settle = ramp(f, 0, WIND, EASE.smooth);
  const wind = ramp(f, WIND, 6, EASE.smooth);
  const z0 = mix(Z_WIDE, Z_WIDE * 1.025, settle) * mix(1, 0.96, wind);
  const tilt0 = mix(0, 10, settle) + 1.5 * wind;
  const wideSx = 540 + (TARGET.cx - P_C.x) * z0;
  const wideSy = 800 + (TARGET.cy - P_C.y) * z0;
  let zoom = z0;
  let k = 0;
  if (f >= PUSH && f < HIT) {
    const p = ramp(f, PUSH, HIT - PUSH, EASE.exit);
    zoom = Math.exp(mix(Math.log(z0), Math.log(PEAK), p));
    k = p;
  } else if (f >= HIT) {
    const t = f - HIT;
    zoom = REST + (PEAK - REST) * Math.exp(-t / 2.2) * Math.cos((Math.PI * t) / 5.2);
    zoom *= 1 + 0.015 * ramp(f, HIT + 30, 40, EASE.smooth);
    k = 1;
  }
  const tilt = f >= PUSH ? tilt0 * (1 - ramp(f, PUSH, HIT - PUSH, EASE.exit)) : tilt0;
  const shift = ramp(f, SHIFT, 22, EASE.swift);
  const sx = mix(wideSx, 540, k);
  const sy = mix(wideSy, mix(960, SY_END, shift), k);
  return { zoom, sx, sy, tilt };
};

const World: React.FC<{ f: number; lift: number; lock: number; breath: number }> = ({ f, lift, lock, breath }) => {
  const { zoom, sx, sy, tilt } = camAt(f);
  const tx = sx - TARGET.cx * zoom;
  const ty = sy - TARGET.cy * zoom;
  const pad = mix(150, 18, lock) + 8 * breath;
  const sw = 4 / zoom;
  const arm = 60 / Math.max(0.6, zoom);
  const bx = CARD.x - pad, by = CARD.y - pad, bw = CARD.w + pad * 2, bh = CARD.h + pad * 2;
  const tilted = tilt > 0.01;
  return (
    <AbsoluteFill style={tilted ? { perspective: 2600, perspectiveOrigin: '50% 40%' } : undefined}>
      <AbsoluteFill style={tilted ? { transform: `rotateX(${tilt.toFixed(3)}deg)`, transformOrigin: '50% 60%' } : undefined}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: PW, height: PH, transformOrigin: '0 0', transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${zoom.toFixed(5)})` }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: PR, boxShadow: `0 60px 120px -20px rgba(0,2,10,0.85), 0 0 120px ${alpha(L.accent, 0.18)}` }} />
          <Img src={screen('log')} style={{ position: 'absolute', left: 0, top: 0, width: PW, height: PH }} />
          {lift > 0.001 && (
            <div style={{ position: 'absolute', left: CARD.x, top: CARD.y, width: CARD.w, height: CARD.h, borderRadius: CARD_R, boxShadow: `0 0 0 4000px rgba(3,5,12,${(0.86 * lift).toFixed(3)}), ${softShadow(14 * lift, { color: '#000208', strength: 2.4 })}` }} />
          )}
          {lift > 0.001 && (
            <div style={{ position: 'absolute', left: CARD.x, top: CARD.y, width: CARD.w, height: CARD.h, borderRadius: CARD_R, pointerEvents: 'none', boxShadow: `0 0 0 ${(1.6 / zoom).toFixed(3)}px ${alpha(L.accent, 0.85 * lift)}, 0 0 ${(30 / zoom).toFixed(2)}px ${alpha(L.accent, 0.45 * lift)}` }} />
          )}
          {lock > 0.001 && (
            <svg width={bw + 40} height={bh + 40} viewBox={`${bx - 20} ${by - 20} ${bw + 40} ${bh + 40}`} style={{ position: 'absolute', left: bx - 20, top: by - 20, overflow: 'visible', opacity: Math.min(1, lock * 4) * (1 - 0.35 * lift) }}>
              <g fill="none" stroke={L.accent} strokeWidth={sw} strokeLinecap="square">
                <path d={`M${bx} ${by + arm} V${by} H${bx + arm}`} />
                <path d={`M${bx + bw - arm} ${by} H${bx + bw} V${by + arm}`} />
                <path d={`M${bx + bw} ${by + bh - arm} V${by + bh} H${bx + bw - arm}`} />
                <path d={`M${bx + arm} ${by + bh} H${bx} V${by + bh - arm}`} />
              </g>
            </svg>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const SHUTTER = 0.55;
const samplesAt = (f: number) => {
  const a = camAt(f), b = camAt(f - SHUTTER);
  const edge = Math.abs(a.zoom - b.zoom) * 1600 + Math.hypot(a.sx - b.sx, a.sy - b.sy) + Math.abs(a.tilt - b.tilt) * 30;
  return Math.max(1, Math.min(44, Math.ceil(edge / 6)));
};
const smearAt = (f: number, n: number) => {
  const a = camAt(f), b = camAt(f - SHUTTER);
  const edge = Math.abs(a.zoom - b.zoom) * 1600 + Math.hypot(a.sx - b.sx, a.sy - b.sy);
  const fast = Math.min(1, Math.max(0, (edge - 60) / 200));
  return Math.min(4, (edge / Math.max(1, n)) * 0.6 * fast);
};

export const S2Log: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const lock = ramp(frame, LOCK0, 16, EASE.snappy);
  const breath = ramp(frame, WIND, 6, EASE.smooth) * (1 - ramp(frame, PUSH, 4, EASE.exit));
  const lift = ramp(frame, HIT + 1, 16, EASE.out);
  const flash = frame >= HIT ? Math.exp(-(frame - HIT) / 3) : 0;
  const vig = 0.1 + 0.3 * ramp(frame, PUSH, HIT - PUSH, EASE.exit) - 0.36 * ramp(frame, HIT, 18, EASE.out);
  const wideFade = 1 - ramp(frame, PUSH, HIT - PUSH, EASE.exit);
  const n = frame >= PUSH && frame <= HIT + 1 ? samplesAt(frame) : 1;
  const smear = n > 1 ? smearAt(frame, n) : 0;
  // exit (carry up): last 8 frames, faster than the entrance
  const out = ramp(frame, dur - 8, 8, EASE.exit);
  const textOut = dur - 9;
  return (
    <Stage look={L} keyLight={{ x: 0.5, y: 0.05 }} fill={{ x: 0.5, y: 1.05 }} intensity={0.9} breathe={0.5} vignette={mix(0.1, 0.5, wideFade)} grain={0}>
      <div style={{ position: 'absolute', inset: 0, opacity: wideFade, background: `radial-gradient(ellipse 50% 40% at 50% 42%, ${alpha(L.accent, 0.3)}, ${alpha(L.accent, 0)} 70%)` }} />
      <div style={{ position: 'absolute', inset: 0, opacity: wideFade }}>
        <VDust count={28} seed={7} drift={0.22} opacity={0.6} />
      </div>
      <AbsoluteFill style={{ transform: `translateY(${(-320 * out).toFixed(1)}px)`, opacity: 1 - out }}>
        {n > 1 ? (
          Array.from({ length: n }, (_, i) => (
            <AbsoluteFill key={i} style={{ opacity: 1 / (i + 1), filter: smear > 0.3 ? `blur(${smear.toFixed(2)}px)` : undefined }}>
              <World f={frame - (SHUTTER * i) / (n - 1)} lift={lift} lock={lock} breath={breath} />
            </AbsoluteFill>
          ))
        ) : (
          <World f={frame} lift={lift} lock={lock} breath={breath} />
        )}
        {flash > 0.01 && (
          <div style={{ position: 'absolute', inset: 0, mixBlendMode: 'screen', background: `radial-gradient(ellipse 60% 40% at 50% 50%, ${alpha(L.accent2, 0.32 * flash)}, ${alpha(L.accent, 0.12 * flash)} 55%, ${alpha(L.accent, 0)} 80%)` }} />
        )}
        {frame >= HIT + 12 && (
          <div style={{ position: 'absolute', left: 90, right: 90, top: 1170, color: T.ink }}>
            <div style={{ height: 3, width: 140, background: L.accent, boxShadow: `0 0 14px ${alpha(L.accent, 0.8)}`, transform: `scaleX(${ramp(frame, HIT + 12, 16, EASE.snappy).toFixed(4)})`, transformOrigin: '0 50%' }} />
            <div style={{ ...type(112, 780), fontFamily: T.font, letterSpacing: '-0.04em', marginTop: 34, lineHeight: 1.04 }}>
              <TextReveal text={'Every rep,\nlogged'} by="line" variant="rise" start={HIT + 16} each={20} gap={6} out={{ start: textOut, dur: 8 }} />
            </div>
          </div>
        )}
      </AbsoluteFill>
      <Vignette strength={Math.max(0, vig)} inner={0.42} color={L.shadow} cy={0.5} />
    </Stage>
  );
};
