/**
 * `scene3d`: a real-time three.js scene (via @remotion/three), driven by the frame number only, so the
 * parallel render tabs agree. Presets:
 *   hero  – a floating device slab with the scene's `image` (a screenshot) on its face, studio light, glossy floor
 *   orbit – a glossy torus knot with orbiting spheres and coloured rim lights (launches, "the future of...")
 *   cubes – a wave over a field of columns (data, scale, infrastructure)
 *   globe – a wireframe globe with glowing points and arcs (networks, global reach)
 * Colours come from the theme. Use it when the topic is about a product reveal, scale, networks or tech;
 * once or twice per video, not every scene (WebGL frames cost more to render).
 */
import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useScene, useStudio } from '../context';
import { DISPLAY, SANS } from '../fonts';
import { display } from '../theme';
import type { Theme } from '../theme';
import type { Visual } from '../types';
import { E, prog, spr, SPR } from '../lib/anim';

type V3 = Extract<Visual, { type: 'scene3d' }>;

/** Loads a texture before the frame is captured. */
const useTexture = (src?: string) => {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  const [handle] = useState(() => (src ? delayRender(`texture ${src}`) : null));
  useEffect(() => {
    if (!src || handle == null) return;
    new THREE.TextureLoader().load(
      staticFile(src),
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        setTex(t);
        continueRender(handle);
      },
      undefined,
      () => continueRender(handle),
    );
  }, [src, handle]);
  return tex;
};

/** Camera; `far` > 1 pulls back (tall frames need more distance to fit the subject's width). */
const Far = React.createContext(1);
const Rig: React.FC<{ pos: [number, number, number]; look?: [number, number, number] }> = ({ pos, look = [0, 0, 0] }) => {
  const camera = useThree((s) => s.camera);
  const far = React.useContext(Far);
  useLayoutEffect(() => {
    camera.position.set(pos[0] * far, pos[1] * far, pos[2] * far);
    camera.lookAt(...look);
    camera.updateProjectionMatrix();
  }, [camera, pos, look, far]);
  return null;
};

const rounded = (w: number, h: number, r: number) => {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
};

const Floor: React.FC<{ color: string; y?: number }> = ({ color, y = -1.6 }) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow>
    <circleGeometry args={[9, 64]} />
    <meshStandardMaterial color={color} roughness={0.35} metalness={0.4} />
  </mesh>
);

const Hero: React.FC<{ t: number; th: Theme; tex: THREE.Texture | null; aspect: number }> = ({ t, th, tex, aspect }) => {
  // Phone-like slab; landscape screenshots get a wider slab.
  const [w, h] = aspect > 1 ? [2.9, 2.9 / aspect] : [1.45, 1.45 / Math.max(0.3, aspect)];
  const body = useMemo(() => new THREE.ExtrudeGeometry(rounded(w + 0.12, h + 0.12, 0.16), { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 16 }), [w, h]);
  const screen = useMemo(() => {
    const g = new THREE.ShapeGeometry(rounded(w, h, 0.11), 16);
    // ShapeGeometry UVs are in shape units: normalise to 0..1 for the texture.
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + w / 2) / w, (uv.getY(i) + h / 2) / h);
    return g;
  }, [w, h]);
  const intro = Math.min(1, t / 1.2);
  const ease = 1 - (1 - intro) ** 3;
  const rotY = -0.55 + ease * 0.4 + Math.sin(t * 0.6) * 0.12;
  const floatY = Math.sin(t * 1.1) * 0.06 + (1 - ease) * -0.8;
  return (
    <>
      <Rig pos={[0, 0.25, 6.2 - ease * 0.6]} look={[0, 0, 0]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[3, 4, 5]} intensity={2.2} castShadow />
      <pointLight position={[-3, 1, 2]} intensity={18} color={th.accent} distance={10} />
      <pointLight position={[3, -1, -2]} intensity={14} color={th.accent2} distance={10} />
      <group position={[0, floatY, 0]} rotation={[0.08, rotY, 0.02]}>
        <mesh geometry={body} position={[0, 0, -0.14]} castShadow>
          <meshPhysicalMaterial color={th.dark ? '#16181d' : '#e9e9ec'} metalness={0.85} roughness={0.25} clearcoat={1} clearcoatRoughness={0.1} />
        </mesh>
        <mesh geometry={screen} position={[0, 0, 0.02]}>
          {tex ? <meshBasicMaterial map={tex} toneMapped={false} /> : <meshStandardMaterial color={th.surface} emissive={th.accent} emissiveIntensity={0.15} />}
        </mesh>
      </group>
      <Floor color={th.bg2} y={-(h / 2) - 0.7} />
    </>
  );
};

