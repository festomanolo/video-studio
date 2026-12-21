import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { useStudio } from '../context';
import { CAPS, SANS } from '../fonts';
import { E, prog, spr, SPR } from '../lib/anim';
import type { Word } from '../types';

/** Groups words into short pages: breaks on punctuation, pauses, or `max` words. */
export const paginate = (words: Word[], max: number) => {
  const pages: Word[][] = [];
  let cur: Word[] = [];
  words.forEach((w, i) => {
    const prev = words[i - 1];
    const gap = prev ? w.start - prev.end : 0;
    const newScene = prev && prev.scene !== w.scene;
    if (cur.length && (cur.length >= max || gap > 0.35 || newScene)) {
      pages.push(cur);
      cur = [];
    }
    cur.push(w);
    if (/[.!?,;:]$/.test(w.text) && cur.length >= Math.ceil(max / 2)) {
      pages.push(cur);
      cur = [];
    }
  });
  if (cur.length) pages.push(cur);
  return pages;
};

/** Words worth a colour pop: numbers, ALL-CAPS, code-ish identifiers (foo(), snake_case, a.b, camelCase), quoted. */
export const isKeyWord = (text: string) => {
  const core = text.replace(/^[\s"'“‘(]+|[\s.,!?;:"'”’)]+$/g, '');
  if (!core) return false;
  if (/\d/.test(core)) return true;
  if (core.length >= 2 && /^[A-Z][A-Z0-9_\-]+$/.test(core)) return true;
  if (/[()_]|\w\.\w|[a-z][A-Z]/.test(core)) return true;
  return /^["'`“‘]/.test(text);
};

/**
 * Word-synced captions.
 *  - "pop": trend style. 1-3 huge words, the spoken word pops and takes the accent colour.
 *  - "clean": explainer style. A calm line, the spoken word highlighted.
 *  - "toon": cartoon scenes. Two words at a time in condensed caps with an ink stroke; key words in yellow.
 */
export const Captions: React.FC<{ variant: 'pop' | 'clean' | 'toon'; y: number; maxWidth: number; left?: number }> = ({ variant, y, maxWidth, left }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { timeline, theme, layout } = useStudio();
  const t = frame / fps;
  const pages = React.useMemo(() => paginate(timeline.words, variant === 'toon' ? 2 : variant === 'pop' ? 3 : 6), [timeline.words, variant]);
  const page = pages.find((p) => t >= p[0].start - 0.08 && t <= p[p.length - 1].end + 0.25);
  if (!page) return null;
  const pageStart = Math.round((page[0].start - 0.08) * fps);
  const enter = spr(frame, pageStart, fps, variant === 'pop' ? SPR.pop : SPR.soft);
  if (variant === 'toon') {
    const s = layout.u * (layout.vertical ? 11 : 8.4);
    return (
      <div style={{ position: 'absolute', left: 0, width: layout.w, top: y, textAlign: 'center', fontFamily: CAPS, fontSize: s, lineHeight: 1, textTransform: 'uppercase', whiteSpace: 'nowrap', transform: `translateY(-50%) scale(${0.9 + 0.1 * enter})` }}>
        {page.map((w, i) => (
          <span key={i} style={{ marginLeft: i ? s * 0.22 : 0, color: isKeyWord(w.text) ? '#FFD23E' : '#FFFFFF', WebkitTextStroke: `${s * 0.13}px #17100b`, paintOrder: 'stroke fill', textShadow: `0 ${s * 0.05}px 0 #17100b` }}>
            {w.text}
          </span>
        ))}
      </div>
    );
  }
  const size = variant === 'pop' ? layout.u * 9.2 : layout.u * 5.8;

  return (
    <div
      style={{
        position: 'absolute',
        left: left ?? (layout.w - maxWidth) / 2,
        width: maxWidth,
        top: y,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        gap: `0 ${size * 0.28}px`,
        fontFamily: SANS,
        fontWeight: variant === 'pop' ? 900 : 650,
        fontSize: size,
        lineHeight: 1.08,
        letterSpacing: variant === 'pop' ? '-0.02em' : '-0.01em',
        textTransform: variant === 'pop' ? 'uppercase' : 'none',
        transform: `translateY(-50%) scale(${0.85 + 0.15 * enter})`,
        opacity: Math.min(1, enter * 1.4),
        textAlign: 'center',
        textShadow: '0 2px 14px rgba(0,0,0,0.45)',
      }}
    >
      {page.map((w, i) => {
        const active = t >= w.start && t < w.end + 0.06;
        const said = t >= w.start;
        const pop = prog(frame, w.start * fps - 1, w.start * fps + 5, E.out);
        const key = isKeyWord(w.text);
        // A scaled word grows from its centre; push neighbours aside by the extra half-width (≈0.62 em per
        // uppercase heavy glyph) so a long active word never swallows the gap ("MYDICTIONARY").
        const room = (s: number) => `0 ${Math.max(0, (s - 1) * w.text.length * size * 0.31)}px`;
        if (variant === 'pop') {
          const s = active ? 1 + (key ? 0.2 : 0.12) * pop : key ? 1.06 : 1;
          return (
            <span
              key={i}
              style={{
                display: 'inline-block',
                margin: room(key ? 1.2 : 1.12), // reserved up front: no reflow while words pop
                color: active ? theme.accent : key ? theme.accent2 : '#FFFFFF',
                transform: `scale(${s}) rotate(${active ? -2 * pop : 0}deg)`,
                WebkitTextStroke: `${size * 0.09}px #000`,
                paintOrder: 'stroke fill',
                textShadow: `0 ${size * 0.06}px 0 #000, 0 0 ${size * 0.5}px rgba(0,0,0,0.45)`,
              }}
            >
              {w.text}
            </span>
          );
        }
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              color: said ? (key ? theme.accent : theme.ink) : theme.muted,
              fontWeight: key ? 800 : undefined,
              opacity: said ? 1 : 0.55,
              transform: key && active ? `scale(${1 + 0.1 * pop})` : undefined,
              margin: key ? room(1.1) : undefined,
              background: active ? `${theme.accent}33` : 'transparent',
              boxShadow: active ? `0 0 0 ${size * 0.12}px ${theme.accent}33` : 'none',
              borderRadius: size * 0.18,
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};
