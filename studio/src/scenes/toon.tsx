/**
 * `toon`: a cel-shaded 3D cartoon shot (ink outlines, chunky people, crowds, sets), described by data in
 * project.json. One scene = one set and cast; `shots` cut the camera on spoken words. Everything is posed
 * from the frame number, so the parallel render tabs agree. Pieces: src/toon/{brush,actors,world}.ts.
 */
import React, { useEffect, useLayoutEffect, useMemo } from 'react';
import { AbsoluteFill, Img, staticFile, useVideoConfig } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useScene, useStudio } from '../context';
import type { Visual } from '../types';
import { Brush, pick, rnd, type P3 } from '../toon/brush';
import { drawActor, extra, outfitOf, type Act, type Hold, type Mood, type Outfit } from '../toon/actors';
import { buildSet, prop, PROP_H, PROPS, ship, type PropName, type SetName } from '../toon/world';

type V = Extract<Visual, { type: 'toon' }>;
export type ToonActor = { id?: string; look?: string; at?: [number, number]; to?: [number, number]; face?: 'camera' | 'left' | 'right' | 'away' | number | string; act?: Act; mood?: Mood; hold?: Hold; outfit?: Outfit };
export type ToonShot = { cue?: string; cam?: 'establish' | 'wide' | 'medium' | 'close' | 'extreme' | 'low' | 'top' | 'over' | 'crane' | 'orbit' | 'push' | 'pull' | 'track' | 'insert'; focus?: string; do?: Record<string, Act>; mood?: Record<string, Mood>; shake?: boolean };
export type ToonProp = { id?: string; kind: string; at?: [number, number]; y?: number; face?: number; size?: number };

const SKY: Record<string, { top: string; low: string; sun: string; sunI: number; amb: string; ambI: number; dir: P3 }> = {
  day: { top: '#7cb8d8', low: '#f4e7c3', sun: '#fff0cf', sunI: 2.5, amb: '#cfd8e6', ambI: 2.40, dir: [6, 10, 7] },
  dawn: { top: '#8fa9cf', low: '#fbd3a8', sun: '#ffd7a0', sunI: 2.4, amb: '#d6c8d8', ambI: 2.17, dir: [9, 5, 5] },
  dusk: { top: '#5b4a86', low: '#f79a5a', sun: '#ffb070', sunI: 2.5, amb: '#b9a3c9', ambI: 2.02, dir: [-9, 4.5, 6] },
  night: { top: '#111b3f', low: '#33477f', sun: '#9fb6ff', sunI: 1.25, amb: '#6f86c9', ambI: 1.78, dir: [-5, 9, 6] },
  grey: { top: '#8d989e', low: '#cfd2c8', sun: '#e9ecec', sunI: 1.8, amb: '#b7c2c9', ambI: 2.48, dir: [3, 10, 6] },
  indoor: { top: '#3a2a20', low: '#5a4030', sun: '#ffdba8', sunI: 2, amb: '#c9b6a6', ambI: 2.09, dir: [3.4, 6, 7] },
};
const SET_ALIAS: Record<string, SetName> = { stonetown: 'pwani', ruins: 'magofu', homestead: 'kijiji', palace: 'hall', throne: 'hall', cathedral: 'church', village: 'street', town: 'street', market: 'street', battlefield: 'field', camp: 'camp', house: 'room', bedroom: 'room', inn: 'tavern', ocean: 'sea', ship: 'sea', port: 'harbor', egypt: 'desert', pyramid: 'desert', rome: 'temple', greece: 'temple', snow: 'ice', arctic: 'ice', mine: 'cave', tomb: 'cave', workshop: 'lab', skyline: 'city' };
const SETS: SetName[] = ['gate', 'castle', 'street', 'room', 'hall', 'church', 'field', 'forest', 'city', 'sea', 'harbor', 'desert', 'temple', 'ice', 'cave', 'camp', 'tavern', 'lab', 'kijiji', 'savanna', 'pwani', 'magofu', 'zimbabwe'];
const setOf = (s?: string): SetName => (SETS.includes(s as SetName) ? (s as SetName) : SET_ALIAS[s ?? ''] ?? 'field');

