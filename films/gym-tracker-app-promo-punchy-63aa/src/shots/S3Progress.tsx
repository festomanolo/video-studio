// S3 progress — before-after-slider-scrub (demos/data/before-after-slider-scrub/BeforeAfterSliderScrub.tsx), adapted:
// before = the real Progress screen on the Week tab (0.0 t), after = the same screen on the Month tab (16.8 t);
// identical layout and camera, so the comparison holds (card pit: both versions same layout).
// Kept: 4f wind-up pull-back, 12f out-cubic fling with overshoot, 12f settle back, hold, slow scrub ≈1/5+ of the
// fling speed, still ≥40f at the end, after layer revealed with clip-path following the bar, handle squash
// from velocity (peak 1.18) + pinch while flung, directional SpeedBlur on bar + handle, tags living in their layers.
// Adapted: the bar sweeps the phone screen (not the full frame); end stop at 84% instead of 40% (review: 66% split the "16.8 tonnes / Lifted this month" read-out) so the whole
// "16.8 tonnes" read-out stays revealed; before keeps its real look (only slightly dimmed) — it is a true state,
// not a degraded fake.
import React from 'react';
import { AbsoluteFill, Img, useCurrentFrame } from 'remotion';
import { Stage, TextReveal, alpha, type } from '../_fixtures/Look';
import { EASE, SpeedBlur, mix, ramp, softShadow, velocity } from '../_fixtures/Polish';
import { LOOK as L, PW, PH, PR, T, VDust, screen } from '../theme';
import { PROG_FLING, SHOTS } from '../timeline';

const Z = 1340 / PH;
const PX = 540 - (PW * Z) / 2; // phone left on screen
const PY = 150;
const SX0 = 44, SX1 = PW - 44; // screen glass (image px)

const T0 = PROG_FLING; // fling starts on the beat
const PRE = T0 - 4;
const FLING = T0 + 12;
const BOUNCE = FLING + 12;
const HOLD = BOUNCE + 15;
const SCRUB = HOLD + 44;

const posAt = (f: number): number => {
  if (f < T0) return mix(8, 6.5, ramp(f, PRE, T0 - PRE, EASE.smooth));
  if (f < FLING) return mix(6.5, 96, ramp(f, T0, FLING - T0, EASE.out));
  if (f < BOUNCE) return mix(96, 91, ramp(f, FLING, BOUNCE - FLING, EASE.smooth));
  if (f < HOLD) return 86;
  return mix(86, 66, ramp(f, HOLD, SCRUB - HOLD, EASE.smooth));
};
// bar x on screen
const barX = (f: number) => PX + (SX0 + ((SX1 - SX0) * posAt(f)) / 100) * Z;

const Tag: React.FC<{ label: string; x: number; accent?: boolean }> = ({ label, x, accent }) => (
  <div style={{
    position: 'absolute', left: x, top: 54, height: 64, padding: '0 26px 0 22px', display: 'flex', alignItems: 'center', gap: 14, borderRadius: 32,
    background: accent ? L.light : 'rgba(255,255,255,0.10)', border: accent ? '1px solid rgba(255,255,255,0.18)' : '1px solid rgba(255,255,255,0.16)',
    boxShadow: `inset 0 1px 0 rgba(255,255,255,${accent ? 0.3 : 0.12}), ${softShadow(accent ? 10 : 4)}`,
    fontFamily: T.font, fontSize: 32, fontWeight: 650, letterSpacing: '-0.01em', color: accent ? '#fff' : T.ink2, whiteSpace: 'nowrap',
  }}>
    <span style={{ width: 12, height: 12, borderRadius: 6, background: accent ? '#fff' : T.ink2, boxShadow: accent ? '0 0 0 4px rgba(255,255,255,0.25)' : 'none' }} />
    {label}
  </div>
);

