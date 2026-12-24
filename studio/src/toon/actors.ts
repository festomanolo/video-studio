/** The cast: chunky cartoon people (about 1.75 m tall, facing +z) built from Brush shapes and posed by time. */
import { Brush, pick, rnd } from './brush';

export type Act = 'idle' | 'walk' | 'run' | 'talk' | 'cheer' | 'point' | 'scared' | 'angry' | 'think' | 'pray' | 'work' | 'fight' | 'give' | 'read' | 'wave' | 'kneel' | 'sit' | 'lie' | 'look' | 'laugh' | 'dance';
export type Mood = 'calm' | 'happy' | 'sad' | 'angry' | 'scared' | 'smug';
export type Hold = 'torch' | 'sword' | 'spear' | 'book' | 'scroll' | 'coin' | 'cup' | 'candle' | 'cross' | 'lantern' | 'telescope' | 'hammer' | 'bag' | 'flag' | 'shield' | 'key' | 'staff' | 'axe' | 'ngao';

export type Outfit = {
  skin?: string; hair?: string; hairStyle?: 'short' | 'long' | 'bun' | 'bald' | 'curly' | 'tonsure';
  beard?: string; top?: string; trim?: string; legs?: string; robe?: boolean; cape?: string; tabard?: string;
  hat?: 'none' | 'crown' | 'hood' | 'cap' | 'straw' | 'kettle' | 'helm' | 'mitre' | 'laurel' | 'nemes' | 'horned' | 'tricorn' | 'tophat' | 'veil' | 'plume' | 'turban' | 'fur' | 'pith' | 'kofia' | 'band' | 'wrap';
  hatColor?: string; glasses?: boolean; beak?: boolean; scarf?: string; apron?: string; mail?: boolean; size?: number;
};