const ease = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 99991; return h; };

type Placed = { id: string; o: Outfit; a: ToonActor; seed: number; from: [number, number]; to: [number, number]; h: number };

const Stage: React.FC<{ v: V; t: number; dur: number; shot: ToonShot; k: number; st: number; mouth: number; seed: number; aspect: number; index: number; acts: Record<string, Act>; moods: Record<string, Mood> }> = ({ v, t, dur, shot, k, st, mouth, seed, aspect, index, acts, moods }) => {
  const { camera, scene } = useThree();
  const name = setOf(v.set);
  const w = useMemo(() => {
    const still = new Brush(), live = new Brush();
    const time = v.time && SKY[v.time] ? v.time : undefined;
    const info = buildSet(still, name, seed, time === 'night' || time === 'dusk');
    still.flush();
    const sky = SKY[time ?? (info.indoor ? 'indoor' : 'day')];
    // the city is a model seen from the air: people would be giants in it
    const aerial = name === 'city';
    const n = v.cast?.length ?? 0;
    const cast: Placed[] = (aerial ? [] : v.cast ?? []).map((a, i) => {
      const from = a.at ?? [(i - (n - 1) / 2) * 1.15, 0];
      const o = outfitOf(a.look, a.outfit);
      return { id: a.id ?? a.look ?? `a${i}`, o, a, seed: i * 3.1 + seed, from, to: a.to ?? from, h: 1.75 * (o.size ?? 1) };
    });
    const props = (v.props ?? []).filter((p) => (PROPS as readonly string[]).includes(p.kind)).map((p, i) => ({ ...p, id: p.id ?? p.kind, kind: p.kind as PropName, at: p.at ?? ([2.2 + i * 1.3, -0.8] as [number, number]) }));
    // crowd: jittered grid, so people never stand inside each other
    const c = aerial ? undefined : v.crowd, area = info.crowd, people: { x: number; z: number; o: Outfit; seed: number }[] = [];
    if (c) {
      const want = Math.min(140, c.count ?? 30), cols = Math.max(2, Math.floor((area.hx * 2) / 0.8));
      const rows = Math.max(1, Math.floor(Math.abs(area.z1 - area.z0) / 0.9));
      const cells = Array.from({ length: cols * rows }, (_, i) => i).sort((a, b) => (rnd(a + seed) + Math.floor(a / cols) * 0.12) - (rnd(b + seed) + Math.floor(b / cols) * 0.12));
      for (const i of cells) {
        if (people.length >= want) break;
        const x = -area.hx + ((i % cols) + 0.5) * ((area.hx * 2) / cols) + (rnd(i + 3) - 0.5) * 0.3;
        const z = area.z0 + (Math.sign(area.z1 - area.z0) * (Math.floor(i / cols) + 0.5) * Math.abs(area.z1 - area.z0)) / rows + (rnd(i + 8) - 0.5) * 0.35;
        if (Math.abs(x) < (area.aisle ?? 0) || cast.some((p) => Math.hypot(p.from[0] - x, p.from[1] - z) < 0.9) || props.some((p) => Math.hypot(p.at[0] - x, p.at[1] - z) < 1.3 * (p.size ?? 1))) continue;
        people.push({ x, z, o: extra(v.era ?? info.era, c.look, i * 13 + seed), seed: i });
      }
    }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(110, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: new THREE.Color(sky.top) }, b: { value: new THREE.Color(sky.low) } }, vertexShader: 'varying float y; void main(){ y = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 a, b; varying float y; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(-.02, .42, y)), 1.);\n#include <colorspace_fragment>\n}' }));
    const sun = new THREE.DirectionalLight(sky.sun, sky.sunI);
    sun.position.set(sky.dir[0] * 2, sky.dir[1] * 2, sky.dir[2] * 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 70 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
    const amb = new THREE.HemisphereLight(sky.amb, '#b79a78', sky.ambI);
    const lamps = [0, 1].map(() => new THREE.PointLight('#ffa040', 0, 9, 1.6));
    return { still, live, info, sky, cast, props, people, objs: [dome, sun, sun.target, amb, ...lamps, still.group, live.group] as THREE.Object3D[], lamps, dome, night: time === 'night' };
  }, [v, name, seed]);

  useEffect(() => () => { w.still.dispose(); w.live.dispose(); w.dome.geometry.dispose(); (w.dome.material as THREE.Material).dispose(); }, [w]);
  useLayoutEffect(() => {
    w.objs.forEach((o) => scene.add(o));
    scene.fog = new THREE.Fog(w.sky.low, w.info.indoor ? 60 : 34, w.info.indoor ? 120 : 105);
    return () => w.objs.forEach((o) => scene.remove(o));
  }, [scene, w]);

  useLayoutEffect(() => {
    const b = w.live, lights: P3[] = [];
    w.still.time.value = b.time.value = t;
    const deck = w.info.deck ?? 0;
    const go = ease(t / Math.max(1, dur * 0.85));
    const spot = (p: Placed): [number, number] => [p.from[0] + (p.to[0] - p.from[0]) * go, p.from[1] + (p.to[1] - p.from[1]) * go];
    const at = new Map(w.cast.map((p) => [p.id, spot(p)]));
    const focusActors = w.cast.filter((p) => p.id === shot.focus);
    const target = focusActors[0] ?? w.cast[0];
    const isProp = w.props.find((p) => p.id === shot.focus) ?? (shot.cam === 'insert' ? w.props[0] : undefined);
    const tight = ['close', 'extreme'].includes(shot.cam ?? '');

    // ---- people
    if (deck) { b.push().move(0, deck - 0.6 + Math.sin(t * 1.2) * 0.07, 0).turn(Math.sin(t * 1.0) * 0.02, 0, Math.sin(t * 0.8) * 0.02); ship(b, t); b.pop(); }
    const lift = deck ? deck + Math.sin(t * 1.2) * 0.07 : 0;
    const yaw = new Map<string, number>();
    for (const p of w.cast) {
      const [x, z] = at.get(p.id)!;
      const moving = go > 0.001 && go < 0.999 && Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) > 0.2;
      const act: Act = moving && !acts[p.id] ? (p.a.act === 'run' ? 'run' : 'walk') : acts[p.id] ?? (p.a.act === 'walk' || p.a.act === 'run' ? (p.a.to ? 'idle' : p.a.act) : p.a.act) ?? 'idle';
      const f = p.a.face;
      const other = typeof f === 'string' ? at.get(f) : undefined;
      let face = typeof f === 'number' ? (f * Math.PI) / 180 : f === 'left' ? -1.2 : f === 'right' ? 1.2 : f === 'away' ? Math.PI : other ? Math.atan2(other[0] - x, other[1] - z) : -x * 0.12;
      if (moving && Math.abs(p.to[0] - p.from[0]) + Math.abs(p.to[1] - p.from[1]) > 0.2) face = Math.atan2(p.to[0] - p.from[0], p.to[1] - p.from[1]);
      // people talking to each other cheat towards the lens, as on a stage
      if (other && !moving) face = Math.max(-1.25, Math.min(1.25, face));
      if (tight && p === target && f !== 'away') face = Math.max(-0.7, Math.min(0.7, face));
      yaw.set(p.id, face);
      b.push().move(x, lift, z).turn(0, face, 0);
      drawActor(b, p.o, { act, mood: moods[p.id] ?? p.a.mood, hold: p.a.hold, mouth, seed: p.seed }, t);
      if (p.a.hold && ['torch', 'candle', 'lantern'].includes(p.a.hold)) { b.move(-0.5, 2.1, 1.1); lights.push(b.at()); }
      b.pop();
    }
    const c = v.crowd;
    w.people.forEach((p, i) => {
      const act = c?.act ?? 'idle';
      const walk = act === 'walk' || act === 'run';
      const face = c?.face === 'away' ? Math.PI : c?.face === 'left' ? -1.4 : c?.face === 'right' ? 1.4 : walk ? (i % 2 ? 0 : Math.PI) : -p.x * 0.09;
      const v0 = walk ? (act === 'run' ? 2.2 : 0.8) * t : 0;
      const span = Math.abs(w.info.crowd.z1 - w.info.crowd.z0);
      const z = walk ? w.info.crowd.z0 - ((((w.info.crowd.z0 - p.z + (Math.cos(face) > 0 ? -v0 : v0)) % span) + span) % span) : p.z;
      const wait = rnd(p.seed) * 0.5;
      const a: Act = act === 'cheer' || act === 'angry' ? (rnd(p.seed + 2) > 0.3 ? act : 'idle') : act === 'talk' ? (rnd(p.seed + 2) > 0.5 ? 'talk' : 'idle') : act;
      const hold = c?.hold && rnd(p.seed + 4) < (c.holdShare ?? 0.18) ? c.hold : undefined;
      b.push().move(p.x, lift, z).turn(0, face + (rnd(p.seed + 6) - 0.5) * 0.5, 0);
      drawActor(b, p.o, { act: a, mood: c?.mood, hold, seed: p.seed + wait, detail: false }, t);
      if (hold === 'torch' && lights.length < 2) { b.move(-0.4, 2.2, 0.8); lights.push(b.at()); }
      b.pop();
    });
    for (const p of w.props) {
      const l = prop(b, p.kind, p.at[0], (p.y ?? 0) + (p.kind === 'ship' ? 0 : lift), p.at[1], ((p.face ?? 0) * Math.PI) / 180, t, p.size ?? 1);
      if (l) lights.unshift(l);
    }

    // ---- sky and weather
    if (!w.info.indoor) {
      if (w.night) {
        for (let i = 0; i < 70; i++) { const a = -2 + rnd(i) * 4, e = 0.12 + rnd(i + 99) * 0.9; const tw = 0.55 + 0.2 * Math.sin(t * 3 + i); b.put('ball', [Math.sin(a) * Math.cos(e) * 95, Math.sin(e) * 95, -Math.cos(a) * Math.cos(e) * 95], [tw, tw, tw], '#ffffff', { glow: 1, line: 0 }); }
        b.put('ball', [-26, 36, -80], [11, 11, 2], '#fdf6d8', { glow: 1, line: 0 });
      } else {
        for (let i = 0; i < 7; i++) { const x = ((i * 27 + t * 0.7) % 170) - 85, y = 24 + rnd(i + seed) * 15; for (let j = 0; j < 4; j++) b.put('ball', [x + (j - 1.5) * 5, y + (j % 2) * 1.6, -86], [9, 4.4, 1], v.time === 'grey' ? '#dcdfdc' : v.time === 'dusk' ? '#ffc59a' : '#fffaf0', { glow: 0.8, line: 0 }); }
      }
    }
    const wx = v.weather;
    if (wx) for (let i = 0; i < 170; i++) {
      const fall = wx === 'rain' ? 11 : wx === 'confetti' ? 1.8 : wx === 'embers' ? -1.3 : 1.1;
      const x = (rnd(i) - 0.5) * 15 + Math.sin(t * 0.8 + i) * (wx === 'rain' ? 0 : 0.4), z = 4.5 - rnd(i + 40) * 14;
      const y = (((rnd(i + 80) * 8 - t * fall * (0.7 + rnd(i + 7) * 0.6)) % 8) + 8) % 8;
      const col = wx === 'rain' ? '#cfe3f2' : wx === 'snow' ? '#ffffff' : wx === 'ash' ? '#5b5650' : wx === 'embers' ? '#ff9a3c' : pick(['#e4572e', '#f0b541', '#2f9a8f', '#f4efe2', '#c86fc9'], i);
      b.put(wx === 'confetti' ? 'box' : 'ball', [x, y, z], wx === 'rain' ? [0.012, 0.34, 0.012] : wx === 'confetti' ? [0.1, 0.06, 0.01] : [0.055, 0.055, 0.055], col, { glow: 0.9, line: 0, rot: wx === 'confetti' ? [t * 4 + i, t * 3 + i, 0] : undefined });
    }

    // ---- camera
    const vert = aspect < 1;
    const cam = camera as THREE.PerspectiveCamera;
    const fov = vert ? 46 : 32;
    const tan = Math.tan((fov * Math.PI) / 360);
    const fit = (wide: number, high: number) => Math.max(high / 2 / tan, wide / 2 / (tan * aspect));
    const xs = at.size ? [...at.values()] : w.props.map((p) => p.at);
    const cx = xs.length ? xs.reduce((s, p) => s + p[0], 0) / xs.length : 0, cz = xs.length ? xs.reduce((s, p) => s + p[1], 0) / xs.length : -2;
    const spread = xs.length ? Math.max(...xs.map((p) => Math.abs(p[0] - cx))) * 2.3 + (at.size ? 0 : 1.5) : 3;
    const side = rnd(index * 7 + st * 3 + seed) > 0.5 ? 1 : -1;
    let pos: P3, look: P3, f = fov;
    const tp = target ? at.get(target.id)! : [cx, cz];
    const th = target?.h ?? 1.75;
    const kind = name === 'city' ? 'establish' : shot.cam ?? (st === 0 ? 'wide' : 'medium');
    // `ang` = degrees round the subject, 0 = straight on
    const from = (c0: P3, d: number, ang: number, el: number): P3 => [c0[0] + Math.sin(ang) * Math.cos(el) * d, c0[1] + Math.sin(el) * d, c0[2] + Math.cos(ang) * Math.cos(el) * d];
    if (isProp && kind !== 'establish' && kind !== 'wide') {
      const h = (PROP_H[isProp.kind] ?? 1) * (isProp.size ?? 1);
      look = [isProp.at[0], (isProp.y ?? 0) + (isProp.kind === 'ship' ? 0 : lift) + h * 0.48, isProp.at[1]];
      pos = from(look, fit(h * 1.9, h * 1.75) * (1.1 - 0.16 * k), side * (0.35 - 0.25 * k), 0.24);
    } else switch (kind) {
      case 'establish': { const [p0, l0] = w.info.view; const e = ease(k); pos = [p0[0] * (1 - 0.35 * e) * side, p0[1] * (1.12 - 0.3 * e), p0[2] * (vert ? 1.18 : 1) * (1.05 - 0.14 * e)]; look = l0; f = fov + 6; break; }
      case 'close': look = [tp[0], th * 0.785 + lift, tp[1]]; pos = from(look, fit(0.98, 1.12) * (1.08 - 0.1 * k), (yaw.get(target?.id ?? '') ?? 0) * 0.55 + side * 0.22, 0.03); break;
      case 'extreme': look = [tp[0], th * 0.81 + lift, tp[1]]; pos = from(look, fit(0.74, 0.7) * (1.06 - 0.1 * k), (yaw.get(target?.id ?? '') ?? 0) * 0.75, 0.0); break;
      case 'low': look = [tp[0], th * 0.72 + lift, tp[1]]; pos = from(look, fit(1.5, 2.5) * (1.05 - 0.1 * k), side * 0.4, -0.16); pos[1] = Math.max(0.28 + lift, pos[1]); break;
      case 'top': look = [cx, 0.5 + lift, cz - 0.6]; pos = from(look, fit(spread + 3, 5) * (1 + 0.1 * k), side * 0.25, 0.95); break;
      case 'over': { const o = w.cast.find((p) => p !== target); const op = o ? at.get(o.id)! : [tp[0] + 1, tp[1] + 1]; const a = Math.atan2(op[0] - tp[0], Math.max(0.35, op[1] - tp[1] + 0.9)); look = [tp[0] * 0.7 + op[0] * 0.3, 1.3 + lift, tp[1]]; pos = from(look, fit(1.7, 1.9) * (1.05 - 0.08 * k), Math.max(-0.95, Math.min(0.95, a)), 0.12); break; }
      case 'crane': { const e = ease(k); look = [cx, 1.1 + lift + (1 - e) * 1.4, cz - (1 - e) * 2]; pos = from(look, fit(spread + 2.2, 3.4) * (1.5 - 0.5 * e), side * 0.35 * (1 - e), 0.62 - 0.5 * e); break; }
      case 'orbit': look = [cx, 1.05 + lift, cz]; pos = from(look, fit(spread + 1.9, 2.9), side * (-0.65 + 1.3 * k), 0.14); break;
      case 'pull': look = [cx, 1.15 + lift, cz]; pos = from(look, fit(spread + 1.4 + 2.6 * ease(k), 2.3 + 3 * ease(k)), side * 0.12, 0.08 + 0.12 * k); break;
      case 'push': look = [tp[0], th * (0.62 + 0.15 * ease(k)) + lift, tp[1]]; pos = from(look, fit(3.2 - 1.9 * ease(k), 3.6 - 2.2 * ease(k)), side * 0.16 * (1 - k), 0.08); break;
      case 'track': look = [tp[0] + side * (0.6 - 1.2 * k) * (target?.a.to ? 0 : 1), 1.05 + lift, tp[1]]; pos = from(look, fit(2.6, 2.7), side * 0.3, 0.07); break;
      case 'medium': { const c0 = target && shot.focus ? tp : [cx, cz]; const wd = target && shot.focus ? 1.5 : spread + 1.3; look = [c0[0], th * 0.66 + lift, c0[1]]; pos = from(look, fit(wd, 1.75) * (1.06 - 0.08 * k), side * 0.2, 0.05); break; }
      default: look = [cx, 1.35 + lift, cz - 0.8]; pos = from(look, fit(Math.max(spread + 2, vert ? 2.9 : 6.4), 3.9) * (1.08 - 0.12 * ease(k)), side * (0.2 - 0.14 * k), 0.16);
    }
    // vertical frames: keep the subject above the captions
    if (vert) { const d = Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2]); const dy = d * tan * 0.1; look = [look[0], look[1] - dy, look[2]]; pos = [pos[0], pos[1] - dy * 0.6, pos[2]]; }
    const bx = w.info.box;
    if (bx) { const free = pos; pos = [Math.max(-bx[0], Math.min(bx[0], pos[0])), Math.min(bx[1], pos[1]), Math.min(bx[2], pos[2])];
      // a wall stopped the camera: widen the lens instead, by as much as the lost distance
      const far = (p: P3) => Math.hypot(p[0] - look[0], p[1] - look[1], p[2] - look[2]);
      f = Math.min(72, (Math.atan(Math.tan((f * Math.PI) / 360) * Math.max(1, far(free) / Math.max(0.5, far(pos)))) * 360) / Math.PI);
    }
    // nobody from a crowd inside the lens
    pos[1] = Math.max(0.25 + (deck ? 0.6 : 0), pos[1]);
    const shake = shot.shake ? 0.035 * Math.exp(-((k * 6) % 3)) : 0.006;
    cam.fov = f; cam.near = 0.08; cam.far = 240; cam.aspect = aspect;
    cam.position.set(pos[0] + Math.sin(t * (shot.shake ? 43 : 1.1)) * shake, pos[1] + Math.cos(t * (shot.shake ? 37 : 0.9)) * shake, pos[2]);
    cam.lookAt(...look);
    cam.updateProjectionMatrix();
    w.lamps.forEach((l, i) => { const p = lights[i]; l.intensity = p ? (w.night || w.info.indoor || v.time === 'dusk' ? 3.2 : 1.2) * (1 + 0.12 * Math.sin(t * 15 + i * 2)) : 0; if (p) l.position.set(...p); });
    b.flush();
  }, [w, t, dur, shot, k, st, mouth, aspect, camera, acts, moods, v, index, seed]);
  return null;
};

