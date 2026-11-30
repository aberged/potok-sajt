import { decodeDoc, emptyBlock, encodeDoc, fileKind, fileLabel, type DocKind, type FileItem } from '../model/blocks';
import { draftRoles, normalize, sectionRef, SITE_GROUP, starterConfig, type SiteConfig } from '../model/config';
import type { Translate } from '../i18n';
import type { PotokChild, PotokChildAttrs, PotokError } from '../potok';
import { forgetLists, go, loadSectionNames } from './site';
import { state, toast, update, type Audience, type EditorState } from './state';

// What an editor does: the dashboard's lists, writing an article or a page
// (a group under a section, its description encoded from blocks), publishing
// it now, for members or later, moving it, the site's look and its setup.
// Everything goes through the app API in the viewer's name; Potok checks it.

let t: Translate;
export function setAdminTranslator(translate: Translate) {
  t = translate;
}

export function errorText(reply: PotokError | null): string {
  if (!reply) return t('errorOffline');
  switch (reply.error) {
    case 'forbidden':
    case 'not_a_member':
      return t('errorForbidden');
    case 'rate_limited':
      return t('errorRateLimited');
    case 'invalid_date':
      return t('errorInvalidDate');
    case 'too_large':
      return t('errorTooLarge');
    default:
      return reply.message ?? t('errorGeneric');
  }
}

const config = () => state.config!;

/** Draft, public or members: what Potok is told about who sees the group. */
export function audienceAttrs(audience: Audience): PotokChildAttrs {
  if (audience === 'public') return { isPublic: true, inheritsMembers: true, inheritRoleKeys: [] };
  if (audience === 'members') return { isPublic: false, inheritsMembers: true, inheritRoleKeys: [] };
  return { isPublic: false, inheritsMembers: true, inheritRoleKeys: draftRoles(config()) };
}

/** Whether a group is a draft, as potok's `Group.draft?/1` tells. */
export function isDraft(group: { is_public: boolean; inherits_members: boolean; inherit_role_keys?: string[] }): boolean {
  return !group.is_public && (!group.inherits_members || (group.inherit_role_keys ?? []).length > 0);
}

export function audienceOf(group: PotokChild): Audience {
  if (isDraft(group)) return 'draft';
  return group.is_public ? 'public' : 'members';
}

// ---------- dashboard ----------

export async function loadChildren(sectionId: number, more = false) {
  const current = state.children[sectionId];
  const beforeId = more ? current?.groups[current.groups.length - 1]?.id : undefined;
  update((s) => (s.children[sectionId] = { groups: more ? (current?.groups ?? []) : [], hasMore: false, loading: true }));

  const reply = await window.potok.listChildren({ under: sectionId, limit: 30, beforeId }).catch(() => null);

  update((s) => {
    const before = more ? (s.children[sectionId]?.groups ?? []) : [];
    s.children[sectionId] = reply?.ok
      ? { groups: [...before, ...(reply.groups as PotokChild[])], hasMore: reply.has_more, loading: false }
      : { groups: before, hasMore: false, loading: false };
  });
}

export async function openDashboard(tab = state.dashboardTab) {
  update((s) => {
    s.view = 'dashboard';
    s.dashboardTab = tab;
    s.menuOpen = false;
  });
  window.scrollTo(0, 0);
  const kind = tab === 'pages' ? 'pages' : 'articles';
  await Promise.all(config().sections.filter((section) => section.kind === kind).map((section) => loadChildren(section.id)));
  void checkAccess();
}

/** Whether the sections still go to guests and take outsiders as the site does. */
export async function checkAccess() {
  const group = state.group;
  if (!group) return;
  const replies = await Promise.all(
    config().sections.map((section) => window.potok.getChild(section.id, { under: SITE_GROUP }).catch(() => null)),
  );
  const mismatch = replies.some(
    (reply) => reply?.ok && (reply.group.for_guests !== (group.for_guests === true) || reply.group.public_chat !== (group.public_chat === true)),
  );
  update((s) => (s.accessMismatch = mismatch));
}

export async function applyAccess() {
  const reply = await window.potok.applyAccessToChildren({ root: SITE_GROUP }).catch(() => null);
  if (!reply?.ok) return toast(errorText(reply), 'error');
  toast(t('accessApplied', { n: reply.updated }));
  update((s) => (s.accessMismatch = false));
  forgetLists();
}

// ---------- the editor ----------

const localKey = (id: number | null, section: number) => `sajt:draft:${id ?? `new-${section}`}`;

