import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteConfig } from '../model/config';
import { loadLatest, loadSection } from './site';
import { state } from './state';

// A section whose group was deleted in Potok stays in the config until an
// editor takes it off: the site shows what is left, not an error.

const listSubgroups = vi.fn();
(globalThis as unknown as { window: unknown }).window = { potok: { listSubgroups }, scrollTo: () => {} };

const article = (id: number, at: string) => ({ id, name: `Članak ${id}`, published_at: at, inserted_at: at });
const config = {
  sections: [
    { id: 1, kind: 'articles', style: 'cards', perPage: 12 },
    { id: 2, kind: 'articles', style: 'cards', perPage: 12 },
  ],
} as unknown as SiteConfig;

beforeEach(() => {
  listSubgroups.mockReset();
  state.config = config;
  state.customize = null;
  state.lists = {};
  state.sectionNames = {};
  state.namesLoaded = false;
  state.route = { kind: 'home' };
});

describe('a section deleted in Potok', () => {
  it('is left out of the newest of all once the names say it is gone', async () => {
    state.sectionNames = { 1: 'Vesti' };
    state.namesLoaded = true;
    listSubgroups.mockResolvedValue({ ok: true, groups: [article(10, '2026-11-29T10:00:00Z')], has_more: false });

    await loadLatest('all', 3);

    expect(listSubgroups).toHaveBeenCalledTimes(1);
    expect(listSubgroups).toHaveBeenCalledWith(1, { brief: true, limit: 3 });
    expect(state.lists['latest:all:3']).toMatchObject({ failed: false, groups: [{ id: 10 }] });
  });

  it('makes no failure of a list, even when every section is gone', async () => {
    listSubgroups.mockResolvedValue({ ok: false, error: 'not_found' });

    await loadLatest('all', 3);
    expect(state.lists['latest:all:3']).toMatchObject({ failed: false, groups: [] });

    await loadLatest(2, 3);
    expect(state.lists['latest:2:3']).toMatchObject({ failed: false, groups: [] });
  });

  it('still tells a list that failed for another reason', async () => {
    listSubgroups.mockResolvedValue({ ok: false, error: 'rate_limited' });
    await loadLatest('all', 3);
    expect(state.lists['latest:all:3'].failed).toBe(true);
  });

  it('is a page that is not there when its address is opened', async () => {
    state.route = { kind: 'section', id: 2 };
    listSubgroups.mockResolvedValue({ ok: false, error: 'not_found' });

    await loadSection(2);

    expect(state.route).toEqual({ kind: 'missing' });
    expect(state.lists['section:2']).toBeUndefined();
  });
});
