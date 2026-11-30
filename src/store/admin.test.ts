import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalize, SITE_GROUP } from '../model/config';
import type { Translate } from '../i18n';
import { createSection, finishSetup, renameSection, setAdminTranslator } from './admin';
import { search } from './site';
import { state } from './state';

// The sections are in the site's `.site`: the app names it in every call and
// makes it only when the site has none, as Potok's kind makes it.

const listSubgroups = vi.fn();
const createChild = vi.fn();
const updateChild = vi.fn();
const saveConfig = vi.fn();
const searchSubgroups = vi.fn();

(globalThis as unknown as { window: unknown }).window = {
  potok: { listSubgroups, createChild, updateChild, saveConfig, searchSubgroups },
  scrollTo: () => {},
};

setAdminTranslator(((key: string) => key) as unknown as Translate);

const group = (id: number, name: string) => ({ ok: true, group: { id, name } });

beforeEach(() => {
  for (const mock of [listSubgroups, createChild, updateChild, saveConfig, searchSubgroups]) mock.mockReset();
  state.group = { id: 1, name: 'MZ', is_public: true } as unknown as typeof state.group;
  state.config = normalize({ v: 1, sections: [] }, 'MZ');
  state.revision = 0;
  state.sectionNames = {};
  saveConfig.mockImplementation(async (data: unknown) => ({ ok: true, config: { data, revision: 1 } }));
});

describe('a new section', () => {
  it('goes into the .site there is, which is not made again', async () => {
    listSubgroups.mockResolvedValue({ ok: true, groups: [], has_more: false });
    createChild.mockResolvedValue(group(21, 'Sport'));

    expect(await createSection('Sport', 'articles')).toBe(21);

    expect(listSubgroups).toHaveBeenCalledWith(SITE_GROUP, { limit: 1 });
    expect(createChild).toHaveBeenCalledTimes(1);
    expect(createChild).toHaveBeenCalledWith({ name: 'Sport', under: SITE_GROUP, isPublic: true, inheritsMembers: true, editorsOnly: true });
    expect(state.config?.sections.map((section) => section.id)).toEqual([21]);
  });

  it('makes the .site first when the site has none, open as the site is and with its roles', async () => {
    listSubgroups.mockResolvedValue({ ok: false, error: 'not_found' });
    createChild.mockResolvedValueOnce(group(20, SITE_GROUP)).mockResolvedValueOnce(group(21, 'Sport'));

    expect(await createSection('Sport', 'articles')).toBe(21);

    expect(createChild).toHaveBeenNthCalledWith(1, { name: SITE_GROUP, isPublic: true, inheritsMembers: true });
    expect(createChild).toHaveBeenNthCalledWith(2, expect.objectContaining({ name: 'Sport', under: SITE_GROUP, editorsOnly: true }));
  });

  it('is not made when the .site cannot be read', async () => {
    listSubgroups.mockResolvedValue({ ok: false, error: 'forbidden' });

    expect(await createSection('Sport', 'articles')).toBe(null);
    expect(createChild).not.toHaveBeenCalled();
  });

  it('is renamed where it stands', async () => {
    updateChild.mockResolvedValue(group(21, 'Sportski'));

    await renameSection(21, 'Sportski');

    expect(updateChild).toHaveBeenCalledWith(21, { name: 'Sportski', under: SITE_GROUP });
    expect(state.sectionNames[21]).toBe('Sportski');
  });
});

describe('the setup', () => {
  it('makes both sections in the .site, and the .site once', async () => {
    state.setup = { step: 2, title: '', theme: 'novine', editorRoles: [], creating: false, error: null } as unknown as typeof state.setup;
    listSubgroups.mockResolvedValue({ ok: false, error: 'not_found' });
    createChild
      .mockResolvedValueOnce(group(20, SITE_GROUP))
      .mockResolvedValueOnce(group(21, 'setupPagesName'))
      .mockResolvedValueOnce(group(22, 'setupNewsName'));

    await finishSetup();

    expect(createChild).toHaveBeenCalledTimes(3);
    expect(createChild.mock.calls.filter(([attrs]) => attrs.name === SITE_GROUP)).toHaveLength(1);
    expect(createChild.mock.calls.slice(1).every(([attrs]) => attrs.under === SITE_GROUP && attrs.editorsOnly)).toBe(true);
    expect(state.config?.sections.map((section) => section.id)).toEqual([21, 22]);
  });
});

describe('the search', () => {
  it('looks under the sections of the .site', async () => {
    searchSubgroups.mockResolvedValue({ ok: true, groups: [], has_more: false });

    await search('obala');

    expect(searchSubgroups).toHaveBeenCalledWith('obala', { limit: 30, root: SITE_GROUP });
  });
});
