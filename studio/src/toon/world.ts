/** Sets and props. People stand near the origin; the camera looks from +z towards -z. */
import { Brush, pick, rnd, type P3, type Pat } from './brush';
import { flame } from './actors';

export type SetName = 'gate' | 'castle' | 'street' | 'room' | 'hall' | 'church' | 'field' | 'forest' | 'city' | 'sea' | 'harbor' | 'desert' | 'temple' | 'ice' | 'cave' | 'camp' | 'tavern' | 'lab' | 'kijiji' | 'savanna' | 'pwani' | 'magofu' | 'zimbabwe';
export type SetInfo = {
  era: string;
  /** Where a crowd stands: centre x half-width, z near, z far; `aisle` keeps the middle free. */
  crowd: { hx: number; z0: number; z1: number; aisle?: number };
  /** Overview shot: camera position and target. */
  view: [P3, P3];
  indoor?: boolean;
  /** Camera limits [x, y, z], so it never passes through walls, houses or trees. */
  box?: [number, number, number];
  deck?: number;
};

const STONE = '#dcc795', STONE2 = '#c9b27f', WOOD = '#7a4a2a', DARK = '#4a2d1b', IRON = '#3b3f46';
const PLASTER = ['#eadcb8', '#e6c9a0', '#dfae86', '#e8d6c0', '#d8c69a'];
const ROOFS = ['#b5492f', '#c25a35', '#a23f2d', '#b8603c'];
const SHUT = ['#2f6f73', '#8d2436', '#3a5fa0', '#4f7a3c', '#6b3f78'];

const ground = (b: Brush, c: string, pat: Pat) => b.put('box', [0, -0.25, 0], [160, 0.5, 160], c, { pat, line: 0 });
const win = (b: Brush, x: number, y: number, z: number, s: number, lit: boolean, shut?: string) => {
  b.put('box', [x, y, z], [0.7 * s, 0.9 * s, 0.1], DARK).put('box', [x, y, z + 0.04], [0.54 * s, 0.74 * s, 0.08], lit ? '#ffd873' : '#3a4654', { glow: lit ? 0.9 : 0, line: 0 });
  b.put('box', [x, y, z + 0.09], [0.04, 0.74 * s, 0.02], DARK, { line: 0 }).put('box', [x, y, z + 0.09], [0.54 * s, 0.04, 0.02], DARK, { line: 0 });
  if (shut) for (const k of [-1, 1]) b.put('box', [x + k * 0.55 * s, y, z + 0.04], [0.34 * s, 0.92 * s, 0.06], shut, { pat: 'plank' });
};
const slit = (b: Brush, x: number, y: number, z: number) => b.put('arch', [x, y, z], [0.5, 1.2, 0.16], '#2b2119');
const crenels = (b: Brush, x0: number, x1: number, y: number, z: number, d: number, c: string) => {
  const n = Math.max(2, Math.round((x1 - x0) / 1.1));
  for (let i = 0; i < n; i++) b.put('box', [x0 + ((i + 0.5) * (x1 - x0)) / n, y + 0.32, z], [((x1 - x0) / n) * 0.58, 0.65, d], c);
};
export const tower = (b: Brush, x: number, z: number, r: number, h: number, c: string, roof?: string) => {
  b.put('cyl', [x, h / 2, z], [r * 2, h, r * 2], c, { pat: 'brick' }).put('cyl', [x, h + 0.2, z], [r * 2.3, 0.5, r * 2.3], c);
  if (roof) b.put('cone', [x, h + 0.4 + r * 1.3, z], [r * 2.7, r * 2.7, r * 2.7], roof);
  else for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.put('box', [x + Math.sin(a) * r, h + 0.7, z + Math.cos(a) * r], [r * 0.42, 0.6, r * 0.42], c, { rot: [0, a, 0] }); }
  slit(b, x, h * 0.6, z + r * 0.97);
};
/** A half-timbered house, front towards +z. */
export const house = (b: Brush, w: number, h: number, d: number, seed: number, lit: boolean, door = true) => {
  const c = pick(PLASTER, seed), beam = '#6b3f26', sh = pick(SHUT, seed + 1);
  b.put('box', [0, h / 2, 0], [w, h, d], c);
  b.put('box', [0, 0.3, 0], [w + 0.08, 0.6, d + 0.08], STONE2, { pat: 'brick' });
  for (const y of [h * 0.5, h - 0.08]) b.put('box', [0, y, d / 2], [w + 0.06, 0.16, 0.12], beam);
  for (const x of [-w / 2 + 0.07, w / 2 - 0.07]) b.put('box', [x, h / 2, d / 2], [0.16, h, 0.12], beam);
  if (rnd(seed + 4) > 0.35) for (const k of [-1, 1]) b.put('box', [k * w * 0.36, h * 0.75, d / 2 + 0.02], [0.12, h * 0.46, 0.07], beam, { rot: [0, 0, k * 0.5] });
  win(b, 0, h * 0.75, d / 2, 0.95, lit && rnd(seed + 2) > 0.3, sh);
  if (door) b.put('box', [-w * 0.2, 1.02, d / 2], [0.98, 2.04, 0.14], pick(SHUT, seed + 5), { pat: 'plank' }).put('ball', [-w * 0.2 + 0.34, 1, d / 2 + 0.1], [0.1, 0.1, 0.1], '#e0b03c');
  if (w > 2.6) win(b, w * 0.27, h * 0.29, d / 2, 0.75, lit && rnd(seed + 3) > 0.5, sh);
  b.put('roof', [0, h, 0], [w * 1.18, w * 0.62, d * 1.12], pick(ROOFS, seed + 6), { pat: 'tile' });
};
const tree = (b: Brush, x: number, z: number, s: number, seed: number, pine = false, snow = false) => {
  b.put('cyl', [x, 0.7 * s, z], [0.32 * s, 1.4 * s, 0.32 * s], '#6b4426');
  if (pine) for (let i = 0; i < 3; i++) b.put('cone', [x, (1.6 + i * 0.85) * s, z], [(2.1 - i * 0.55) * s, 1.4 * s, (2.1 - i * 0.55) * s], snow ? '#dfeaf0' : i % 2 ? '#3f7345' : '#37683f');
  else for (let i = 0; i < 4; i++) b.put('ball', [x + (rnd(seed + i) - 0.5) * 1.1 * s, (1.9 + rnd(seed + i + 9) * 0.8) * s, z + (rnd(seed + i + 4) - 0.5) * s], [1.5 * s, 1.35 * s, 1.5 * s], pick(['#6fa447', '#5f9440', '#7db04f'], seed + i));
};
const hills = (b: Brush, c: string, n = 9, y = -3, r = 26) => { for (let i = 0; i < n; i++) { const a = -1.35 + (i / (n - 1)) * 2.7; b.put('ball', [Math.sin(a) * 58, y, -Math.cos(a) * 58], [r + rnd(i) * 14, 9 + rnd(i + 5) * 8, 18], c, { line: 1 }); } };
const pillar = (b: Brush, x: number, z: number, h: number, r: number, c: string) => { b.put('cyl', [x, h / 2, z], [r * 2, h, r * 2], c); b.put('box', [x, 0.15, z], [r * 2.7, 0.3, r * 2.7], c).put('box', [x, h, z], [r * 2.8, 0.35, r * 2.8], c); };
const banner = (b: Brush, x: number, y: number, z: number, c: string) => { b.put('box', [x, y, z], [0.95, 2.2, 0.05], c).put('box', [x, y + 1.1, z + 0.02], [1.15, 0.1, 0.1], '#c79a3a').put('box', [x, y + 0.1, z + 0.04], [0.14, 0.9, 0.02], '#f3e4b5', { line: 0 }).put('box', [x, y + 0.25, z + 0.04], [0.5, 0.14, 0.02], '#f3e4b5', { line: 0 }); };
const walls = (b: Brush, w: number, h: number, d: number, c: string, pat: Pat, floor: string, fp: Pat, z = 0) => {
  b.put('box', [0, -0.25, z], [w, 0.5, d], floor, { pat: fp, line: 0 });
  b.put('box', [0, h / 2, z - d / 2], [w, h, 0.3], c, { pat }).put('box', [-w / 2, h / 2, z], [0.3, h, d], c, { pat }).put('box', [w / 2, h / 2, z], [0.3, h, d], c, { pat });
  b.put('box', [0, h / 2, z + d / 2], [w, h, 0.3], c, { pat, line: 0 });
};

