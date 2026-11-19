import { Composition } from 'remotion';
import { Film } from './Film';
import { FPS, H, TOTAL, W } from './timeline';

export const Root: React.FC = () => (
  <Composition id="GymPromo" component={Film} defaultProps={{ bgm: true }} durationInFrames={TOTAL} fps={FPS} width={W} height={H} />
);
