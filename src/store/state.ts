import type { Block, DocKind } from '../model/blocks';
import type { SiteConfig } from '../model/config';
import type { PotokChild, PotokOwnGroup, PotokProfile, PotokRole, PotokSubgroup } from '../potok';

// The whole app's state, one object, changed through `update` so the page
// draws again once per change.

export type Phase = 'loading' | 'ready' | 'failed' | 'outdated' | 'previewFrame' | 'notReady' | 'membersOnly';

export type Route =
  | { kind: 'home' }
  | { kind: 'section'; id: number }
  | { kind: 'item'; id: number }
  | { kind: 'search'; q: string }
  | { kind: 'missing' };

export type View = 'site' | 'dashboard' | 'editor' | 'customize' | 'setup';

export type Item = PotokSubgroup & { parent_id: number };

/** A page of groups of a list (a section, the latest of a home block, a search). */
export type ListPage = { groups: PotokSubgroup[]; hasMore: boolean; loading: boolean; failed: boolean };

export type Audience = 'draft' | 'public' | 'members';

export type EditorState = {
  /** null for a new one. */
  id: number | null;
  section: number;
  kind: DocKind;
  name: string;
  blocks: Block[];
  excerpt: string;
  /** A `data:` address waiting to be saved as the group's picture; '' takes it away. */
  picture: string | null;
  pictureUrl: string | null;
  showComments: boolean;
  /** As it is saved. */
  saved: PotokChild | null;
  dirty: boolean;
  saving: boolean;
  /** How the text was found: written here, changed by hand, written elsewhere. */
  origin: 'site' | 'changed' | 'free';
  conflict: PotokChild | null;
  publishOpen: boolean;
  publishChoice: Audience | 'later';
  publishAt: string;
  publishLaterAs: 'public' | 'members';
  moveOpen: boolean;
  /** The block whose "+" menu is open, and where it inserts. */
  inserter: { path: string; index: number; filter: string } | null;
  focus: string | null;
  uploads: Record<string, number>;
  localDraft: boolean;
  /** Grows when the blocks are replaced from outside (a restore), so the text fields take them anew. */
  generation: number;
};

export type DashboardTab = 'articles' | 'pages' | 'sections';

export type CustomizeTab =
  | 'identity'
  | 'theme'
  | 'colors'
  | 'type'
  | 'layout'
  | 'menus'
  | 'home'
  | 'sidebar'
  | 'footer'
  | 'sections'
  | 'advanced';

export type SetupState = {
  step: 0 | 1 | 2 | 3;
  title: string;
  theme: SiteConfig['theme']['id'];
  editorRoles: string[];
  creating: boolean;
  error: string | null;
};

export type State = {
  phase: Phase;
  deniedGuest: boolean;
  group: PotokOwnGroup | null;
  profile: PotokProfile | null;
  manage: boolean;
  canCreate: boolean;
  config: SiteConfig | null;
  revision: number;
  /** The names of the sections, read from their groups (a visitor's view). */
  sectionNames: Record<number, string>;
  /** Names of the pages and articles menus and blocks lead to; null for one the visitor cannot see. */
  itemNames: Record<number, string | null>;
  namesLoaded: boolean;
  route: Route;
  item: Item | null;
  itemLoading: boolean;
  /** Lists by key: `section:<id>`, `latest:<id|all>:<n>`, `search`. */
  lists: Record<string, ListPage>;
  /** The groups right before and after the open article, in its section. */
  neighbours: { previous: PotokSubgroup | null; next: PotokSubgroup | null };
  view: View;
  dashboardTab: DashboardTab;
  dashboardSection: number | null;
  /** What an editor sees of a section: drafts and schedules too. */
  children: Record<number, { groups: PotokChild[]; hasMore: boolean; loading: boolean }>;
  roles: PotokRole[];
  editor: EditorState | null;
  customize: { draft: SiteConfig; tab: CustomizeTab; dirty: boolean; saving: boolean; conflict: boolean; device: 'desktop' | 'phone' } | null;
  setup: SetupState | null;
  menuOpen: boolean;
  searchOpen: boolean;
  toast: { text: string; kind: 'info' | 'error' } | null;
  mode: 'light' | 'dark';
  accessMismatch: boolean;
};

export const state: State = {
  phase: 'loading',
  deniedGuest: false,
  group: null,
  profile: null,
  manage: false,
  canCreate: false,
  config: null,
  revision: 0,
  sectionNames: {},
  itemNames: {},
  namesLoaded: false,
  route: { kind: 'home' },
  item: null,
  itemLoading: false,
  lists: {},
  neighbours: { previous: null, next: null },
  view: 'site',
  dashboardTab: 'articles',
  dashboardSection: null,
  children: {},
  roles: [],
  editor: null,
  customize: null,
  setup: null,
  menuOpen: false,
  searchOpen: false,
  toast: null,
  mode: 'light',
  accessMismatch: false,
};

let listener: (() => void) | null = null;
let scheduled = false;

export function onChange(fn: () => void) {
  listener = fn;
}

/** Changes the state and draws the page again once, after the current task. */
export function update(change?: (s: State) => void) {
  change?.(state);
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    listener?.();
  });
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export function toast(text: string, kind: 'info' | 'error' = 'info') {
  if (toastTimer) clearTimeout(toastTimer);
  update((s) => (s.toast = { text, kind }));
  toastTimer = setTimeout(() => update((s) => (s.toast = null)), kind === 'error' ? 6000 : 3500);
}

/** The config the site shows: the customizer's draft while it is open. */
export function shownConfig(): SiteConfig | null {
  return state.customize?.draft ?? state.config;
}