export const LOOKS: Record<string, Outfit> = {
  // the channel's own time-travelling guide
  traveller: { hair: '#5a2f1c', hairStyle: 'curly', top: '#1f7f86', trim: '#f0b541', legs: '#3b3340', scarf: '#e4572e', glasses: true },
  king: { top: '#9c1f2e', trim: '#f3c74b', robe: true, cape: '#5b1a63', hat: 'crown', beard: '#7a4a25', hair: '#7a4a25' },
  queen: { top: '#6b2a83', trim: '#f3c74b', robe: true, hat: 'crown', hair: '#a5612b', hairStyle: 'long' },
  pope: { top: '#f4efe2', trim: '#e0b03c', robe: true, cape: '#b8232f', hat: 'mitre', hatColor: '#f7f1df', hair: '#dcd8cf' },
  bishop: { top: '#7c2247', trim: '#e0b03c', robe: true, hat: 'mitre', hatColor: '#ead9a8', beard: '#cfc9be' },
  monk: { top: '#6a472b', trim: '#cbb994', robe: true, hairStyle: 'tonsure', hair: '#4b2f1c' },
  nun: { top: '#24232b', trim: '#f3efe6', robe: true, hat: 'veil', hatColor: '#24232b' },
  knight: { top: '#8f97a3', trim: '#59606b', legs: '#7b828e', hat: 'helm', mail: true, tabard: '#2f5d9b' },
  templar: { top: '#a7acb5', trim: '#59606b', legs: '#7b828e', hat: 'helm', mail: true, tabard: '#f5f1e6', cape: '#f5f1e6' },
  guard: { top: '#9aa1ab', trim: '#e9e2cf', legs: '#3f4b63', hat: 'kettle', mail: true, tabard: '#3a6ea5', beard: '#b1481d' },
  merchant: { top: '#1f6f5c', trim: '#f0b541', legs: '#5b3d2a', hat: 'cap', hatColor: '#8d2436', beard: '#2c1d14', size: 1.02 },
  doctor: { top: '#26242b', trim: '#54505c', robe: true, hat: 'tophat', hatColor: '#1c1a20', beak: true },
  scholar: { top: '#3c3a68', trim: '#d9c08a', robe: true, hat: 'cap', hatColor: '#25233f', beard: '#d8d4cb', hair: '#d8d4cb', glasses: true },
  peasant: { top: '#8a6a3c', trim: '#5d4526', legs: '#4c3a2a', hat: 'straw' },
  woman: { top: '#b0563a', trim: '#f1e3c6', robe: true, hairStyle: 'bun', hair: '#5a321d', apron: '#efe5cf' },
  man: { top: '#4a7a4c', trim: '#2f4f33', legs: '#5a4632', hair: '#3b2416' },
  child: { top: '#d99a2b', trim: '#8f5a17', legs: '#4f6a8f', hair: '#7b4522', size: 0.72 },
  roman: { top: '#b3262f', trim: '#e0b03c', legs: '#c98d62', hat: 'plume', hatColor: '#d0a13c', cape: '#8d1c25' },
  senator: { top: '#f4efe4', trim: '#8a2846', robe: true, hat: 'laurel', hair: '#8d867c' },
  greek: { top: '#f1ead9', trim: '#2f6fa8', robe: true, beard: '#8b7b68', hair: '#8b7b68', hairStyle: 'curly' },
  pharaoh: { top: '#f1e4c2', trim: '#2a62a8', skin: '#a8683f', hat: 'nemes', legs: '#a8683f' },
  egyptian: { top: '#f3ead2', trim: '#c08a35', skin: '#a8683f', hair: '#17120f', legs: '#a8683f' },
  viking: { top: '#6d4d33', trim: '#c7a26b', legs: '#4a4038', hat: 'horned', hatColor: '#8c919a', beard: '#c9762b', cape: '#54606b' },
  sailor: { top: '#eceff2', trim: '#28456f', legs: '#28456f', hat: 'cap', hatColor: '#28456f' },
  captain: { top: '#24365c', trim: '#e0b03c', legs: '#e8dfcb', hat: 'tricorn', hatColor: '#1c2438', hair: '#c9c3b8' },
  soldier: { top: '#9c2f2a', trim: '#efe5cf', legs: '#e8dfcb', hat: 'tophat', hatColor: '#23222a' },
  explorer: { top: '#c2a066', trim: '#7d5e33', legs: '#8f7242', hat: 'pith', hatColor: '#dcc793', beard: '#6b3f20' },
  polar: { top: '#4d5e73', trim: '#e6dccb', legs: '#39424f', hat: 'fur', hatColor: '#8b6a48', beard: '#5a3a22' },
  scientist: { top: '#f0f0ec', trim: '#6d7a88', legs: '#3d4652', hair: '#d6d3cc', hairStyle: 'curly', glasses: true },
  gentleman: { top: '#3a3a46', trim: '#b5894a', legs: '#54505c', hat: 'tophat', hatColor: '#23222a', beard: '#4a2f1d' },
  sultan: { top: '#1f7a6a', trim: '#f0c24b', robe: true, skin: '#b97a4e', hat: 'turban', hatColor: '#f4efe2', beard: '#241a14' },
  // East and southern Africa (City Street): `era: 'africa'` fills crowds with these
  msimulizi: { skin: '#6f4326', hair: '#17110e', top: '#1f7f86', trim: '#f0b541', legs: '#2c2f3a', scarf: '#e4572e', hat: 'kofia', hatColor: '#f4efe2' },
  chief: { skin: '#5f3820', hair: '#17110e', top: '#a3302a', trim: '#f0bf3e', robe: true, cape: '#c98f3a', hat: 'band', hatColor: '#7a2320', beard: '#2a211c', size: 1.08 },
  chiefess: { skin: '#6f4326', hair: '#17110e', top: '#7a2f7c', trim: '#f0bf3e', robe: true, hat: 'wrap', hatColor: '#f0b541' },
  warrior: { skin: '#5f3820', hair: '#17110e', top: '#8f4a2a', trim: '#e6cf9a', legs: '#5f3820', hat: 'band', hatColor: '#3a2519' },
  elder: { skin: '#6a4027', hair: '#d8d4cb', top: '#7d5a36', trim: '#e6cf9a', robe: true, beard: '#d8d4cb' },
  mama: { skin: '#6f4326', hair: '#17110e', top: '#d9662b', trim: '#1f7f86', robe: true, hat: 'wrap', hatColor: '#1f7f86' },
  mkulima: { skin: '#6a4027', hair: '#17110e', top: '#a8893f', trim: '#5d4526', legs: '#5a4632' },
  mtoto: { skin: '#734628', hair: '#17110e', top: '#e0a12e', trim: '#8f5a17', legs: '#3a5fa0', size: 0.72 },
  trader: { skin: '#7b4a2d', hair: '#17110e', top: '#f4efe2', trim: '#d9c08a', robe: true, hat: 'kofia', hatColor: '#e6cf9a', beard: '#231a15' },
  askari: { skin: '#5f3820', hair: '#17110e', top: '#c2a066', trim: '#5b3a22', legs: '#a88a52', hat: 'kofia', hatColor: '#a3302a' },
  officer: { top: '#d9cfae', trim: '#5b3a22', legs: '#cbbf98', hat: 'pith', hatColor: '#ece3c8', beard: '#8a5a2c' },
  worker: { top: '#5c7690', trim: '#3d4e61', legs: '#4a4038', hat: 'cap', hatColor: '#5a5148', beard: '#3b2416' },
};
const CROWD_TOPS = ['#8a6a3c', '#4a7a4c', '#b0563a', '#3a6ea5', '#6b3f78', '#a8893f', '#7d4a34', '#5f6f7a', '#a03a3a', '#d3b888'];
const SKINS = ['#f3c39c', '#e8ae84', '#d99a6c', '#c68458', '#a8683f', '#7b4a2d'];
const AFRICA_SKINS = ['#7b4a2d', '#6f4326', '#5f3820', '#8a5433', '#4f2e1b'];
const HAIR = ['#3b2416', '#1f1712', '#7a4a25', '#b1622b', '#c9a15a', '#b9b4ab'];
/** Who fills a crowd in each era (a `crowd.look` may also name one look for everybody). */
const ERAS: Record<string, string[]> = {
  medieval: ['peasant', 'woman', 'man', 'merchant', 'monk', 'child', 'man', 'woman'],
  ancient: ['greek', 'senator', 'man', 'woman', 'child'],
  egypt: ['egyptian', 'egyptian', 'woman', 'child'],
  africa: ['mkulima', 'mama', 'elder', 'mkulima', 'mama', 'mtoto', 'trader'],
  modern: ['gentleman', 'worker', 'woman', 'man', 'child', 'worker'],
};

