import React from 'react';
import { Img, staticFile } from 'remotion';
import { useScene, useStudio } from '../context';
import { SANS } from '../fonts';
import { display } from '../theme';
import { E, mix, prog, spr, SPR } from '../lib/anim';
import { Sfx } from '../effects/Sfx';
import type { ProductShot, Visual, WalkStep } from '../types';

/**
 * Product scenes from the shared screenshot folder (crates/vs/src/product.rs resolves the images).
 *  - walkthrough: one screen; a tilted 3D hero settles flat, then one camera + one spotlight glide
 *    between hotspots on cue words, with a cursor (desktop) or finger (mobile) and numbered callouts.
 *  - duo: the same product on a laptop and a phone together.
 *  - wall: a tilted, slowly scrolling wall of every screen, with a headline.
 */

type WV = Extract<Visual, { type: 'walkthrough' }>;
type DV = Extract<Visual, { type: 'duo' }>;
type LV = Extract<Visual, { type: 'wall' }>;
type Rect = { x: number; y: number; w: number; h: number };

const MOVE_IN = 4; // camera starts this many frames before the cue word
const MOVE = 20; // camera move length
const lerpRect = (a: Rect, b: Rect, p: number): Rect => ({ x: mix(a.x, b.x, p), y: mix(a.y, b.y, p), w: mix(a.w, b.w, p), h: mix(a.h, b.h, p) });

/** Box (0..1, relative to the screenshot or to the whole finished mockup) -> pixels in the displayed flat image. */
const boxToImg = (flat: ProductShot['flat'], W: number, H: number, b: [number, number, number, number]): Rect => {
  if (flat.screen && flat.rawW && flat.rawH) {
    const [sx, sy, sw, sh] = flat.screen;
    const SX = sx * W, SY = sy * H, SW = sw * W, SH = sh * H;
    // The device render covers its screen with the screenshot (centered cover crop).
    const ra = flat.rawW / flat.rawH;
    const [rw, rh] = ra > SW / SH ? [SH * ra, SH] : [SW, SW / ra];
    const rx = SX + (SW - rw) / 2, ry = SY + (SH - rh) / 2;
    const x0 = Math.max(SX, rx + b[0] * rw), y0 = Math.max(SY, ry + b[1] * rh);
    const x1 = Math.min(SX + SW, rx + (b[0] + b[2]) * rw), y1 = Math.min(SY + SH, ry + (b[1] + b[3]) * rh);
    return { x: x0, y: y0, w: Math.max(4, x1 - x0), h: Math.max(4, y1 - y0) };
  }
  return { x: b[0] * W, y: b[1] * H, w: b[2] * W, h: b[3] * H };
};

const Pill: React.FC<{ text: string; u: number; accent: string; surface: string; line: string; ink: string; style?: React.CSSProperties }> = ({ text, u, accent, surface, line, ink, style }) => (
  <div
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: u * 1.2,
      padding: `${u * 1.1}px ${u * 2.4}px`,
      borderRadius: 999,
      background: `${surface}EE`,
      border: `1px solid ${line}`,
      fontFamily: SANS,
      fontWeight: 680,
      fontSize: u * 2.9,
      color: ink,
      whiteSpace: 'nowrap',
      ...style,
    }}
  >
    <span style={{ width: u * 1.2, height: u * 1.2, borderRadius: 99, background: accent, boxShadow: `0 0 ${u * 2}px ${accent}` }} />
    {text}
  </div>
);