// ---- African buildings and trees (kijiji, savanna, pwani, magofu, zimbabwe)
const acacia = (b: Brush, x: number, z: number, s: number) => {
  b.put('cyl', [x, 1.2 * s, z], [0.24 * s, 2.6 * s, 0.24 * s], '#6b4a2c', { rot: [0, 0, 0.1] });
  for (const [dx, y, w] of [[0, 2.7, 3.6], [0.8, 3.05, 2.3], [-0.9, 2.95, 2.1]]) b.put('ball', [x + dx * s, y * s, z], [w * s, 0.6 * s, w * 0.8 * s], '#7f9440');
};
const baobab = (b: Brush, x: number, z: number, s: number) => {
  b.put('cyl', [x, 2.2 * s, z], [2.3 * s, 4.4 * s, 2.3 * s], '#a5866a').put('ball', [x, 4.4 * s, z], [2.4 * s, 1.3 * s, 2.4 * s], '#a5866a', { line: 0.4 });
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; b.put('cyl', [x + Math.cos(a) * 1.35 * s, 5.4 * s, z + Math.sin(a) * 1.2 * s], [0.3 * s, 2.4 * s, 0.3 * s], '#a5866a', { rot: [Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8] }).put('ball', [x + Math.cos(a) * 2.4 * s, 6.4 * s, z + Math.sin(a) * 2.1 * s], [1.5 * s, 0.7 * s, 1.4 * s], '#6f9440'); }
};
const palm = (b: Brush, x: number, z: number, s: number) => {
  b.put('cyl', [x, 1.9 * s, z], [0.26 * s, 3.8 * s, 0.26 * s], '#8a6a44', { rot: [0, 0, 0.08] });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; b.put('ball', [x - 0.15 * s + Math.cos(a) * 0.95 * s, 3.65 * s, z + Math.sin(a) * 0.95 * s], [1.9 * s, 0.13 * s, 0.46 * s], '#4f9440', { rot: [0, -a, -0.4] }); }
};
/** Round mud hut with a thatched cone, door towards +z. */
const hut = (b: Brush) => {
  b.put('cyl', [0, 1.05, 0], [3, 2.1, 3], '#b9774a').put('cyl', [0, 0.45, 0], [3.04, 0.3, 3.04], '#e6cf9a', { line: 0.4 });
  b.put('arch', [0, 0, 1.44], [0.95, 1.75, 0.2], '#3a2519').put('cone', [0, 3, 0], [4.3, 2.2, 4.3], '#d0a54f').put('cone', [0, 3.55, 0], [2.7, 1.45, 2.7], '#c0923f', { line: 0.5 });
};
/** Flat-roofed Swahili coral house with a carved door, front towards +z. */
const coral = (b: Brush, w: number, h: number, d: number, seed: number, lit: boolean) => {
  b.put('box', [0, h / 2, 0], [w, h, d], pick(['#f3ead6', '#eadcc0', '#f0e2cc'], seed)); crenels(b, -w / 2, w / 2, h, d / 2 - 0.15, 0.3, '#f3ead6');
  b.put('box', [0, 1.3, d / 2], [1.7, 2.6, 0.12], '#8a5a2f').put('box', [0, 1.15, d / 2 + 0.06], [1.3, 2.3, 0.1], '#5b3416', { pat: 'plank' }).put('box', [0, 1.15, d / 2 + 0.12], [0.08, 2.3, 0.05], '#e0b03c', { line: 0.3 });
  for (const k of [-1, 1]) { b.put('arch', [k * w * 0.27, h * 0.62, d / 2], [0.7, 1.15, 0.14], lit ? '#ffd873' : '#2f6f73', { glow: lit ? 0.8 : 0 }); for (let i = 0; i < 3; i++) b.put('ball', [k * 0.4, 0.75 + i * 0.6, d / 2 + 0.13], [0.09, 0.09, 0.06], '#e0b03c', { line: 0 }); }
};
/** Lateen-sailed dhow, bow towards +x. */
const dhow = (b: Brush, t: number) => {
  b.put('hull', [0, 0.35, 0], [6, 1.3, 1.8], '#8a5a33', { pat: 'plank' }).put('cyl', [0.3, 2.6, 0], [0.14, 4.6, 0.14], '#5b3a22', { rot: [0, 0, -0.1] });
  b.put('cyl', [0.1, 3.7, 0.1], [0.09, 5.8, 0.09], '#5b3a22', { rot: [0, 0, 0.75] }).put('blade', [0.5, 1.2, 0.12], [3.1, 4, 0.14 + Math.sin(t * 1.4) * 0.03], '#f4ead2', { rot: [0, 0, 0.32] });
};

