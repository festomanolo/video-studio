// S1 hook — magician-card-flourish (demos/opening/magician-card-flourish/MagicianCardFlourish.tsx), adapted:
// the "card" is the phone (Workouts screen). Kept from the demo: 9f star flash rotating 90° (needles outside
// CameraMotionBlur), slow-in 14% → burst → cubic ease-out arc, 13 whole turns on the card diagonal with
// 2.4-power spin decay, hard freeze with zero rebound, card-shaped light pulse 22f, backlight + stage light
// coming up at the landing, one sheen 8f after the freeze, layout at final size (flight only shrinks).
// Adapted for 9:16: landing point is frame centre-top (the copy sits under the card, not to the right),
// card height 68% of frame (copy needs the lower third), arc swings up-right instead of right.
import React, { useId } from 'react';
import { AbsoluteFill, Img, useCurrentFrame, interpolate, Easing } from 'remotion';
import { CameraMotionBlur } from '@remotion/motion-blur';
import { EASE, ramp } from '../_fixtures/Polish';
import { Stage, TextReveal, alpha, type } from '../_fixtures/Look';
import { LOOK as L, PW, PH, PR, T, VDust, screen } from '../theme';
import { HOOK_LAND } from '../timeline';

const FINAL_H = 1300;
const FS = FINAL_H / PH; // image px → screen px at the freeze
const CW = PW * FS;
const CH = FINAL_H;
const RAD = PR * FS;
const AX = CW / Math.hypot(CW, CH);
const AY = CH / Math.hypot(CW, CH);

const LAND = HOOK_LAND; // hard freeze on the beat
const FLIGHT = 48;
const TAKEOFF = LAND - FLIGHT;
const FLASH0 = Math.min(0, TAKEOFF - 9); // flash from frame 0 (review: no dark first frames), ends at takeoff
const FLASH_END = TAKEOFF + 3;
const SHEEN_START = LAND + 8;
const SHEEN_DUR = 26;
const TURNS = 13;
const CX = 540;
const CY = 800;

const SpawnFlash: React.FC<{ f: number }> = ({ f: frame }) => {
  const SPIKE_ID = `mcf-needle-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const f = frame - FLASH0;
  if (f < 0 || frame > FLASH_END) return null;
  const end = FLASH_END - FLASH0;
  const grow = interpolate(f, [0, 2.5], [0.2, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  const shrink = interpolate(f, [6, 9, end], [1, 0.3, 0.05], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad) });
  const s = grow * shrink;
  const flicker = 0.94 + 0.06 * (0.5 + 0.5 * Math.sin(f * 1.9) * Math.sin(f * 0.83 + 1.7));
  const opacity = interpolate(f, [0, 1.5, 6, end], [0.35, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) }) * flicker;
  const rot = interpolate(f, [0, end], [0, 90], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad) });
  const needle = (deg: number, len: number, w0: number) => (
    <g key={`${deg}-${len}-${w0}`} transform={`rotate(${deg})`}>
      <path d={`M 0 ${-w0 / 2} L ${len} 0 L 0 ${w0 / 2} Z`} fill={`url(#${SPIKE_ID})`} />
      <path d={`M 0 ${-w0 / 2} L ${len} 0 L 0 ${w0 / 2} Z`} fill={`url(#${SPIKE_ID})`} transform="scale(-1,1)" />
    </g>
  );
  return (
    <div style={{ position: 'absolute', left: CX, top: CY, width: 0, height: 0, transform: `scale(${s})`, opacity, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: -13, top: -13, width: 26, height: 26, borderRadius: 13, background: 'radial-gradient(circle, #ffffff 0%, rgba(225,245,255,0.95) 45%, rgba(140,215,255,0) 80%)', filter: 'blur(0.6px)' }} />
      <div style={{ position: 'absolute', left: -70, top: -70, width: 140, height: 140, borderRadius: 70, background: 'radial-gradient(circle, rgba(90,175,255,0.75) 0%, rgba(50,130,245,0.35) 45%, rgba(40,110,235,0) 75%)', filter: 'blur(4px)' }} />
      <svg width={260} height={260} viewBox="-130 -130 260 260" style={{ position: 'absolute', left: -130, top: -130, transform: `rotate(${-rot * 0.6}deg)` }}>
        {[15, 52, 88, 123, 160, 197, 231, 268, 305, 341].map((deg, i) => {
          const ln = 46 + ((i * 37) % 3) * 16;
          return (
            <g key={deg} transform={`rotate(${deg})`} opacity={0.75}>
              <path d={`M 8 -1.1 L ${ln} 0 L 8 1.1 Z`} fill="rgba(150,210,255,0.85)" filter="blur(0.8px)" />
            </g>
          );
        })}
      </svg>
      <svg width={3200} height={3200} viewBox="-1600 -1600 3200 3200" style={{ position: 'absolute', left: -1600, top: -1600, transform: `rotate(${rot}deg)` }}>
        <defs>
          <linearGradient id={SPIKE_ID} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#eaf6ff" stopOpacity="1" />
            <stop offset="0.05" stopColor="#8cc8ff" stopOpacity="0.95" />
            <stop offset="0.3" stopColor="#3f9bff" stopOpacity="0.88" />
            <stop offset="0.62" stopColor="#2277f2" stopOpacity="0.6" />
            <stop offset="0.88" stopColor="#1b64e0" stopOpacity="0.25" />
            <stop offset="1" stopColor="#1a5fd8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g filter="blur(7px)" opacity={0.75}>{needle(-38, 826, 26)}</g>
        <g filter="blur(1.8px)">{needle(-38, 840, 8)}</g>
        {needle(-38, 819, 3)}
        <g filter="blur(5px)" opacity={0.75}>{needle(52, 413, 20)}</g>
        <g filter="blur(1.5px)">{needle(52, 420, 6.5)}</g>
        {needle(52, 410, 2.6)}
      </svg>
    </div>
  );
};

