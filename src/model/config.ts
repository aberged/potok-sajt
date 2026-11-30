import { newId } from './blocks';
import { FONTS } from './fonts';

// The site's settings: one value of the app's config (`getConfig`), which
// Potok lets every visitor read because it says `public: true` (potok-ide
// `AppData.readable_config?/2`). Everything here is public, so it never names
// a draft: menus and blocks keep ids, and a visitor's site drops what they
// cannot see. Articles and pages are groups under the sections, not here.
//
// `normalize` reads whatever is stored (an older version, a hand edit, a
// broken save) into a whole config, so the views never meet a missing field.

export const CONFIG_VERSION = 1;

/**
 * The sub-group of the site's group its sections are in, by this exact name,
 * as Feed reads `.feed`. Potok makes it with the kind; the config names the
 * sections by id, never `.site` itself.
 */
export const SITE_GROUP = '.site';

export type ThemeId = 'novine' | 'blog' | 'portal' | 'vizitkarta';
export const THEME_IDS: ThemeId[] = ['novine', 'blog', 'portal', 'vizitkarta'];

export type Width = 'narrow' | 'normal' | 'wide';
export type Radius = 'none' | 'small' | 'large';
export type SidebarSide = 'left' | 'right' | 'none';
export type ListStyle = 'list' | 'grid' | 'cards';

export type ThemeSettings = {
  id: ThemeId;
  /** The accent in the light theme and in the dark one (null: made from the light one). */
  accent: string;
  accentDark: string | null;
  /** Background and text where the theme's own do not suit (null: the theme's). */
  background: string | null;
  text: string | null;
  backgroundDark: string | null;
  textDark: string | null;
  headingFont: string;
  bodyFont: string;
  baseSize: 15 | 16 | 17 | 18;
  width: Width;
  radius: Radius;
  headerLayout: 'left' | 'center';
  menuPlace: 'inline' | 'below';
  sticky: boolean;
  sidebar: SidebarSide;
  footerColumns: 1 | 2 | 3;
};

/** Where a menu item, a button or a tile leads. */
export type Target =
  | { type: 'home' }
  | { type: 'section'; id: number }
  | { type: 'item'; id: number }
  | { type: 'group'; id: number }
  | { type: 'url'; url: string };

export type MenuItem = { id: string; label: string; target: Target; children: MenuItem[] };

export type SectionKind = 'articles' | 'pages';
export type SectionRef = { id: number; kind: SectionKind; style: ListStyle; perPage: number };

export type HomeBlock =
  | { id: string; type: 'hero'; title: string; text: string; image: string; buttons: { label: string; target: Target }[] }
  | { id: string; type: 'latest'; title: string; section: number | 'all'; count: number; style: ListStyle }
  | { id: string; type: 'page'; item: number | null }
  | { id: string; type: 'text'; title: string; text: string }
  | { id: string; type: 'gallery'; title: string; images: { src: string; caption: string }[] }
  | { id: string; type: 'tiles'; title: string; items: { label: string; text: string; target: Target }[] }
  | { id: string; type: 'cta'; title: string; text: string; button: { label: string; target: Target } };

export type HomeBlockType = HomeBlock['type'];

export type Widget =
  | { id: string; type: 'about'; title: string; text: string }
  | { id: string; type: 'latest'; title: string; section: number | 'all'; count: number }
  | { id: string; type: 'sections'; title: string }
  | { id: string; type: 'search'; title: string }
  | { id: string; type: 'links'; title: string; items: { label: string; target: Target }[] };

export type WidgetType = Widget['type'];

export type SiteConfig = {
  v: number;
  /** Lets every visitor read this config (potok-ide `AppData.readable_config?/2`). */
  public: true;
  rules: Record<string, never>;
  site: { title: string; tagline: string; logo: string; footerText: string };
  theme: ThemeSettings;
  sections: SectionRef[];
  menus: { main: MenuItem[]; footer: MenuItem[] };
  home: HomeBlock[];
  sidebar: Widget[];
  footer: Widget[];
  /** The roles whose holders write: drafts go to them and to admins. */
  editorRoles: string[];
  /** Articles and pages whose comments the site does not show. */
  hiddenComments: number[];
  /** Pages show their comments only when this is on. */
  commentsOnPages: boolean;
};