export const buildSet = (b: Brush, name: SetName, seed: number, night: boolean): SetInfo => {
  const std: SetInfo = { era: 'medieval', crowd: { hx: 6, z0: -2.4, z1: -9, aisle: 0 }, view: [[7, 6.5, 13], [0, 1.6, -5]] };
  switch (name) {
    case 'gate': case 'castle': {
      const c = name === 'castle' ? '#b9bcc0' : STONE, z = -13;
      ground(b, '#cdb788', 'cobble');
      b.put('box', [0, 5.5, z], [13, 11, 2], c, { pat: 'brick' });
      for (const x of [-14, 14]) b.put('box', [x, 4, z - 0.4], [17, 8, 1.6], c, { pat: 'brick' });
      crenels(b, -6.5, 6.5, 11, z + 0.6, 0.7, c); crenels(b, -22, -6.8, 8, z, 0.7, c); crenels(b, 6.8, 22, 8, z, 0.7, c);
      for (const x of [-7, 7]) tower(b, x, z + 0.5, 1.5, 12.5, c, name === 'castle' ? undefined : '#8a4a33');
      b.put('arch', [0, 0.6, z + 1], [5, 6.4, 0.7], '#a8905e').put('arch', [0, 0.6, z + 1.2], [4, 5.6, 0.6], WOOD, { pat: 'plank' });
      for (const y of [1.6, 3.1]) b.put('box', [0, y, z + 1.52], [3.9, 0.16, 0.06], IRON);
      for (const x of [-0.45, 0.45]) b.put('ring', [x, 2.3, z + 1.58], [0.5, 0.5, 0.8], IRON);
      b.put('box', [0, 2.8, z + 1.5], [0.06, 5, 0.06], DARK, { line: 0 });
      for (let i = 0; i < 3; i++) b.put('box', [0, 0.1 + i * 0.2, z + 3 - i * 0.6], [9 - i, 0.2, 1.6], '#e4d3a4', { pat: 'brick' });
      for (const x of [-4.4, 4.4]) for (const y of [3, 6.4]) slit(b, x, y, z + 1);
      for (const x of [-16, -11, 11, 16]) slit(b, x, 4, z + 0.42);
      b.put('ring', [0, 8.8, z + 1.05], [1.7, 1.7, 2], '#a8905e').put('disc', [0, 8.8, z + 1.0], [1.5, 0.1, 1.5], '#7fa6b5', { rot: [Math.PI / 2, 0, 0], glow: night ? 0.5 : 0 });
      for (const x of [-3.4, 3.4]) banner(b, x, 6.6, z + 1.08, '#8d2436');
      return { ...std, crowd: { hx: 6.5, z0: -2.2, z1: -9.2, aisle: 0 }, view: [[5, 8, 11], [0, 3.6, -12]] };
    }
    case 'street': case 'harbor': {
      ground(b, name === 'harbor' ? '#b99b6d' : '#c4b08a', name === 'harbor' ? 'plank' : 'cobble');
      for (let i = 0; i < 8; i++) for (const k of name === 'harbor' ? [-1] : [-1, 1]) {
        const w = 3.3 + rnd(seed + i * 3 + k) * 1.1, h = 4.6 + rnd(seed + i * 5 + k) * 2.2;
        b.push().move(k * 5.6, 0, 5 - i * 4.3).turn(0, k * -Math.PI / 2, 0);
        house(b, Math.min(w, 4.1), h, 3.6, seed + i * 7 + k * 31, night);
        b.pop();
      }
      if (name === 'harbor') {
        b.put('box', [13.5, 0.02, -10], [22, 0.1, 70], '#3f93b5', { pat: 'water', line: 0 });
        b.push().move(7.6, 0.6, -9).turn(0, -Math.PI / 2 + 0.12, 0).size(0.85); ship(b, 0); b.pop();
        for (let i = 0; i < 6; i++) b.put('cyl', [2.55, 0.4, 3 - i * 3.4], [0.34, 1.3, 0.34], DARK);
        return { ...std, box: [3.1, 99, 99], crowd: { hx: 2.2, z0: -2.4, z1: -13 }, view: [[1, 6, 13], [2.5, 1.6, -8]] };
      }
      b.push().move(0, 0, -31); tower(b, 0, 0, 2.2, 11, STONE, '#8a4a33'); b.pop();
      for (let i = 0; i < 4; i++) { const z = -4 - i * 6; b.put('cyl', [0, 5.6, z], [0.03, 7.6, 0.03], DARK, { rot: [0, 0, Math.PI / 2], line: 0.4 }); for (let k = 0; k < 7; k++) b.put('blade', [-2.7 + k * 0.9, 5.6, z], [0.45, 0.6, 0.02], pick(['#e4572e', '#f0b541', '#2f6f73', '#f4efe2'], k + i), { rot: [0, 0, Math.PI] }); }
      return { ...std, box: [3.1, 99, 99], crowd: { hx: 3.1, z0: -2.2, z1: -18, aisle: 0 }, view: [[0.6, 7.5, 12], [0, 1.6, -9]] };
    }
    case 'room': case 'tavern': case 'lab': {
      const c = name === 'lab' ? '#c7d0c4' : name === 'tavern' ? '#b97a4a' : '#d8c39a';
      walls(b, 10, 4.4, 11, c, 'none', '#9a6a41', 'plank', 0);
      for (let i = 0; i < 5; i++) b.put('box', [0, 4.3, -5 + i * 2.4], [10, 0.28, 0.28], '#6b3f26');
      b.put('box', [0, 0.9, -5.32], [10, 0.1, 0.08], '#6b3f26');
      b.put('arch', [-2.9, 0, -5.4], [1.6, 2.9, 0.3], WOOD, { pat: 'plank' });
      win(b, 2.7, 2.5, -5.3, 1.7, true);
      for (const [x, y] of [[0.1, 2.0], [0.1, 2.85]]) { b.put('box', [x, y, -5.1], [2, 0.08, 0.5], '#6b3f26'); for (let i = 0; i < 7; i++) name === 'tavern' ? b.put('cyl', [x - 0.8 + i * 0.27, y + 0.17, -5.05], [0.16, 0.28, 0.16], pick(['#a9b0b8', '#c79a3a', '#5f7f4a'], i)) : b.put('box', [x - 0.8 + i * 0.24, y + 0.24, -5.05], [0.15, 0.36 + rnd(i) * 0.12, 0.3], pick(SHUT, seed + i + y * 3)); }
      if (name === 'lab') for (let i = 0; i < 4; i++) b.put('ball', [-0.7 + i * 0.5, 3.15, -5.0], [0.26, 0.3, 0.26], pick(['#7fd0c0', '#f0b541', '#c86fc9'], i));
      if (name === 'tavern') for (const [x, z] of [[-4, -3.9], [-3.2, -4.4], [4.1, -4], [4.2, -2.9]]) prop(b, 'barrel', x, 0, z, 0, 0, 1);
      b.put('disc', [0, 0.02, 0], [5, 0.03, 3.6], name === 'lab' ? '#6d8f86' : '#8d2f36', { line: 0.4 }).put('disc', [0, 0.03, 0], [4.4, 0.03, 3], name === 'lab' ? '#83a69c' : '#b5533f', { line: 0 });
      return { ...std, indoor: true, box: [4.4, 3.9, 5.1], crowd: { hx: 4, z0: -2, z1: -4.2 }, view: [[3.4, 3.3, 5], [-0.4, 1.1, -2.6]] };
    }
    case 'hall': case 'church': {
      const c = name === 'church' ? '#d9cfae' : '#c8b184';
      walls(b, 15, 11, 30, c, 'brick', '#b89f74', 'cobble', -6);
      for (let i = 0; i < 5; i++) for (const x of [-4.6, 4.6]) { pillar(b, x, 3 - i * 4.6, 8, 0.45, '#e8dbb6'); if (name === 'hall') banner(b, x, 5.4, 3.5 - i * 4.6, i % 2 ? '#2f5d9b' : '#8d2436'); }
      for (let i = 0; i < 6; i++) b.put('box', [0, 9.6, 4 - i * 4.6], [15, 0.4, 0.5], '#6b3f26');
      b.put('box', [0, 0.015, -6], [2.3, 0.03, 26], '#9c1f2e', { line: 0.5 });
      for (let i = 0; i < 3; i++) b.put('box', [0, 0.1 + i * 0.2, -16.5 - i * 0.5], [7 - i, 0.2, 5], '#e8dbb6');
      for (const [x, s] of [[-3.4, 0.8], [0, 1.15], [3.4, 0.8]]) { b.put('arch', [x, 3.2, -20.8], [2 * s, 5 * s, 0.2], '#8a7a55'); for (let i = 0; i < 6; i++) b.put('box', [x - 0.42 * s + (i % 2) * 0.84 * s, 3.7 + Math.floor(i / 2) * 1.05 * s, -20.66], [0.72 * s, 0.9 * s, 0.05], pick(['#e4572e', '#f0b541', '#3a86b5', '#5f9a45', '#8d4fa0'], i + x), { glow: 0.8, line: 0.6 }); }
      if (name === 'church') { b.put('box', [0, 1.2, -17], [2.6, 1.1, 1], '#f4efe2').put('box', [0, 2.6, -17], [0.13, 1.5, 0.1], '#e0b03c').put('box', [0, 2.9, -17], [0.8, 0.13, 0.1], '#e0b03c'); }
      else { b.push().move(0, 0.6, -16.6); prop(b, 'throne', 0, 0, 0, 0, 0, 1.2); b.pop(); }
      return { ...std, indoor: true, box: [6.6, 8.5, 8.4], crowd: { hx: 4.1, z0: -2.4, z1: -13, aisle: 1.25 }, view: [[3.2, 5.4, 8], [0, 2.4, -13]] };
    }
    case 'field': case 'camp': case 'forest': {
      ground(b, '#8fb55a', 'sand'); hills(b, '#79a552');
      const n = name === 'forest' ? 70 : 14;
      for (let i = 0; i < n; i++) { const x = (rnd(seed + i) - 0.5) * (name === 'forest' ? 34 : 60), z = -6 - rnd(seed + i + 50) * (name === 'forest' ? 26 : 36); if (Math.abs(x) > (name === 'forest' ? 3.4 : 8) || z < -24) tree(b, x, z, 0.9 + rnd(i + 3) * 0.8, seed + i, name === 'forest' && rnd(i + 9) > 0.45); }
      if (name === 'forest') for (const [x, z] of [[-4.2, -1], [4.6, -2.2], [-5.4, 2.4], [5.2, 2]]) tree(b, x, z, 1.3, x * 3);
      for (let i = 0; i < 50; i++) b.put('cone', [(rnd(i + 11) - 0.5) * 22, 0.1, 4 - rnd(i + 71) * 20], [0.1, 0.24, 0.1], '#6f9a45', { line: 0.5 });
      for (let i = 0; i < 7; i++) b.put('ball', [(rnd(i + 21) - 0.5) * 18, 0.1, -1 - rnd(i + 31) * 14], [0.8, 0.5, 0.6], '#b7b3a4');
      if (name === 'camp') for (const [x, z, k] of [[-5, -5, 0], [5.2, -5.6, 1], [-2.6, -9.5, 2], [3, -10, 3], [-7.5, -10, 4], [8, -10, 5]]) b.push().move(x, 0, z).put('roof', [0, 0, 0], [3.4, 2.6, 3.6], k % 2 ? '#efe5cf' : '#d9b98a').put('roof', [0, 0, 1.0], [1.1, 1.9, 1.7], '#4b3a2a', { line: 0.4 }).pop();
      return { ...std, ...(name === 'forest' ? { box: [2.9, 99, 99] as [number, number, number] } : {}), crowd: { hx: 7, z0: -2.4, z1: -11 }, view: [[7, 5.5, 13], [0, 1.4, -7]] };
    }
    case 'city': {
      ground(b, '#b9c777', 'sand'); hills(b, '#8bad5c');
      b.put('box', [26, 0.03, 0], [13, 0.1, 160], '#4a9dbd', { pat: 'water', line: 0 });
      for (let i = 0; i < 190; i++) { const r = 4 + Math.sqrt(rnd(seed + i)) * 15, a = rnd(seed + i + 200) * 6.283, x = Math.cos(a) * r, z = -14 + Math.sin(a) * r * 0.8; b.push().move(x, 0, z).turn(0, Math.round(rnd(i) * 4) * 0.785, 0).put('box', [0, 0.6, 0], [1.1, 1.2, 1.4], pick(PLASTER, i)).put('roof', [0, 1.2, 0], [1.35, 0.75, 1.6], pick(ROOFS, i + 3)).put('box', [0, 0.62, 0.71], [0.24, 0.34, 0.03], night ? '#ffd873' : DARK, { glow: night ? 1 : 0, line: 0 }).pop(); }
      b.push().move(0, 0, -14).put('box', [0, 2.4, 0], [4.6, 4.8, 3.4], '#d9cfae', { pat: 'brick' }).put('roof', [0, 4.8, 0], [4.9, 2, 3.7], '#8a4a33', { pat: 'tile' }); tower(b, -2.6, 1.6, 0.8, 7, '#d9cfae', '#8a4a33'); tower(b, 2.6, 1.6, 0.8, 7, '#d9cfae', '#8a4a33'); b.pop();
      for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; const x = Math.cos(a) * 20.5, z = -14 + Math.sin(a) * 17; if (i % 4 === 0) tower(b, x, z, 0.9, 3.4, STONE); b.put('box', [x, 1.1, z], [5.1, 2.2, 0.7], STONE, { rot: [0, Math.PI / 2 - Math.atan2(Math.sin(a) * 17, Math.cos(a) * 20.5), 0], pat: 'brick' }); }
      return { ...std, crowd: { hx: 5, z0: 7, z1: 4 }, view: [[14, 15, 20], [0, 1, -13]] };
    }
    case 'sea': {
      b.put('box', [0, -0.75, -20], [200, 0.5, 200], '#3488ac', { pat: 'water', line: 0 });
      return { ...std, crowd: { hx: 2.6, z0: -0.7, z1: -0.9 }, deck: 1.2, view: [[9, 5.5, 15], [0, 3, 0]] };
    }
    case 'ice': {
      ground(b, '#c3d6e2', 'sand');
      for (let i = 0; i < 9; i++) { const a = -1.3 + i * 0.325; b.put('pyramid', [Math.sin(a) * 48, -1, -Math.cos(a) * 48], [22 + rnd(i) * 10, 13 + rnd(i + 3) * 12, 16], i % 2 ? '#c4dcea' : '#d6e7f0'); }
      for (let i = 0; i < 26; i++) { const x = (rnd(seed + i) - 0.5) * 34, z = -4 - rnd(seed + i + 40) * 22; if (Math.abs(x) > 3.5 || z < -12) b.put('box', [x, 0.3, z], [0.8 + rnd(i) * 1.8, 0.8 + rnd(i + 2) * 1.8, 1], pick(['#b9dcec', '#d3ebf5', '#9fcbe0'], i), { rot: [rnd(i) * 0.5, rnd(i + 1) * 3, 0.4] }); }
      return { ...std, crowd: { hx: 5, z0: -2.4, z1: -7 }, view: [[8, 5, 13], [0, 1.6, -6]] };
    }
    case 'desert': {
      ground(b, '#e6c27a', 'sand');
      for (const [x, z, s] of [[-15, -42, 22], [9, -52, 28], [27, -44, 14]]) b.put('pyramid', [x, 0, z], [s, s * 0.68, s], '#d8ae66', { pat: 'brick' });
      for (let i = 0; i < 8; i++) b.put('ball', [(i - 3.5) * 9, -1.3, -20 - rnd(i) * 9], [13, 3.8, 7], '#e0b96e');
      for (const [x, z] of [[-5.5, -7], [6.2, -9], [-8, -12]]) { b.put('cyl', [x, 1.5, z], [0.28, 3, 0.28], '#8a5d2a', { rot: [0, 0, 0.08] }); for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; b.put('ball', [x - 0.12 + Math.cos(a) * 0.75, 2.95, z + Math.sin(a) * 0.75], [1.5, 0.12, 0.42], '#5f9440', { rot: [0, -a, -0.35] }); } }
      return { ...std, era: 'egypt', crowd: { hx: 6, z0: -2.4, z1: -10 }, view: [[7, 5, 13], [0, 2.4, -14]] };
    }
    case 'temple': {
      ground(b, '#d9cba4', 'cobble'); hills(b, '#9bb26a');
      for (let i = 0; i < 4; i++) b.put('box', [0, 0.12 + i * 0.25, -13 - i * 0.35], [15 - i * 0.8, 0.25, 9 - i * 0.7], '#efe6cc');
      for (let i = 0; i < 6; i++) for (const z of [-11.2, -16.5]) pillar(b, -5.6 + i * 2.24, z, 6.2, 0.44, '#f4ecd6');
      b.put('box', [0, 6.8, -13.8], [13.4, 0.8, 7], '#efe6cc').put('box', [0, 6.82, -10.27], [12.6, 0.3, 0.05], '#b3262f', { line: 0 }).put('roof', [0, 7.2, -13.8], [14, 2.3, 7.4], '#e6d9b8').put('box', [0, 3, -16], [8, 6, 0.4], '#c2a987', { pat: 'brick' });
      for (const x of [-9, 9.4]) tree(b, x, -8, 1.3, x);
      return { ...std, era: 'ancient', crowd: { hx: 6, z0: -2.2, z1: -8 }, view: [[7, 5.4, 11], [0, 3, -12]] };
    }
    // ---- Africa: homestead, open plain, Swahili coast town, coral ruins, dry-stone city
    case 'kijiji': case 'savanna': {
      ground(b, name === 'kijiji' ? '#cf9a5f' : '#d9b660', 'sand'); hills(b, '#a9a55a');
      b.put('cone', [-16, 7, -74], [58, 19, 30], '#7f8fa3', { line: 0.7 }).put('cone', [-16, 13.9, -73.6], [17, 5.6, 9], '#f1f4f5', { line: 0 });
      for (let i = 0; i < 16; i++) { const x = (rnd(seed + i) - 0.5) * 64, z = -16 - rnd(seed + i + 50) * 26; acacia(b, x, z, 0.8 + rnd(i + 3) * 0.7); }
      for (let i = 0; i < 60; i++) b.put('cone', [(rnd(i + 11) - 0.5) * 24, 0.12, 3 - rnd(i + 71) * 22], [0.1, 0.32, 0.1], '#c79a3f', { line: 0.5 });
      if (name === 'savanna') { baobab(b, 6.4, -10, 1.15); return { ...std, era: 'africa', crowd: { hx: 7, z0: -2.4, z1: -11 }, view: [[7, 5, 13], [0, 2, -10]] }; }
      for (const [x, z, s] of [[-5.6, -5.5, 1], [5.4, -6.4, 1.1], [-2.7, -12, 1.15], [3.4, -13, 1], [-9.5, -11, 1.1], [9.8, -12, 1.05]]) { b.push().move(x, 0, z).turn(0, -x * 0.1, 0).size(s); hut(b); b.pop(); }
      baobab(b, -13, -19, 1.2);
      for (let i = 0; i < 30; i++) { const a = -1.5 + (i / 29) * 3; b.put('cyl', [Math.sin(a) * 15, 0.7, -5 - Math.cos(a) * 14], [0.2, 1.5 + rnd(i) * 0.4, 0.2], '#7a5230'); }
      return { ...std, era: 'africa', box: [3.4, 99, 99], crowd: { hx: 3.4, z0: -2.4, z1: -10 }, view: [[4.5, 6, 13], [0, 1.5, -8]] };
    }
    case 'pwani': {
      ground(b, '#e3cf9f', 'sand');
      b.put('box', [15, 0.03, -10], [24, 0.1, 90], '#35a3b8', { pat: 'water', line: 0 });
      for (let i = 0; i < 6; i++) { const h = 4.6 + rnd(seed + i) * 2; b.push().move(-6.2, 0, 4 - i * 4.6).turn(0, Math.PI / 2, 0); coral(b, 4.3, h, 3.8, seed + i, night); b.pop(); }
      for (const [x, z] of [[3.6, -5], [4.2, -12], [3.4, -19]]) palm(b, x, z, 1.25);
      for (const [x, z] of [[9, -9], [14, -22]]) { b.push().move(x, 0.1, z).turn(0, 0.5, 0); dhow(b, 0); b.pop(); }
      return { ...std, era: 'africa', box: [3, 99, 99], crowd: { hx: 2.4, z0: -2.4, z1: -13 }, view: [[1.5, 6, 13], [1.5, 1.8, -9]] };
    }
    case 'magofu': {
      ground(b, '#b9b274', 'sand'); hills(b, '#7d9a55');
      const c = '#b9ab8d';
      b.put('box', [0, 2.9, -15], [15, 5.8, 0.8], c, { pat: 'brick' });
      for (let i = 0; i < 5; i++) b.put('arch', [-5.6 + i * 2.8, 0, -14.5], [1.7, 3.9, 0.3], '#4a4136');
      for (let i = 0; i < 9; i++) b.put('box', [-7 + i * 1.75, 5.9, -15], [1.2, 0.4 + rnd(seed + i) * 1.3, 0.8], c, { pat: 'brick' });
      for (let i = 0; i < 4; i++) for (const x of [-4.6, 4.6]) pillar(b, x, -3.5 - i * 3, 1.8 + rnd(seed + i + x) * 2.6, 0.38, '#cbbd9c');
      for (let i = 0; i < 16; i++) b.put('box', [(rnd(i + 21) - 0.5) * 17, 0.2, -4 - rnd(i + 31) * 9], [0.7, 0.45, 0.6], c, { rot: [0, rnd(i) * 3, 0.15] });
      for (const [x, z] of [[-8.5, -9], [8.8, -11]]) palm(b, x, z, 1.3); baobab(b, 11, -20, 1);
      return { ...std, era: 'africa', box: [4, 99, 99], crowd: { hx: 3.7, z0: -2.4, z1: -11 }, view: [[6, 5.4, 12], [0, 2.4, -13]] };
    }
    case 'zimbabwe': {
      ground(b, '#c2a868', 'sand'); hills(b, '#8a9a5b');
      for (let i = 0; i < 17; i++) { const a = -1.3 + (i / 16) * 2.6; if (Math.abs(i - 8) < 1) continue; b.put('box', [Math.sin(a) * 11, 2.6, -4 - Math.cos(a) * 11], [1.95, 5.2, 1.3], i % 2 ? '#a79c86' : '#b0a58e', { rot: [0, -a, 0], pat: 'brick' }); }
      b.put('cone', [4.2, 5.4, -10.5], [4, 10.8, 4], '#b3a890', { pat: 'brick' });
      for (const [x, z] of [[-13, -20], [13, -21], [1, -26]]) acacia(b, x, z, 1.4);
      for (let i = 0; i < 6; i++) b.put('ball', [-9 + i * 3.4, 0.4, -20], [3.5, 3 + rnd(i) * 3, 3], '#9b927f');
      return { ...std, era: 'africa', box: [6, 99, 99], crowd: { hx: 4.4, z0: -2.4, z1: -8.5 }, view: [[6.5, 6.5, 12], [0, 2.4, -10]] };
    }
    case 'cave': {
      ground(b, '#7a6a5a', 'cobble');
      for (let i = 0; i < 34; i++) { const a = -1.75 + (i / 33) * 3.5, r = 9 + rnd(seed + i) * 2; b.put('ball', [Math.sin(a) * r, 1 + rnd(i) * 4, 1 - Math.cos(a) * r], [5, 7, 4.5], pick(['#6b5a4b', '#5d4e42', '#786655'], i)); }
      for (let i = 0; i < 14; i++) b.put('cone', [(rnd(i + 5) - 0.5) * 14, 7.2, -1 - rnd(i + 15) * 7], [0.9, 2.4 + rnd(i) * 1.6, 0.9], '#6b5a4b', { rot: [Math.PI, 0, 0] });
      b.put('ball', [0, 11.4, -3], [28, 8, 26], '#4d4037', { line: 0 });
      return { ...std, indoor: true, box: [5.6, 5, 9], crowd: { hx: 4.4, z0: -2, z1: -5.5 }, view: [[4, 3.2, 8], [0, 1.4, -3]] };
    }
  }
};

