// The place around the board. Flat shapes with an ink edge; drawn once, never moves, so eyes stay on the board.
import React from 'react';
import { INK, ROUND } from './ink';

const S = { stroke: INK, strokeWidth: 5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
const Poster: React.FC<{ x: number; w: number; c: string; title: string; children: React.ReactNode }> = ({ x, w, c, title, children }) => (
  <g transform={`translate(${x} -14)`}>
    <rect width={w} height={196} rx={8} fill="#FCFBF9" {...S} />
    <path d={`M0 52 L0 8 Q0 0 8 0 L${w - 8} 0 Q${w} 0 ${w} 8 L${w} 52 Z`} fill={c} {...S} />
    <text x={w / 2} y={41} textAnchor="middle" fontFamily={ROUND} fontSize={23} fill="#fff">{title}</text>
    {children}
  </g>
);
const Clock = () => (
  <g transform="translate(966 88)"><circle r={62} fill="#FCFBF9" {...S} strokeWidth={9} />{Array.from({ length: 12 }, (_, i) => <path key={i} d="M0 -48 L0 -42" transform={`rotate(${i * 30})`} {...S} />)}<path d="M0 0 L-24 -20 M0 0 L8 -38" {...S} strokeWidth={6} /></g>
);
const SphereBadge = () => <Poster x={34} w={250} c="#0B7F8C" title="SCHOLAR'S SPHERE"><circle cx={125} cy={122} r={48} fill="#0FA3B5" {...S} /><path d="M77 122 L173 122 M125 74 C92 100 92 144 125 170 M125 74 C158 100 158 144 125 170" fill="none" stroke={INK} strokeWidth={4} /></Poster>;

const Desk: React.FC<{ top: string; front: string; dark: string; children?: React.ReactNode }> = ({ top, front, dark, children }) => (
  <>
    <rect y={1690} width={1080} height={230} fill={front} />
    {[0, 372, 744].map((x) => <g key={x}><rect x={x + 14} y={1742} width={336} height={72} rx={8} fill={front} stroke={dark} strokeWidth={6} /><rect x={x + 14} y={1826} width={336} height={94} rx={8} fill={front} stroke={dark} strokeWidth={6} /><circle cx={x + 182} cy={1778} r={9} fill="#F5D9A8" {...S} strokeWidth={4} /><circle cx={x + 182} cy={1868} r={9} fill="#F5D9A8" {...S} strokeWidth={4} /></g>)}
    <rect y={1682} width={1080} height={44} fill={top} {...S} />
    {children}
  </>
);
const Books = () => <g transform="translate(40 1682)">{[['#EE6148', 0, 190], ['#F5A81C', 10, 164], ['#0FA3B5', -4, 178]].map(([c, x, w], i) => <g key={i}><rect x={x as number} y={-34 * (i + 1)} width={w as number} height={34} rx={6} fill={c as string} {...S} /><path d={`M${(x as number) + 22} ${-34 * (i + 1)} l0 34`} {...S} strokeWidth={4} /></g>)}</g>;

const Class = () => (
  <>
    <rect width={1080} height={1700} fill="#EEEBE6" />
    <rect y={1560} width={1080} height={130} fill="#DDD6CA" /><path d="M0 1560 L1080 1560" stroke="#C9BFAF" strokeWidth={5} />
    <SphereBadge />
    <Poster x={316} w={250} c="#EE6148" title="SHAPES"><circle cx={55} cy={118} r={30} fill="#EE6148" {...S} /><path d="M125 86 L158 146 L92 146 Z" fill="#2F6FD0" {...S} /><rect x={172} y={90} width={56} height={56} fill="#3E9B57" {...S} /></Poster>
    <Poster x={598} w={266} c="#2F6FD0" title="TIMES TABLE">{[1, 2, 3].map((r) => [1, 2, 3, 4, 5].map((c) => <text key={`${r}${c}`} x={-20 + c * 52} y={50 + r * 41} textAnchor="middle" fontFamily={ROUND} fontSize={24} fill={r === c ? '#C77A06' : INK}>{r * c}</text>))}</Poster>
    <Clock />
    <Desk top="#A86F42" front="#8A5A33" dark="#6B4222"><Books /><g transform="translate(850 1682)"><path d="M0 0 L190 0 L0 -120 Z M34 -20 L34 -62 L100 -20 Z" fillRule="evenodd" fill="#5AA9F0" {...S} /></g></Desk>
  </>
);
const Flask: React.FC<{ x: number; y: number; c: string; round?: boolean }> = ({ x, y, c, round }) => (
  <g transform={`translate(${x} ${y})`}>{round
    ? <><path d="M-12 -118 L-12 -78 A42 42 0 1 0 12 -78 L12 -118" fill="#fff" {...S} /><path d="M-41 -36 A42 42 0 0 0 41 -36 Z" fill={c} {...S} /></>
    : <><path d="M-14 -118 L-14 -74 L-50 0 L50 0 L14 -74 L14 -118" fill="#fff" {...S} /><path d="M-33 -36 L33 -36 L50 0 L-50 0 Z" fill={c} {...S} /></>}<path d="M-20 -118 L20 -118" {...S} strokeWidth={9} /></g>
);
const Lab = () => (
  <>
    <rect width={1080} height={1700} fill="#E3EEEC" />
    <rect y={1560} width={1080} height={130} fill="#C9DBD8" /><path d="M0 1560 L1080 1560" stroke="#AFC7C3" strokeWidth={5} />
    <SphereBadge />
    <Poster x={316} w={250} c="#7B5BD0" title="ELEMENTS">{['H', 'C', 'N', 'O', 'Na', 'Cl', 'Ca', 'Fe'].map((e, i) => <g key={e} transform={`translate(${18 + (i % 4) * 55} ${66 + Math.floor(i / 4) * 60})`}><rect width={49} height={52} rx={5} fill={['#FFE3A6', '#C9CED3', '#BCD6F8', '#FBC9BF', '#DACFF7', '#C4E8C6', '#DACFF7', '#FFE3A6'][i]} {...S} strokeWidth={4} /><text x={24.5} y={35} textAnchor="middle" fontFamily={ROUND} fontSize={24} fill={INK}>{e}</text></g>)}</Poster>
    <Poster x={598} w={266} c="#3E9B57" title="LAB RULES">{[0, 1, 2].map((i) => <g key={i} transform={`translate(26 ${76 + i * 36})`}><path d="M0 8 L8 17 L24 -2" fill="none" stroke="#3E9B57" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" /><path d={`M46 8 L${[210, 180, 200][i]} 8`} stroke="#C9CED3" strokeWidth={9} strokeLinecap="round" /></g>)}</Poster>
    <Clock />
    <Desk top="#F4F1EA" front="#5F8F94" dark="#477277"><Flask x={96} y={1682} c="#EE6148" /><Flask x={206} y={1682} c="#F5A81C" round /><Flask x={984} y={1682} c="#7B5BD0" /></Desk>
  </>
);
const Field = () => (
  <>
    <rect width={1080} height={1920} fill="#CDEAF3" />
    <path d="M0 1500 L300 1120 Q360 1060 430 1120 L780 1500 Z" fill="#9DB7C9" transform="translate(300 60)" /><path d="M560 1240 L660 1118 Q664 1112 700 1140 L770 1240 L730 1220 L690 1250 L650 1218 L610 1252 Z" fill="#fff" />
    <SphereBadge />
    <g transform="translate(470 100)"><path d="M-92 44 A40 40 0 0 1 -80 -28 A56 56 0 0 1 24 -46 A44 44 0 0 1 90 -4 A28 28 0 0 1 82 44 Z" fill="#fff" {...S} /></g>
    <g transform="translate(760 70) scale(.72)"><path d="M-92 44 A40 40 0 0 1 -80 -28 A56 56 0 0 1 24 -46 A44 44 0 0 1 90 -4 A28 28 0 0 1 82 44 Z" fill="#fff" {...S} /></g>
    <g transform="translate(972 96)">{Array.from({ length: 10 }, (_, i) => <path key={i} d="M0 -72 L0 -88" transform={`rotate(${i * 36})`} stroke="#F5A81C" strokeWidth={10} strokeLinecap="round" />)}<circle r={56} fill="#FFD25E" {...S} /></g>
    <path d="M0 1600 Q280 1540 560 1600 T1080 1590 L1080 1920 L0 1920 Z" fill="#8CC98B" {...S} />
    <path d="M0 1740 Q300 1690 620 1745 T1080 1735 L1080 1920 L0 1920 Z" fill="#6DB56F" />
    {[60, 210, 860, 1010].map((x, i) => <path key={x} d="M0 0 C-6 -22 -16 -32 -24 -38 M0 0 C0 -26 2 -40 4 -50 M0 0 C8 -20 18 -28 26 -32" transform={`translate(${x} ${1770 + (i % 2) * 70})`} fill="none" stroke="#3E9B57" strokeWidth={8} strokeLinecap="round" />)}
  </>
);
export const ROOMS: Record<string, React.FC> = { class: Class, lab: Lab, field: Field };