/** A framed real photograph that swings in on its cue word, over the (dimmed) cartoon, and leaves again. */
const Photo: React.FC<{ p: NonNullable<V['photo']> }> = ({ p }) => {
  const { layout } = useStudio();
  const { frame, fps, dur, cueFrame } = useScene();
  const start = Math.max(0, cueFrame(p.cue, dur * 0.35) - 3), end = Math.min(dur, start + (p.secs ?? 3.2) * fps);
  if (!p.image || frame < start || frame > end) return null;
  const u = layout.u, k = (frame - start) / Math.max(1, end - start);
  const inn = ease((frame - start) / 9), out = end >= dur - 2 ? 1 : ease((end - frame) / 7), on = inn * out;
  return (
    <AbsoluteFill style={{ background: `rgba(24,14,8,${0.5 * on})`, alignItems: 'center' }}>
      <div style={{ position: 'absolute', top: layout.h * (layout.vertical ? 0.17 : 0.09), opacity: on, transform: `translateY(${(1 - inn) * u * 40}px) rotate(${-2 - (1 - inn) * 9}deg) scale(${1 + 0.03 * k})`, background: '#f7efdc', padding: u * 2, paddingBottom: u * 1.6, boxShadow: `0 ${u * 2}px ${u * 6}px rgba(0,0,0,0.5)`, border: `${u * 0.5}px solid #2a211b` }}>
        <Img src={staticFile(p.image)} style={{ display: 'block', maxWidth: layout.w * (layout.vertical ? 0.78 : 0.6), maxHeight: layout.h * (layout.vertical ? 0.4 : 0.58), minHeight: layout.h * 0.2, objectFit: 'contain' }} />
        {p.caption && <div style={{ width: 0, minWidth: '100%', marginTop: u * 1.4, textAlign: 'center', fontFamily: '"Fraunces Variable", Georgia, serif', fontStyle: 'italic', fontWeight: 700, fontSize: u * 4, lineHeight: 1.15, color: '#2a211b' }}>{p.caption}</div>}
      </div>
    </AbsoluteFill>
  );
};

