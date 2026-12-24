// Mirror of `Timeline` in crates/vs/src/project.rs. Written by `vs build`, read here.

export type Mode = 'explainer' | 'trend';
export type Format = 'vertical' | 'landscape' | 'square';
export type Template = 'story' | 'toplist' | 'quiz' | 'wyr' | 'facts';

export type Word = { text: string; start: number; end: number; scene: number };

/** The talking host (src/avatar). Presentations vary per scene; see src/avatar/host.ts. */
export type AvatarConfig = {
  /** Explainer default: "video" (the owner's talking clip). "none": faceless. Trend videos are faceless unless "video". */
  style?: 'video' | 'none';
};

/** Any visual can carry `hostClip` (a Gemini clip of the owner saying this scene's line); the build adds `hostVideo`,
 *  which replaces the scene's picture (components/HostClip.tsx). */

/** Per-scene host override: put `"host": "<presentation>"` inside a scene's `visual`. */
export type HostPresentation = 'full' | 'corner' | 'bubble' | 'closeup' | 'side' | 'hidden';

// ---- Visuals (one per scene; `type` picks the component) ----
export type Visual =
  | { type: 'title'; kicker?: string; title: string; subtitle?: string }
  | { type: 'code'; code: string; lang?: string; filename?: string; highlight?: number[]; typing?: boolean }
  | { type: 'terminal'; lines: string[]; title?: string }
  | { type: 'bullets'; title?: string; items: (string | { text: string; cue?: string; icon?: string })[] }
  | { type: 'diagram'; title?: string; nodes: { id: string; label: string; sub?: string; cue?: string }[]; edges?: [string, string, string?][] }
  | { type: 'compare'; title?: string; left: { title: string; items: string[] }; right: { title: string; items: string[] } }
  | { type: 'stat'; value: string; label: string; sub?: string }
  | { type: 'image'; image?: string; imageQuery?: string; caption?: string }
  /** Real footage of the thing being talked about (Pexels via `videoQuery`), or a real photo when none was found. */
  | { type: 'footage'; video?: string; videoDur?: number; videoQuery?: string; image?: string; imageQuery?: string; label?: string; caption?: string }
  | { type: 'quote'; text: string; author?: string }
  | { type: 'device'; screen?: string; image?: string; imageQuery?: string; caption?: string }
  | { type: 'outro'; title: string; cta?: string; handle?: string }
  // three.js scene (scenes/scene3d.tsx): hero = screenshot on a floating device slab; orbit / cubes / globe = abstract tech
  | { type: 'scene3d'; preset?: 'hero' | 'orbit' | 'cubes' | 'globe'; kicker?: string; title?: string; subtitle?: string; image?: string; imageQuery?: string }
  // cel-shaded cartoon scene (scenes/toon.tsx, src/toon): a set, a cast, an optional crowd, camera shots cut on spoken words
  | {
      type: 'toon';
      set?: string;
      time?: 'day' | 'dawn' | 'dusk' | 'night' | 'grey';
      era?: 'medieval' | 'ancient' | 'egypt' | 'africa' | 'modern';
      weather?: 'snow' | 'rain' | 'ash' | 'embers' | 'confetti';
      label?: string;
      cast?: import('./scenes/toon').ToonActor[];
      crowd?: { count?: number; look?: string; act?: import('./toon/actors').Act; mood?: import('./toon/actors').Mood; face?: 'camera' | 'away' | 'left' | 'right'; hold?: import('./toon/actors').Hold; holdShare?: number };
      props?: import('./scenes/toon').ToonProp[];
      shots?: import('./scenes/toon').ToonShot[];
      /** A real picture held up over the cartoon; `vs build` fills `image` from the Commons file. */
      photo?: { commons: string; cue?: string; caption?: string; secs?: number; image?: string };
    }
  // Visual lesson (src/lesson): one continuous animated board; every scene of the project must be a lesson scene.
  | import('./lesson/core').LessonVisual
  // Uploaded screenshots in a real 3D device; `vs build` fills `shots` (mockup-core renders).
  | {
      type: 'mockup';
      screens: string[];
      device?: string;
      orientations?: string[];
      caption?: string;
      shots?: { src: string; screen: number; orientation: string; w: number; h: number }[];
    }
  // Product screens from the shared screenshot folder (project `product.folder`); `vs build` fills
  // `shot` / `mobileShot` / `desktopShot` / `tiles` and each step's `box` (crates/vs/src/product.rs).
  | {
      type: 'walkthrough';
      screen: string;
      title?: string;
      badge?: string;
      numbered?: boolean;
      steps?: WalkStep[];
      shot?: ProductShot;
    }
  | { type: 'duo'; mobile?: string; desktop?: string; title?: string; mobileShot?: ProductShot; desktopShot?: ProductShot }
  | { type: 'wall'; screens?: string[]; title?: string; subtitle?: string; tiles?: { id: string; cls: string; src: string; w: number; h: number }[] }
  // trend templates
  | { type: 'hook'; text: string; emoji?: string }
  | { type: 'story'; community?: string; author?: string; title: string; upvotes?: string; comments?: string }
  | { type: 'list'; rank: number; title: string; body?: string; image?: string; imageQuery?: string }
  | { type: 'quiz'; question: string; options: string[]; answer: number; countdown?: number }
  | { type: 'wyr'; a: string; b: string; aPct?: number }
  | { type: 'fact'; text: string; image?: string; imageQuery?: string; label?: string }
  | { type: 'captions' };

export type WalkStep = {
  cue?: string;
  /** Hotspot label from the product brief, or [x, y, w, h] (0..1 or 0..100). Resolved into `box`. */
  focus?: string | number[];
  label?: string;
  /** tap (finger, mobile), click (cursor, desktop), point (cursor, no press), zoom (spotlight only). */
  action?: 'tap' | 'click' | 'point' | 'zoom';
  box?: [number, number, number, number];
};

export type ProductShot = {
  id: string;
  cls: 'mobile' | 'desktop';
  title?: string | null;
  /** The image boxes refer to. Raw screenshots: a device render with `screen` = where the screenshot sits, `raw` = the screenshot. */
  flat: { src: string; w: number; h: number; screen?: [number, number, number, number]; raw?: string; rawW?: number; rawH?: number };
  angles: { o: string; src: string; w: number; h: number }[];
};

export type Scene = {
  index: number;
  start: number;
  end: number;
  speechStart: number | null;
  speechEnd: number | null;
  say: string | null;
  /** `bg`: a photograph behind the scene (crates/vs/src/scenery.rs). */
  visual: Visual & { bg?: string };
};

export type Credit = { kind: string; title: string; creator?: string; license: string; licenseUrl?: string; sourceUrl?: string; file: string };

export type Timeline = {
  id: string;
  mode: Mode;
  format: Format;
  template?: Template | null;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  /** Palette id (themes.json). */
  theme?: string | null;
  /** Custom palette (resolved from "auto" by vs build, or written by hand); overrides `theme`. */
  palette?: Partial<import('./theme').Palette> | null;
  /** Style id (themes.json): glow | clean | editorial | bold | tech | cinematic. */
  style?: string | null;
  narration?: string | null;
  music?: { src: string; volume: number } | null;
  background?: string | null;
  avatar?: AvatarConfig | null;
  /** OpenFilm library effects over the whole video: "snow" | { name, opacity?, blend?, ...css vars } | a list. */
  fx?: unknown;
  mouth: number[];
  words: Word[];
  scenes: Scene[];
  credits: Credit[];
};
