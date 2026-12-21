// Shared look of visual lessons: colours (Scholar's Sphere palette), outlined text, small rich-text notation.
import React from 'react';

export const INK = '#23262A';
export const COLORS: Record<string, string> = {
  ink: INK, paper: '#FCFBF9', white: '#FFFFFF', grey: '#8D9299', line: '#C9CED3',
  teal: '#0FA3B5', deepteal: '#0B7F8C', softteal: '#BFECF1',
  amber: '#F5A81C', deepamber: '#C77A06', softamber: '#FFE3A6',
  coral: '#EE6148', softcoral: '#FBC9BF', blue: '#2F6FD0', softblue: '#BCD6F8',
  green: '#3E9B57', softgreen: '#C4E8C6', purple: '#7B5BD0', softpurple: '#DACFF7', brown: '#8A5A33', none: 'none',
};
export const color = (c: unknown, fallback = INK) => (typeof c === 'string' ? COLORS[c] ?? c : fallback);

/** Rounded and heavy, friendly to young readers. Greek and symbols fall back to Manrope. */
export const ROUND = '"Arial Rounded MT Bold", "Manrope Variable", Manrope, sans-serif';

/**
 * Tiny notation: `{1/2}` stacked fraction, `x^2` / `x^{10}` superscript, `H_2` subscript, `[amber:text]` coloured run.
 */
export const Rich: React.FC<{ s: string }> = ({ s }) => {
  const out: React.ReactNode[] = [];
  const re = /\{([^{}/]+)\/([^{}]+)\}|([\^_])(?:\{([^{}]*)\}|([−-]?[A-Za-z0-9+−]))|\[([a-z]+):((?:[^[\]])*)\]/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    last = re.lastIndex;
    const key = m.index;
    if (m[1] !== undefined) {
      out.push(
        <span key={key} style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', verticalAlign: 'middle', fontSize: '0.68em', lineHeight: 1.02, margin: '0 0.12em' }}>
          <span><Rich s={m[1]} /></span>
          <span style={{ alignSelf: 'stretch', height: '0.11em', minWidth: '0.8em', background: 'currentColor', borderRadius: 9, margin: '0.08em 0', position: 'relative', zIndex: 1, boxShadow: 'var(--edge, none)' }} />
          <span><Rich s={m[2]} /></span>
        </span>,
      );
    } else if (m[3]) {
      out.push(<span key={key} style={{ fontSize: '0.62em', position: 'relative', top: m[3] === '^' ? '-0.62em' : '0.28em' }}>{m[4] ?? m[5]}</span>);
    } else out.push(<span key={key} style={{ color: color(m[6]) }}><Rich s={m[7]} /></span>);
  }
  if (last < s.length) out.push(s.slice(last));
  return <>{out}</>;
};

/** Sticker text: coloured letters with a thick ink edge, readable over anything. */
export const outlined = (size: number, edge = INK): React.CSSProperties => ({ ['--edge' as string]: `0 0 0 ${size * 0.07}px ${edge}`, WebkitTextStroke: `${size * 0.2}px ${edge}`, paintOrder: 'stroke fill', strokeLinejoin: 'round' } as React.CSSProperties);
