import React from 'react';
import { Sequence, staticFile, useVideoConfig } from 'remotion';
import { Audio } from '@remotion/media';
import { useSceneMaybe, useStudio } from '../context';

/**
 * Sound effects. Files live in studio/public/sfx: the procedural kit from scripts/make-sfx.sh
 * (peak -3 dBFS) plus a few remotion.media downloads (whoosh, whip, ding, vine-boom, ...).
 *
 * Mixing rules, applied here so scenes only say *what* and *when*:
 *  - SFX sit under the voice: an effect that starts while the narrator is speaking plays at 55%.
 *  - A scene can mute its effects with `"sfx": false` in its visual.
 *  - `at` is in the frame space of the surrounding Sequence (scene-local inside a scene).
 */
export type SfxName =
  | 'pop' | 'click' | 'typing' | 'riser' | 'impact' | 'swoosh-soft' | 'swoosh-air' | 'swoosh-deep'
  | 'sparkle' | 'tick' | 'chime' | 'glitch' | 'shutter' | 'notify'
  | 'whoosh' | 'whip' | 'ding' | 'vine-boom' | 'mouse-click' | 'page-turn' | 'switch';

const SPEAKING_DUCK = 0.55;

export const Sfx: React.FC<{ at: number; name: SfxName; volume?: number; dur?: number; loop?: boolean }> = ({ at, name, volume = 0.35, dur, loop }) => {
  const { timeline } = useStudio();
  const { fps } = useVideoConfig();
  const scene = useSceneMaybe();
  if (scene && (scene.visual as { sfx?: boolean }).sfx === false) return null;
  const from = Math.max(0, Math.round(at));
  const tAbs = (scene ? scene.start : 0) + from / fps;
  const speaking = timeline.scenes.some((s) => s.speechStart != null && tAbs >= s.speechStart - 0.1 && tAbs <= (s.speechEnd ?? 0) + 0.1);
  const v = volume * (speaking ? SPEAKING_DUCK : 1);
  return (
    <Sequence from={from} durationInFrames={dur ? Math.max(1, Math.round(dur)) : undefined} layout="none" name={`sfx ${name}`}>
      <Audio src={staticFile(`sfx/${name}.wav`)} volume={v} loop={loop} />
    </Sequence>
  );
};