function blankEditor(section: number, kind: DocKind): EditorState {
  return {
    id: null,
    section,
    kind,
    name: '',
    blocks: [emptyBlock('paragraph')],
    excerpt: '',
    picture: null,
    pictureUrl: null,
    showComments: kind === 'article' || config().commentsOnPages,
    saved: null,
    dirty: false,
    saving: false,
    origin: 'site',
    conflict: null,
    publishOpen: false,
    publishChoice: 'public',
    publishAt: '',
    publishLaterAs: 'public',
    moveOpen: false,
    inserter: null,
    focus: null,
    uploads: {},
    localDraft: false,
    generation: 0,
  };
}

function fromChild(child: PotokChild, section: number): EditorState {
  const ref = sectionRef(config(), section);
  const kind: DocKind = ref?.kind === 'pages' ? 'page' : 'article';
  const decoded = decodeDoc(child.description, child.description_format, kind);

  return {
    ...blankEditor(section, decoded.doc.kind),
    id: child.id,
    name: child.name,
    blocks: decoded.doc.blocks,
    excerpt: decoded.doc.excerpt,
    pictureUrl: child.has_picture ? child.picture_url : null,
    showComments: !config().hiddenComments.includes(child.id),
    saved: child,
    origin: decoded.state,
    publishChoice: child.is_public || isDraft(child) ? 'public' : 'members',
  };
}

function hasLocal(id: number | null, section: number): boolean {
  try {
    return localStorage.getItem(localKey(id, section)) !== null;
  } catch {
    return false;
  }
}

export async function openEditor(options: { id?: number; section: number; kind?: DocKind }) {
  const section = options.section;
  window.scrollTo(0, 0);

  if (options.id === undefined) {
    update((s) => {
      s.view = 'editor';
      s.editor = { ...blankEditor(section, options.kind ?? 'article'), localDraft: hasLocal(null, section) };
    });
    return;
  }

  const reply = await window.potok.getChild(options.id, { under: section }).catch(() => null);
  if (!reply?.ok) return toast(errorText(reply), 'error');

  update((s) => {
    s.view = 'editor';
    s.editor = { ...fromChild(reply.group, section), localDraft: hasLocal(reply.group.id, section) };
  });
}

/** Keeps unsaved work on this device, against a dropped connection or a closed tab. */
export function keepLocal() {
  const editor = state.editor;
  if (!editor?.dirty) return;
  try {
    localStorage.setItem(
      localKey(editor.id, editor.section),
      JSON.stringify({ name: editor.name, blocks: editor.blocks, excerpt: editor.excerpt, at: Date.now() }),
    );
  } catch {
    // The frame's storage is full: the work stays in the page.
  }
}

export function restoreLocal() {
  const editor = state.editor;
  if (!editor) return;
  try {
    const raw = JSON.parse(localStorage.getItem(localKey(editor.id, editor.section)) ?? 'null');
    if (raw && Array.isArray(raw.blocks)) {
      update(() => {
        editor.name = typeof raw.name === 'string' ? raw.name : editor.name;
        editor.blocks = raw.blocks;
        editor.excerpt = typeof raw.excerpt === 'string' ? raw.excerpt : '';
        editor.dirty = true;
        editor.localDraft = false;
        editor.generation += 1;
      });
    }
  } catch {
    // Nothing usable was kept.
  }
}

function forgetLocal(id: number | null, section: number) {
  try {
    localStorage.removeItem(localKey(id, section));
  } catch {
    // Nothing to forget.
  }
}

let keepTimer: ReturnType<typeof setTimeout> | null = null;

export function editorChanged() {
  if (!state.editor) return;
  state.editor.dirty = true;
  if (keepTimer) clearTimeout(keepTimer);
  keepTimer = setTimeout(keepLocal, 600);
  update();
}

/** How it is saved: as it stands, as a draft, published, or published later. */
export type SaveAs = { audience?: Audience; publishAt?: string; laterAs?: 'public' | 'members' };