const Orbit: React.FC<{ t: number; th: Theme }> = ({ t, th }) => {
  const knot = useMemo(() => new THREE.TorusKnotGeometry(0.9, 0.3, 220, 32), []);
  return (
    <>
      <Rig pos={[Math.sin(t * 0.25) * 1.2, 0.4, 5.6]} />
      <ambientLight intensity={0.2} />
      <pointLight position={[-3, 2, 3]} intensity={40} color={th.accent} distance={12} />
      <pointLight position={[3, -2, 2]} intensity={34} color={th.accent2} distance={12} />
      <directionalLight position={[0, 5, 2]} intensity={1.2} />
      <mesh geometry={knot} rotation={[t * 0.35, t * 0.5, 0]} scale={0.7 + 0.3 * Math.min(1, t / 0.9)}>
        <meshPhysicalMaterial color={th.dark ? '#202230' : '#f4f4f6'} metalness={0.6} roughness={0.18} clearcoat={1} iridescence={0.6} />
      </mesh>
      {Array.from({ length: 7 }, (_, i) => {
        const a = t * (0.6 + i * 0.07) + (i * Math.PI * 2) / 7;
        const r = 2 + (i % 3) * 0.35;
        return (
          <mesh key={i} position={[Math.cos(a) * r, Math.sin(a * 1.3) * 0.7, Math.sin(a) * r * 0.6]}>
            <sphereGeometry args={[0.07 + (i % 3) * 0.03, 24, 24]} />
            <meshBasicMaterial color={i % 2 ? th.accent : th.accent2} toneMapped={false} />
          </mesh>
        );
      })}
    </>
  );
};

const Cubes: React.FC<{ t: number; th: Theme }> = ({ t, th }) => {
  const N = 14;
  const mesh = useMemo(() => new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 1, 0.26), new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 }), N * N), []);
  const a = useMemo(() => new THREE.Color(th.accent), [th.accent]);
  const b = useMemo(() => new THREE.Color(th.accent2), [th.accent2]);
  const base = useMemo(() => new THREE.Color(th.surface2), [th.surface2]);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const x = (i - N / 2) * 0.32, z = (j - N / 2) * 0.32;
        const d = Math.hypot(x, z);
        const hgt = 0.15 + Math.max(0, Math.sin(d * 2.2 - t * 2.4)) * 1.3 * Math.min(1, t / 1);
        m.makeScale(1, hgt, 1).setPosition(x, hgt / 2 - 0.8, z);
        mesh.setMatrixAt(i * N + j, m);
        c.copy(base).lerp(hgt > 0.9 ? a : b, Math.min(1, hgt / 1.4));
        mesh.setColorAt(i * N + j, c);
      }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [t, mesh, a, b, base]);
  return (
    <>
      <Rig pos={[Math.cos(t * 0.15) * 5.2, 3.4, Math.sin(t * 0.15) * 5.2]} look={[0, -0.2, 0]} />
      <ambientLight intensity={0.45} />
      <directionalLight position={[4, 6, 3]} intensity={2.2} />
      <pointLight position={[0, 2.5, 0]} intensity={16} color={th.accent} distance={8} />
      <primitive object={mesh} />
    </>
  );
};

const Globe: React.FC<{ t: number; th: Theme }> = ({ t, th }) => {
  const pts = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const p: number[] = [];
    // Fibonacci sphere: evenly spread points, deterministic.
    const n = 900;
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.399963;
      p.push(Math.cos(a) * r * 1.6, y * 1.6, Math.sin(a) * r * 1.6);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    return g;
  }, []);
  const arcs = useMemo(
    () =>
      [[0.3, 0.2, 2.1, 0.9], [1.2, -0.4, 2.9, 0.5], [-0.9, 0.7, 0.4, -0.3], [2.4, 0.1, 4.0, -0.6], [-2.2, -0.5, -0.6, 0.6]].map(([a1, b1, a2, b2]) => {
        const v = (a: number, b: number) => new THREE.Vector3(Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)).multiplyScalar(1.6);
        const s = v(a1, b1), e = v(a2, b2);
        const mid = s.clone().add(e).normalize().multiplyScalar(2.3);
        return new THREE.QuadraticBezierCurve3(s, mid, e);
      }),
    [],
  );
  return (
    <>
      <Rig pos={[0, 0.3, 5.4]} />
      <ambientLight intensity={0.6} />
      <group rotation={[0.35, t * 0.3, 0]} scale={0.8 + 0.2 * Math.min(1, t / 1)}>
        <mesh>
          <sphereGeometry args={[1.58, 48, 48]} />
          <meshBasicMaterial color={th.bg2} transparent opacity={0.85} />
        </mesh>
        <mesh>
          <sphereGeometry args={[1.6, 24, 16]} />
          <meshBasicMaterial color={th.accent2} wireframe transparent opacity={0.18} />
        </mesh>
        <points geometry={pts}>
          <pointsMaterial color={th.accent2} size={0.025} sizeAttenuation transparent opacity={0.8} />
        </points>
        {arcs.map((c, i) => {
          const grow = Math.min(1, Math.max(0, (t - 0.4 - i * 0.35) / 1.2));
          if (grow <= 0) return null;
          const pts2 = c.getPoints(48).slice(0, Math.max(2, Math.round(48 * grow)));
          return (
            <mesh key={i}>
              <tubeGeometry args={[new THREE.CatmullRomCurve3(pts2), 48, 0.012, 6, false]} />
              <meshBasicMaterial color={th.accent} toneMapped={false} />
            </mesh>
          );
        })}
      </group>
    </>
  );
};