const flight = (f: number) => {
  const tEff = Math.min(1, Math.max(0, (f - TAKEOFF) / FLIGHT));
  const spinP = tEff < 0.4 ? tEff * 1.55 : 0.62 + 0.38 * (1 - Math.pow(1 - (tEff - 0.4) / 0.6, 2.4));
  const theta = TURNS * 360 * Math.min(1, spinP);
  const tp = tEff < 0.14 ? 0.06 * (tEff / 0.14) ** 2 : 0.06 + 0.94 * (1 - Math.pow(1 - (tEff - 0.14) / 0.86, 3));
  const arc = Math.sin(tp * Math.PI);
  const cx = CX + arc * 260;
  const cy = CY - arc * 360;
  const FOCAL = 900;
  const z = 14000 * (1 - tp);
  const scale = FOCAL / (FOCAL + z);
  return { theta, cx, cy, scale };
};

// Back of the phone: dark glass with the camera island (Galaxy-like, no logo)
const PhoneBack: React.FC = () => (
  <div style={{ position: 'absolute', inset: 0, borderRadius: RAD, overflow: 'hidden', background: 'linear-gradient(160deg, #262b3d 0%, #151a2a 55%, #0b0e18 100%)', boxShadow: 'inset 0 0 0 3px #8d8fa0, inset 0 0 0 5px #2a2d38' }}>
    {[0, 1, 2].map((i) => (
      <div key={i} style={{ position: 'absolute', left: 70, top: 70 + i * 92, width: 72, height: 72, borderRadius: 36, background: 'radial-gradient(circle at 40% 35%, #3a4058 0%, #0a0c14 60%)', boxShadow: 'inset 0 0 0 4px #6d7082' }} />
    ))}
  </div>
);

