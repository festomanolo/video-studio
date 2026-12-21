/**
 * Drawing core of the toon engine. Everything on screen (walls, crowds, faces, flames) is one of a few unit
 * shapes, collected per shape into an InstancedMesh with an inverted-hull ink outline sharing its matrices:
 * a street with 100 people is ~30 draw calls. Nothing reads a clock or Math.random, so parallel tabs agree.
 */
import * as THREE from 'three';

export type P3 = [number, number, number];
export type Shape = 'box' | 'ball' | 'cyl' | 'cone' | 'cap' | 'tunic' | 'robe' | 'roof' | 'dome' | 'ring' | 'smile' | 'flame' | 'pyramid' | 'arch' | 'disc' | 'hull' | 'blade';
/** Surface patterns, drawn in the shader in the object's own units (metres). */
export const PAT = { none: 0, brick: 1, cobble: 2, plank: 3, tile: 4, water: 5, sand: 6, mail: 7 } as const;
export type Pat = keyof typeof PAT;

const lathe = (pts: [number, number][], seg = 18) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const extrude = (s: THREE.Shape, depth: number, curve = 8) => {
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: curve });
  g.translate(0, 0, -depth / 2);
  return g;
};

const make = (k: Shape): THREE.BufferGeometry => {
  switch (k) {
    case 'box': return new THREE.BoxGeometry(1, 1, 1);
    case 'ball': return new THREE.SphereGeometry(0.5, 22, 16);
    case 'cyl': return new THREE.CylinderGeometry(0.5, 0.5, 1, 18);
    case 'cone': return new THREE.ConeGeometry(0.5, 1, 18);
    case 'cap': return new THREE.CapsuleGeometry(0.5, 1, 6, 14).scale(1, 0.5, 1);
    // origin at the hem, 1 unit tall
    case 'tunic': return lathe([[0, 0], [0.5, 0], [0.52, 0.06], [0.45, 0.45], [0.42, 0.7], [0.3, 0.93], [0.14, 1], [0, 1]]);
    case 'robe': return lathe([[0, 0], [0.56, 0], [0.58, 0.04], [0.44, 0.4], [0.38, 0.72], [0.28, 0.94], [0.12, 1], [0, 1]]);
    case 'roof': {
      const s = new THREE.Shape();
      s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0, 1); s.closePath();
      return extrude(s, 1);
    }
    case 'dome': return new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    case 'ring': return new THREE.TorusGeometry(0.5, 0.07, 8, 24);
    case 'smile': return new THREE.TorusGeometry(0.5, 0.09, 6, 14, Math.PI).rotateZ(Math.PI);
    case 'flame': return lathe([[0, 0], [0.32, 0.08], [0.46, 0.28], [0.36, 0.55], [0.14, 0.82], [0, 1]], 12);
    case 'pyramid': return new THREE.ConeGeometry(0.7071, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0).toNonIndexed();
    case 'arch': {
      // pointed gothic opening, 1 wide, 1 tall, base at y=0
      const s = new THREE.Shape();
      s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0.5, 0.55);
      s.quadraticCurveTo(0.46, 0.85, 0, 1); s.quadraticCurveTo(-0.46, 0.85, -0.5, 0.55); s.closePath();
      return extrude(s, 1, 10);
    }
    case 'disc': return new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
    case 'hull': {
      // boat hull: length along x (1), deck at y=0, keel at -1
      const s = new THREE.Shape();
      s.moveTo(-0.5, 0.12); s.lineTo(0.5, 0.2); s.quadraticCurveTo(0.44, -0.75, 0.26, -1); s.lineTo(-0.3, -1); s.quadraticCurveTo(-0.46, -0.7, -0.5, 0.12);
      const g = extrude(s, 1, 10);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        p.setZ(i, p.getZ(i) * (1 - Math.abs(x * 1.7) ** 3 * 0.9 * (x > 0 ? 1 : 0.55)) * (1 - 0.45 * Math.max(0, -y)));
      }
      g.computeVertexNormals();
      return g;
    }
    case 'blade': {
      const s = new THREE.Shape();
      s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0.42, 0.85); s.lineTo(0, 1); s.lineTo(-0.42, 0.85); s.closePath();
      return extrude(s, 1);
    }
  }
};