export const outfitOf = (look: string | undefined, over?: Outfit): Outfit => ({ skin: '#eeb68c', hair: '#4b2f1c', hairStyle: 'short', legs: '#4c3a2a', ...(LOOKS[look ?? 'man'] ?? LOOKS.man), ...over });
export const extra = (era: string, look: string | undefined, seed: number): Outfit => {
  const named = look && LOOKS[look];
  const o = outfitOf(named ? look : pick(ERAS[era] ?? ERAS.medieval, seed));
  const uniform = named && !['peasant', 'woman', 'man', 'child', 'worker', 'greek', 'mkulima', 'mama', 'mtoto', 'elder'].includes(look!);
  const africa = era === 'africa' && look !== 'officer';
  const skins = africa ? AFRICA_SKINS : era === 'egypt' ? SKINS.slice(3) : SKINS;
  const hairs = africa ? HAIR.slice(1, 2) : HAIR;
  return { ...o, skin: pick(skins, seed + 1), hair: africa && o.hair !== '#17110e' ? o.hair : pick(hairs, seed + 2), ...(o.beard || (!o.robe && rnd(seed + 5) > 0.6) ? { beard: africa && o.beard ? o.beard : pick(hairs, seed + 2) } : {}), ...(uniform ? {} : { top: pick(CROWD_TOPS, seed + 3), ...(o.hat === 'straw' && rnd(seed + 4) > 0.5 ? { hat: pick(['none', 'hood', 'cap'] as const, seed + 6), hatColor: pick(CROWD_TOPS, seed + 7) } : {}) }), size: (o.size ?? 1) * (0.93 + rnd(seed + 8) * 0.14) };
};

export type Pose = { act: Act; mood?: Mood; hold?: Hold; mouth?: number; seed?: number; detail?: boolean };

export const drawHeld = (b: Brush, h: Hold, t: number) => {
  // origin = the hand, +y up along the object
  switch (h) {
    case 'torch': b.put('cyl', [0, 0.12, 0], [0.05, 0.5, 0.05], '#6b4426').put('cyl', [0, 0.38, 0], [0.09, 0.1, 0.09], '#3a2a1f'); b.push().move(0, 0.42, 0); flame(b, 0.3, t); b.pop(); break;
    case 'candle': b.put('cyl', [0, 0.08, 0], [0.06, 0.2, 0.06], '#f3ead0'); b.push().move(0, 0.18, 0); flame(b, 0.14, t); b.pop(); break;
    case 'sword': b.put('box', [0, 0.08, 0], [0.24, 0.04, 0.05], '#c79a3a').put('blade', [0, 0.1, 0], [0.07, 0.8, 0.02], '#dfe5ea').put('cyl', [0, -0.02, 0], [0.04, 0.18, 0.04], '#5b3a22'); break;
    case 'spear': b.put('cyl', [0, 0.25, 0], [0.035, 2, 0.035], '#7a5230').put('blade', [0, 1.24, 0], [0.11, 0.3, 0.03], '#dfe5ea'); break;
    case 'staff': b.put('cyl', [0, 0.1, 0], [0.045, 1.6, 0.045], '#7a5230').put('ring', [0, 0.98, 0], [0.18, 0.18, 0.18], '#e0b03c'); break;
    // tall hide shield of eastern and southern Africa
    case 'ngao': b.put('ball', [0, 0.05, 0.06], [0.6, 1.15, 0.08], '#d9b98a').put('ball', [0.1, 0.22, 0.085], [0.24, 0.34, 0.05], '#5b3a22', { line: 0 }).put('ball', [-0.1, -0.16, 0.085], [0.2, 0.3, 0.05], '#5b3a22', { line: 0 }).put('cyl', [0, 0.05, 0.11], [0.035, 1.2, 0.035], '#7a5230'); break;
    case 'axe': b.put('cyl', [0, 0.15, 0], [0.045, 0.8, 0.045], '#7a5230').put('box', [0.1, 0.48, 0], [0.22, 0.22, 0.03], '#c9d0d6'); break;
    case 'hammer': b.put('cyl', [0, 0.12, 0], [0.04, 0.4, 0.04], '#7a5230').put('box', [0, 0.34, 0], [0.22, 0.11, 0.11], '#6f7680'); break;
    case 'book': b.put('box', [0, 0.05, 0.05], [0.3, 0.36, 0.08], '#8b2f2f', { rot: [-0.5, 0, 0] }).put('box', [0.01, 0.055, 0.052], [0.28, 0.33, 0.065], '#f2e8cd', { rot: [-0.5, 0, 0], line: 0 }); break;
    case 'scroll': b.put('box', [0, 0.05, 0.02], [0.26, 0.34, 0.012], '#f0e2bd', { rot: [-0.3, 0, 0] }).put('cyl', [0, 0.22, -0.03], [0.05, 0.32, 0.05], '#d9c48e', { rot: [0, 0, Math.PI / 2] }).put('cyl', [0, -0.12, 0.07], [0.05, 0.32, 0.05], '#d9c48e', { rot: [0, 0, Math.PI / 2] }); break;
    case 'coin': b.put('cyl', [0, 0.1, 0.03], [0.16, 0.025, 0.16], '#f2bd3a', { rot: [Math.PI / 2, 0, 0] }); break;
    case 'cup': b.put('cyl', [0, 0.1, 0], [0.13, 0.13, 0.13], '#d8a93b').put('cyl', [0, 0.0, 0], [0.04, 0.1, 0.04], '#d8a93b'); break;
    case 'cross': b.put('box', [0, 0.18, 0], [0.06, 0.52, 0.05], '#c79a3a').put('box', [0, 0.28, 0], [0.3, 0.06, 0.05], '#c79a3a'); break;
    case 'lantern': b.put('cyl', [0, -0.16, 0], [0.16, 0.22, 0.16], '#ffd873', { glow: 0.9 }).put('cone', [0, 0, 0], [0.2, 0.12, 0.2], '#4b3a2a').put('cyl', [0, -0.28, 0], [0.19, 0.04, 0.19], '#4b3a2a'); break;
    case 'telescope': b.put('cyl', [0, 0.1, 0.16], [0.08, 0.34, 0.08], '#b98a35', { rot: [Math.PI / 2, 0, 0] }).put('cyl', [0, 0.1, 0.42], [0.11, 0.24, 0.11], '#8a5d2a', { rot: [Math.PI / 2, 0, 0] }); break;
    case 'bag': b.put('ball', [0, -0.14, 0], [0.26, 0.28, 0.26], '#a9814d').put('cyl', [0, 0.02, 0], [0.09, 0.07, 0.09], '#6b4426'); break;
    case 'flag': b.put('cyl', [0, 0.4, 0], [0.035, 1.8, 0.035], '#7a5230'); for (let i = 0; i < 5; i++) b.put('box', [0.09 + i * 0.13, 1.05, Math.sin(t * 5 - i) * 0.03 * i], [0.135, 0.42, 0.02], '#c23b34', { line: 0.4 }); break;
    case 'shield': b.put('blade', [0, 0.3, 0.06], [0.5, 0.62, 0.05], '#f5f1e6', { rot: [0, 0, Math.PI] }).put('box', [0, 0.05, 0.095], [0.08, 0.44, 0.02], '#b8232f', { line: 0 }).put('box', [0, 0.1, 0.095], [0.36, 0.08, 0.02], '#b8232f', { line: 0 }); break;
    case 'key': b.put('ring', [0, 0.26, 0], [0.16, 0.16, 0.2], '#b9bec4').put('cyl', [0, 0.05, 0], [0.035, 0.32, 0.035], '#b9bec4').put('box', [0.05, -0.07, 0], [0.1, 0.06, 0.03], '#b9bec4'); break;
  }
};

