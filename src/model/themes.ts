import type { ThemeSettings } from './config';
import { fontOf } from './fonts';

// What a theme's settings make of the site: CSS variables on its root, read
// by the rules of style.css (`.site[data-site-theme]`). Light and dark follow
// Potok's theme on the frame; the accent of the dark one is made lighter from
// the light one unless the editor picked its own. Background and text stay
// the theme's unless the editor picked them, and `contrast` tells whether a
// pair reads (WCAG: 4.5 for text, 3 for large text and buttons).

export type Mode = 'light' | 'dark';

type Rgb = [number, number, number];

export function rgbOf(hex: string): Rgb {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16)) as Rgb;
}

export function hexOf([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0')).join('')}`;
}

/** `a` mixed with `b`, `amount` of `b` (0 to 1). */
export function mix(a: string, b: string, amount: number): string {
  const [x, y] = [rgbOf(a), rgbOf(b)];
  return hexOf(x.map((n, i) => n + (y[i] - n) * amount) as Rgb);
}

function luminance(hex: string): number {
  const channel = (n: number) => {
    const c = n / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = rgbOf(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast ratio of two colors, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Black or white, whichever reads better on `background`. */
export function inkOn(background: string): string {
  return contrast(background, '#ffffff') >= contrast(background, '#111111') ? '#ffffff' : '#111111';
}

/** The theme's own background and text, when the editor picked none. */
export const BASE: Record<ThemeSettings['id'], Record<Mode, { background: string; text: string; surface: string }>> = {
  novine: {
    light: { background: '#fbfaf7', text: '#1c1b19', surface: '#ffffff' },
    dark: { background: '#161514', text: '#ece9e3', surface: '#1f1e1c' },
  },
  blog: {
    light: { background: '#fffdf8', text: '#24221f', surface: '#ffffff' },
    dark: { background: '#171614', text: '#ebe7df', surface: '#211f1c' },
  },
  portal: {
    light: { background: '#f4f6fa', text: '#18202b', surface: '#ffffff' },
    dark: { background: '#10151c', text: '#e5eaf1', surface: '#18202a' },
  },
  vizitkarta: {
    light: { background: '#ffffff', text: '#1b1630', surface: '#f7f5fc' },
    dark: { background: '#121018', text: '#ece8f6', surface: '#1c1925' },
  },
};

/** The colors the site uses in `mode`. */
export function colors(theme: ThemeSettings, mode: Mode) {
  const base = BASE[theme.id][mode];
  const background = (mode === 'dark' ? theme.backgroundDark : theme.background) ?? base.background;
  const text = (mode === 'dark' ? theme.textDark : theme.text) ?? base.text;
  const accent = mode === 'dark' ? (theme.accentDark ?? mix(theme.accent, '#ffffff', 0.35)) : theme.accent;
  const surface = (mode === 'dark' ? theme.backgroundDark : theme.background) ? mix(background, text, 0.04) : base.surface;

  return { background, text, accent, surface, onAccent: inkOn(accent) };
}

/** What may not read well, for the editor to see while picking. */
export function contrastWarnings(theme: ThemeSettings, mode: Mode): ('text' | 'links' | 'buttons')[] {
  const { background, text, accent, onAccent } = colors(theme, mode);
  const warnings: ('text' | 'links' | 'buttons')[] = [];
  if (contrast(background, text) < 4.5) warnings.push('text');
  if (contrast(background, accent) < 3) warnings.push('links');
  if (contrast(accent, onAccent) < 3) warnings.push('buttons');
  return warnings;
}

const RADIUS = { none: '0px', small: '6px', large: '16px' };
const WIDTH = { narrow: '44rem', normal: '64rem', wide: '78rem' };

/** The CSS variables of the site's root element. */
export function themeStyle(theme: ThemeSettings, mode: Mode): string {
  const c = colors(theme, mode);
  return [
    `--site-bg:${c.background}`,
    `--site-text:${c.text}`,
    `--site-surface:${c.surface}`,
    `--site-accent:${c.accent}`,
    `--site-on-accent:${c.onAccent}`,
    `--site-heading-font:${fontOf(theme.headingFont).stack}`,
    `--site-body-font:${fontOf(theme.bodyFont).stack}`,
    `--site-base:${theme.baseSize}px`,
    `--site-radius:${RADIUS[theme.radius]}`,
    `--site-width:${WIDTH[theme.width]}`,
  ].join(';');
}