/** Arrow cursor, tip at (0,0). */
const Cursor: React.FC<{ size: number; press: number }> = ({ size, press }) => (
  <svg width={size} height={size * 1.4} viewBox="0 0 20 28" style={{ position: 'absolute', left: 0, top: 0, transform: `scale(${1 - press * 0.16})`, transformOrigin: '0 0', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.45))' }}>
    <path d="M1 1 L1 22 L6.5 16.8 L10.4 26 L14 24.4 L10.2 15.6 L17.5 15.4 Z" fill="#fff" stroke="#111" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

export const WalkthroughScene: React.FC<{ v: WV }> = ({ v }) => {
  const { frame, fps, dur, exit, cueFrame, speechFrame } = useScene();
  const { theme, layout } = useStudio();
  const shot = v.shot;
  if (!shot) return null;
  const u = layout.u;
  const s = layout.stage;
  const mobile = shot.cls === 'mobile';
  const f = shot.flat;
  const headH = v.title ? u * 8 : 0;
  const boxW = s.w;
  const boxH = s.h - headH;
  // Finished mockups carry transparent shadow padding: let it overflow a little.
  const k = Math.min(boxW / f.w, boxH / f.h) * (f.screen ? 1.04 : 1.1);
  const W = f.w * k;
  const H = f.h * k;
  const ox = s.x + (boxW - W) / 2;
  const oy = s.y + headH + (boxH - H) / 2;

  // ---- step timing: cue word, else spread over the narration; never closer than 0.5 s
  const steps: (WalkStep & { r?: Rect; t: number })[] = [];
  const raw = v.steps ?? [];
  raw.forEach((st, i) => {
    const fallback = speechFrame(raw.length ? (i + 0.25) / raw.length : 0);
    let t = cueFrame(st.cue, fallback);
    const prev = steps[steps.length - 1];
    t = Math.max(t, prev ? prev.t + fps * 0.5 : fps * 0.45);
    steps.push({ ...st, t, r: st.box ? boxToImg(f, W, H, st.box) : undefined });
  });
  const firstT = steps.length ? steps[0].t : dur;

  // ---- hero: a tilted 3D angle that settles into the flat view before the first zoom
  const angle = shot.angles[0];
  let heroLen = angle ? Math.min(firstT - MOVE_IN - 10, fps * 1.5, dur * 0.45) : 0;
  if (heroLen < fps * 0.5) heroLen = 0;
  const flatIn = heroLen ? prog(frame, heroLen - 8, heroLen + 12, E.out) : spr(frame, 0, fps, SPR.soft);

  // ---- camera + spotlight keyframes (image px); the spotlight morphs from hotspot to hotspot
  type Cam = { cx: number; cy: number; z: number; r: Rect | null; on: number };
  const clampC = (c: number, half: number, size: number) => (half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, c)));
  const camFor = (r: Rect): Cam => {
    const z = Math.max(1, Math.min(2.6, (boxW * 0.62) / r.w, (boxH * 0.56) / r.h));
    return { cx: clampC(r.x + r.w / 2, boxW / 2 / z, W), cy: clampC(r.y + r.h / 2, boxH / 2 / z, H), z, r, on: 1 };
  };
  const overview: Cam = { cx: W / 2, cy: H / 2, z: 1, r: null, on: 0 };
  const kfs: { t: number; cam: Cam }[] = [];
  steps.forEach((st) => st.r && kfs.push({ t: st.t, cam: camFor(st.r) }));
  const lastT = steps.length ? steps[steps.length - 1].t : 0;
  const pullBack = kfs.length > 0 && dur - lastT > fps * 2.6;
  if (pullBack) kfs.push({ t: dur - fps * 0.9, cam: overview });

  const cam: Cam = { ...overview };
  for (const kf of kfs) {
    const p = prog(frame, kf.t - MOVE_IN, kf.t - MOVE_IN + MOVE, E.inOut);
    if (p <= 0) break;
    cam.cx = mix(cam.cx, kf.cam.cx, p);
    cam.cy = mix(cam.cy, kf.cam.cy, p);
    cam.z = Math.exp(mix(Math.log(cam.z), Math.log(kf.cam.z), p));
    if (kf.cam.r) cam.r = cam.r && cam.on > 0.02 ? lerpRect(cam.r, kf.cam.r, p) : kf.cam.r;
    cam.on = mix(cam.on, kf.cam.on, p);
  }
  // A slow push-in while there is nothing to point at.
  const idle = kfs.length ? 0 : prog(frame, 0, dur, E.smooth);
  const z = cam.z * (1 + idle * 0.07);
  const tx = W / 2 - cam.cx * z;
  const ty = H / 2 - cam.cy * z;
  const toScreen = (x: number, y: number) => ({ x: ox + tx + x * z, y: oy + ty + y * z });

  const q = exit(10);
  const t = frame / fps;
  const glowX = 50 + Math.sin(t * 0.4) * 16;

  // ---- pointer: desktop cursor travels between targets; mobile finger appears at each tap
  const actSteps = steps.filter((st) => st.r && (st.action === 'tap' || st.action === 'click' || st.action === 'point'));
  let pointer: React.ReactNode = null;
  if (actSteps.length && !mobile) {
    let px = W * 0.86, py = H * 1.05; // enters from the lower right
    let press = 0;
    for (const st of actSteps) {
      const p = prog(frame, st.t - 2, st.t + 14, E.inOut);
      if (p <= 0) break;
      const tgt = { x: st.r!.x + st.r!.w * 0.5, y: st.r!.y + st.r!.h * 0.55 };
      px = mix(px, tgt.x, p);
      py = mix(py, tgt.y, p) - Math.sin(p * Math.PI) * H * 0.03; // slight arc
      if (st.action === 'click') press = Math.max(press, Math.max(0, 1 - Math.abs(frame - (st.t + 16)) / 4));
    }
    const vis = prog(frame, actSteps[0].t - 6, actSteps[0].t + 4) * (1 - q);
    const sp = toScreen(px, py);
    pointer = (
      <div style={{ position: 'absolute', left: sp.x, top: sp.y, opacity: vis }}>
        <Cursor size={u * 3.6} press={press} />
      </div>
    );
  }

  const ripples = actSteps
    .filter((st) => st.action !== 'point')
    .map((st, i) => {
      const at = st.t + 16;
      const lp = (frame - at) / 18;
      const appear = mobile ? prog(frame, st.t + 4, st.t + 12) * (1 - prog(frame, at + 16, at + 26)) : 0;
      if (lp > 1.2 && appear <= 0) return null;
      const c = toScreen(st.r!.x + st.r!.w * 0.5, st.r!.y + st.r!.h * 0.55);
      const press = mobile ? Math.max(0, 1 - Math.abs(frame - at) / 5) : 0;
      return (
        <React.Fragment key={i}>
          {mobile && appear > 0 && (
            <div
              style={{
                position: 'absolute',
                left: c.x - u * 2.6,
                top: c.y - u * 2.6,
                width: u * 5.2,
                height: u * 5.2,
                borderRadius: 99,
                background: 'rgba(255,255,255,0.55)',
                border: `${u * 0.35}px solid rgba(255,255,255,0.95)`,
                boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
                opacity: appear,
                transform: `scale(${1 - press * 0.22})`,
              }}
            />
          )}
          {lp >= 0 && lp <= 1.2 && (
            <div
              style={{
                position: 'absolute',
                left: c.x,
                top: c.y,
                width: u * 12,
                height: u * 12,
                marginLeft: -u * 6,
                marginTop: -u * 6,
                borderRadius: 99,
                border: `${u * 0.5}px solid ${theme.accent}`,
                opacity: Math.max(0, 1 - lp) * 0.9,
                transform: `scale(${0.2 + E.out(Math.min(1, lp)) * 0.9})`,
              }}
            />
          )}
        </React.Fragment>
      );
    });

  // ---- callouts: one chip per labelled step, below (or above) the spotlight
  const callouts = steps.map((st, i) => {
    if (!st.label) return null;
    const next = steps[i + 1]?.t ?? (pullBack ? dur - fps * 0.9 : dur);
    const a = spr(frame, st.t + 8, fps, SPR.pop);
    const out = prog(frame, next - MOVE_IN - 2, next - MOVE_IN + 6);
    const vis = Math.min(1, a) * (1 - out) * (1 - q);
    if (vis <= 0.01) return null;
    const fs = u * 3.1;
    const estW = st.label.length * fs * 0.56 + u * (v.numbered ? 9 : 5);
    let cx = s.x + s.w / 2;
    let cy = s.y + s.h * 0.86;
    let below = true;
    if (st.r) {
      const tl = toScreen(st.r.x, st.r.y);
      const br = toScreen(st.r.x + st.r.w, st.r.y + st.r.h);
      cx = (tl.x + br.x) / 2;
      below = br.y + u * 10 < s.y + s.h;
      cy = below ? br.y + u * 2.2 : tl.y - u * 2.2;
    }
    cx = Math.min(s.x + s.w - estW / 2 - u, Math.max(s.x + estW / 2 + u, cx));
    return (
      <div
        key={i}
        style={{
          position: 'absolute',
          left: cx,
          top: cy,
          transform: `translate(-50%, ${below ? 0 : -100}%) translateY(${(1 - a) * u * (below ? 3 : -3)}px) scale(${mix(0.85, 1, Math.min(1, a))})`,
          opacity: vis,
          display: 'flex',
          alignItems: 'center',
          gap: u * 1.3,
          padding: `${u * 1.2}px ${u * 2.4}px ${u * 1.2}px ${v.numbered ? u * 1.2 : u * 2.4}px`,
          borderRadius: u * 2,
          background: theme.ink,
          color: theme.bg,
          fontFamily: SANS,
          fontWeight: 720,
          fontSize: fs,
          whiteSpace: 'nowrap',
          boxShadow: `0 ${u}px ${u * 4}px rgba(0,0,0,0.45), 0 0 0 ${u * 0.3}px ${theme.accent}`,
        }}
      >
        {v.numbered && (
          <span style={{ width: u * 4.6, height: u * 4.6, borderRadius: 99, background: theme.accent, color: theme.onAccent, display: 'grid', placeItems: 'center', fontSize: u * 2.6, fontWeight: 800 }}>
            {i + 1}
          </span>
        )}
        {st.label}
      </div>
    );
  });

  // ---- spotlight (inside the camera so it sticks to the content)
  const r = cam.r;
  const ring = r ? Math.min(r.w, r.h) * 0.12 + u * 0.6 : 0;
  const spot = r && cam.on > 0.01 && (
    <>
      <div
        style={{
          position: 'absolute',
          left: r.x - u * 0.4,
          top: r.y - u * 0.4,
          width: r.w + u * 0.8,
          height: r.h + u * 0.8,
          borderRadius: ring,
          boxShadow: `0 0 0 ${Math.max(W, H) * 3}px rgba(4,6,14,${0.52 * cam.on})`,
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: r.x - u * 0.4,
          top: r.y - u * 0.4,
          width: r.w + u * 0.8,
          height: r.h + u * 0.8,
          borderRadius: ring,
          border: `${(u * 0.45) / z}px solid ${theme.accent}`,
          boxShadow: `0 0 ${(u * 3) / z}px ${theme.accent}AA, inset 0 0 ${(u * 2) / z}px ${theme.accent}55`,
          opacity: cam.on,
        }}
      />
    </>
  );

  const vx = s.x - u * 2;
  const vw = s.w + u * 4;
  const vy = s.y + headH - u;
  const vh = s.h - headH + u * 3;
  const heroK = angle ? Math.min(boxW / angle.w, boxH / angle.h) * 1.08 : 1;
  const heroEnter = spr(frame, 0, fps, SPR.soft);
  const bob = Math.sin(t * 1.3) * u * 0.5;

  return (
    <div style={{ position: 'absolute', inset: 0, opacity: 1 - q }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(60% 45% at ${glowX}% 38%, ${theme.accent}38, transparent 70%), radial-gradient(50% 40% at ${100 - glowX}% 75%, ${theme.accent2}2E, transparent 70%)`,
        }}
      />
      {v.title && (
        <div style={{ position: 'absolute', left: s.x, width: s.w, top: s.y, display: 'flex', justifyContent: 'center', opacity: spr(frame, 4, fps, SPR.snap), transform: `translateY(${(1 - spr(frame, 4, fps, SPR.snap)) * -u * 3}px)` }}>
          <Pill text={v.title} u={u} accent={theme.accent} surface={theme.surface} line={theme.line} ink={theme.ink} />
        </div>
      )}

      {/* camera viewport: zooms stay inside a rounded window above the captions */}
      <div style={{ position: 'absolute', inset: 0, clipPath: `inset(${vy}px ${layout.w - vx - vw}px ${layout.h - vy - vh}px ${vx}px round ${u * 3}px)` }}>
      {/* hero angle */}
      {angle && heroLen > 0 && flatIn < 1 && (
        <div style={{ position: 'absolute', left: s.x, top: s.y + headH, width: boxW, height: boxH, perspective: 2000 }}>
          <Img
            src={staticFile(angle.src)}
            style={{
              position: 'absolute',
              left: (boxW - angle.w * heroK) / 2,
              top: (boxH - angle.h * heroK) / 2,
              width: angle.w * heroK,
              height: angle.h * heroK,
              opacity: (1 - flatIn) * Math.min(1, heroEnter * 1.5),
              transform: `translateY(${(1 - heroEnter) * u * 16 + bob}px) rotateY(${(1 - heroEnter) * -16}deg) scale(${mix(0.88, 1, heroEnter) * mix(1, 1.06, flatIn)})`,
            }}
          />
        </div>
      )}

      {/* flat view under the camera */}
      <div
        style={{
          position: 'absolute',
          left: ox,
          top: oy,
          width: W,
          height: H,
          opacity: Math.min(1, flatIn * 1.3),
          transform: heroLen ? `perspective(2000px) rotateY(${(1 - flatIn) * 14}deg) scale(${mix(0.94, 1, flatIn)})` : `perspective(2200px) translateY(${(1 - flatIn) * u * 12}px) rotateX(${(1 - flatIn) * 16}deg) scale(${mix(0.88, 1, flatIn)})`,
        }}
      >
        <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${z})` }}>
          <Img src={staticFile(f.src)} style={{ position: 'absolute', inset: 0, width: W, height: H }} />
          {f.screen && f.raw && (
            // Full-resolution screenshot over the device's screen so zooms stay sharp.
            <div style={{ position: 'absolute', left: f.screen[0] * W, top: f.screen[1] * H, width: f.screen[2] * W, height: f.screen[3] * H, overflow: 'hidden', borderRadius: Math.min(f.screen[2] * W, f.screen[3] * H) * (mobile ? 0.06 : 0.008) }}>
              <Img src={staticFile(f.raw)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
          )}
          {spot}
        </div>
        {v.badge && (
          <div
            style={{
              position: 'absolute',
              right: W * 0.04,
              top: H * 0.02,
              padding: `${u * 0.8}px ${u * 2}px`,
              borderRadius: 999,
              background: theme.accent,
              color: theme.onAccent,
              fontFamily: SANS,
              fontWeight: 850,
              fontSize: u * 2.8,
              letterSpacing: u * 0.2,
              boxShadow: `0 0 ${u * 4}px ${theme.accent}`,
              transform: `scale(${spr(frame, (heroLen || 0) + 8, fps, SPR.pop)}) rotate(6deg)`,
            }}
          >
            {v.badge}
          </div>
        )}
      </div>

      </div>

      {ripples}
      {pointer}
      {callouts}

      <Sfx at={0} name="swoosh-soft" volume={0.3} />
      {steps.map((st, i) => (
        <React.Fragment key={i}>
          {st.r && <Sfx at={st.t - MOVE_IN} name="swoosh-air" volume={0.16} />}
          {st.label && <Sfx at={st.t + 8} name="pop" volume={0.22} />}
          {st.r && st.action === 'click' && <Sfx at={st.t + 15} name="mouse-click" volume={0.45} />}
          {st.r && st.action === 'tap' && <Sfx at={st.t + 15} name="click" volume={0.35} />}
        </React.Fragment>
      ))}
    </div>
  );
};