const Card: React.FC = () => {
  const f = useCurrentFrame();
  const { theta, cx, cy, scale } = flight(f);
  const facingBack = Math.cos((theta * Math.PI) / 180) < 0;
  const sheenP = ramp(f, SHEEN_START, SHEEN_DUR, EASE.smooth);
  const sheenOn = f >= SHEEN_START && f <= SHEEN_START + SHEEN_DUR;
  const landed = f >= LAND;
  const sin = Math.sin((theta * Math.PI) / 180);
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: cx - CW / 2, top: cy - CH / 2, width: CW, height: CH, transform: `scale(${scale})`, transformOrigin: '50% 50%', opacity: f >= TAKEOFF ? 1 : 0 }}>
        <div style={{
          width: '100%', height: '100%', position: 'relative', borderRadius: RAD,
          transform: `perspective(${1300 * 1.72}px) rotate3d(${AX}, ${AY}, 0, ${theta}deg)`, transformOrigin: '50% 50%',
          boxShadow: landed
            ? `0 40px 90px -20px rgba(0,2,10,0.9), 0 12px 30px rgba(0,2,10,0.6), 0 0 80px ${alpha(L.accent, 0.22)}`
            : `0 0 70px ${alpha(L.accent, 0.55)}`,
        }}>
          <Img src={screen('workouts')} style={{ position: 'absolute', inset: 0, width: CW, height: CH, opacity: facingBack ? 0 : 1 }} />
          {facingBack && <PhoneBack />}
          <div style={{ position: 'absolute', inset: 0, borderRadius: RAD, pointerEvents: 'none', mixBlendMode: 'screen', background: `linear-gradient(${115 + sin * 30}deg, rgba(255,255,255,0) 30%, rgba(200,220,255,${0.06 + 0.16 * Math.abs(sin)}) 50%, rgba(255,255,255,0) 70%)` }} />
          {sheenOn && (
            <div style={{ position: 'absolute', inset: 0, borderRadius: RAD, overflow: 'hidden', pointerEvents: 'none' }}>
              <div style={{ position: 'absolute', top: '-45%', bottom: '-45%', left: `${-70 + sheenP * 215}%`, width: '34%', transform: 'rotate(16deg)', background: 'linear-gradient(100deg, rgba(255,255,255,0) 0%, rgba(210,225,255,0.10) 35%, rgba(235,242,255,0.30) 50%, rgba(210,225,255,0.10) 65%, rgba(255,255,255,0) 100%)', mixBlendMode: 'screen' }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const LandPulse: React.FC = () => {
  const f = useCurrentFrame();
  if (f < LAND || f > LAND + 24) return null;
  const p = ramp(f, LAND, 22, EASE.out);
  return (
    <div style={{
      position: 'absolute', left: CX - CW / 2, top: CY - CH / 2, width: CW, height: CH, borderRadius: RAD,
      transform: `scale(${1 + p * 0.14})`, opacity: (1 - p) * 0.9, pointerEvents: 'none',
      boxShadow: `0 0 0 ${(2.5 - p * 1.5).toFixed(2)}px ${alpha('#9cc0ff', 0.9)}, 0 0 40px ${alpha(L.accent, 0.7)}, inset 0 0 40px ${alpha(L.accent, 0.35)}`,
    }} />
  );
};

export const S1Hook: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const moving = f >= TAKEOFF && f <= LAND;
  const lit = ramp(f, LAND - 6, 30, EASE.out);
  const back = lit * (1 + 0.06 * Math.sin((f - LAND) / 16));
  // exit: the hold ends on a match cut to S2 (same phone position), so no exit move here
  return (
    <AbsoluteFill style={{ background: L.bg[2] }}>
      <Stage look={L} keyLight={{ x: 0.5, y: 0.12 }} fill={null} intensity={0.25 + 0.75 * lit} vignette={0.6} grain={0}>
        <div style={{ position: 'absolute', left: CX - 700, top: CY - 900, width: 1400, height: 1800, opacity: back, background: `radial-gradient(ellipse 50% 50% at 50% 50%, ${alpha(L.light, 0.36)} 0%, ${alpha(L.light, 0.1)} 42%, ${alpha(L.light, 0)} 70%)` }} />
        <VDust count={28} seed={7} drift={0.22} opacity={0.3 + 0.35 * lit} />
      </Stage>
      {moving ? (
        <CameraMotionBlur shutterAngle={150} samples={7}>
          <Card />
        </CameraMotionBlur>
      ) : (
        <Card />
      )}
      <LandPulse />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1500, textAlign: 'center', fontFamily: T.font, color: T.ink }}>
        <div style={{ ...type(118, 780), fontFamily: T.font, letterSpacing: '-0.04em' }}>
          <TextReveal text="Stop guessing" by="word" variant="rise" start={LAND + 5} each={20} gap={6} />
        </div>
      </div>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
        <SpawnFlash f={f} />
      </div>
      {dur > 0 ? null : null}
    </AbsoluteFill>
  );
};
