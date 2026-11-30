import type { Target } from '../model/config';
import { articleSections, sectionRef, SITE_GROUP } from '../model/config';
import type { PotokSubgroup } from '../potok';
import { shownConfig, state, update, type ListPage, type Route } from './state';

// What a visitor reads: the page the address names (`?at=<group>`), the lists
// of the sections and of the home page's blocks, an article with the ones
// around it, and a search. Every move between pages is an entry of the
// browser's history (`linkGroup` with `push`), so Back works as on any site;
// where each entry had scrolled is kept here for when Back brings it again.

const scrollOf = new Map<number, number>();
let currentEntry: number | null = null;

function rememberScroll() {
  if (currentEntry !== null) scrollOf.set(currentEntry, window.scrollY);
}

/** The route of a group in the address: home, a section, an article or a page. */
export async function resolveRoute(groupId: number | null): Promise<Route> {
  const config = shownConfig();
  if (groupId === null || !config) return { kind: 'home' };
  if (config.sections.some((section) => section.id === groupId)) return { kind: 'section', id: groupId };

  const reply = await window.potok.getSubgroup(groupId).catch(() => null);
  if (!reply?.ok) return { kind: 'missing' };
  if (!config.sections.some((section) => section.id === reply.group.parent_id)) return { kind: 'missing' };

  update((s) => (s.item = reply.group));
  return { kind: 'item', id: groupId };
}

/** Shows `route` and loads what it needs. */
export async function show(route: Route, scroll: number | 'top' | 'keep' = 'top') {
  update((s) => {
    s.route = route;
    s.menuOpen = false;
    if (route.kind !== 'item') s.item = null;
  });

  if (scroll === 'top') window.scrollTo(0, 0);
  else if (typeof scroll === 'number') requestAnimationFrame(() => window.scrollTo(0, scroll));

  if (route.kind === 'item') await loadItem(route.id);
  if (route.kind === 'section') await loadSection(route.id);
}

/** Goes to `route` as a new page of the site: an entry of the history. */
export async function go(route: Route) {
  rememberScroll();
  const id = route.kind === 'section' || route.kind === 'item' ? route.id : null;

  if (route.kind !== 'search') {
    const reply = await window.potok.linkGroup(id, { push: true }).catch(() => null);
    currentEntry = reply && reply.ok ? reply.entry : null;
  }

  await show(route);
}

/** Back or Forward brought another entry: show it where it had scrolled. */
export async function linkedChanged(change: { group_id: number | null; entry: number | null }) {
  rememberScroll();
  currentEntry = change.entry;
  const route = await resolveRoute(change.group_id);
  await show(route, change.entry !== null && scrollOf.has(change.entry) ? scrollOf.get(change.entry)! : 'top');
}

export function setEntry(entry: number | null) {
  currentEntry = entry;
}

/** Where a menu item, a button or a tile leads, inside the site or out of it. */
export function routeOf(target: Target): Route | null {
  if (target.type === 'home') return { kind: 'home' };
  if (target.type === 'section') return { kind: 'section', id: target.id };
  if (target.type === 'item') return { kind: 'item', id: target.id };
  return null;
}

/** The address a target has in Potok: a link that opens it even in a new tab. */
export function hrefOf(target: Target): string {
  const site = state.group?.id ?? 0;
  switch (target.type) {
    case 'home':
      return `/groups/${site}`;
    case 'section':
    case 'item':
      return `/groups/${site}?at=${target.id}`;
    case 'group':
      return `/groups/${target.id}`;
    case 'url':
      return target.url;
  }
}

/** An address of this site in an article's text, as a route; null for any other. */
export function routeOfHref(href: string): Route | null {
  const site = state.group?.id;
  if (!site) return null;

  let url: URL;
  try {
    url = new URL(href, 'https://potok.invalid');
  } catch {
    return null;
  }

  const path = url.pathname.replace(/\/group_home$/, '');
  if (path !== `/groups/${site}`) return null;

  const at = Number(url.searchParams.get('at'));
  if (!Number.isSafeInteger(at) || at <= 0) return { kind: 'home' };
  const config = shownConfig();
  return config?.sections.some((section) => section.id === at) ? { kind: 'section', id: at } : { kind: 'item', id: at };
}

