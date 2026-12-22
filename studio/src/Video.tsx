import React from 'react';
import { AbsoluteFill, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Audio } from '@remotion/media';
import './fonts';
import { SceneProvider, StudioProvider, type Layout } from './context';
import { getTheme } from './theme';
import { Scene3D } from './scenes/scene3d';
import { ToonScene } from './scenes/toon';
import { LessonFilm } from './lesson/LessonFilm';
import type { Scene, Timeline } from './types';
import { Ambient, PhotoBg, ScenePhoto } from './components/Background';
import { Host } from './avatar/VideoAvatar';
import { Captions } from './components/Captions';
import { HostClip } from './components/HostClip';
import * as X from './scenes/explainer';
import * as T from './scenes/trend';
import { MockupScene } from './scenes/mockup';
import { DuoScene, WalkthroughScene, WallScene } from './scenes/product';
import { prog } from './lib/anim';
import { planTransitions, SceneFrame, Transitions } from './effects/Transition';
import { BgAccent, Finish, Grain } from './effects/Overlays';
import { Effects } from './effects/Library';

const layoutFor = (tl: Timeline): Layout => {
  const w = tl.width;
  const h = tl.height;
  const vertical = h > w;
  const u = Math.min(w, h) / 100;
  if (tl.mode === 'trend') return { w, h, vertical, u, stage: { x: u * 6, y: h * 0.1, w: w - u * 12, h: h * 0.55 } };
  // Explainer: content up top / left, avatar peeking from the bottom (right in landscape).
  if (vertical) return { w, h, vertical, u, stage: { x: u * 6, y: h * 0.07, w: w - u * 12, h: h * 0.52 } };
  if (w === h) return { w, h, vertical, u, stage: { x: u * 6, y: u * 6, w: w - u * 12, h: h * 0.56 } };
  return { w, h, vertical, u, stage: { x: u * 7, y: u * 8, w: w * 0.66, h: h - u * 30 } };
};

const SceneView: React.FC<{ scene: Scene }> = ({ scene }) => {
  const v = scene.visual;
  switch (v.type) {
    case 'title': return <X.TitleScene v={v} />;
    case 'code': return <X.CodeScene v={v} />;
    case 'terminal': return <X.TerminalScene v={v} />;
    case 'bullets': return <X.BulletsScene v={v} />;
    case 'diagram': return <X.DiagramScene v={v} />;
    case 'compare': return <X.CompareScene v={v} />;
    case 'stat': return <X.StatScene v={v} />;
    case 'image': return <X.ImageScene v={v} />;
    case 'footage': return <X.FootageScene v={v} />;
    case 'device': return <X.DeviceScene v={v} />;
    case 'mockup': return <MockupScene v={v} />;
    case 'walkthrough': return <WalkthroughScene v={v} />;
    case 'duo': return <DuoScene v={v} />;
    case 'wall': return <WallScene v={v} />;
    case 'quote': return <X.QuoteScene v={v} />;
    case 'outro': return <X.OutroScene v={v} />;
    case 'scene3d': return <Scene3D v={v} />;
    case 'toon': return <ToonScene v={v} />;
    case 'hook': return <T.HookScene v={v} />;
    case 'story': return <T.StoryScene v={v} />;
    case 'list': return <T.ListScene v={v} />;
    case 'quiz': return <T.QuizScene v={v} />;
    case 'wyr': return <T.WyrScene v={v} />;
    case 'fact': return <T.FactScene v={v} />;
    default: return null;
  }
};

/** Music bed: fades in/out and ducks under the voice. */
const Music: React.FC<{ tl: Timeline }> = ({ tl }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  if (!tl.music) return null;
  const t = frame / fps;
  const speaking = tl.scenes.some((s) => s.speechStart != null && t >= s.speechStart - 0.15 && t <= (s.speechEnd ?? 0) + 0.2);
  const fade = Math.min(prog(frame, 0, fps * 0.8), 1 - prog(frame, durationInFrames - fps * 1.5, durationInFrames));
  return <Audio src={staticFile(tl.music.src)} volume={tl.music.volume * fade * (speaking ? 0.6 : 1.6)} loop />;
};

