import React from 'react';
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

/** The owner's own clip for this scene, filling the frame (crates/vs/src/hostclip.rs). Slow push-in, soft floor for captions. */
export const HostClip: React.FC<{ src: string; dur: number }> = ({ src, dur }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const wide = width >= height;
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      {wide && <OffthreadVideo muted src={staticFile(src)} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', opacity: 0.35 }} />}
      <OffthreadVideo
        muted
        src={staticFile(src)}
        style={{ width: '100%', height: '100%', objectFit: wide ? 'contain' : 'cover', transform: `scale(${1.01 + 0.04 * Math.min(1, frame / Math.max(1, dur))})`, transformOrigin: '50% 35%' }}
      />
      <AbsoluteFill style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.55), rgba(0,0,0,0) 42%)' }} />
    </AbsoluteFill>
  );
};
