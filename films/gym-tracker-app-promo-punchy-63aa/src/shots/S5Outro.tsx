// S5 outro — ui-strip-away-outro (demos/outro/ui-strip-away-outro/UiStripAwayOutro.tsx), adapted:
// a tap on "Start training" (terminal action) makes the real Lower Power screen evaporate block by block,
// outer to centre, each block with ease-in fade + directional move + 0→7px blur over 14f, 4f apart; the list
// rows and the two rep cards break apart 3f apart with alternating sideways moves; background darkens with the
// screen base; the button survives on top, glides to centre (18f in-out cubic) scaling ×1.5 with a blue halo
// that grows as the field darkens, then hands over to the CTA lock-up (spring 14/90, 86→100%, focus blur).
// Adapted: a finger-tap ripple replaces the desktop cursor (it is a phone); the hand-over is 8f/9f quicker
// than the demo (button fade at +44, lock-up at +53) so the lock-up lands on the beat and still holds >1s;
// the "wordmark" is the call to action (the app has no name/logo in the source material).
import React from 'react';
import { AbsoluteFill, Img, useCurrentFrame, interpolate, spring, useVideoConfig, Easing } from 'remotion';
import { EASE, Grain, Vignette, mix, ramp } from '../_fixtures/Polish';
import { alpha, type } from '../_fixtures/Look';
import { LOOK as L, PW, PH, PR, T, screen } from '../theme';
import { OUTRO_CTA } from '../timeline';

const Z = 1500 / PH;
const PX = 540 - (PW * Z) / 2;
const PY = 170;
const LOGO_IN = OUTRO_CTA;
const CLICK = LOGO_IN - 53;
const STRIP_DUR = 14;
const STRIP = { top: CLICK + 4, suggest: CLICK + 8, list: CLICK + 12, reps: CLICK + 16, hero: CLICK + 20, base: CLICK + 24 };
const BTN_FADE = CLICK + 44;
const INK = '#04060d';

// blocks in image px (full screen width), partitioning the glass top to bottom
const GX0 = 44, GX1 = PW - 44, GY0 = 40, GY1 = PH - 40;
const BTN = { x: 112, y: 2944, w: 1355, h: 206 };
const BTN_C = { x: PX + (BTN.x + BTN.w / 2) * Z, y: PY + (BTN.y + BTN.h / 2) * Z };
const BTN_TO = { x: 540, y: 900 };

const strip = (frame: number, start: number, dx: number, dy: number): React.CSSProperties => {
  const p = interpolate(frame, [start, start + STRIP_DUR], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad) });
  return { opacity: 1 - p, transform: `translate(${dx * p}px, ${dy * p}px)`, filter: p > 0.001 ? `blur(${(p * 7).toFixed(2)}px)` : undefined };
};

/** a rectangular slice of the screenshot, positioned where it sits on screen */
const Slice: React.FC<{ x: number; y: number; w: number; h: number; style?: React.CSSProperties; radius?: number }> = ({ x, y, w, h, style, radius = 0 }) => (
  <div style={{ position: 'absolute', left: PX + x * Z, top: PY + y * Z, width: w * Z, height: h * Z, overflow: 'hidden', borderRadius: radius * Z, ...style }}>
    <Img src={screen('power')} style={{ position: 'absolute', left: -x * Z, top: -y * Z, width: PW * Z, height: PH * Z, maxWidth: 'none' }} />
  </div>
);

