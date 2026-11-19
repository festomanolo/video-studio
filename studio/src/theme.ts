import data from './themes.json';

export type Palette = {
  label?: string;
  group?: 'dark' | 'light';
  bg: string;
  bg2: string;
  surface: string;
  surface2: string;
  ink: string;
  muted: string;
  accent: string;
  accent2: string;
  good: string;
  bad: string;
};

export type Style = {
  label: string;
  about: string;
  body: string;
  display: string;
  displayWeight: number;
  uppercase: boolean;
  /** aurora | dots | paper | blocks | grid | spotlight */
  background: string;
  /** 0..1: drifting colour glow (blobs, accent shapes, glows on bars). */
  glow: number;
  grain: number;
  vignette: number;
  /** Bar height as a fraction of frame height (0 = none). */
  letterbox: number;
};

export type Theme = Palette & {
  name: string;
  dark: boolean;
  line: string;
  /** Text colour that reads on `accent` (dark on yellow/lime, white on blue/red). */
  onAccent: string;
  style: Style & { id: string; bodyFont: string; displayFont: string };
  /** prism-react-renderer token colours */
  code: { plain: string; keyword: string; string: string; number: string; comment: string; fn: string; type: string; punct: string; op: string };
};

const darkCode = { plain: '#E6E8EE', keyword: '#C792EA', string: '#A5E88B', number: '#F9B26C', comment: '#6B7489', fn: '#82AAFF', type: '#FFCB6B', punct: '#8F98AE', op: '#89DDFF' };
const lightCode = { plain: '#24292F', keyword: '#8250DF', string: '#0A7F3F', number: '#B35900', comment: '#8A8F98', fn: '#0550AE', type: '#953800', punct: '#57606A', op: '#0969DA' };

export const PALETTES = data.palettes as Record<string, Palette>;
export const STYLES = data.styles as Record<string, Style>;
const FONTS = data.fonts as Record<string, string>;

/** Relative luminance (0 black .. 1 white) of #RRGGBB. */
export const luminance = (hex: string) => {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

/**
 * Theme = palette (colours) + style (fonts, background, finish).
 * `name`: a palette id; `palette`: a full custom palette object (e.g. "auto" resolved from screenshots by `vs build`),
 * which wins over `name`; `style`: a style id.
 */
export const getTheme = (name?: string | null, palette?: Partial<Palette> | null, style?: string | null): Theme => {
  const base = PALETTES[name ?? ''] ?? PALETTES.midnight;
  const p = { ...base, ...(palette && typeof palette === 'object' ? palette : {}) } as Palette;
  const dark = p.group ? p.group === 'dark' : luminance(p.bg) < 0.35;
  const sid = style && STYLES[style] ? style : 'glow';
  const st = STYLES[sid];
  return {
    ...p,
    name: name ?? 'custom',
    dark,
    line: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.09)',
    onAccent: luminance(p.accent) > 0.45 ? '#0A0A0A' : '#FFFFFF',
    style: { ...st, id: sid, bodyFont: FONTS[st.body] ?? FONTS.inter, displayFont: FONTS[st.display] ?? FONTS.inter },
    code: dark ? darkCode : lightCode,
  };
};

/** Back-compat: the old map of named themes (default style). */
export const THEMES: Record<string, Theme> = Object.fromEntries(Object.keys(PALETTES).map((k) => [k, getTheme(k)]));

/**
 * Headline face of the theme's style, spread LAST into a headline's style object. Empty for the
 * default Inter display so existing looks stay identical.
 */
export const display = (t: Theme): import('react').CSSProperties => {
  const st = t.style;
  if (st.display === 'inter') return {};
  return {
    fontFamily: 'var(--vs-display)',
    fontWeight: st.displayWeight,
    ...(st.uppercase ? { textTransform: 'uppercase', letterSpacing: '0.015em', lineHeight: 0.95 } : { letterSpacing: '-0.02em' }),
  };
};