export const Video: React.FC<{ timeline: Timeline }> = ({ timeline: tl }) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const theme = getTheme(tl.theme ?? (tl.mode === 'trend' ? 'neon' : 'midnight'), tl.palette, tl.style);
  const glow = theme.style.glow;
  const layout = layoutFor(tl);
  const explainer = tl.mode === 'explainer';
  const scene = tl.scenes.find((s) => frame / fps >= s.start && frame / fps < s.end);
  const toon = scene?.visual.type === 'toon';
  const clip = !!(scene?.visual as { hostVideo?: string } | undefined)?.hostVideo;
  const capVariant = toon ? 'toon' : explainer ? 'clean' : 'pop';
  const fullBleed = scene && ['quiz', 'wyr', 'story', 'hook'].includes(scene.visual.type);
  const plan = React.useMemo(() => planTransitions(tl), [tl]);

  // Visual lessons are one continuous board: no per-scene cuts, host, overlays or grain.
  if (tl.scenes.length && tl.scenes.every((s) => s.visual.type === 'lesson')) {
    return (
      <StudioProvider timeline={tl} theme={theme} layout={layout}>
        <LessonFilm timeline={tl} />
        {tl.narration && <Audio src={staticFile(tl.narration)} />}
        <Music tl={tl} />
      </StudioProvider>
    );
  }

  return (
    <StudioProvider timeline={tl} theme={theme} layout={layout}>
      <AbsoluteFill style={{ background: theme.bg, overflow: 'hidden', ['--vs-body' as string]: theme.style.bodyFont, ['--vs-display' as string]: theme.style.displayFont, fontFamily: theme.style.bodyFont }}>
        {tl.background ? <PhotoBg src={tl.background} scrim={0.62} /> : <Ambient intensity={explainer ? 0.8 : 1.2} />}
        {glow > 0 && <BgAccent a={theme.accent} b={theme.accent2} strength={(explainer ? 0.8 : 1) * glow} />}

        {tl.scenes.map((s) => {
          const from = Math.round(s.start * fps);
          const dur = Math.max(1, Math.round(s.end * fps) - from);
          return (
            <Sequence key={s.index} from={from} durationInFrames={dur} name={`${s.index + 1} ${s.visual.type}`}>
              <SceneProvider scene={s}>
                {s.visual.bg && <ScenePhoto src={s.visual.bg} move={s.index} />}
                <SceneFrame kind={plan[s.index]?.kind ?? 'cut'} calm={explainer}>
                  {(s.visual as { hostVideo?: string }).hostVideo ? <HostClip src={(s.visual as { hostVideo?: string }).hostVideo!} dur={dur} /> : <SceneView scene={s} />}
                </SceneFrame>
                {/* `"fx"` on the visual: OpenFilm library effects over this scene (Library.tsx). */}
                <Effects fx={(s.visual as { fx?: unknown }).fx} accent={theme.accent} accent2={theme.accent2} />
              </SceneProvider>
            </Sequence>
          );
        })}

        {/* Talking host: presentation changes per scene, sometimes hidden (src/avatar/host.ts). */}
        <Host />

        {/* Project-wide `"fx"`: library effects over the whole video, under the captions. */}
        <Effects fx={tl.fx} accent={theme.accent} accent2={theme.accent2} />

        {!fullBleed && (
          <Captions
            variant={capVariant}
            y={toon || clip ? layout.h * (layout.vertical ? 0.74 : 0.87) : explainer ? (layout.vertical ? layout.h * 0.635 : layout.h - layout.u * 11) : layout.h * 0.72}
            maxWidth={explainer && !layout.vertical ? layout.w * 0.62 : layout.w * 0.88}
            // Landscape explainers: keep captions under the content, clear of the host on the right.
            left={!toon && explainer && !layout.vertical && layout.w !== layout.h ? layout.stage.x : undefined}
          />
        )}

        {!explainer && (
          <div style={{ position: 'absolute', top: 0, left: 0, height: layout.u * 0.7, width: `${(frame / Math.max(1, tl.durationInFrames)) * 100}%`, background: theme.accent, boxShadow: glow > 0 ? `0 0 20px ${theme.accent}` : 'none' }} />
        )}

        {tl.narration && <Audio src={staticFile(tl.narration)} />}
        <Music tl={tl} />
        {/* Cut overlays (wipe/flash/whip lines) + varied cut sounds, then grain/vignette on top. */}
        <Transitions tl={tl} plan={plan} accent={theme.accent} />
        <Finish vignette={toon ? 0 : theme.style.vignette} letterbox={toon ? 0 : theme.style.letterbox} dark={theme.dark} />
        {theme.style.grain > 0 && !toon && <Grain strength={theme.style.grain * (explainer ? 1 : 1.3)} />}
      </AbsoluteFill>
    </StudioProvider>
  );
};