export const ship = (b: Brush, t: number) => {
  b.put('hull', [0, 0.5, 0], [9, 2, 2.7], WOOD, { pat: 'plank' }).put('box', [-0.2, 0.56, 0], [7.4, 0.08, 2.2], '#c49a63', { pat: 'plank' });
  for (const z of [-1.12, 1.12]) b.put('box', [-0.2, 0.9, z], [6.6, 0.1, 0.1], DARK);
  b.put('box', [-3.4, 1.2, 0], [1.8, 1.3, 2.2], '#8a5a33', { pat: 'plank' });
  for (const z of [-0.6, 0.6]) b.put('box', [-4.32, 1.3, z], [0.05, 0.4, 0.5], '#ffd873', { glow: 0.7 });
  for (const [x, h] of [[-1.5, 6], [1.5, 6.6]]) { b.put('cyl', [x, h / 2 + 0.5, 0], [0.2, h, 0.2], '#5b3a22').put('cyl', [x, h - 0.2, 0], [0.1, 3.4, 0.1], '#5b3a22', { rot: [Math.PI / 2, 0, 0] }); const f = 0.5 + Math.sin(t * 1.4 + x) * 0.08; b.put('ball', [x + f * 0.55, h - 1.9, 0], [f * 1.9, 3.3, 3.3], '#f3ead2'); b.put('box', [x + 0.3, h + 0.75, 0], [0.7, 0.36, 0.03], '#b8232f', { rot: [0, Math.sin(t * 4) * 0.2, 0] }); }
  b.put('cyl', [4.9, 1.1, 0], [0.13, 2.4, 0.13], '#5b3a22', { rot: [0, 0, -1.1] });
};