/** Normals averaged over coincident points, so the outline hull stays closed at hard corners. */
const withHull = (g: THREE.BufferGeometry) => {
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const sum = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) {
    const v = sum.get(key(i)) ?? new THREE.Vector3();
    v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i);
    sum.set(key(i), v);
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) sum.get(key(i))!.clone().normalize().toArray(out, i * 3);
  g.setAttribute('hullNormal', new THREE.BufferAttribute(out, 3));
  return g;
};

const gradient = () => {
  const px = new Uint8Array([105, 105, 175, 255, 255].flatMap((v) => [v, v, v, 255]));
  const t = new THREE.DataTexture(px, 5, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
};

const PATTERN = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ink(float d, float w){ float a = fwidth(d) + 1e-4; return (1. - smoothstep(w, w + a, d)) * clamp(1.3 - a * 9., 0., 1.); }
vec3 surface(vec3 c, float pat, vec2 q, float time){
  if (pat < .5) return c;
  if (pat < 1.5) { vec2 s = q / vec2(.95, .46); s.x += .5 * mod(floor(s.y), 2.); vec2 i = floor(s), f = fract(s);
    float d = min(min(f.x, 1. - f.x) * .95, min(f.y, 1. - f.y) * .46);
    return mix(c * (.95 + .1 * h21(i)), c * .74, ink(d, .012)); }
  if (pat < 2.5) { vec2 s = q * 1.9, i = floor(s), f = fract(s); float a = 9., b = 9.; float id = 0.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 o = .5 + .32 * (vec2(h21(i + g), h21(i + g + 7.7)) - .5) * 2.;
      float d = length(g + o - f); if (d < a) { b = a; a = d; id = h21(i + g + 3.1); } else if (d < b) b = d; }
    return mix(c * (.92 + .14 * id), c * .7, ink(b - a, .06)); }
  if (pat < 3.5) { float s = q.x / .34; float d = min(fract(s), 1. - fract(s)) * .34;
    return mix(c * (.93 + .12 * h21(vec2(floor(s), 2.))), c * .6, ink(d, .012)); }
  if (pat < 4.5) { vec2 s = q / vec2(.34, .3); s.x += .5 * mod(floor(s.y), 2.); vec2 i = floor(s), f = fract(s);
    float d = min(abs(f.y - .12 - .5 * pow(abs(f.x - .5) * 2., 2.)) * .3, min(f.x, 1. - f.x) * .34 + step(f.y, .4) * .1);
    return mix(c * (.9 + .16 * h21(i)), c * .68, ink(d, .012)); }
  if (pat < 5.5) { vec2 s = q * .55 + vec2(time * .12, 0.); float w = sin(s.x * 2.1 + sin(s.y * 1.7 + time * .6)) + sin(s.y * 3.1 + sin(s.x * 1.3 - time * .5));
    float a = fwidth(w) + 1e-4; float k = clamp(1.2 - a * 1.4, 0., 1.); return mix(c, mix(c, vec3(1.), .55), smoothstep(1.45, 1.45 + a, w) * k) * (1. - .1 * smoothstep(.2, .2 + a, -w) * k); }
  if (pat < 6.5) { float w = sin(q.x * .9 + sin(q.y * 1.4) * 1.2 + q.y * 2.6); return c * (1. - .07 * smoothstep(.55, .75, w)); }
  vec2 s = q / .07; s.x += .5 * mod(floor(s.y), 2.); return mix(c, c * .7, ink((length(fract(s) - .5) - .3) * .07, .008));
}`;

const fillMaterial = (map: THREE.Texture, uTime: { value: number }) => {
  const m = new THREE.MeshToonMaterial({ gradientMap: map, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aFx; varying vec3 vFx; varying vec2 vQ;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFx = aFx;
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 lp = position * sc, an = abs(normal);
        vQ = an.y > .6 ? lp.xz : (an.x > .6 ? lp.zy : lp.xy);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFx; varying vec2 vQ; uniform float uTime;\n${PATTERN}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = surface(diffuseColor.rgb, vFx.x, vQ, uTime);')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb, vFx.y);\n#include <opaque_fragment>');
  };
  return m;
};

const inkMaterial = (color: string) => {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aFx; attribute vec3 hullNormal;')
      // width follows distance, so lines stay about the same weight on screen, with a floor and a cap
      .replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.);
        vec3 hn = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * (hullNormal / max(vec3(1e-6), vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)))));
        mvPosition.xyz += hn * aFx.z * clamp(-mvPosition.z * .0026, .0025, .045);
        if (aFx.z < .01) mvPosition.z += 1e5;
        gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
};

type Bin = { m: number[]; c: number[]; fx: number[]; n: number };
type Opt = { rot?: P3; pat?: Pat; glow?: number; line?: number };
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpC = new THREE.Color();
const colors = new Map<string, THREE.Color>();
const col = (c: string) => {
  let v = colors.get(c);
  if (!v) colors.set(c, (v = new THREE.Color(c)));
  return v;
};

/** A canvas-like API: push/move/turn/pop a transform, `put` unit shapes into it, `flush` once per frame. */
export class Brush {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private bins = new Map<Shape, Bin>();
  private meshes = new Map<Shape, { fill: THREE.InstancedMesh; ink: THREE.InstancedMesh; cap: number }>();
  private stack: THREE.Matrix4[] = [];
  private cur = new THREE.Matrix4();
  private map = gradient();
  private fillMat = fillMaterial(this.map, this.time);
  private inkMat = inkMaterial('#1a110b');

  push() { this.stack.push(this.cur.clone()); return this; }
  pop() { this.cur = this.stack.pop() ?? new THREE.Matrix4(); return this; }
  move(x: number, y: number, z: number) { this.cur.multiply(tmpM.makeTranslation(x, y, z)); return this; }
  turn(x: number, y: number, z: number) { this.cur.multiply(tmpM.makeRotationFromEuler(tmpE.set(x, y, z))); return this; }
  size(s: number) { this.cur.multiply(tmpM.makeScale(s, s, s)); return this; }
  /** Current origin in world space (for lights on torches). */
  at(): P3 { return [this.cur.elements[12], this.cur.elements[13], this.cur.elements[14]]; }

  put(shape: Shape, pos: P3, size: P3, color: string, o: Opt = {}) {
    let b = this.bins.get(shape);
    if (!b) this.bins.set(shape, (b = { m: [], c: [], fx: [], n: 0 }));
    tmpM.compose(tmpP.set(...pos), o.rot ? tmpQ.setFromEuler(tmpE.set(...o.rot)) : tmpQ.identity(), tmpS.set(...size));
    tmpM.premultiply(this.cur);
    const e = tmpM.elements;
    for (let i = 0; i < 16; i++) b.m.push(e[i]);
    tmpC.copy(col(color));
    b.c.push(tmpC.r, tmpC.g, tmpC.b);
    b.fx.push(PAT[o.pat ?? 'none'], o.glow ?? 0, o.line ?? 1);
    b.n++;
    return this;
  }

  flush() {
    for (const [k, m] of this.meshes) if (!this.bins.get(k)?.n) m.fill.count = m.ink.count = 0;
    for (const [k, b] of this.bins) {
      if (!b.n) continue;
      let m = this.meshes.get(k);
      if (!m || m.cap < b.n) {
        if (m) { this.group.remove(m.fill, m.ink); m.fill.geometry.dispose(); }
        const cap = Math.ceil(b.n * 1.3) + 8;
        const g = withHull(make(k));
        const fill = new THREE.InstancedMesh(g, this.fillMat, cap);
        fill.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        g.setAttribute('aFx', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
        const ink = new THREE.InstancedMesh(g, this.inkMat, 1);
        ink.instanceMatrix = fill.instanceMatrix;
        fill.frustumCulled = ink.frustumCulled = false;
        fill.castShadow = fill.receiveShadow = true;
        this.group.add(fill, ink);
        this.meshes.set(k, (m = { fill, ink, cap }));
      }
      m.fill.count = m.ink.count = b.n;
      (m.fill.instanceMatrix.array as Float32Array).set(b.m);
      (m.fill.instanceColor!.array as Float32Array).set(b.c);
      const fx = m.fill.geometry.attributes.aFx as THREE.InstancedBufferAttribute;
      (fx.array as Float32Array).set(b.fx);
      m.fill.instanceMatrix.needsUpdate = m.fill.instanceColor!.needsUpdate = fx.needsUpdate = true;
      b.m.length = b.c.length = b.fx.length = b.n = 0;
    }
    this.cur.identity();
    this.stack.length = 0;
  }

  dispose() {
    for (const m of this.meshes.values()) { m.fill.geometry.dispose(); m.fill.dispose(); }
    this.fillMat.dispose(); this.inkMat.dispose(); this.map.dispose();
  }
}

/** Seeded 0..1. */
export const rnd = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const pick = <T,>(list: readonly T[], n: number): T => list[Math.floor(rnd(n) * list.length) % list.length];