/** Saves the article or page: a new group under its section, or a change of it. */
export async function saveEditor(as: SaveAs = {}, force = false): Promise<boolean> {
  const editor = state.editor;
  if (!editor || editor.saving) return false;

  const name = editor.name.trim() || t('untitled');
  const audience = as.publishAt ? 'draft' : (as.audience ?? (editor.saved ? null : 'draft'));
  const attrs: PotokChildAttrs = {
    name,
    description: encodeDoc({ kind: editor.kind, blocks: editor.blocks, excerpt: editor.excerpt }),
    descriptionFormat: 'html',
    ...(audience ? audienceAttrs(audience) : {}),
    ...(editor.picture !== null ? { picture: editor.picture } : {}),
    ...(as.publishAt
      ? { publishAt: new Date(as.publishAt).toISOString(), publishAs: { isPublic: as.laterAs !== 'members', inheritsMembers: true } }
      : as.audience
        ? { publishAt: null }
        : {}),
  };

  update(() => (editor.saving = true));

  const reply = editor.id === null
    ? await window.potok.createChild({ ...attrs, name, under: editor.section }).catch(() => null)
    : await window.potok
        .updateChild(editor.id, { ...attrs, under: editor.section }, force || !editor.saved ? {} : { updatedAt: editor.saved.updated_at })
        .catch(() => null);

  if (!reply?.ok) {
    const failed = reply as (PotokError & { group?: PotokChild }) | null;
    update(() => {
      editor.saving = false;
      if (failed?.error === 'conflict' && failed.group) editor.conflict = failed.group;
    });
    if (reply?.error !== 'conflict') toast(errorText(reply), 'error');
    return false;
  }

  const group = reply.group;
  forgetLocal(editor.id, editor.section);
  if (editor.id !== null && editor.id !== group.id) forgetLocal(group.id, editor.section);

  update(() => {
    editor.id = group.id;
    editor.saved = group;
    editor.saving = false;
    editor.dirty = false;
    editor.conflict = null;
    editor.picture = null;
    editor.pictureUrl = group.has_picture ? group.picture_url : null;
    editor.publishOpen = false;
  });

  await saveComments(group.id, editor.showComments);
  forgetLists();
  void loadChildren(editor.section);

  if (as.publishAt) toast(t('scheduledToast', { name: new Date(as.publishAt).toLocaleString(t.lang === 'en' ? 'en' : 'sr-Latn') }));
  else if (as.audience === 'draft') toast(t('unpublishedToast'));
  else if (as.audience) toast(t('publishedToast'));
  else toast(isDraft(group) ? t('draftToast') : t('saved'));
  return true;
}

/** Whether the site shows an article's comments, kept in the config. */
async function saveComments(id: number, show: boolean) {
  const hidden = config().hiddenComments;
  if (hidden.includes(id) === !show) return;
  const next = show ? hidden.filter((other) => other !== id) : [...hidden, id];
  await saveConfigWith((draft) => (draft.hiddenComments = next));
}

/** Changes the config and saves it, taking in someone else's save first if there was one. */
export async function saveConfigWith(change: (draft: SiteConfig) => void): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const draft = structuredClone(config());
    change(draft);
    const reply = await window.potok.saveConfig(draft, { revision: state.revision }).catch(() => null);
    if (reply?.ok) {
      update((s) => {
        s.config = normalize(reply.config.data, s.group?.name ?? '');
        s.revision = reply.config.revision;
      });
      return true;
    }
    if (reply?.error === 'conflict' && 'current' in reply) {
      const current = (reply as unknown as { current: { data: unknown; revision: number } | null }).current;
      update((s) => {
        if (current) {
          s.config = normalize(current.data, s.group?.name ?? '');
          s.revision = current.revision;
        }
      });
      continue;
    }
    toast(errorText(reply), 'error');
    return false;
  }
  return false;
}

export function takeTheirs() {
  const editor = state.editor;
  if (!editor?.conflict) return;
  const theirs = editor.conflict;
  forgetLocal(editor.id, editor.section);
  update((s) => (s.editor = { ...fromChild(theirs, editor.section), generation: editor.generation + 1 }));
}

export async function moveEditor(to: number) {
  const editor = state.editor;
  if (!editor || editor.id === null || to === editor.section) return;
  if (editor.dirty && !(await saveEditor())) return;

  const reply = await window.potok.moveChild(editor.id, { under: editor.section, to }).catch(() => null);
  if (!reply?.ok) return toast(errorText(reply), 'error');

  const from = editor.section;
  update(() => {
    editor.section = to;
    editor.saved = reply.group;
    editor.moveOpen = false;
  });
  toast(t('moved'));
  forgetLists();
  void loadChildren(from);
  void loadChildren(to);
}

export async function closeEditor(confirmLeave: (text: string) => boolean = (text) => window.confirm(text)) {
  const editor = state.editor;
  if (editor?.dirty && !confirmLeave(t('leaveConfirm'))) return;
  const id = editor?.saved && !isDraft(editor.saved) ? editor.id : null;
  update((s) => {
    s.editor = null;
    s.view = id ? 'site' : 'dashboard';
  });
  if (id) await go({ kind: 'item', id });
  else await openDashboard();
}

