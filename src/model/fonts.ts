// The families a theme may use. Potok serves them at /fonts/site/fonts.css
// (Latin, Latin Extended and Cyrillic; potok-ide priv/static/fonts/site), so
// visitors' browsers ask no one else. The names here are those of fonts.css;
// the system families need no file at all.

export type FontKind = 'sans' | 'serif' | 'rounded' | 'slab' | 'system';
export type Font = { id: string; name: string; stack: string; kind: FontKind };

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const SERIF = 'ui-serif, Georgia, "Times New Roman", serif';

export const FONTS: Font[] = [
  { id: 'inter', name: 'Inter', stack: `'Inter', ${SANS}`, kind: 'sans' },
  { id: 'noto-sans', name: 'Noto Sans', stack: `'Noto Sans', ${SANS}`, kind: 'sans' },
  { id: 'montserrat', name: 'Montserrat', stack: `'Montserrat', ${SANS}`, kind: 'sans' },
  { id: 'nunito', name: 'Nunito', stack: `'Nunito', ${SANS}`, kind: 'rounded' },
  { id: 'literata', name: 'Literata', stack: `'Literata', ${SERIF}`, kind: 'serif' },
  { id: 'source-serif-4', name: 'Source Serif 4', stack: `'Source Serif 4', ${SERIF}`, kind: 'serif' },
  { id: 'noto-serif', name: 'Noto Serif', stack: `'Noto Serif', ${SERIF}`, kind: 'serif' },
  { id: 'roboto-slab', name: 'Roboto Slab', stack: `'Roboto Slab', ${SERIF}`, kind: 'slab' },
  { id: 'system-sans', name: 'System sans', stack: SANS, kind: 'system' },
  { id: 'system-serif', name: 'System serif', stack: SERIF, kind: 'system' },
];

export function fontOf(id: string): Font {
  return FONTS.find((font) => font.id === id) ?? FONTS[0];
}

/** The stylesheet with every family's `@font-face`; a browser loads only what a page uses. */
export const FONTS_CSS = '/fonts/site/fonts.css';

/** Links Potok's font stylesheet once. In an app frame `/` is Potok's own address. */
export function loadFonts(doc: Document = document): void {
  if (doc.getElementById('site-fonts')) return;
  const link = doc.createElement('link');
  link.id = 'site-fonts';
  link.rel = 'stylesheet';
  link.href = FONTS_CSS;
  doc.head.appendChild(link);
}