const Phone: React.FC<{ name: 'progress-week' | 'progress-month'; dim?: boolean }> = ({ name, dim }) => (
  <div style={{ position: 'absolute', left: PX, top: PY, width: PW * Z, height: PH * Z, borderRadius: PR * Z, overflow: 'hidden' }}>
    <Img src={screen(name)} style={{ width: PW * Z, height: PH * Z, filter: dim ? 'brightness(0.8) saturate(0.75)' : undefined }} />
  </div>
);

export const S3Progress: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const x = barX(frame);
  const vx = velocity(barX, frame);
  const speed = Math.abs(vx);
  const squish = 1 + Math.min(speed / 60, 1) * 0.18;
  const press = 1 - 0.06 * Math.sin(Math.PI * ramp(frame, PRE, FLING - PRE, EASE.linear));
  const enter = ramp(frame, 0, 14, EASE.snappy);
  const out = ramp(frame, dur - 6, 6, EASE.exit);
  const handleY = PY + (PH * Z) / 2;
  const phoneTop = PY, phoneBot = PY + PH * Z;
  const headAt = SHOTS.progress.voAt + 92; // "…about three elephants"
  return (
    <Stage look={L} keyLight={{ x: 0.5, y: 0.3 }} fill={{ x: 0.5, y: 1.0 }} intensity={0.85} breathe={0.6} vignette={0.5} grain={0}>
      <VDust count={22} seed={11} drift={0.2} opacity={0.45} />
      <AbsoluteFill style={{ transform: `translateY(${((1 - enter) * 220 - out * 60).toFixed(1)}px) scale(${(1 + out * 0.08).toFixed(4)})`, opacity: Math.min(1, enter * 2) * (1 - out) }}>
        <div style={{ position: 'absolute', left: PX, top: PY, width: PW * Z, height: PH * Z, borderRadius: PR * Z, boxShadow: `0 50px 100px -20px rgba(0,2,10,0.85), 0 0 120px ${alpha(L.accent, 0.2)}` }} />
        {/* before: Week tab */}
        <Phone name="progress-week" dim />
        <Tag label="This week" x={PX + PW * Z - 250} />
        {/* after: Month tab, revealed left of the bar */}
        <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 ${(1080 - x).toFixed(2)}px 0 0)` }}>
          <Phone name="progress-month" />
          <Tag label="This month" x={PX + 10} accent />
        </div>
        <div style={{ position: 'absolute', left: x - 30, top: phoneTop + 40, width: 30, height: phoneBot - phoneTop - 80, background: 'linear-gradient(90deg, rgba(0,0,0,0), rgba(0,0,0,0.25))' }} />
        <SpeedBlur vx={vx} amount={0.12} max={14}>
          <div style={{ position: 'absolute', left: x - 1.5, top: phoneTop + 20, width: 3, height: phoneBot - phoneTop - 40, background: '#ffffff', boxShadow: `0 0 0 1px rgba(0,0,0,0.2), 0 0 24px ${alpha(L.accent, 0.6)}` }} />
          <div style={{
            position: 'absolute', left: x - 46, top: handleY - 46, width: 92, height: 92, borderRadius: 46,
            background: 'linear-gradient(180deg, #ffffff, #e9eef9)', boxShadow: `inset 0 1px 0 #ffffff, ${softShadow(14 + Math.min(speed / 8, 18))}`,
            transform: `scale(${press * squish}, ${press})`, display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <svg width={44} height={24} viewBox="0 0 36 20"><path d="M11 3 L4 10 L11 17" fill="none" stroke="#1a2340" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" /><path d="M25 3 L32 10 L25 17" fill="none" stroke="#1a2340" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
        </SpeedBlur>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 1560, textAlign: 'center', color: T.ink }}>
          <div style={{ ...type(96, 780), fontFamily: T.font, letterSpacing: '-0.035em' }}>
            <TextReveal text="That's 3 elephants" by="word" variant="rise" start={headAt} each={18} gap={4} />
          </div>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