export const S5Outro: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const bgDark = interpolate(frame, [STRIP.base, STRIP.base + STRIP_DUR + 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad) });
  const enter = ramp(frame, 0, 12, EASE.snappy);
  const press = spring({ frame: frame - CLICK, fps, config: { damping: 12, stiffness: 220 } });
  const pressScale = frame < CLICK ? 1 : 1 - 0.08 * Math.sin(Math.min(1, press) * Math.PI);
  const btnOp = 1 - ramp(frame, BTN_FADE, 12, EASE.exit);
  const mv = (f: number) => interpolate(f, [STRIP.base, STRIP.base + 18], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const btnCenter = mv(frame);
  const btnX = mix(BTN_C.x, BTN_TO.x, btnCenter);
  const btnY = mix(BTN_C.y, BTN_TO.y, btnCenter);
  const btnScale = 1 + 0.5 * btnCenter;
  const btnSpeed = Math.hypot(BTN_TO.x - BTN_C.x, BTN_TO.y - BTN_C.y) * Math.abs(btnCenter - mv(frame - 1));
  const btnBlur = Math.min(3, btnSpeed * 0.04);
  const btnRelease = ramp(frame, BTN_FADE, 12, EASE.out);
  const logoP = spring({ frame: frame - LOGO_IN, fps, config: { damping: 14, stiffness: 90 } });
  const subP = spring({ frame: frame - LOGO_IN - 6, fps, config: { damping: 14, stiffness: 90 } });
  // tap ripple
  const tap = ramp(frame, CLICK - 1, 18, EASE.out);
  const tapOn = frame >= CLICK - 1 && frame < CLICK + 18;
  const rowY = [1880, 2063, 2246, 2440];
  const midX = (GX0 + GX1) / 2;
  return (
    <AbsoluteFill style={{ background: INK, overflow: 'hidden' }}>
      <AbsoluteFill style={{ opacity: 1 - bgDark, background: `radial-gradient(ellipse 70% 50% at 50% 40%, ${alpha(L.light, 0.35)} 0%, ${alpha(L.light, 0.05)} 60%, rgba(0,0,0,0) 80%), linear-gradient(180deg, ${L.bg[0]}, ${L.bg[2]})` }} />
      <AbsoluteFill style={{ opacity: bgDark, background: `radial-gradient(ellipse 60% 40% at 50% 47%, ${alpha(L.light, 0.16)} 0%, ${alpha(L.light, 0.04)} 50%, rgba(0,0,0,0) 75%)` }} />
      <AbsoluteFill style={{ transform: `scale(${(1.06 - 0.06 * enter).toFixed(4)})`, opacity: Math.min(1, enter * 3) }}>
        {/* base: device + empty glass (evaporates last before the button) */}
        <div style={{ position: 'absolute', inset: 0, ...strip(frame, STRIP.base, 0, 60) }}>
          <div style={{ position: 'absolute', left: PX, top: PY, width: PW * Z, height: PH * Z, borderRadius: PR * Z, boxShadow: `0 60px 120px -20px rgba(0,2,10,0.85), 0 0 120px ${alpha(L.accent, 0.2)}` }} />
          <Img src={screen('power')} style={{ position: 'absolute', left: PX, top: PY, width: PW * Z, height: PH * Z }} />
          <div style={{ position: 'absolute', left: PX + GX0 * Z, top: PY + GY0 * Z, width: (GX1 - GX0) * Z, height: (GY1 - GY0) * Z, borderRadius: 80 * Z, background: 'linear-gradient(180deg, #0a1124 0%, #060a17 100%)' }} />
          {/* nav band under the button stays with the base */}
          <Slice x={GX0} y={2900} w={GX1 - GX0} h={GY1 - 2900} radius={0} />
        </div>
        {/* hero: photo + title */}
        <Slice x={GX0} y={GY0} w={GX1 - GX0} h={1300 - GY0} style={strip(frame, STRIP.hero, 0, -60)} />
        {/* top bar (status + back/menu) leaves first */}
        <Slice x={GX0} y={GY0} w={GX1 - GX0} h={330 - GY0} style={strip(frame, STRIP.top, 0, -70)} />
        {/* rep cards: two halves split sideways */}
        <Slice x={GX0} y={1300} w={midX - GX0} h={rowY[0] - 1300} style={strip(frame, STRIP.reps, -80, 20)} />
        <Slice x={midX} y={1300} w={GX1 - midX} h={rowY[0] - 1300} style={strip(frame, STRIP.reps + 3, 80, 20)} />
        {/* exercise rows, 3f apart, alternating */}
        {[0, 1, 2].map((i) => (
          <Slice key={i} x={GX0} y={rowY[i]} w={GX1 - GX0} h={rowY[i + 1] - rowY[i]} style={strip(frame, STRIP.list + i * 3, i % 2 ? 70 : -70, 30 + i * 10)} />
        ))}
        {/* suggested-next card */}
        <Slice x={GX0} y={rowY[3]} w={GX1 - GX0} h={2900 - rowY[3]} style={strip(frame, STRIP.suggest, 0, 60)} />
      </AbsoluteFill>
      {/* the survivor: Start training button */}
      <div style={{ position: 'absolute', left: btnX, top: btnY, width: 0, height: 0, zIndex: 30, opacity: btnOp, transform: `scale(${(pressScale * (1 + 0.06 * btnRelease) * (1.06 - 0.06 * enter)).toFixed(4)})`, filter: btnBlur > 0.2 ? `blur(${btnBlur.toFixed(2)}px)` : undefined }}>
        <div style={{ position: 'absolute', left: -420, top: -240, width: 840, height: 480, borderRadius: '50%', background: `radial-gradient(ellipse at center, ${alpha(L.light, 0.42)} 0%, ${alpha(L.light, 0.12)} 40%, ${alpha(L.light, 0)} 70%)`, opacity: btnCenter * bgDark }} />
        <div style={{ position: 'absolute', left: -(BTN.w * Z * btnScale) / 2, top: -(BTN.h * Z * btnScale) / 2, width: BTN.w * Z * btnScale, height: BTN.h * Z * btnScale, borderRadius: 999, overflow: 'hidden', boxShadow: `0 0 ${30 + 50 * btnCenter}px ${alpha(L.light, 0.2 + 0.45 * btnCenter * bgDark)}` }}>
          <Img src={screen('power')} style={{ position: 'absolute', left: -BTN.x * Z * btnScale, top: -BTN.y * Z * btnScale, width: PW * Z * btnScale, height: PH * Z * btnScale, maxWidth: 'none' }} />
        </div>
      </div>
      {tapOn && (
        <div style={{ position: 'absolute', left: BTN_C.x - 300 * Z * 0 - 70, top: BTN_C.y - 70, width: 140, height: 140, borderRadius: 70, zIndex: 40, border: `4px solid rgba(255,255,255,${(0.8 * (1 - tap)).toFixed(3)})`, background: `rgba(255,255,255,${(0.22 * (1 - tap)).toFixed(3)})`, transform: `scale(${(0.4 + 1.1 * tap).toFixed(3)})` }} />
      )}
      {frame >= LOGO_IN && (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', paddingBottom: 120 }}>
          <div style={{ transform: `scale(${(0.86 + 0.14 * logoP).toFixed(4)})`, textAlign: 'center' }}>
            <div style={{ ...type(132, 800), fontFamily: T.font, letterSpacing: '-0.045em', color: T.ink, opacity: Math.min(1, logoP * 1.4), filter: logoP < 0.995 ? `blur(${((1 - logoP) * 9).toFixed(2)}px)` : undefined, lineHeight: 1.0 }}>
              Download<br />now
            </div>
            <div style={{ marginTop: 44, display: 'inline-flex', alignItems: 'center', gap: 16, padding: '18px 34px', borderRadius: 999, background: L.light, color: '#fff', fontFamily: T.font, fontSize: 40, fontWeight: 700, letterSpacing: '-0.01em', boxShadow: `inset 0 1px 0 rgba(255,255,255,0.3), 0 0 60px ${alpha(L.light, 0.55)}`, opacity: Math.min(1, subP * 1.4), transform: `translateY(${((1 - subP) * 24).toFixed(2)}px)` }}>
              <svg width={34} height={34} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v12M6 11l6 6 6-6M5 20h14" /></svg>
              Start your next session
            </div>
          </div>
        </AbsoluteFill>
      )}
      <Vignette strength={0.12 + 0.45 * bgDark} inner={0.42} color="#000000" />
      <Grain opacity={0.05 + 0.03 * bgDark} blend="soft-light" />
      {dur > 0 ? null : null}
    </AbsoluteFill>
  );
};
