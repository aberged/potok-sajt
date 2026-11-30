import { html, nothing } from 'lit-html';
import { articleSections, pageSections, type ListStyle, type SectionKind } from '../model/config';
import type { PotokChild } from '../potok';
import { applyAccess, createSection, isDraft, loadChildren, openCustomize, openDashboard, openEditor, renameSection, saveConfigWith } from '../store/admin';
import { forgetLists, go } from '../store/site';
import { state, update, type DashboardTab } from '../store/state';
import { button, formatDate, formatDateTime, select, spinner, textInput, ui } from './common';
import { icon } from './icons';

// The editors' overview: articles by section with their state (draft,
// scheduled, published, for members), pages, and the sections themselves.

const t = () => ui.t;

function status(child: PotokChild) {
  if (child.publish_failure) return html`<span class="adm-chip adm-chip-warn" title=${child.publish_failure === 'not_permitted' ? t()('failedNotPermitted') : ''}>${t()('statusFailed')}</span>`;
  if (child.publish_at) return html`<span class="adm-chip adm-chip-info">${t()('statusScheduled', { name: formatDateTime(child.publish_at) })}</span>`;
  if (isDraft(child)) return html`<span class="adm-chip">${t()('statusDraft')}</span>`;
  return child.is_public ? html`<span class="adm-chip adm-chip-ok">${t()('statusPublic')}</span>` : html`<span class="adm-chip adm-chip-ok">${t()('statusMembers')}</span>`;
}

function rows(sectionId: number) {
  const list = state.children[sectionId];
  if (!list || (list.loading && list.groups.length === 0)) return html`<div class="adm-loading">${spinner()}</div>`;
  if (list.groups.length === 0) return html`<p class="adm-empty">${state.dashboardTab === 'pages' ? t()('noPages') : t()('noArticles')}</p>`;

  return html`<ul class="adm-rows">
      ${list.groups.map(
        (child) => html`<li class="adm-row-item" data-id=${child.id}>
          <button type="button" class="adm-row-main" @click=${() => void openEditor({ id: child.id, section: sectionId })}>
            ${child.has_picture ? html`<img class="adm-thumb" src=${child.picture_url} alt="" />` : html`<span class="adm-thumb adm-thumb-empty">${icon(state.dashboardTab === 'pages' ? 'page' : 'article', 'size-5')}</span>`}
            <span class="adm-row-text">
              <span class="adm-row-title">${child.name}</span>
              <span class="adm-row-meta">${status(child)} <span>${formatDate(child.published_at ?? child.inserted_at)}</span>${child.comment_count ? html` · ${t().plural('comments', child.comment_count)}` : nothing}</span>
            </span>
          </button>
          ${!isDraft(child) ? button({ icon: 'eye', title: t()('viewSite'), kind: 'ghost', small: true }, () => void viewItem(child.id)) : nothing}
        </li>`,
      )}
    </ul>
    ${list.hasMore ? html`<div class="adm-more">${button({ label: t()('loadMore'), kind: 'soft', disabled: list.loading }, () => void loadChildren(sectionId, true))}</div>` : nothing}`;
}

async function viewItem(id: number) {
  update((s) => (s.view = 'site'));
  await go({ kind: 'item', id });
}

function sectionBlocks(kind: SectionKind) {
  const config = state.config!;
  // A section deleted in Potok has no name; the Sections tab takes it off.
  const sections = (kind === 'pages' ? pageSections(config) : articleSections(config)).filter((section) => gone(section.id) === false);
  return sections.map(
    (section) => html`<section class="adm-card adm-section" data-section=${section.id}>
      <header class="adm-card-head">
        <h3>${icon('folder', 'size-5')}${state.sectionNames[section.id] ?? section.id}</h3>
        ${button({ id: `adm-new-${section.id}`, icon: 'plus', label: kind === 'pages' ? t()('newPage') : t()('newArticle'), kind: 'primary', small: true }, () =>
          void openEditor({ section: section.id, kind: kind === 'pages' ? 'page' : 'article' }),
        )}
      </header>
      ${rows(section.id)}
    </section>`,
  );
}

/** A section of the config whose group is not there any more (deleted in Potok). */
const gone = (sectionId: number) => state.namesLoaded && !(sectionId in state.sectionNames);

let newSection = { name: '', kind: 'articles' as SectionKind };

