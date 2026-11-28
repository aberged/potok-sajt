import { isSetUp, normalize } from '../model/config';
import type { Translate } from '../i18n';
import { checkAccess, keptLook, loadRoles, setAdminTranslator } from './admin';
import { forgetLists, linkedChanged, loadSectionNames, resolveRoute, setEntry, show } from './site';
import { state, update } from './state';

// Starting the site: who looks, what the group allows, the site's config, and
// the page the address names. From then on Back and Forward, a new config
// saved by another editor and Potok's light or dark theme are followed live.

export async function boot(t: Translate) {
  setAdminTranslator(t);
  update((s) => (s.phase = 'loading'));

  let group;
  try {
    group = await window.potok.getGroup();
  } catch {
    update((s) => (s.phase = 'failed'));
    return;
  }

  if (!group.ok) {
    update((s) => {
      if (group.error === 'unknown_method') s.phase = 'outdated';
      else if (group.error === 'preview') s.phase = 'previewFrame';
      else s.phase = 'failed';
    });
    return;
  }

  const profile = await window.potok.getCurrentProfile().catch(() => null);
  const reply = await window.potok.getConfig().catch(() => null);

  if (!reply) {
    update((s) => (s.phase = 'failed'));
    return;
  }

  if (!reply.ok) {
    update((s) => {
      s.group = group.group;
      s.profile = profile;
      s.deniedGuest = profile === null;
      s.phase = reply.error === 'not_a_member' || reply.error === 'forbidden' ? 'notReady' : 'failed';
    });
    return;
  }

  const raw = reply.config?.data ?? null;

  // Before the setup's early return: a site set up in this very visit needs
  // them as much as one that was set up before.
  window.potok.onLinkedGroupChange((change) => {
    if (state.view === 'site' && state.config) void linkedChanged(change);
  });

  // Another editor published a new look or a section: read the config again.
  window.potok.onValues((change) => {
    if (change.event === 'config' && change.revision !== state.revision && !state.customize) void reloadConfig();
  });

  update((s) => {
    s.group = group.group;
    s.profile = profile;
    s.manage = reply.manage;
    s.canCreate = reply.can_create_groups;
    s.revision = reply.config?.revision ?? 0;
  });

  if (!isSetUp(raw)) {
    update((s) => {
      if (reply.manage) {
        s.view = 'setup';
        s.phase = 'ready';
        s.setup = { step: 0, title: group.group.name, theme: 'portal', editorRoles: [], creating: false, error: null };
      } else {
        s.phase = 'notReady';
      }
    });
    if (reply.manage) void loadRoles();
    return;
  }

  update((s) => (s.config = normalize(raw, group.group.name)));

  const linked = await window.potok.getLinkedGroup().catch(() => null);
  const groupId = linked?.ok ? linked.group_id : null;
  setEntry(linked?.ok ? linked.entry : null);

  const route = await resolveRoute(groupId);
  update((s) => (s.phase = 'ready'));
  await show(route, 'keep');
  void loadSectionNames();

  if (reply.manage) {
    void loadRoles();
    void checkAccess();
    if (keptLook()) update((s) => (s.toast = { text: t('unpublishedChanges'), kind: 'info' }));
  }
}

async function reloadConfig() {
  const reply = await window.potok.getConfig().catch(() => null);
  if (!reply?.ok || !reply.config) return;
  update((s) => {
    s.config = normalize(reply.config!.data, s.group?.name ?? '');
    s.revision = reply.config!.revision;
  });
  forgetLists();
  void loadSectionNames();
}

/** Potok's light or dark theme, as the frame has it. */
export function watchMode() {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const read = () => {
    const theme = document.documentElement.getAttribute('data-theme');
    const mode = theme === 'dark' ? 'dark' : theme === 'light' ? 'light' : media.matches ? 'dark' : 'light';
    if (mode !== state.mode) update((s) => (s.mode = mode));
  };
  read();
  new MutationObserver(read).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  media.addEventListener('change', read);
}