// ---------------------------------------------------------------- duo

export const DuoScene: React.FC<{ v: DV }> = ({ v }) => {
  const { frame, fps, exit } = useScene();
  const { theme, layout } = useStudio();
  const u = layout.u;
  const s = layout.stage;
  const headH = v.title ? u * 8 : 0;
  const top = s.y + headH;
  const bh = s.h - headH;
  const d = v.desktopShot?.flat;
  const m = v.mobileShot?.flat;
  const q = exit(10);
  const t = frame / fps;
  const a = spr(frame, 2, fps, SPR.soft);
  const b = spr(frame, 12, fps, SPR.snap);

  // Desktop takes the left ~80%; the phone stands in front of its right edge.
  let dW = 0, dH = 0, dX = 0, dY = 0, mW = 0, mH = 0, mX = 0, mY = 0;
  if (d) {
    const k = Math.min((s.w * (m ? 0.84 : 1)) / d.w, (bh * 0.92) / d.h);
    dW = d.w * k;
    dH = d.h * k;
    dX = s.x + (m ? s.w * 0.02 : (s.w - dW) / 2);
    dY = top + (bh - dH) / 2;
  }
  if (m) {
    const k = d ? (dH * 0.9) / m.h : Math.min(s.w / m.w, bh / m.h);
    mW = m.w * k;
    mH = m.h * k;
    mX = d ? Math.min(s.x + s.w - mW * 0.92, dX + dW - mW * 0.55) : s.x + (s.w - mW) / 2;
    mY = d ? dY + dH - mH * 0.94 : top + (bh - mH) / 2;
  }
  const drift = Math.sin(t * 0.5) * u * 0.8;

  return (
    <div style={{ position: 'absolute', inset: 0, opacity: 1 - q }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(55% 45% at 40% 45%, ${theme.accent}40, transparent 70%), radial-gradient(40% 35% at 75% 70%, ${theme.accent2}38, transparent 70%)` }} />
      {v.title && (
        <div style={{ position: 'absolute', left: s.x, width: s.w, top: s.y, display: 'flex', justifyContent: 'center', opacity: spr(frame, 4, fps), transform: `translateY(${(1 - spr(frame, 4, fps)) * -u * 3}px)` }}>
          <Pill text={v.title} u={u} accent={theme.accent} surface={theme.surface} line={theme.line} ink={theme.ink} />
        </div>
      )}
      {d && (
        <Img
          src={staticFile(d.src)}
          style={{
            position: 'absolute',
            left: dX,
            top: dY,
            width: dW,
            height: dH,
            opacity: Math.min(1, a * 1.4),
            transform: `perspective(2400px) translateY(${(1 - a) * u * 14 + drift}px) translateX(${-drift * 0.6}px) rotateX(${(1 - a) * 18}deg) scale(${mix(0.86, 1, a)})`,
          }}
        />
      )}
      {m && (
        <Img
          src={staticFile(m.src)}
          style={{
            position: 'absolute',
            left: mX,
            top: mY,
            width: mW,
            height: mH,
            opacity: Math.min(1, b * 1.3),
            transform: `translateX(${(1 - b) * s.w * 0.4 + drift * 0.8}px) translateY(${-drift * 0.5}px) rotate(${(1 - b) * 10}deg)`,
            filter: 'drop-shadow(0 20px 30px rgba(0,0,0,0.45))',
          }}
        />
      )}
      <Sfx at={2} name="swoosh-soft" volume={0.3} />
      {m && d && <Sfx at={12} name="whoosh" volume={0.3} />}
    </div>
  );
};

// ---------------------------------------------------------------- wall

export const WallScene: React.FC<{ v: LV }> = ({ v }) => {
  const { frame, fps, dur, exit } = useScene();
  const { theme, layout } = useStudio();
  const tiles = v.tiles ?? [];
  const u = layout.u;
  const q = exit(12);
  if (!tiles.length) return null;
  const cols = layout.vertical ? 7 : layout.w === layout.h ? 6 : 8;
  const spanW = layout.w * (layout.vertical ? 2.0 : 1.6);
  const spanH = layout.h * 1.9;
  const colW = spanW / cols;
  const gap = colW * 0.06;
  const tileW = colW - gap;
  const columns: (typeof tiles)[] = Array.from({ length: cols }, () => []);
  tiles.forEach((tl, i) => columns[i % cols].push(tl));
  columns.forEach((c, i) => c.length === 0 && c.push(tiles[i % tiles.length]));
  const travel = prog(frame, 0, dur, E.linear);
  const head = spr(frame, 8, fps, SPR.snap);
  const sub = spr(frame, 16, fps, SPR.snap);

  return (
    <div style={{ position: 'absolute', inset: 0, opacity: 1 - q, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: (layout.w - spanW) / 2,
          top: (layout.h - spanH) / 2,
          width: spanW,
          height: spanH,
          transform: `perspective(2600px) rotateX(24deg) rotateZ(-14deg) scale(${mix(1.08, 0.98, prog(frame, 0, dur, E.smooth))})`,
        }}
      >
        {columns.map((col, ci) => {
          const list = [...col, ...col, ...col, ...col];
          const colH = list.reduce((acc, tl) => acc + tileW * (tl.h / tl.w) + gap, 0);
          const dir = ci % 2 ? 1 : -1;
          const y = -colH * 0.25 + dir * travel * spanH * 0.12;
          return (
            <div key={ci} style={{ position: 'absolute', left: ci * colW, top: 0, width: tileW, transform: `translateY(${y}px)` }}>
              {list.map((tl, i) => {
                const a = spr(frame, 2 + ((ci * 3 + i) % 9) * 1.5, fps, SPR.soft);
                return (
                  <Img
                    key={i}
                    src={staticFile(tl.src)}
                    style={{ display: 'block', width: tileW, height: tileW * (tl.h / tl.w), marginBottom: gap, opacity: a, transform: `translateY(${(1 - a) * u * 8}px)` }}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
      {/* scrim so the headline reads */}
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(70% 40% at 50% ${layout.vertical ? 30 : 50}%, ${theme.bg}E6, ${theme.bg}80 60%, transparent 100%)`, opacity: v.title ? 1 : 0 }} />
      {v.title && (
        <div style={{ position: 'absolute', left: u * 6, right: u * 6, top: layout.vertical ? layout.h * 0.22 : layout.h * 0.36, textAlign: 'center', fontFamily: SANS }}>
          <div style={{ fontSize: u * (layout.vertical ? 8.5 : 7), fontWeight: 850, lineHeight: 1.04, letterSpacing: -u * 0.2, color: theme.ink, opacity: head, transform: `translateY(${(1 - head) * u * 5}px) scale(${mix(0.92, 1, head)})`, ...display(theme) }}>{v.title}</div>
          {v.subtitle && <div style={{ marginTop: u * 2, fontSize: u * 3.6, fontWeight: 560, color: theme.muted, opacity: sub, transform: `translateY(${(1 - sub) * u * 3}px)` }}>{v.subtitle}</div>}
        </div>
      )}
      <Sfx at={0} name="swoosh-deep" volume={0.3} />
      {v.title && <Sfx at={8} name="sparkle" volume={0.22} />}
    </div>
  );
};