// ---------- pictures ----------

let filesReady = false;

/** Makes the app's file groups once, as `uploadImage` needs them. */
async function readyForUploads(): Promise<boolean> {
  if (filesReady) return true;
  const reply = await window.potok.ensureFileGroups().catch(() => null);
  if (!reply?.ok) {
    toast(errorText(reply), 'error');
    return false;
  }
  filesReady = true;
  return true;
}

/** Sends a picture (or a video) of an article and gives its address. */
export async function uploadPicture(file: File, key: string, video = false): Promise<string | null> {
  if (!(await readyForUploads())) return null;
  const editor = state.editor;
  const progress = (percent: number) => {
    if (editor) update(() => (editor.uploads[key] = percent));
  };
  progress(0);

  const send = video ? window.potok.uploadMedia : window.potok.uploadImage;
  const reply = await send(file, { onProgress: progress }).catch(() => null);
  if (editor) update(() => delete editor.uploads[key]);

  if (!reply?.ok || !reply.file.url) {
    toast(reply && !reply.ok ? errorText(reply) : t('uploadFailed'), 'error');
    return null;
  }
  return reply.file.url;
}

/** Sends a document of an article and gives what its block keeps of it. */
export async function uploadDocument(file: File, key: string): Promise<FileItem | null> {
  if (!(await readyForUploads())) return null;
  const editor = state.editor;
  const progress = (percent: number) => {
    if (editor) update(() => (editor.uploads[key] = percent));
  };
  progress(0);

  const reply = await window.potok.uploadDocument(file, { onProgress: progress }).catch(() => null);
  if (editor) update(() => delete editor.uploads[key]);

  if (!reply?.ok || !reply.file.url) {
    const refused = reply && !reply.ok && reply.error === 'invalid_files';
    toast(refused ? t('documentRefused') : reply && !reply.ok ? errorText(reply) : t('uploadFailed'), 'error');
    return null;
  }

  const name = reply.file.name || file.name;
  return { url: reply.file.url, label: fileLabel(name), name, size: reply.file.size || file.size, kind: fileKind(name) };
}

// ---------- sections ----------

/**
 * The `.site` the sections are in. The kind brings it, so this makes one only
 * for a site set up by hand, or one whose `.site` was deleted: as Potok makes
 * it, a group that takes the site's members and uses its roles as they are.
 */
async function ensureSiteGroup(): Promise<{ ok: true } | PotokError | null> {
  const found = await window.potok.listSubgroups(SITE_GROUP, { limit: 1 }).catch(() => null);
  if (!found || found.ok) return found && { ok: true };
  if (found.error !== 'not_found') return found;

  const made = await window.potok
    .createChild({ name: SITE_GROUP, isPublic: state.group?.is_public ?? false, inheritsMembers: true })
    .catch(() => null);
  return made && (made.ok ? { ok: true } : made);
}

const makeSection = (name: string) =>
  window.potok
    .createChild({ name, under: SITE_GROUP, isPublic: state.group?.is_public ?? false, inheritsMembers: true, editorsOnly: true })
    .catch(() => null);

export async function createSection(name: string, kind: 'articles' | 'pages'): Promise<number | null> {
  const ready = await ensureSiteGroup();
  if (!ready?.ok) {
    toast(errorText(ready), 'error');
    return null;
  }

  const reply = await makeSection(name);
  if (!reply?.ok) {
    toast(errorText(reply), 'error');
    return null;
  }
  const id = reply.group.id;
  update((s) => (s.sectionNames[id] = reply.group.name));
  const saved = await saveConfigWith((draft) => {
    draft.sections.push({ id, kind, style: kind === 'pages' ? 'list' : 'cards', perPage: 12 });
  });
  return saved ? id : null;
}

export async function renameSection(id: number, name: string) {
  const reply = await window.potok.updateChild(id, { name, under: SITE_GROUP }).catch(() => null);
  if (!reply?.ok) return toast(errorText(reply), 'error');
  update((s) => (s.sectionNames[id] = reply.group.name));
}

// ---------- customizer ----------

const LOOK_KEY = 'sajt:look';