// ---------- lists ----------

const emptyPage = (): ListPage => ({ groups: [], hasMore: false, loading: true, failed: false });

/** The newest of a section, a page at a time; `more` adds the next page. */
export async function loadSection(sectionId: number, more = false) {
  const key = `section:${sectionId}`;
  const config = shownConfig();
  const perPage = (config && sectionRef(config, sectionId)?.perPage) ?? 12;
  const current = state.lists[key];
  if (current?.loading && more) return;

  const beforeId = more ? current?.groups[current.groups.length - 1]?.id : undefined;
  update((s) => (s.lists[key] = more && current ? { ...current, loading: true } : emptyPage()));

  const reply = await window.potok.listSubgroups(sectionId, { brief: true, limit: perPage, beforeId }).catch(() => null);

  update((s) => {
    // A section deleted in Potok is a page that is not there.
    if (reply && !reply.ok && reply.error === 'not_found' && s.route.kind === 'section' && s.route.id === sectionId) {
      delete s.lists[key];
      s.route = { kind: 'missing' };
      return;
    }
    if (!reply?.ok) {
      s.lists[key] = { ...(s.lists[key] ?? emptyPage()), loading: false, failed: true };
      return;
    }
    const before = more ? (s.lists[key]?.groups ?? []) : [];
    s.lists[key] = { groups: [...before, ...reply.groups], hasMore: reply.has_more, loading: false, failed: false };
  });
}

const timeOf = (group: PotokSubgroup) => Date.parse(group.published_at ?? group.inserted_at);

/** The newest `count` of a section, or of all the article sections together. */
export async function loadLatest(section: number | 'all', count: number) {
  const key = `latest:${section}:${count}`;
  if (state.lists[key] && !state.lists[key].failed) return;
  const config = shownConfig();
  if (!config) return;

  const ids =
    section === 'all' ? articleSections(config).flatMap((ref) => (shownTarget({ type: 'section', id: ref.id }) ? [ref.id] : [])) : [section];
  update((s) => (s.lists[key] = emptyPage()));

  const replies = await Promise.all(ids.map((id) => window.potok.listSubgroups(id, { brief: true, limit: count }).catch(() => null)));
  const groups = replies
    .flatMap((reply) => (reply?.ok ? reply.groups : []))
    .sort((a, b) => timeOf(b) - timeOf(a))
    .slice(0, count);

  // A section deleted in Potok is no failure: the list shows what is left.
  const gone = (reply: (typeof replies)[number]) => reply !== null && !reply.ok && reply.error === 'not_found';
  const failed = !replies.some((reply) => reply?.ok) && replies.some((reply) => !gone(reply));
  update((s) => (s.lists[key] = { groups, hasMore: false, loading: false, failed }));
}

/** Forgets the lists, after an editor's change or a new config. */
export function forgetLists() {
  update((s) => (s.lists = {}));
}

/** An article or a page, whole, and the ones around it in its section. */
export async function loadItem(id: number) {
  const known = state.item?.id === id && state.item.description_html !== null;
  update((s) => (s.itemLoading = !known));

  const reply = await window.potok.getSubgroup(id).catch(() => null);

  if (!reply?.ok) {
    update((s) => {
      s.itemLoading = false;
      s.item = null;
      s.route = { kind: 'missing' };
    });
    return;
  }

  update((s) => {
    s.item = reply.group;
    s.itemLoading = false;
    s.neighbours = { previous: null, next: null };
  });

  const config = shownConfig();
  const ref = config && sectionRef(config, reply.group.parent_id);
  if (ref?.kind !== 'articles') return;

  const around = await window.potok.listSubgroups(ref.id, { aroundId: id, limit: 1, brief: true }).catch(() => null);
  if (!around?.ok || state.item?.id !== id) return;

  const at = around.groups.findIndex((group) => group.id === id);
  if (at < 0) return;
  update((s) => (s.neighbours = { previous: around.groups[at - 1] ?? null, next: around.groups[at + 1] ?? null }));
}