export const ToonScene: React.FC<{ v: V }> = ({ v }) => {
  const { width, height } = useVideoConfig();
  const { timeline, layout } = useStudio();
  const { scene, frame, fps, dur, cueFrame } = useScene();
  const shots: ToonShot[] = useMemo(() => (v.shots?.length ? v.shots : [{ cam: 'wide' }, { cam: 'push' }]), [v.shots]);
  // a shot starts on its cue word, or at an even share of the scene; never earlier than the one before it
  const starts: number[] = [];
  shots.forEach((s, i) => starts.push(i === 0 ? 0 : Math.max(starts[i - 1] + 10, cueFrame(s.cue, (dur * i) / shots.length) - 3)));
  let n = 0;
  while (n + 1 < shots.length && frame >= starts[n + 1]) n++;
  const end = Math.min(dur, starts[n + 1] ?? dur);
  const k = Math.min(1, (frame - starts[n]) / Math.max(1, end - starts[n]));
  const [acts, moods] = useMemo(() => [Object.assign({}, ...shots.slice(0, n + 1).map((s) => s.do ?? {})), Object.assign({}, ...shots.slice(0, n + 1).map((s) => s.mood ?? {}))], [shots, n]);
  const mouth = Math.min(1, (timeline.mouth?.[Math.round(scene.start * fps + frame)] ?? 0) * 1.15);
  // the same set keeps its houses and trees through the whole video
  const seed = hash(timeline.id + (v.set ?? '')) % 997;
  const u = layout.u;
  const lab = Math.min(1, frame / 8);
  return (
    <AbsoluteFill style={{ background: '#2a211b' }}>
      <ThreeCanvas width={width} height={height} flat shadows="percentage" camera={{ fov: 40, position: [0, 2, 9] }} gl={{ antialias: true, preserveDrawingBuffer: true }}>
        <Stage v={v} t={frame / fps} dur={dur / fps} shot={shots[n]} k={k} st={n} mouth={mouth} seed={seed} aspect={width / height} index={scene.index} acts={acts} moods={moods} />
      </ThreeCanvas>
      <AbsoluteFill style={{ background: 'radial-gradient(75% 75% at 50% 46%, transparent 55%, rgba(38,20,8,0.22) 100%)' }} />
      {v.photo && <Photo p={v.photo} />}
      {v.label && (
        <div style={{ position: 'absolute', left: u * 6, top: layout.vertical ? layout.h * 0.09 : u * 7, fontFamily: '"Fraunces Variable", Georgia, serif', fontStyle: 'italic', fontWeight: 700, fontSize: u * 6.4, color: '#fff6df', opacity: lab, transform: `translateY(${(1 - lab) * u * 2}px)`, textShadow: `0 ${u * 0.3}px 0 #1a110b, 0 0 ${u * 2.4}px rgba(20,10,4,0.75)`, maxWidth: layout.w * 0.8, lineHeight: 1.05 }}>
          {v.label}
        </div>
      )}
    </AbsoluteFill>
  );
};
