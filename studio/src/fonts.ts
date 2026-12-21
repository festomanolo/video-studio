// Bundled fonts: no network needed at render time.
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/manrope';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/fraunces';
import '@fontsource/bebas-neue';

// The style (themes.json "styles") sets these CSS variables on the root; every component follows them.
export const SANS = 'var(--vs-body, "Inter Variable", Inter, system-ui, sans-serif)';
/** Condensed caps, whatever the style (cartoon captions). */
export const CAPS = '"Bebas Neue", Impact, sans-serif';
/** Headlines and big titles: the style's display face (serif, condensed caps...). */
export const DISPLAY = 'var(--vs-display, "Inter Variable", Inter, system-ui, sans-serif)';
export const MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace';