function sectionsTab() {
  const config = state.config!;
  return html`<section class="adm-card">
      <h3>${t()('sections')}</h3>
      <ul class="adm-rows">
        ${config.sections.map(
          (section, index) => html`<li class="adm-section-row" data-section=${section.id}>
            <input
              class="adm-input"
              .value=${state.sectionNames[section.id] ?? ''}
              aria-label=${t()('sectionName')}
              @change=${(event: Event) => {
                const name = (event.target as HTMLInputElement).value.trim();
                if (name && name !== state.sectionNames[section.id]) void renameSection(section.id, name);
              }}
            />
            <span class="adm-chip">${gone(section.id) ? t()('sectionGone') : section.kind === 'pages' ? t()('sectionKindPages') : t()('sectionKindArticles')}</span>
            ${select<ListStyle>(section.style, [
              { value: 'list', label: t()('styleList') },
              { value: 'grid', label: t()('styleGrid') },
              { value: 'cards', label: t()('styleCards') },
            ], (style) => void saveConfigWith((draft) => (draft.sections[index].style = style)).then(forgetLists))}
            ${config.sections.length > 1 || gone(section.id)
              ? button({ icon: 'eyeOff', title: t()('removeFromSite'), kind: 'ghost', small: true }, () => {
                  if (window.confirm(`${t()('removeFromSite')}?\n${t()('removeSectionNote')}`)) void saveConfigWith((draft) => draft.sections.splice(index, 1));
                })
              : nothing}
          </li>`,
        )}
      </ul>
    </section>
    <section class="adm-card">
      <h3>${t()('newSection')}</h3>
      <div class="adm-row">
        ${textInput(newSection.name, (name) => (newSection = { ...newSection, name }), { placeholder: t()('sectionName'), id: 'adm-new-section-name' })}
        ${select<SectionKind>(newSection.kind, [
          { value: 'articles', label: t()('sectionKindArticles') },
          { value: 'pages', label: t()('sectionKindPages') },
        ], (kind) => (newSection = { ...newSection, kind }))}
        ${button({ id: 'adm-new-section', icon: 'plus', label: t()('add'), kind: 'primary', disabled: !state.canCreate }, async () => {
          if (!newSection.name.trim()) return;
          const id = await createSection(newSection.name.trim(), newSection.kind);
          if (id) {
            newSection = { name: '', kind: 'articles' };
            update();
          }
        })}
      </div>
    </section>`;
}

function notices() {
  const group = state.group;
  return html`${state.accessMismatch
      ? html`<div class="adm-banner adm-banner-warn" id="adm-access-mismatch">
          ${icon('warning', 'size-5')}
          <span><strong>${t()('accessMismatch')}</strong> ${t()('accessMismatchText')}</span>
          ${button({ id: 'adm-apply-access', label: t()('applyAccess'), kind: 'primary', small: true }, () => void applyAccess())}
        </div>`
      : nothing}
    ${group && group.is_public && !group.for_guests
      ? html`<div class="adm-banner" id="adm-guests-off">
          ${icon('lock', 'size-5')}
          <span><strong>${t()('guestsOff')}</strong> ${t()('guestsOffText')}</span>
          ${button({ label: t()('openGroupSettings'), kind: 'soft', small: true }, () => void window.potok.openGroup(group.id, { tab: 'settings' }))}
        </div>`
      : nothing}`;
}

export function dashboardView() {
  const tab = state.dashboardTab;
  const tabs: { value: DashboardTab; label: string; icon: 'article' | 'page' | 'folder' }[] = [
    { value: 'articles', label: t()('articles'), icon: 'article' },
    { value: 'pages', label: t()('pages'), icon: 'page' },
    { value: 'sections', label: t()('sections'), icon: 'folder' },
  ];

  return html`<div class="adm" id="adm-dashboard">
    <header class="adm-head">
      <h1>${t()('dashboard')}</h1>
      <span class="adm-head-actions">
        ${button({ id: 'adm-customize', icon: 'palette', label: t()('customize'), kind: 'soft' }, openCustomize)}
        ${button({ id: 'adm-view-site', icon: 'eye', label: t()('viewSite'), kind: 'ghost' }, () => void go({ kind: 'home' }).then(() => update((s) => (s.view = 'site'))))}
      </span>
    </header>
    ${notices()}
    <nav class="adm-tabs" role="tablist">
      ${tabs.map(
        (entry) => html`<button type="button" role="tab" id="adm-tab-${entry.value}" aria-selected=${tab === entry.value} class=${tab === entry.value ? 'is-on' : ''} @click=${() => void openDashboard(entry.value)}>
          ${icon(entry.icon, 'size-5')}<span>${entry.label}</span>
        </button>`,
      )}
    </nav>
    <div class="adm-content">${tab === 'sections' ? sectionsTab() : sectionBlocks(tab === 'pages' ? 'pages' : 'articles')}</div>
  </div>`;
}