export const Scene3D: React.FC<{ v: V3 }> = ({ v }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { theme, layout } = useStudio();
  const { exit } = useScene();
  const t = frame / fps;
  const tex = useTexture(v.preset === 'hero' || !v.preset ? v.image : undefined);
  const aspect = tex?.image ? (tex.image as HTMLImageElement).width / Math.max(1, (tex.image as HTMLImageElement).height) : 0.48;
  const preset = v.preset ?? (v.image ? 'hero' : 'orbit');
  const u = layout.u;
  const head = spr(frame, 6, fps, SPR.snap);
  const sub = prog(frame, 16, 34, E.out);
  const out = 1 - exit(8);
  // Canvas covers the stage band; text sits above (vertical) or left (landscape).
  const textTop = layout.vertical;
  // Portrait: the horizontal field of view is narrow, so pull back (hero is tall already).
  const far = textTop ? (preset !== 'hero' ? 1.55 : aspect > 1 ? 1.12 + 0.12 * Math.min(1, aspect - 1) : 1) : 1;
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <AbsoluteFill style={{ background: `radial-gradient(70% 55% at 50% ${textTop ? 58 : 50}%, ${theme.bg2} 0%, transparent 75%)` }} />
      <ThreeCanvas width={width} height={height} camera={{ fov: textTop ? 42 : 34, position: [0, 0, 6] }} gl={{ antialias: true, preserveDrawingBuffer: true }} style={{ position: 'absolute', inset: 0, transform: textTop ? `translateY(${height * (preset === 'hero' ? -0.03 : 0.07)}px)` : `translateX(${width * 0.14}px)` }}>
        <Far.Provider value={far}>
          {preset === 'hero' && <Hero t={t} th={theme} tex={tex} aspect={aspect} />}
          {preset === 'orbit' && <Orbit t={t} th={theme} />}
          {preset === 'cubes' && <Cubes t={t} th={theme} />}
          {preset === 'globe' && <Globe t={t} th={theme} />}
        </Far.Provider>
      </ThreeCanvas>
      {(v.title || v.kicker) && (
        <div
          style={{
            position: 'absolute',
            left: textTop ? u * 6 : u * 8,
            right: textTop ? u * 6 : undefined,
            top: textTop ? layout.h * 0.1 : undefined,
            bottom: textTop ? undefined : layout.h * 0.3,
            maxWidth: textTop ? undefined : layout.w * 0.42,
            textAlign: textTop ? 'center' : 'left',
          }}
        >
          {v.kicker && <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: u * 2.4, letterSpacing: '0.14em', textTransform: 'uppercase', color: theme.accent, opacity: head, marginBottom: u * 1.4 }}>{v.kicker}</div>}
          {v.title && (
            <div style={{ fontFamily: DISPLAY, fontWeight: 850, fontSize: u * (textTop ? 7.6 : 6.6), lineHeight: 1.02, letterSpacing: '-0.035em', color: theme.ink, opacity: head, transform: `translateY(${(1 - head) * u * 4}px)`, ...display(theme) }}>
              {v.title}
            </div>
          )}
          {v.subtitle && <div style={{ marginTop: u * 2, fontFamily: SANS, fontWeight: 500, fontSize: u * 3.2, lineHeight: 1.3, color: theme.muted, opacity: sub }}>{v.subtitle}</div>}
        </div>
      )}
    </AbsoluteFill>
  );
};
