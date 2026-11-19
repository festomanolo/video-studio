// S4 timers — fui-hud-moves A reticle-lock-on (demos/effects/fui-hud-moves/ReticleLockOn.tsx), adapted:
// the target is the "Half marathon 1:52:10" best on the real Running screen.
// Kept: 4 mirrored L corners, fly-in from ≥1000px off-frame (10f out-cubic), shrink 2.2× → 0.94× (swift,
// overlapping the fly-in by 4f) → 1× ease-out, 6px "bite" pulse on the lock frame, target glow flash
// 0.55 → 0.28 clipped to its radius with label popping the same frame (back-out), surround dimmed,
// centre cross fading on lock, SpeedBlur on the flying frame, slow camera push 1 → 1.035 toward the target.
// Adapted: phone screen as the world (cropped, edges past the frame), corners in the app's blue,
// label = dark glass pill in the app style; lock frame on the beat.
import React from 'react';
import { AbsoluteFill, Img, useCurrentFrame, interpolate, Easing } from 'remotion';
import { Stage, TextReveal, alpha, type } from '../_fixtures/Look';
import { EASE, SpeedBlur, mix, ramp } from '../_fixtures/Polish';
import { LOOK as L, PW, PH, PR, T, screen } from '../theme';
import { TIMER_LOCK } from '../timeline';

const Z = 0.74;
const ANCHOR = { x: 790, y: 1430 }; // image point placed at screen (540, 860)
const toS = (ix: number, iy: number) => ({ x: 540 + (ix - ANCHOR.x) * Z, y: 860 + (iy - ANCHOR.y) * Z });
const IMG_CARD = { x: 799, y: 1219, w: 650, h: 290 }; // re-measured from the render (review: box sat ~25px left)
const tl = toS(IMG_CARD.x, IMG_CARD.y);
const CARD_X = tl.x, CARD_Y = tl.y, CARD_W = IMG_CARD.w * Z, CARD_H = IMG_CARD.h * Z;
const CARD_R = 34 * Z;
const PAD = 16;
const TCX = CARD_X + CARD_W / 2;
const TCY = CARD_Y + CARD_H / 2;

const LOCK_END = TIMER_LOCK;
const FLY_IN = LOCK_END - 32;
const FLY_END = FLY_IN + 10;
const SHRINK0 = FLY_IN + 6;
const UNDER = LOCK_END - 6;
const LABEL0 = LOCK_END + 2;
const LABEL_END = LOCK_END + 12;
const ARM = 58;
const THICK = 6;
const INK = L.accent;
const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