export function openCustomize() {
  let draft = structuredClone(config());
  try {
    const kept = JSON.parse(localStorage.getItem(LOOK_KEY) ?? 'null');
    if (kept && kept.revision === state.revision) draft = normalize(kept.draft, state.group?.name ?? '');
  } catch {
    // Nothing kept.
  }
  update((s) => {
    s.customize = { draft, tab: 'theme', dirty: false, saving: false, conflict: false, device: 'desktop' };
    s.view = 'customize';
  });
}

export function customizeChanged() {
  const customize = state.customize;
  if (!customize) return;
  customize.dirty = true;
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify({ revision: state.revision, draft: customize.draft }));
  } catch {
    // Full storage: the draft stays in the page.
  }
  forgetLists();
  update();
}

export async function publishLook(overwrite = false) {
  const customize = state.customize;
  if (!customize || customize.saving) return;
  update(() => (customize.saving = true));

  const reply = await window.potok.saveConfig(customize.draft, { revision: state.revision }).catch(() => null);

  if (reply?.ok) {
    try {
      localStorage.removeItem(LOOK_KEY);
    } catch {
      // Nothing kept.
    }
    update((s) => {
      s.config = normalize(reply.config.data, s.group?.name ?? '');
      s.revision = reply.config.revision;
      customize.saving = false;
      customize.dirty = false;
      customize.conflict = false;
    });
    toast(t('changesPublished'));
    void loadSectionNames();
    return;
  }

  if (reply?.error === 'conflict') {
    const current = (reply as unknown as { current: { data: unknown; revision: number } | null }).current;
    update((s) => {
      customize.saving = false;
      if (overwrite && current) {
        s.revision = current.revision;
      } else {
        customize.conflict = true;
        if (current) {
          s.revision = current.revision;
          s.config = normalize(current.data, s.group?.name ?? '');
        }
      }
    });
    if (overwrite) await publishLook();
    return;
  }

  update(() => (customize.saving = false));
  toast(errorText(reply), 'error');
}

export function reloadLook() {
  update((s) => {
    if (s.customize) s.customize = { ...s.customize, draft: structuredClone(s.config!), dirty: false, conflict: false };
  });
}

export function closeCustomize(discard: boolean) {
  if (discard) {
    try {
      localStorage.removeItem(LOOK_KEY);
    } catch {
      // Nothing kept.
    }
  }
  forgetLists();
  update((s) => {
    s.customize = null;
    s.view = 'site';
  });
}

/** Unpublished changes to the look from an earlier visit, on this device. */
export function keptLook(): boolean {
  try {
    const kept = JSON.parse(localStorage.getItem(LOOK_KEY) ?? 'null');
    return !!kept && kept.revision === state.revision;
  } catch {
    return false;
  }
}

// ---------- setup ----------

export async function loadRoles() {
  const reply = await window.potok.listRoles().catch(() => null);
  if (reply?.ok) update((s) => (s.roles = reply.roles));
}

export async function finishSetup() {
  const setup = state.setup;
  const group = state.group;
  if (!setup || !group || setup.creating) return;
  update(() => {
    setup.creating = true;
    setup.error = null;
  });

  const ready = await ensureSiteGroup();
  const pages = ready?.ok ? await makeSection(t('setupPagesName')) : null;
  const news = pages?.ok ? await makeSection(t('setupNewsName')) : null;

  if (!pages?.ok || !news?.ok) {
    const failed = (!ready?.ok ? ready : pages?.ok ? news : pages) as PotokError | null;
    update(() => {
      setup.creating = false;
      setup.error = errorText(failed);
    });
    return;
  }

  const fresh = starterConfig({
    title: setup.title.trim() || group.name,
    theme: setup.theme,
    editorRoles: setup.editorRoles,
    pages: pages.group.id,
    articles: news.group.id,
    words: {
      welcome: t('setupWelcome'),
      news: t('setupNewsName'),
      about: t('setupAbout'),
      latestTitle: t('setupLatest'),
      home: t('home'),
      newsMenu: t('setupNewsName'),
    },
  });

  const reply = await window.potok.saveConfig(fresh, { revision: state.revision }).catch(() => null);
  if (!reply?.ok) {
    update(() => {
      setup.creating = false;
      setup.error = errorText(reply);
    });
    return;
  }

  update((s) => {
    s.config = normalize(reply.config.data, group.name);
    s.revision = reply.config.revision;
    s.sectionNames = { [pages.group.id]: pages.group.name, [news.group.id]: news.group.name };
    s.namesLoaded = true;
    s.setup = { ...setup, creating: false, step: 3 };
  });
}

export function leaveSetup() {
  update((s) => {
    s.setup = null;
    s.view = 'site';
    s.phase = 'ready';
  });
}