export const PROPS = ['table', 'chair', 'throne', 'barrel', 'crate', 'bed', 'chest', 'candles', 'fire', 'tree', 'pine', 'rock', 'cart', 'ship', 'tent', 'cross', 'bell', 'statue', 'well', 'books', 'gold', 'cannon', 'house', 'tower', 'hay', 'gears', 'globe', 'sarcophagus', 'banner', 'map', 'telescope', 'pot', 'rat', 'column', 'skull', 'cake', 'computer', 'rocket', 'planet', 'coffin', 'loom', 'letter', 'lantern', 'hut', 'baobab', 'palm', 'acacia', 'dhow', 'drum', 'ivory'] as const;
export type PropName = (typeof PROPS)[number];

/** Approximate height of a prop, for framing. */
export const PROP_H: Partial<Record<PropName, number>> = { hut: 4, baobab: 6.5, palm: 5, acacia: 3.4, dhow: 5.4, drum: 1.1, ivory: 1.2, table: 0.9, chair: 1.1, throne: 2, tree: 3.4, pine: 4, ship: 7, tent: 2.4, bell: 2.6, statue: 3, well: 2.2, house: 6, tower: 8, rocket: 5, planet: 3, map: 1.8, banner: 3, column: 4, rat: 0.35, letter: 1, skull: 0.5, books: 0.6, gold: 0.7, cannon: 1, gears: 1.6, globe: 1.3, telescope: 1.6, candles: 1.4, lantern: 0.6, cross: 2 };

