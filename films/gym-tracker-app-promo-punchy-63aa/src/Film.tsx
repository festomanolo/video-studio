import React from 'react';
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile } from 'remotion';
import { Grain } from './_fixtures/Polish';
import { FontFace } from './theme';
import { FPS, MUSIC_START_SEC, ORDER, SFX, SHOTS, TOTAL, VO } from './timeline';
import { S1Hook } from './shots/S1Hook';
import { S2Log } from './shots/S2Log';
import { S3Progress } from './shots/S3Progress';
import { S4Timers } from './shots/S4Timers';
import { S5Outro } from './shots/S5Outro';

export type FilmProps = { bgm: boolean };

const COMP: Record<string, React.FC<{ dur: number }>> = { hook: S1Hook, log: S2Log, progress: S3Progress, timers: S4Timers, outro: S5Outro };

// music ducks under every narration line (−6 dB-ish), 6f ramps; fades out over the last 18f
const BGM_BASE = 0.5;
const BGM_DUCK = 0.24;
const bgmVolume = (f: number) => {
  let duck = 0;
  for (const v of VO) {
    duck = Math.max(duck, interpolate(f, [v.from - 6, v.from, v.from + v.dur, v.from + v.dur + 8], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  }
  const fadeIn = interpolate(f, [0, 4], [0.6, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const fadeOut = interpolate(f, [TOTAL - 18, TOTAL - 1], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (BGM_BASE + (BGM_DUCK - BGM_BASE) * duck) * fadeIn * fadeOut;
};

export const Film: React.FC<FilmProps> = ({ bgm }) => (
  <AbsoluteFill style={{ background: '#03050b' }}>
    <FontFace />
    {ORDER.map((s) => {
      const C = COMP[s.key];
      return (
        <Sequence key={s.key} from={s.from} durationInFrames={s.dur} name={s.key}>
          <C dur={s.dur} />
        </Sequence>
      );
    })}
    <Grain opacity={0.07} blend="soft-light" />
    {bgm && <Audio src={staticFile('audio/bgm.mp3')} startFrom={Math.round(MUSIC_START_SEC * FPS)} volume={bgmVolume} />}
    {VO.map((v) => (
      <Sequence key={v.id} from={v.from} durationInFrames={v.dur + 10} name={`vo ${v.id}`}>
        <Audio src={staticFile(`voice/${v.id}.wav`)} volume={1} />
      </Sequence>
    ))}
    {SFX.map((s, i) => (
      <Sequence key={i} from={Math.max(0, s.at)} name={`sfx ${s.note}`}>
        <Audio src={staticFile(`audio/sfx/${s.src}.mp3`)} volume={s.volume} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
export const SHOT_TABLE = SHOTS;