export const flame = (b: Brush, s: number, t: number, seed = 0) => {
  const f = 1 + Math.sin(t * 17 + seed) * 0.1 + Math.sin(t * 29 + seed * 2) * 0.07;
  const lean = Math.sin(t * 9 + seed) * 0.12;
  b.put('flame', [0, 0, 0], [s * 0.75, s * 1.35 * f, s * 0.75], '#ff8a1f', { glow: 1, rot: [0, 0, lean] });
  b.put('flame', [0, 0.01, s * 0.12], [s * 0.45, s * 0.85 * f, s * 0.55], '#ffe072', { glow: 1, line: 0, rot: [0, 0, lean * 1.4] });
};

const hat = (b: Brush, o: Outfit) => {
  const c = o.hatColor ?? o.top ?? '#555555';
  const gold = '#f0bf3e';
  switch (o.hat) {
    case 'crown': b.put('cyl', [0, 0.27, -0.01], [0.46, 0.12, 0.46], gold); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.put('cone', [Math.sin(a) * 0.2, 0.37, Math.cos(a) * 0.2 - 0.01], [0.09, 0.13, 0.09], gold, { line: 0.7 }); } b.put('ball', [0, 0.28, 0.22], [0.07, 0.07, 0.05], '#c0262d', { line: 0.5 }); break;
    case 'hood': b.put('ball', [0, 0.05, -0.05], [0.7, 0.74, 0.62], c).put('cone', [0, 0.32, -0.2], [0.26, 0.3, 0.26], c, { rot: [-0.9, 0, 0] }); break;
    case 'cap': b.put('dome', [0, 0.12, -0.01], [0.62, 0.44, 0.6], c).put('cyl', [0, 0.13, 0], [0.64, 0.07, 0.62], c); break;
    case 'straw': b.put('cyl', [0, 0.2, 0], [0.98, 0.04, 0.98], '#e0b95c', { rot: [-0.08, 0, 0] }).put('dome', [0, 0.2, 0], [0.52, 0.42, 0.52], '#e0b95c').put('cyl', [0, 0.24, 0], [0.54, 0.05, 0.54], '#8d2436', { line: 0.4 }); break;
    case 'kettle': b.put('cyl', [0, 0.17, 0], [0.92, 0.035, 0.92], '#aab2bc').put('dome', [0, 0.17, 0], [0.58, 0.56, 0.58], '#b9c1cb').put('box', [0, 0.32, 0], [0.04, 0.3, 0.55], '#8d95a0', { line: 0.4 }); break;
    case 'helm': b.put('cyl', [0, 0.02, 0], [0.64, 0.56, 0.64], '#b9c1cb').put('dome', [0, 0.3, 0], [0.64, 0.22, 0.64], '#c5ccd5').put('box', [0, 0.05, 0.31], [0.4, 0.05, 0.05], '#17130f', { line: 0 }).put('box', [0, 0.02, 0.315], [0.045, 0.5, 0.03], '#e0b03c', { line: 0.4 }); break;
    case 'mitre': b.put('blade', [0, 0.17, 0.05], [0.5, 0.58, 0.16], c, { rot: [-0.08, 0, 0] }).put('box', [0, 0.42, 0.14], [0.06, 0.4, 0.02], gold, { line: 0, rot: [-0.08, 0, 0] }).put('cyl', [0, 0.18, 0], [0.56, 0.08, 0.54], gold); break;
    case 'laurel': for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.put('ball', [Math.sin(a) * 0.3, 0.16, Math.cos(a) * 0.28], [0.08, 0.13, 0.05], '#5f9a45', { rot: [0, a, 0.5], line: 0.5 }); } break;
    case 'nemes': b.put('dome', [0, 0.06, -0.02], [0.66, 0.56, 0.62], gold).put('box', [-0.31, -0.18, 0.0], [0.13, 0.5, 0.28], '#2a62a8').put('box', [0.31, -0.18, 0.0], [0.13, 0.5, 0.28], '#2a62a8').put('cyl', [0, 0.12, 0], [0.65, 0.06, 0.61], '#2a62a8').put('cone', [0, 0.27, 0.27], [0.07, 0.17, 0.07], gold); break;
    case 'horned': b.put('dome', [0, 0.1, 0], [0.62, 0.56, 0.6], c).put('cyl', [0, 0.12, 0], [0.64, 0.08, 0.62], '#c79a3a').put('cone', [-0.36, 0.28, 0], [0.12, 0.34, 0.12], '#efe5cf', { rot: [0, 0, 0.5] }).put('cone', [0.36, 0.28, 0], [0.12, 0.34, 0.12], '#efe5cf', { rot: [0, 0, -0.5] }); break;
    case 'tricorn': b.put('cone', [0, 0.27, 0], [0.98, 0.2, 0.86], c).put('dome', [0, 0.24, 0], [0.5, 0.36, 0.5], c).put('cyl', [0, 0.26, 0], [0.53, 0.04, 0.53], gold, { line: 0.4 }); break;
    case 'tophat': b.put('cyl', [0, 0.23, 0], [0.76, 0.04, 0.76], c).put('cyl', [0, 0.45, 0], [0.48, 0.44, 0.48], c).put('cyl', [0, 0.28, 0], [0.5, 0.07, 0.5], o.trim ?? '#555555', { line: 0.4 }); break;
    case 'veil': b.put('ball', [0, 0.03, -0.06], [0.7, 0.74, 0.62], c).put('robe', [0, -0.55, -0.12], [0.66, 0.7, 0.46], c); break;
    case 'plume': b.put('dome', [0, 0.06, 0], [0.64, 0.6, 0.62], c).put('box', [0, 0.42, -0.04], [0.09, 0.22, 0.56], '#c0262d').put('box', [-0.29, -0.08, 0.1], [0.05, 0.28, 0.2], c).put('box', [0.29, -0.08, 0.1], [0.05, 0.28, 0.2], c); break;
    case 'turban': b.put('ball', [0, 0.24, 0], [0.72, 0.42, 0.68], c).put('ring', [0, 0.2, 0], [0.66, 0.66, 0.9], c, { rot: [Math.PI / 2 - 0.25, 0, 0] }).put('ball', [0, 0.28, 0.32], [0.09, 0.11, 0.05], '#c0262d'); break;
    case 'fur': b.put('ball', [0, 0.05, -0.05], [0.74, 0.76, 0.62], c).put('ring', [0, 0.0, 0.16], [0.6, 0.64, 0.9], '#efe5d2'); break;
    case 'kofia': b.put('cyl', [0, 0.27, -0.01], [0.56, 0.24, 0.55], c).put('cyl', [0, 0.19, -0.01], [0.575, 0.05, 0.565], o.trim ?? gold, { line: 0.4 }); break;
    case 'band': b.put('cyl', [0, 0.17, 0], [0.635, 0.1, 0.615], c); for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; b.put('ball', [Math.sin(a) * 0.32, 0.17, Math.cos(a) * 0.31], [0.055, 0.055, 0.04], i % 2 ? '#f4efe2' : o.trim ?? gold, { line: 0.3 }); } break;
    case 'wrap': b.put('ball', [0, 0.22, -0.05], [0.7, 0.46, 0.68], c).put('ring', [0, 0.16, 0], [0.64, 0.64, 0.8], o.trim ?? gold, { rot: [Math.PI / 2 - 0.2, 0, 0], line: 0.5 }).put('ball', [0.16, 0.44, 0.02], [0.3, 0.26, 0.26], c); break;
    case 'pith': b.put('cyl', [0, 0.16, 0], [0.84, 0.05, 0.92], c).put('dome', [0, 0.16, 0], [0.6, 0.56, 0.62], c).put('cyl', [0, 0.2, 0], [0.62, 0.06, 0.64], '#7d5e33', { line: 0.4 }); break;
  }
};