/** Draws a prop with its base on the ground; returns a light position if it burns. */
export const prop = (b: Brush, kind: PropName, x: number, y: number, z: number, face: number, t: number, s: number): P3 | null => {
  let lamp: P3 | null = null;
  b.push().move(x, y, z).turn(0, face, 0).size(s);
  switch (kind) {
    case 'table': b.put('box', [0, 0.8, 0], [1.9, 0.1, 0.95], WOOD, { pat: 'plank' }); for (const i of [-1, 1]) for (const k of [-1, 1]) b.put('box', [i * 0.82, 0.39, k * 0.36], [0.11, 0.78, 0.11], DARK); break;
    case 'chair': b.put('box', [0, 0.46, 0], [0.56, 0.08, 0.52], WOOD).put('box', [0, 0.85, -0.24], [0.56, 0.8, 0.08], WOOD, { pat: 'plank' }); for (const i of [-1, 1]) for (const k of [-1, 1]) b.put('box', [i * 0.22, 0.22, k * 0.2], [0.07, 0.44, 0.07], DARK); break;
    case 'throne': b.put('box', [0, 0.3, 0], [1.1, 0.6, 0.9], '#d6a236').put('box', [0, 0.62, 0.02], [0.8, 0.12, 0.8], '#9c1f2e').put('box', [0, 1.3, -0.4], [1.1, 1.6, 0.16], '#d6a236').put('box', [0, 1.3, -0.3], [0.78, 1.2, 0.08], '#9c1f2e'); for (const k of [-1, 1]) b.put('box', [k * 0.5, 0.85, 0], [0.14, 0.14, 0.86], '#d6a236').put('ball', [k * 0.5, 2.2, -0.4], [0.24, 0.24, 0.24], '#f0bf3e'); break;
    case 'barrel': b.put('cyl', [0, 0.5, 0], [0.72, 1, 0.72], '#96602f').put('cyl', [0, 0.5, 0], [0.8, 0.5, 0.8], '#96602f').put('cyl', [0, 0.2, 0], [0.78, 0.07, 0.78], IRON).put('cyl', [0, 0.8, 0], [0.78, 0.07, 0.78], IRON); break;
    case 'crate': b.put('box', [0, 0.42, 0], [0.84, 0.84, 0.84], '#b98a50', { pat: 'plank' }); for (const k of [-1, 1]) b.put('box', [k * 0.38, 0.42, 0.43], [0.1, 0.86, 0.04], WOOD).put('box', [0, 0.42 + k * 0.38, 0.43], [0.86, 0.1, 0.04], WOOD); break;
    case 'bed': b.put('box', [0, 0.32, 0], [1.3, 0.3, 2.4], WOOD).put('box', [0, 0.54, 0.1], [1.22, 0.2, 2.1], '#7b4a86').put('box', [0, 0.62, -0.85], [0.9, 0.18, 0.45], '#f4efe2').put('box', [0, 0.75, -1.2], [1.34, 1.2, 0.12], WOOD, { pat: 'plank' }); break;
    case 'chest': b.put('box', [0, 0.3, 0], [1.1, 0.6, 0.66], WOOD, { pat: 'plank' }).put('cyl', [0, 0.6, 0], [0.66, 1.1, 0.5], '#8a5a33', { rot: [0, 0, Math.PI / 2] }).put('box', [0, 0.55, 0.36], [0.18, 0.24, 0.06], '#e0b03c'); break;
    case 'candles': for (const [i, h] of [[-1, 0.8], [0, 1.1], [1, 0.9]]) { b.put('cyl', [i * 0.26, h / 2, 0], [0.13, h, 0.13], '#f3ead0'); b.push().move(i * 0.26, h + 0.02, 0); flame(b, 0.17, t, i); b.pop(); } b.push().move(0, 1.3, 0.2); lamp = b.at(); b.pop(); break;
    case 'fire': for (let i = 0; i < 5; i++) b.put('cyl', [0, 0.12, 0], [0.16, 1.1, 0.16], DARK, { rot: [Math.PI / 2 - 0.15, 0, i * 1.26] }); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; b.put('ball', [Math.cos(a) * 0.68, 0.09, Math.sin(a) * 0.68], [0.3, 0.24, 0.3], '#9a958a'); } b.push().move(0, 0.12, 0); flame(b, 0.95, t); b.move(0.2, 0, 0.14); flame(b, 0.55, t, 3); b.move(-0.42, 0, 0); flame(b, 0.5, t, 7); b.pop(); b.push().move(0, 0.9, 0.2); lamp = b.at(); b.pop(); break;
    case 'tree': case 'pine': tree(b, 0, 0, 1.2, x * 7 + z, kind === 'pine'); break;
    case 'rock': b.put('ball', [0, 0.3, 0], [1.3, 0.95, 1], '#a9a598').put('ball', [0.5, 0.18, 0.2], [0.7, 0.55, 0.6], '#b7b3a4'); break;
    case 'cart': b.put('box', [0, 0.85, 0], [2.1, 0.16, 1.1], WOOD, { pat: 'plank' }); for (const k of [-1, 1]) { b.put('box', [0, 1.1, k * 0.52], [2.1, 0.4, 0.07], '#96602f', { pat: 'plank' }).put('ring', [-0.3, 0.55, k * 0.64], [1.02, 1.02, 1.1], DARK); for (let i = 0; i < 4; i++) b.put('box', [-0.3, 0.55, k * 0.64], [0.06, 1, 0.06], DARK, { rot: [0, 0, (i * Math.PI) / 4 + t * 0] }); b.put('cyl', [1.7, 0.85, k * 0.4], [0.08, 1.6, 0.08], DARK, { rot: [0, 0, Math.PI / 2] }); } for (let i = 0; i < 6; i++) b.put('ball', [-0.7 + i * 0.3, 1.15, (rnd(i) - 0.5) * 0.6], [0.55, 0.45, 0.5], '#d9b55a'); break;
    case 'ship': b.move(0, Math.sin(t * 1.3) * 0.08 + 0.2, 0).turn(Math.sin(t * 1.1) * 0.035, 0, Math.sin(t * 0.9) * 0.025); ship(b, t); break;
    case 'tent': b.put('roof', [0, 0, 0], [3, 2.4, 3.2], '#efe5cf').put('roof', [0, 0, 0.9], [1, 1.7, 1.5], '#4b3a2a', { line: 0.4 }); break;
    case 'cross': b.put('box', [0, 1, 0], [0.18, 2, 0.16], WOOD).put('box', [0, 1.4, 0], [1, 0.18, 0.16], WOOD); break;
    case 'bell': b.move(0, 2.5, 0).turn(0, 0, Math.sin(t * 3.4) * 0.38).move(0, -2.5, 0); b.put('robe', [0, 0.7, 0], [1.6, 1.5, 1.6], '#c98f2e').put('cyl', [0, 0.78, 0], [1.75, 0.12, 1.75], '#e0a93c').put('ring', [0, 2.3, 0], [0.4, 0.4, 0.8], IRON).put('ball', [0, 0.62, 0], [0.32, 0.32, 0.32], IRON); break;
    case 'statue': b.put('box', [0, 0.4, 0], [1.3, 0.8, 1.3], '#c9c3b4').put('robe', [0, 0.8, 0], [0.9, 1.5, 0.75], '#dcd8cc').put('ball', [0, 2.5, 0], [0.55, 0.62, 0.55], '#dcd8cc').put('cap', [0.45, 2.2, 0.1], [0.18, 0.9, 0.18], '#dcd8cc', { rot: [0, 0, -0.7] }); break;
    case 'well': b.put('cyl', [0, 0.45, 0], [1.6, 0.9, 1.6], '#b9b3a2', { pat: 'brick' }).put('cyl', [0, 0.9, 0], [1.25, 0.06, 1.25], '#22333b', { line: 0.4 }); for (const k of [-1, 1]) b.put('box', [k * 0.72, 1.4, 0], [0.12, 1.4, 0.12], DARK); b.put('roof', [0, 2.05, 0], [2, 0.7, 1.4], '#b5492f', { pat: 'tile' }).put('cyl', [0, 1.75, 0], [0.12, 1.5, 0.12], WOOD, { rot: [0, 0, Math.PI / 2] }); break;
    case 'books': for (let i = 0; i < 5; i++) b.put('box', [(rnd(i) - 0.5) * 0.12, 0.06 + i * 0.12, 0], [0.62, 0.11, 0.46], pick(SHUT, i + 2), { rot: [0, (rnd(i + 3) - 0.5) * 0.6, 0] }); break;
    case 'gold': for (let i = 0; i < 46; i++) { const r = Math.sqrt(rnd(i)) * 0.75, a = rnd(i + 60) * 6.283; b.put('cyl', [Math.cos(a) * r, 0.03 + (0.78 - r) * 0.62 * rnd(i + 9), Math.sin(a) * r], [0.24, 0.045, 0.24], i % 3 ? '#f2bd3a' : '#ffd666', { rot: [rnd(i + 5) * 0.6, 0, rnd(i + 7) * 0.6], line: 0.6 }); } break;
    case 'cannon': b.put('cyl', [0.1, 0.7, 0], [0.44, 1.8, 0.44], IRON, { rot: [0, 0, -Math.PI / 2 + 0.16] }).put('ring', [0.98, 0.84, 0], [0.5, 0.5, 1.4], '#2b2e33', { rot: [0, Math.PI / 2, 0] }).put('box', [-0.4, 0.42, 0], [1.2, 0.26, 0.5], WOOD); for (const k of [-1, 1]) b.put('cyl', [0, 0.36, k * 0.38], [0.72, 0.12, 0.72], DARK, { rot: [Math.PI / 2, 0, 0] }); break;
    case 'house': house(b, 3.6, 4.6, 3.4, Math.round(x * 5 + z), false); break;
    case 'tower': tower(b, 0, 0, 1.3, 7, STONE, '#8a4a33'); break;
    case 'hay': b.put('cyl', [0, 0.55, 0], [1.1, 1.3, 1.1], '#e0b95c', { rot: [Math.PI / 2, 0, 0] }).put('ring', [0, 0.55, 0.66], [0.7, 0.7, 0.6], '#b98f3a'); break;
    case 'gears': for (const [gx, gy, r, d, c] of [[0, 0.9, 0.7, 1, '#c98f2e'], [1.02, 1.35, 0.42, -1.67, '#b0763a'], [-0.86, 0.42, 0.36, -1.95, '#d9a441']] as const) { b.push().move(gx, gy, 0).turn(0, 0, t * d).put('cyl', [0, 0, 0], [r * 1.8, 0.16, r * 1.8], c, { rot: [Math.PI / 2, 0, 0] }).put('cyl', [0, 0, 0], [r * 0.5, 0.22, r * 0.5], IRON, { rot: [Math.PI / 2, 0, 0] }); const n = Math.round(r * 20); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; b.put('box', [Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, 0], [0.14, 0.12, 0.15], c, { rot: [0, 0, a], line: 0.7 }); } b.pop(); } break;
    case 'globe': b.put('cyl', [0, 0.06, 0], [0.7, 0.12, 0.7], WOOD).put('cyl', [0, 0.2, 0], [0.1, 0.3, 0.1], WOOD); b.push().move(0, 0.82, 0).turn(0, t * 0.7, 0.3).put('ball', [0, 0, 0], [0.96, 0.96, 0.96], '#4a9dbd'); for (let i = 0; i < 8; i++) { const a = i * 0.8, e = (rnd(i) - 0.5) * 1.5; b.put('ball', [Math.cos(a) * Math.cos(e) * 0.42, Math.sin(e) * 0.42, Math.sin(a) * Math.cos(e) * 0.42], [0.34, 0.26, 0.34], '#7fae55', { line: 0 }); } b.pop(); b.put('ring', [0, 0.82, 0], [1.14, 1.14, 0.7], '#c79a3a'); break;
    case 'sarcophagus': b.put('box', [0, 0.35, 0], [1.1, 0.7, 2.5], '#b98a35').put('ball', [0, 0.7, 0.1], [0.98, 0.5, 2.1], '#e8b93f').put('ball', [0, 0.92, -0.75], [0.62, 0.42, 0.6], '#e8b93f'); for (let i = 0; i < 5; i++) b.put('box', [0, 0.86 - i * 0.02, -0.25 + i * 0.32], [0.86 - i * 0.05, 0.12, 0.09], i % 2 ? '#2a62a8' : '#b3262f', { line: 0.4 }); break;
    case 'banner': b.put('cyl', [0, 1.6, -0.06], [0.08, 3.2, 0.08], DARK); banner(b, 0, 2.05, 0, '#8d2436'); break;
    case 'map': b.put('box', [0, 0.95, 0], [2.4, 1.6, 0.05], '#ecd9a8').put('ball', [-0.5, 1.1, 0.03], [0.8, 0.6, 0.03], '#b7c07a', { line: 0.6 }).put('ball', [0.5, 0.8, 0.03], [0.9, 0.55, 0.03], '#b7c07a', { line: 0.6 }); for (let i = 0; i < 8; i++) b.put('box', [-0.6 + i * 0.16, 1.05 - Math.sin(i * 0.45) * 0.2, 0.05], [0.1, 0.035, 0.02], '#b8232f', { rot: [0, 0, -0.3], line: 0 }); for (const k of [-1, 1]) b.put('cyl', [k * 1.22, 0.95, 0], [0.13, 1.8, 0.13], WOOD); break;
    case 'telescope': for (const a of [0, 2.1, 4.2]) b.put('cyl', [Math.sin(a) * 0.3, 0.55, Math.cos(a) * 0.3], [0.07, 1.2, 0.07], DARK, { rot: [-Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5] }); b.put('cyl', [0, 1.35, 0], [0.24, 1.5, 0.24], '#b98a35', { rot: [0, 0, -1] }).put('cyl', [0.6, 1.74, 0], [0.32, 0.4, 0.32], '#8a5d2a', { rot: [0, 0, -1] }); break;
    case 'pot': b.put('ball', [0, 0.35, 0], [0.66, 0.7, 0.66], '#b8683c').put('cyl', [0, 0.7, 0], [0.4, 0.16, 0.4], '#b8683c').put('cyl', [0, 0.42, 0], [0.69, 0.07, 0.69], '#efe5cf', { line: 0 }); break;
    case 'hut': hut(b); break;
    case 'baobab': baobab(b, 0, 0, 1); break;
    case 'palm': palm(b, 0, 0, 1.2); break;
    case 'acacia': acacia(b, 0, 0, 1); break;
    case 'dhow': b.move(0, Math.sin(t * 1.3) * 0.07, 0).turn(Math.sin(t * 1.1) * 0.04, 0, 0); dhow(b, t); break;
    case 'drum': b.put('cyl', [0, 0.5, 0], [0.66, 1, 0.66], '#8a4a2a').put('cyl', [0, 1.01, 0], [0.72, 0.08, 0.72], '#f0e2c4').put('cyl', [0, 0.12, 0], [0.7, 0.1, 0.7], '#e0b03c', { line: 0.4 }); for (let i = 0; i < 6; i++) { const q = i * 1.047; b.put('box', [Math.sin(q) * 0.34, 0.55, Math.cos(q) * 0.34], [0.05, 0.8, 0.04], '#f0e2c4', { rot: [0, q, (i % 2 ? 1 : -1) * 0.2], line: 0 }); } break;
    case 'ivory': for (const [k, q] of [[-0.3, 0.5], [0.05, 0.3], [0.4, 0.6]]) for (let i = 0; i < 5; i++) b.put('ball', [k + Math.sin(i * 0.3) * q, 0.14 + i * 0.24, k * 0.3], [0.24 - i * 0.035, 0.36, 0.24 - i * 0.035], '#f4ead2', { rot: [0, 0, -i * 0.12], line: 0.5 }); break;
    case 'rat': { const g = Math.sin(t * 14) * 0.02; b.put('ball', [0, 0.17 + g, 0], [0.26, 0.26, 0.46], '#6b625a').put('ball', [0, 0.19 + g, 0.27], [0.18, 0.17, 0.24], '#6b625a').put('ball', [0, 0.18 + g, 0.4], [0.05, 0.05, 0.05], '#e09a9a'); for (const k of [-1, 1]) b.put('ball', [k * 0.09, 0.3 + g, 0.21], [0.11, 0.12, 0.04], '#c98f8a').put('ball', [k * 0.06, 0.23 + g, 0.35], [0.035, 0.04, 0.03], '#17110d', { line: 0 }); for (let i = 0; i < 6; i++) b.put('ball', [Math.sin(t * 6 + i) * 0.03 * i, 0.1, -0.24 - i * 0.075], [0.05, 0.05, 0.1], '#c98f8a', { line: 0.5 }); break; }
    case 'column': pillar(b, 0, 0, 3.8, 0.36, '#f4ecd6'); break;
    case 'skull': b.put('ball', [0, 0.32, 0], [0.5, 0.48, 0.54], '#f1ead8').put('box', [0, 0.1, 0.09], [0.28, 0.17, 0.3], '#f1ead8'); for (const k of [-1, 1]) b.put('ball', [k * 0.11, 0.29, 0.23], [0.15, 0.16, 0.1], '#241a14', { line: 0 }); b.put('cone', [0, 0.19, 0.27], [0.08, 0.09, 0.05], '#241a14', { line: 0 }); break;
    case 'cake': b.put('cyl', [0, 0.2, 0], [1, 0.4, 1], '#f6e3c5').put('cyl', [0, 0.5, 0], [0.7, 0.3, 0.7], '#e89aa5'); for (let i = 0; i < 5; i++) { const a = i * 1.257; b.put('cyl', [Math.cos(a) * 0.22, 0.75, Math.sin(a) * 0.22], [0.05, 0.22, 0.05], '#ffffff'); b.push().move(Math.cos(a) * 0.22, 0.86, Math.sin(a) * 0.22); flame(b, 0.09, t, i); b.pop(); } break;
    case 'computer': b.put('box', [0, 0.55, 0], [1, 0.8, 0.7], '#dcd3bd').put('box', [0, 0.58, 0.34], [0.78, 0.56, 0.06], '#1f3b33', { glow: 0.5 }); for (let i = 0; i < 4; i++) b.put('box', [-0.1 - (i % 2) * 0.08, 0.76 - i * 0.12, 0.38], [0.44 - (i % 3) * 0.1, 0.045, 0.01], '#7dffb0', { glow: 1, line: 0 }); b.put('box', [0, 0.06, 0.6], [1, 0.1, 0.36], '#cfc5ab'); break;
    case 'rocket': b.put('cyl', [0, 2.2, 0], [0.9, 3, 0.9], '#f1efe9').put('cone', [0, 4.2, 0], [0.9, 1.1, 0.9], '#c23b34').put('cyl', [0, 3, 0.42], [0.42, 0.1, 0.42], '#7fc4dd', { rot: [Math.PI / 2, 0, 0] }).put('cyl', [0, 1.3, 0], [0.93, 0.2, 0.93], '#c23b34'); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; b.put('box', [Math.cos(a) * 0.6, 0.85, Math.sin(a) * 0.6], [0.6, 0.9, 0.1], '#c23b34', { rot: [0, -a, 0.25] }); } break;
    case 'planet': b.push().move(0, 1.5, 0).turn(0.2, t * 0.3, 0.3).put('ball', [0, 0, 0], [2, 2, 2], '#e0a35a').put('cyl', [0, 0.25, 0], [1.96, 0.14, 1.96], '#c98440', { line: 0 }).put('cyl', [0, -0.3, 0], [1.93, 0.2, 1.93], '#f0c78a', { line: 0 }).put('ring', [0, 0, 0], [3.4, 3.4, 0.35], '#f3dfb0', { rot: [Math.PI / 2, 0, 0] }).pop(); break;
    case 'coffin': b.put('box', [0, 0.35, 0], [0.9, 0.6, 2.2], WOOD, { pat: 'plank' }).put('box', [0, 0.7, 0], [1, 0.1, 2.3], '#5b3a22').put('box', [0, 0.77, -0.2], [0.12, 0.05, 1], '#e0b03c').put('box', [0, 0.77, -0.4], [0.5, 0.05, 0.12], '#e0b03c'); break;
    case 'loom': for (const k of [-1, 1]) b.put('box', [k * 0.8, 0.9, 0], [0.14, 1.8, 0.14], WOOD); for (const y of [0.3, 1.7]) b.put('box', [0, y, 0], [1.7, 0.14, 0.14], WOOD); for (let i = 0; i < 9; i++) b.put('box', [-0.6 + i * 0.15, 1, 0.02], [0.09, 1.3, 0.03], pick(['#b3262f', '#f0b541', '#2f6f73'], i), { line: 0.4 }); break;
    case 'letter': b.put('box', [0, 0.55, 0], [1.1, 0.76, 0.03], '#f4ead0', { rot: [-0.15, 0, 0.04] }); for (let i = 0; i < 4; i++) b.put('box', [-0.08, 0.76 - i * 0.12, 0.04 + i * 0.018], [0.76 - (i % 2) * 0.12, 0.028, 0.01], '#6b5a4b', { line: 0, rot: [-0.15, 0, 0.04] }); b.put('cyl', [0.36, 0.28, 0.09], [0.2, 0.05, 0.2], '#b8232f', { rot: [Math.PI / 2 - 0.15, 0, 0] }); break;
    case 'lantern': b.put('cyl', [0, 0.06, 0], [0.36, 0.08, 0.36], DARK).put('cyl', [0, 0.27, 0], [0.28, 0.36, 0.28], '#ffd873', { glow: 0.9 }).put('cone', [0, 0.54, 0], [0.38, 0.2, 0.38], DARK); b.push().move(0, 0.4, 0.3); lamp = b.at(); b.pop(); break;
  }
  b.pop();
  return lamp;
};