/** The groups of the site whose name or text holds `q`. */
export async function search(q: string) {
  const term = q.trim();
  update((s) => {
    s.route = { kind: 'search', q: term };
    s.searchOpen = false;
    s.menuOpen = false;
    s.lists.search = emptyPage();
  });
  window.scrollTo(0, 0);
  if (term.length < 2) {
    update((s) => (s.lists.search = { groups: [], hasMore: false, loading: false, failed: false }));
    return;
  }

  const reply = await window.potok.searchSubgroups(term, { limit: 30, root: SITE_GROUP }).catch(() => null);
  update((s) => {
    s.lists.search = reply?.ok
      ? { groups: reply.groups, hasMore: reply.has_more, loading: false, failed: false }
      : { groups: [], hasMore: false, loading: false, failed: true };
  });
}

/** Every target of the menus, buttons, tiles and links of a config. */
function targetsOf(config: NonNullable<ReturnType<typeof shownConfig>>): Target[] {
  const targets: Target[] = [];
  const menu = (items: typeof config.menus.main) =>
    items.forEach((item) => {
      targets.push(item.target);
      menu(item.children);
    });
  menu(config.menus.main);
  menu(config.menus.footer);
  for (const block of config.home) {
    if (block.type === 'hero') targets.push(...block.buttons.map((button) => button.target));
    if (block.type === 'tiles') targets.push(...block.items.map((item) => item.target));
    if (block.type === 'cta') targets.push(block.button.target);
    if (block.type === 'page' && block.item) targets.push({ type: 'item', id: block.item });
  }
  for (const widget of [...config.sidebar, ...config.footer]) {
    if (widget.type === 'links') targets.push(...widget.items.map((item) => item.target));
  }
  return targets;
}

/**
 * The names of the sections and of the pages the site leads to, as their
 * groups have them. One the visitor cannot see (a draft, a closed group) gets
 * null, and the site leaves its links out.
 */
export async function loadSectionNames() {
  const config = shownConfig();
  if (!config) return;
  const items = [...new Set(targetsOf(config).flatMap((target) => (target.type === 'item' ? [target.id] : [])))];
  const ids = [...config.sections.map((section) => section.id), ...items];
  const replies = await Promise.all(ids.map((id) => window.potok.getSubgroup(id, { brief: true }).catch(() => null)));

  update((s) => {
    replies.forEach((reply, index) => {
      const id = ids[index];
      if (index < config.sections.length) {
        if (reply?.ok) s.sectionNames[id] = reply.group.name;
        else delete s.sectionNames[id];
      } else {
        s.itemNames[id] = reply?.ok ? reply.group.name : null;
      }
    });
    s.namesLoaded = true;
  });
}

/** Whether a link to `target` goes on the site for this visitor. */
export function shownTarget(target: Target): boolean {
  if (!state.namesLoaded) return true;
  if (target.type === 'section') return target.id in state.sectionNames;
  if (target.type === 'item') return state.itemNames[target.id] !== null;
  return true;
}

/** Reacts to a group, or takes the reaction back. */
export async function react(group: PotokSubgroup, emoji: string) {
  const reply = await window.potok.toggleGroupReaction(group.id, emoji).catch(() => null);
  if (!reply?.ok) return;
  update((s) => {
    const apply = (row: PotokSubgroup | null) => {
      if (row && row.id === group.id) row.reactions = reply.reactions;
    };
    apply(s.item);
    Object.values(s.lists).forEach((page) => page.groups.forEach(apply));
  });
}

export async function pickAndReact(group: PotokSubgroup) {
  const reply = await window.potok.pickEmoji().catch(() => null);
  if (reply?.ok) await react(group, reply.emoji);
}