export const THEME_DEFAULTS: Record<ThemeId, Omit<ThemeSettings, 'id' | 'accentDark' | 'background' | 'text' | 'backgroundDark' | 'textDark'>> = {
  novine: {
    accent: '#b3261e',
    headingFont: 'source-serif-4',
    bodyFont: 'inter',
    baseSize: 17,
    width: 'wide',
    radius: 'small',
    headerLayout: 'left',
    menuPlace: 'below',
    sticky: false,
    sidebar: 'right',
    footerColumns: 3,
  },
  blog: {
    accent: '#1f6f5c',
    headingFont: 'literata',
    bodyFont: 'literata',
    baseSize: 18,
    width: 'narrow',
    radius: 'small',
    headerLayout: 'center',
    menuPlace: 'below',
    sticky: false,
    sidebar: 'none',
    footerColumns: 1,
  },
  portal: {
    accent: '#0a5bc4',
    headingFont: 'noto-sans',
    bodyFont: 'noto-sans',
    baseSize: 16,
    width: 'normal',
    radius: 'large',
    headerLayout: 'left',
    menuPlace: 'inline',
    sticky: true,
    sidebar: 'none',
    footerColumns: 3,
  },
  vizitkarta: {
    accent: '#7c3aed',
    headingFont: 'montserrat',
    bodyFont: 'nunito',
    baseSize: 17,
    width: 'wide',
    radius: 'large',
    headerLayout: 'center',
    menuPlace: 'inline',
    sticky: true,
    sidebar: 'none',
    footerColumns: 2,
  },
};

export function themeSettings(id: ThemeId): ThemeSettings {
  return { id, ...THEME_DEFAULTS[id], accentDark: null, background: null, text: null, backgroundDark: null, textDark: null };
}