const MOOD_OF: Partial<Record<Act, Mood>> = { cheer: 'happy', dance: 'happy', laugh: 'happy', scared: 'scared', angry: 'angry', fight: 'angry', wave: 'happy' };

/** Draws one person at the brush's current transform. */
export const drawActor = (b: Brush, o: Outfit, p: Pose, t: number) => {
  const seed = p.seed ?? 0;
  const s = t + seed * 1.7;
  const { act } = p;
  const mood = p.mood ?? MOOD_OF[act] ?? 'calm';
  const skin = o.skin!, top = o.top!, trim = o.trim ?? top;
  const mouth = act === 'talk' ? p.mouth ?? 0.4 + 0.4 * Math.sin(s * 14) : act === 'cheer' || act === 'laugh' ? 0.7 + 0.2 * Math.sin(s * 9) : act === 'scared' ? 0.55 : act === 'angry' ? 0.45 + 0.35 * Math.sin(s * 11) : 0;

  // body motion
  const gait = act === 'walk' ? s * 7.5 : act === 'run' ? s * 12 : 0;
  const stride = act === 'walk' ? 0.55 : act === 'run' ? 0.95 : 0;
  let hop = Math.abs(Math.sin(gait)) * stride * 0.07 + Math.sin(s * 2.2) * 0.006;
  let lean = act === 'run' ? 0.2 : 0;
  let sway = Math.sin(s * 1.3) * 0.02;
  let headP = Math.sin(s * 1.1) * 0.03, headY = Math.sin(s * 0.7) * 0.08;
  // arm = [raise forward, raise sideways, elbow bend]; index 0 = the actor's right (screen left when facing us)
  let R: number[] = [-Math.sin(gait) * stride, 0.14, 0.25], L: number[] = [Math.sin(gait) * stride, 0.14, 0.25];
  let legR = Math.sin(gait) * stride, legL = -legR;
  const w = Math.sin(s * 6);
  switch (act) {
    case 'talk': R = [0.75 + 0.2 * Math.sin(s * 3.1), 0.3, 1.2 + 0.3 * Math.sin(s * 4.3)]; L = [0.35 + 0.25 * Math.sin(s * 2.3 + 1), 0.25, 1.0]; headP += Math.sin(s * 5) * 0.05; break;
    case 'cheer': R = [2.7 + w * 0.2, 0.3, 0.2]; L = [2.7 - w * 0.2, 0.3, 0.2]; hop += Math.abs(Math.sin(s * 5)) * 0.12; headP -= 0.12; break;
    case 'point': R = [1.5 + Math.sin(s * 2) * 0.04, 0.05, 0.02]; break;
    case 'scared': R = [1.9, -0.05, 1.5]; L = [1.9, -0.05, 1.5]; sway += Math.sin(s * 34) * 0.02; headP -= 0.05; lean = -0.12; break;
    case 'angry': R = [2.3 + Math.sin(s * 9) * 0.35, 0.2, 0.5]; L = [0.5, 0.2, 1.2]; lean = 0.1; hop += Math.abs(Math.sin(s * 9)) * 0.03; break;
    case 'think': R = [1.05, -0.2, 2.05]; L = [0.55, -0.25, 1.5]; headP += 0.08; headY += 0.15; break;
    case 'pray': R = [0.95, -0.32, 1.35]; L = [0.95, -0.32, 1.35]; headP += 0.3; break;
    case 'work': { const k = Math.max(0, Math.sin(s * 6)); R = [0.6 + k * 1.9, 0.1, 0.5]; L = [0.8, 0.1, 0.7]; lean = 0.18; headP += 0.2; break; }
    case 'fight': { const k = Math.sin(s * 7); R = [1.4 + k * 1.1, 0.15 + k * 0.2, 0.35]; L = [1.0, 0.1, 1.0]; lean = 0.12 + k * 0.08; legR = 0.35; legL = -0.35; break; }
    case 'give': R = [1.25, 0, 0.3]; L = [1.0, 0, 0.6]; lean = 0.06; break;
    case 'read': R = [0.8, -0.12, 1.1]; L = [0.8, -0.12, 1.1]; headP += 0.3; break;
    case 'wave': R = [2.6, 0.45 + w * 0.25, 0.35]; break;
    case 'look': R = [1.9, 0.0, 2.2]; headY += Math.sin(s * 0.9) * 0.35; break;
    case 'dance': { const d = Math.sin(s * 7.5); R = [1.6 + d * 1.1, 0.5, 0.6]; L = [1.6 - d * 1.1, 0.5, 0.6]; legR = Math.max(0, d) * 0.9; legL = Math.max(0, -d) * 0.9; hop += Math.abs(Math.cos(s * 7.5)) * 0.1; sway += d * 0.14; headY += d * 0.3; break; }
    case 'laugh': R = [0.5, 0.0, 1.7]; L = [0.5, 0.0, 1.7]; hop += Math.abs(Math.sin(s * 10)) * 0.025; headP -= 0.2; break;
  }
  if (p.hold && !['walk', 'run'].includes(act) && ['idle', 'look'].includes(act)) R = p.hold === 'telescope' ? [1.55, -0.12, 0.5] : p.hold === 'book' || p.hold === 'scroll' ? [0.8, -0.05, 1.0] : ['spear', 'staff', 'flag'].includes(p.hold) ? [0.55, 0.22, 0.95] : [0.9, 0.12, 0.9];

  b.push().size(o.size ?? 1);
  if (act === 'lie') b.move(0, 0.24, 0).turn(-Math.PI / 2, 0, 0).move(0, -0.8, 0);
  if (act === 'kneel') b.move(0, -0.3, 0);
  if (act === 'sit') b.move(0, -0.12, 0);
  b.move(0, hop, 0).turn(lean, 0, sway);

  // legs
  const legLen = 0.5;
  for (const [x, a0] of [[-0.12, legR], [0.12, legL]] as const) {
    const a = act === 'sit' ? 1.45 : act === 'kneel' ? -0.9 : a0;
    b.push().move(x, 0.56, 0).turn(-a, 0, 0);
    b.put('cap', [0, -legLen / 2, 0], [0.17, legLen + 0.06, 0.17], o.robe && act !== 'sit' ? '#3b2c22' : o.legs!, o.mail ? { pat: 'mail' } : undefined);
    b.put('ball', [0, -legLen - 0.0, 0.05], [0.19, 0.14, 0.31], '#4a2f1d');
    b.pop();
  }
  // torso
  if (o.robe) b.put('robe', [0, act === 'sit' ? 0.42 : 0.1, 0], [0.62, act === 'sit' ? 0.72 : 1.04, 0.54], top).put('cyl', [0, 0.66, 0], [0.49, 0.06, 0.42], trim, { line: 0.6 });
  else b.put('tunic', [0, 0.44, 0], [0.56, 0.7, 0.46], top, o.mail ? { pat: 'mail' } : undefined).put('cyl', [0, 0.64, 0], [0.545, 0.07, 0.455], trim, { line: 0.6 });
  if (o.robe && p.detail !== false) b.put('cyl', [0, act === 'sit' ? 0.45 : 0.14, 0], [0.72, 0.07, 0.63], trim, { line: 0.5 });
  if (o.tabard) {
    b.put('tunic', [0, 0.4, 0], [0.6, 0.7, 0.5], o.tabard);
    if (o.tabard === '#f5f1e6') b.put('box', [0, 0.78, 0.232], [0.07, 0.3, 0.03], '#b8232f', { line: 0, rot: [-0.06, 0, 0] }).put('box', [0, 0.83, 0.23], [0.22, 0.07, 0.03], '#b8232f', { line: 0, rot: [-0.06, 0, 0] });
    b.put('cyl', [0, 0.64, 0], [0.565, 0.06, 0.475], '#5b3a22', { line: 0.6 });
  }
  if (o.apron) b.put('robe', [0, 0.17, 0.075], [0.44, 0.78, 0.46], o.apron, { line: 0.7 });
  if (o.cape) b.put('robe', [0, 0.16, -0.1], [0.72, 0.96, 0.42], o.cape, { rot: [0.05 + stride * 0.22, 0, 0] });
  if (o.scarf) b.put('ring', [0, 1.08, 0], [0.34, 0.34, 1.1], o.scarf, { rot: [Math.PI / 2, 0, 0] }).put('box', [0.1, 0.92, 0.2], [0.09, 0.3, 0.04], o.scarf, { rot: [-0.15, 0, 0.1 + Math.sin(s * 2) * 0.08] });
  if (!o.robe && !o.mail && p.detail !== false && o.glasses) for (let i = 0; i < 3; i++) b.put('ball', [0, 0.95 - i * 0.12, 0.185 + i * 0.012], [0.04, 0.04, 0.03], trim, { line: 0.4 });

  // arms
  for (const side of [-1, 1] as const) {
    const [f, out, el] = side === -1 ? R : L;
    b.push().move(side * 0.2, 1.02, 0).turn(-f, 0, side * out);
    b.put('cap', [0, -0.13, 0], [0.16, 0.34, 0.16], top, o.mail ? { pat: 'mail' } : undefined);
    b.move(0, -0.27, 0).turn(-el, 0, 0);
    b.put('cap', [0, -0.11, 0], [0.145, 0.3, 0.145], top, o.mail ? { pat: 'mail' } : undefined);
    b.put('cyl', [0, -0.2, 0], [0.15, 0.05, 0.15], trim, { line: 0.5 });
    b.put('ball', [0, -0.28, 0], [0.14, 0.15, 0.14], skin);
    if (side === -1 && act === 'point') b.put('cap', [0, -0.38, 0.01], [0.05, 0.16, 0.05], skin);
    if (side === -1 && p.hold) {
      // the object keeps upright(ish) whatever the arm does
      b.move(0, -0.28, 0.03);
      b.turn(act === 'fight' || act === 'work' || act === 'angry' ? Math.PI * 0.55 : f + el - (lean > 0.1 ? lean : 0), 0, 0);
      drawHeld(b, p.hold, t + seed);
    }
    b.pop();
  }

  // head
  b.push().move(0, 1.4, 0.01).turn(headP, headY, 0);
  b.put('ball', [0, 0, 0], [0.6, 0.62, 0.56], skin);
  if (p.detail !== false) b.put('ball', [-0.3, -0.02, 0], [0.09, 0.14, 0.1], skin).put('ball', [0.3, -0.02, 0], [0.09, 0.14, 0.1], skin);
  const hc = o.hair!;
  if (o.hat !== 'helm' && o.hat !== 'hood' && o.hat !== 'veil' && o.hat !== 'fur') {
    if (o.hairStyle !== 'bald' && o.hairStyle !== 'tonsure') b.put('dome', [0, 0.05, -0.03], [0.65, 0.6, 0.6], hc, { rot: [-0.42, 0, 0] });
    if (o.hairStyle === 'tonsure') b.put('ring', [0, 0.12, -0.02], [0.52, 0.5, 1.5], hc, { rot: [Math.PI / 2 - 0.2, 0, 0] });
    if (o.hairStyle === 'long') b.put('ball', [0, -0.1, -0.16], [0.62, 0.76, 0.36], hc);
    if (o.hairStyle === 'bun') b.put('ball', [0, 0.27, -0.2], [0.26, 0.24, 0.26], hc);
    if (o.hairStyle === 'curly') for (let i = 0; i < 9; i++) { const a = -2.2 + i * 0.55; b.put('ball', [Math.sin(a) * 0.25, 0.22 + Math.cos(a * 1.3) * 0.05, Math.cos(a) * 0.17 - 0.05], [0.2, 0.2, 0.2], hc, { line: 0.8 }); }
  }
  if (!o.hat || o.hat !== 'helm') {
    if (o.beak) {
      b.put('ball', [0, 0, 0.02], [0.63, 0.64, 0.58], '#cdb38a').put('cone', [0, -0.09, 0.45], [0.22, 0.56, 0.22], '#cdb38a', { rot: [Math.PI / 2 + 0.28, 0, 0] });
      for (const x of [-0.13, 0.13]) b.put('cyl', [x, 0.05, 0.27], [0.17, 0.06, 0.17], '#8a6a3c', { rot: [Math.PI / 2, 0, x] }).put('cyl', [x, 0.05, 0.295], [0.11, 0.05, 0.11], '#2d3b3a', { rot: [Math.PI / 2, 0, x], line: 0 });
    } else {
      const blink = (s * 0.31) % 1 < 0.035 ? 0.12 : 1;
      const wide = mood === 'scared' ? 1.25 : mood === 'smug' ? 0.62 : mood === 'angry' ? 0.8 : 1;
      const gx = Math.sin(s * 0.6) * 0.016;
      for (const x of [-0.115, 0.115]) {
        if (blink < 1) b.put('box', [x, 0.03, 0.272], [0.13, 0.02, 0.03], '#2a1a12', { line: 0 });
        else b.put('ball', [x, 0.04, 0.238], [0.155, 0.17 * wide, 0.09], '#ffffff', { glow: 0.55, line: 0.7 });
        if (blink === 1) b.put('ball', [x + gx, 0.035, 0.277], [0.06, 0.07 * Math.min(1, wide), 0.03], '#17110d', { line: 0 });
        const tilt = mood === 'angry' ? 0.45 : mood === 'sad' || mood === 'scared' ? -0.4 : 0;
        b.put('box', [x, 0.16 + (mood === 'scared' ? 0.03 : 0) - (mood === 'angry' ? 0.025 : 0), 0.25], [0.15, 0.035, 0.04], o.beard ?? hc, { rot: [0, x, x < 0 ? -tilt : tilt], line: 0.4 });
      }
      b.put('ball', [0, -0.05, 0.3], [0.1, 0.12, 0.13], skin, { line: 0.8 });
      if (o.beard) b.put('ball', [0, -0.21, 0.1], [0.5, 0.34, 0.42], o.beard).put('ball', [-0.07, -0.115, 0.285], [0.16, 0.065, 0.08], o.beard, { rot: [0, 0, 0.25], line: 0.6 }).put('ball', [0.07, -0.115, 0.285], [0.16, 0.065, 0.08], o.beard, { rot: [0, 0, -0.25], line: 0.6 });
      const mz = o.beard ? 0.302 : 0.244, my = o.beard ? -0.185 : -0.165;
      if (mouth > 0.08) b.put('ball', [0, my, mz], [0.13, 0.03 + 0.1 * mouth, 0.04], '#5a1717', { line: 0.6 });
      else if (mood === 'happy' || mood === 'smug') b.put('smile', [0, my + 0.025, mz + 0.008], [0.13, 0.08, 0.1], '#4a1d14', { line: 0 });
      else if (mood === 'sad' || mood === 'angry') b.put('smile', [0, my - 0.02, mz + 0.008], [0.12, 0.06, 0.1], '#4a1d14', { line: 0, rot: [0, 0, Math.PI] });
      else b.put('box', [0, my, mz + 0.008], [0.1, 0.016, 0.02], '#4a1d14', { line: 0 });
      if (o.glasses) { for (const x of [-0.115, 0.115]) b.put('ring', [x, 0.04, 0.29], [0.21, 0.21, 0.2], '#2a2320', { line: 0 }); b.put('box', [0, 0.05, 0.31], [0.05, 0.02, 0.02], '#2a2320', { line: 0 }); }
    }
  }
  hat(b, o);
  b.pop().pop();
};