const flyAt = (f: number) => {
  const t = interpolate(f, [FLY_IN, FLY_END], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  return { x: (1 - t) * 760, y: (1 - t) * 1050 };
};
const shrinkAt = (f: number) =>
  f < UNDER ? mix(2.2, 0.94, ramp(f, SHRINK0, UNDER - SHRINK0, EASE.swift)) : mix(0.94, 1, ramp(f, UNDER, LOCK_END - UNDER, EASE.out));

export const S4Timers: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const fly = flyAt(frame);
  const fly0 = flyAt(frame - 0.5);
  const fly1 = flyAt(frame + 0.5);
  const shrink = shrinkAt(frame);
  const bite = interpolate(frame, [LOCK_END, LOCK_END + 1, LOCK_END + 5], [0, 1, 0], clamp);
  const hw = (CARD_W / 2 + PAD) * shrink - 6 * bite;
  const hh = (CARD_H / 2 + PAD) * shrink - 6 * bite;
  const glow = interpolate(frame, [LOCK_END, LOCK_END + 3, LOCK_END + 10], [0, 0.55, 0.28], clamp);
  const focus = interpolate(frame, [LOCK_END - 2, LOCK_END + 10], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const labelT = interpolate(frame, [LABEL0, LABEL_END], [0, 1], { easing: Easing.out(Easing.back(1.8)), ...clamp });
  const cam = mix(1, 1.035, ramp(frame, 0, dur - 1, EASE.smooth));
  const enter = ramp(frame, 0, 14, EASE.snappy);
  const showReticle = frame >= FLY_IN;
  const locked = frame >= LOCK_END;
  const reticleOp = interpolate(frame, [FLY_IN, FLY_IN + 3], [0, 1], clamp);
  const corners = [
    { x: TCX - hw, y: TCY - hh, sx: 1, sy: 1 },
    { x: TCX + hw, y: TCY - hh, sx: -1, sy: 1 },
    { x: TCX - hw, y: TCY + hh, sx: 1, sy: -1 },
    { x: TCX + hw, y: TCY + hh, sx: -1, sy: -1 },
  ];
  const stroke = (w: number, h: number, under: boolean): React.CSSProperties => ({
    position: 'absolute', left: under ? -2 : 0, top: under ? -2 : 0, width: w + (under ? 4 : 0), height: h + (under ? 4 : 0), borderRadius: 4,
    background: under ? 'rgba(255,255,255,0.92)' : INK, boxShadow: under ? '0 2px 8px rgba(0,2,10,0.5)' : 'none',
  });
  const pz = 0.9 + 0.1 * enter; // entrance: camera settles in from slightly wide
  return (
    <Stage look={L} keyLight={{ x: 0.5, y: 0.1 }} fill={null} intensity={0.7} vignette={0.5} grain={0}>
      <AbsoluteFill style={{ opacity: Math.min(1, enter * 3), transform: `scale(${(cam * pz).toFixed(4)})`, transformOrigin: `${TCX}px ${TCY}px` }}>
        <div style={{ position: 'absolute', left: 540 - ANCHOR.x * Z, top: 860 - ANCHOR.y * Z, width: PW * Z, height: PH * Z, borderRadius: PR * Z, overflow: 'hidden', boxShadow: '0 60px 120px rgba(0,2,10,0.8)' }}>
          <Img src={screen('running')} style={{ width: PW * Z, height: PH * Z }} />
        </div>
        {focus > 0 && (
          <div style={{ position: 'absolute', left: CARD_X, top: CARD_Y, width: CARD_W, height: CARD_H, borderRadius: CARD_R, boxShadow: `0 0 0 3000px rgba(3,5,12,${(0.45 * focus).toFixed(3)})`, pointerEvents: 'none' }} />
        )}
        {locked && (
          <div style={{ position: 'absolute', left: CARD_X, top: CARD_Y, width: CARD_W, height: CARD_H, borderRadius: CARD_R, overflow: 'hidden', pointerEvents: 'none', boxShadow: `0 0 0 2px ${alpha(L.accent, 0.7 * focus)}, 0 18px 48px -16px ${alpha(L.accent, 0.5 * focus)}` }}>
            <div style={{ position: 'absolute', inset: 0, opacity: glow * 0.6, background: 'linear-gradient(180deg, rgba(190,210,255,1) 0%, rgba(190,210,255,0.5) 60%, rgba(190,210,255,0.3) 100%)', mixBlendMode: 'screen' }} />
          </div>
        )}
        {showReticle && (
          <SpeedBlur vx={fly1.x - fly0.x} vy={fly1.y - fly0.y} amount={0.3} max={22}>
            <div style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${fly.x}px, ${fly.y}px)`, opacity: reticleOp }}>
              {corners.map((c, i) => (
                <div key={i} style={{ position: 'absolute', left: c.x, top: c.y, transform: `scale(${c.sx}, ${c.sy})`, transformOrigin: '0 0' }}>
                  <div style={stroke(ARM, THICK, true)} />
                  <div style={stroke(THICK, ARM, true)} />
                  <div style={stroke(ARM, THICK, false)} />
                  <div style={stroke(THICK, ARM, false)} />
                </div>
              ))}
              {[0, 1].map((k) => (
                <div key={k} style={{ position: 'absolute', left: TCX - (k ? 1.5 : 14), top: TCY - (k ? 14 : 1.5), width: k ? 3 : 28, height: k ? 28 : 3, borderRadius: 2, background: INK, opacity: 0.8 * (1 - focus), boxShadow: '0 0 0 2px rgba(255,255,255,0.85)' }} />
              ))}
            </div>
          </SpeedBlur>
        )}
        {frame >= LABEL0 && (
          <div style={{
            position: 'absolute', left: TCX - hw + 2, top: TCY - hh - 84, transform: `scale(${labelT})`, transformOrigin: '0 100%', opacity: Math.min(1, labelT * 1.5),
            display: 'flex', alignItems: 'center', gap: 14, whiteSpace: 'nowrap', background: 'linear-gradient(180deg, #1b2440 0%, #0f1528 100%)', color: '#fff', fontFamily: T.font,
            padding: '12px 20px 12px 16px', borderRadius: 16, boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 0 0 1px rgba(120,150,255,0.25), 0 16px 32px -10px rgba(0,2,10,0.7)',
          }}>
            <div style={{ width: 14, height: 14, borderRadius: 7, background: L.accent, boxShadow: `0 0 0 5px ${alpha(L.accent, 0.25)}` }} />
            <span style={{ fontSize: 34, fontWeight: 700, letterSpacing: '-0.015em' }}>Personal best</span>
          </div>
        )}
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1300, bottom: 0, background: 'linear-gradient(180deg, rgba(3,5,12,0) 0%, rgba(3,5,12,0.82) 45%, rgba(3,5,12,0.92) 100%)', opacity: interpolate(frame, [LOCK_END, LOCK_END + 12], [0, 1], clamp) }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1580, textAlign: 'center', color: T.ink }}>
        <div style={{ ...type(92, 780), fontFamily: T.font, letterSpacing: '-0.035em' }}>
          <TextReveal text="Timed to the second" by="word" variant="rise" start={LOCK_END + 8} each={18} gap={4} />
        </div>
      </div>
    </Stage>
  );
};