// ---------- reading what is stored ----------

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => !!value && typeof value === 'object' && !Array.isArray(value);
const str = (value: unknown, fallback = '', max = 2000) => (typeof value === 'string' ? value.slice(0, max) : fallback);
const id = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null);
const oneOf = <T extends string | number>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;
const color = (value: unknown, fallback: string | null) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
const count = (value: unknown, fallback: number, max: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 ? Math.min(value, max) : fallback;
const list = <T>(value: unknown, read: (raw: unknown) => T | null, max = 100): T[] =>
  Array.isArray(value) ? value.slice(0, max).flatMap((raw) => read(raw) ?? []) : [];

export function readTarget(raw: unknown): Target | null {
  if (!isObject(raw)) return null;
  switch (raw.type) {
    case 'home':
      return { type: 'home' };
    case 'section':
    case 'item':
    case 'group': {
      const target = id(raw.id);
      return target ? { type: raw.type, id: target } : null;
    }
    case 'url': {
      const url = str(raw.url).trim();
      return url ? { type: 'url', url } : null;
    }
    default:
      return null;
  }
}

function readMenuItem(raw: unknown, depth = 0): MenuItem | null {
  if (!isObject(raw)) return null;
  const target = readTarget(raw.target);
  if (!target) return null;
  return {
    id: str(raw.id) || newId(),
    label: str(raw.label, '', 80),
    target,
    children: depth === 0 ? list(raw.children, (child) => readMenuItem(child, 1), 30) : [],
  };
}

function readLabelTarget(raw: unknown): { label: string; target: Target } | null {
  if (!isObject(raw)) return null;
  const target = readTarget(raw.target);
  return target ? { label: str(raw.label, '', 80), target } : null;
}

function readSectionRef(raw: unknown): SectionRef | null {
  if (!isObject(raw)) return null;
  const section = id(raw.id);
  if (!section) return null;
  return {
    id: section,
    kind: oneOf(raw.kind, ['articles', 'pages'] as const, 'articles'),
    style: oneOf(raw.style, ['list', 'grid', 'cards'] as const, 'cards'),
    perPage: count(raw.perPage, 12, 50),
  };
}

function readHomeBlock(raw: unknown): HomeBlock | null {
  if (!isObject(raw)) return null;
  const blockId = str(raw.id) || newId();
  const section = raw.section === 'all' ? 'all' : (id(raw.section) ?? 'all');

  switch (raw.type) {
    case 'hero':
      return {
        id: blockId,
        type: 'hero',
        title: str(raw.title, '', 200),
        text: str(raw.text),
        image: str(raw.image, '', 2000),
        buttons: list(raw.buttons, readLabelTarget, 3),
      };
    case 'latest':
      return {
        id: blockId,
        type: 'latest',
        title: str(raw.title, '', 200),
        section,
        count: count(raw.count, 6, 24),
        style: oneOf(raw.style, ['list', 'grid', 'cards'] as const, 'cards'),
      };
    case 'page':
      return { id: blockId, type: 'page', item: id(raw.item) };
    case 'text':
      return { id: blockId, type: 'text', title: str(raw.title, '', 200), text: str(raw.text, '', 20000) };
    case 'gallery':
      return {
        id: blockId,
        type: 'gallery',
        title: str(raw.title, '', 200),
        images: list(raw.images, (image) => (isObject(image) && str(image.src) ? { src: str(image.src), caption: str(image.caption, '', 300) } : null), 30),
      };
    case 'tiles':
      return {
        id: blockId,
        type: 'tiles',
        title: str(raw.title, '', 200),
        items: list(
          raw.items,
          (item) => {
            if (!isObject(item)) return null;
            const target = readTarget(item.target);
            return target ? { label: str(item.label, '', 80), text: str(item.text, '', 300), target } : null;
          },
          12,
        ),
      };
    case 'cta': {
      const button = readLabelTarget(raw.button) ?? { label: '', target: { type: 'home' } as Target };
      return { id: blockId, type: 'cta', title: str(raw.title, '', 200), text: str(raw.text, '', 2000), button };
    }
    default:
      return null;
  }
}

function readWidget(raw: unknown): Widget | null {
  if (!isObject(raw)) return null;
  const widgetId = str(raw.id) || newId();
  const title = str(raw.title, '', 120);

  switch (raw.type) {
    case 'about':
      return { id: widgetId, type: 'about', title, text: str(raw.text, '', 4000) };
    case 'latest':
      return {
        id: widgetId,
        type: 'latest',
        title,
        section: raw.section === 'all' ? 'all' : (id(raw.section) ?? 'all'),
        count: count(raw.count, 5, 12),
      };
    case 'sections':
      return { id: widgetId, type: 'sections', title };
    case 'search':
      return { id: widgetId, type: 'search', title };
    case 'links':
      return { id: widgetId, type: 'links', title, items: list(raw.items, readLabelTarget, 20) };
    default:
      return null;
  }
}

function readTheme(raw: unknown): ThemeSettings {
  const source = isObject(raw) ? raw : {};
  const themeId = oneOf(source.id, THEME_IDS, 'portal');
  const defaults = themeSettings(themeId);
  const fonts = FONTS.map((font) => font.id);

  return {
    id: themeId,
    accent: color(source.accent, defaults.accent)!,
    accentDark: color(source.accentDark, null),
    background: color(source.background, null),
    text: color(source.text, null),
    backgroundDark: color(source.backgroundDark, null),
    textDark: color(source.textDark, null),
    headingFont: oneOf(source.headingFont, fonts, defaults.headingFont),
    bodyFont: oneOf(source.bodyFont, fonts, defaults.bodyFont),
    baseSize: oneOf(source.baseSize, [15, 16, 17, 18] as const, defaults.baseSize),
    width: oneOf(source.width, ['narrow', 'normal', 'wide'] as const, defaults.width),
    radius: oneOf(source.radius, ['none', 'small', 'large'] as const, defaults.radius),
    headerLayout: oneOf(source.headerLayout, ['left', 'center'] as const, defaults.headerLayout),
    menuPlace: oneOf(source.menuPlace, ['inline', 'below'] as const, defaults.menuPlace),
    sticky: typeof source.sticky === 'boolean' ? source.sticky : defaults.sticky,
    sidebar: oneOf(source.sidebar, ['left', 'right', 'none'] as const, defaults.sidebar),
    footerColumns: oneOf(source.footerColumns, [1, 2, 3] as const, defaults.footerColumns),
  };
}

/** A whole config out of whatever is stored, or the defaults for an empty one. */
export function normalize(raw: unknown, siteName = ''): SiteConfig {
  const source = isObject(raw) ? raw : {};
  const site = isObject(source.site) ? source.site : {};
  const menus = isObject(source.menus) ? source.menus : {};
  const sections = list(source.sections, readSectionRef, 30);
  const seen = new Set<number>();

  return {
    v: CONFIG_VERSION,
    public: true,
    rules: {},
    site: {
      title: str(site.title, siteName, 120) || siteName,
      tagline: str(site.tagline, '', 200),
      logo: str(site.logo, '', 2000),
      footerText: str(site.footerText, '', 2000),
    },
    theme: readTheme(source.theme),
    sections: sections.filter((section) => (seen.has(section.id) ? false : (seen.add(section.id), true))),
    menus: {
      main: list(menus.main, (item) => readMenuItem(item), 30),
      footer: list(menus.footer, (item) => readMenuItem(item), 30),
    },
    home: list(source.home, readHomeBlock, 30),
    sidebar: list(source.sidebar, readWidget, 20),
    footer: list(source.footer, readWidget, 12),
    editorRoles: list(source.editorRoles, (role) => (typeof role === 'string' && role ? role.slice(0, 64) : null), 50),
    hiddenComments: list(source.hiddenComments, id, 5000),
    commentsOnPages: source.commentsOnPages === true,
  };
}

/** Whether a stored config is one this app wrote (a site was set up). */
export function isSetUp(raw: unknown): boolean {
  return isObject(raw) && raw.v === CONFIG_VERSION && Array.isArray(raw.sections) && raw.sections.length > 0;
}

/** The roles drafts inherit by: the site's editors and its admins. */
export function draftRoles(config: SiteConfig): string[] {
  return [...new Set(['admin', ...config.editorRoles])].sort();
}

/** A fresh site: the theme's look, a hero and the newest articles. */
export function starterConfig(options: {
  title: string;
  theme: ThemeId;
  editorRoles: string[];
  pages: number;
  articles: number;
  words: { welcome: string; news: string; about: string; latestTitle: string; home: string; newsMenu: string };
}): SiteConfig {
  const { title, theme, editorRoles, pages, articles, words } = options;
  return normalize({
    v: CONFIG_VERSION,
    site: { title, tagline: '', logo: '', footerText: '' },
    theme: themeSettings(theme),
    sections: [
      { id: pages, kind: 'pages', style: 'list', perPage: 20 },
      { id: articles, kind: 'articles', style: theme === 'blog' ? 'list' : 'cards', perPage: 12 },
    ],
    menus: {
      main: [
        { id: newId(), label: words.home, target: { type: 'home' }, children: [] },
        { id: newId(), label: words.newsMenu, target: { type: 'section', id: articles }, children: [] },
      ],
      footer: [],
    },
    home: [
      { id: newId(), type: 'hero', title, text: words.welcome, image: '', buttons: [{ label: words.news, target: { type: 'section', id: articles } }] },
      { id: newId(), type: 'latest', title: words.latestTitle, section: articles, count: 6, style: theme === 'blog' ? 'list' : 'cards' },
    ],
    sidebar: theme === 'novine' ? [{ id: newId(), type: 'search', title: '' }, { id: newId(), type: 'latest', title: words.latestTitle, section: articles, count: 5 }] : [],
    footer: [{ id: newId(), type: 'about', title, text: words.about }],
    editorRoles,
    hiddenComments: [],
    commentsOnPages: false,
  });
}

/** The section of an article or a page, by its id. */
export function sectionRef(config: SiteConfig, sectionId: number): SectionRef | undefined {
  return config.sections.find((section) => section.id === sectionId);
}

export function articleSections(config: SiteConfig): SectionRef[] {
  return config.sections.filter((section) => section.kind === 'articles');
}

export function pageSections(config: SiteConfig): SectionRef[] {
  return config.sections.filter((section) => section.kind === 'pages');
}
