import { html, nothing } from 'lit-html';
import { SITE_GROUP, THEME_DEFAULTS, THEME_IDS, sectionRef, type ThemeId } from '../model/config';
import { fontOf } from '../model/fonts';
import type { Key } from '../i18n';
import { finishSetup, leaveSetup, openCustomize, openDashboard, openEditor } from '../store/admin';
import { go } from '../store/site';
import { state, update } from '../store/state';
import { customizeView } from './customize';
import { dashboardView } from './dashboard';
import { editorView } from './editor';
import { button, spinner, textInput, toastView, toggle, ui } from './common';
import { icon } from './icons';
import { siteView } from './site';

// Which screen shows: the site, or for its editors the dashboard, the editor,
// the customizer or the first setup; and the states before any of them.

const t = () => ui.t;

function message(title: string, text?: string, action?: unknown) {
  return html`<div class="adm-message" id="sajt-message">
    <h1>${title}</h1>
    ${text ? html`<p>${text}</p>` : nothing}
    ${action ?? nothing}
  </div>`;
}

/** The bar an editor has over the site, as a WordPress admin bar. */
function adminBar() {
  if (!state.manage || state.view !== 'site' || !state.config) return nothing;
  const config = state.config;
  const item = state.route.kind === 'item' ? state.item : null;
  const firstArticles = config.sections.find((section) => section.kind === 'articles');
  const routeSection = state.route.kind === 'section' ? sectionRef(config, state.route.id) : undefined;
  const newIn = routeSection ?? firstArticles;

  return html`<div class="sajt-adminbar" id="sajt-adminbar" role="toolbar" aria-label=${t()('adminBar')}>
    ${button({ id: 'sajt-dashboard', icon: 'layout', label: t()('dashboard'), kind: 'ghost', small: true }, () => void openDashboard())}
    ${newIn
      ? button({ id: 'sajt-new', icon: 'plus', label: newIn.kind === 'pages' ? t()('newPage') : t()('newArticle'), kind: 'ghost', small: true }, () =>
          void openEditor({ section: newIn.id, kind: newIn.kind === 'pages' ? 'page' : 'article' }),
        )
      : nothing}
    ${item ? button({ id: 'sajt-edit-this', icon: 'edit', label: t()('editThis'), kind: 'ghost', small: true }, () => void openEditor({ id: item.id, section: item.parent_id })) : nothing}
    ${button({ id: 'sajt-customize', icon: 'palette', label: t()('customize'), kind: 'ghost', small: true }, openCustomize)}
  </div>`;
}

function setupView() {
  const setup = state.setup;
  if (!setup) return nothing;
  const steps: Key[] = ['setupStepName', 'setupStepTheme', 'setupStepEditors', 'setupStepDone'];
  const themeNames: Record<ThemeId, [Key, Key]> = {
    novine: ['themeNovine', 'themeNovineHint'],
    blog: ['themeBlog', 'themeBlogHint'],
    portal: ['themePortal', 'themePortalHint'],
    vizitkarta: ['themeVizitkarta', 'themeVizitkartaHint'],
  };
  const roles = state.roles.filter((role) => role.key !== 'admin' && role.key !== 'everyone');
  const step = setup.step;
  const next = () => update(() => (setup.step = Math.min(3, step + 1) as typeof step));
  const back = () => update(() => (setup.step = Math.max(0, step - 1) as typeof step));

  const body = (() => {
    switch (step) {
      case 0:
        return html`<label class="adm-field"><span class="adm-field-label">${t()('siteTitle')}</span>${textInput(setup.title, (title) => (setup.title = title), { id: 'setup-title' })}</label>`;
      case 1:
        return html`<div class="cz-themes">
          ${THEME_IDS.map((id) => html`<button type="button" class="cz-theme ${setup.theme === id ? 'is-on' : ''}" id="setup-theme-${id}" aria-pressed=${setup.theme === id} @click=${() => update(() => (setup.theme = id))}>
            <span class="cz-theme-sample" data-theme-sample=${id} style="--sample-accent:${THEME_DEFAULTS[id].accent};font-family:${fontOf(THEME_DEFAULTS[id].headingFont).stack}">
              <span class="cz-theme-bar"></span><span class="cz-theme-lines"></span>
            </span>
            <strong>${t()(themeNames[id][0])}</strong><small>${t()(themeNames[id][1])}</small>
          </button>`)}
        </div>`;
      case 2:
        return html`<p>${t()('setupEditorsText')}</p>
          ${roles.length
            ? html`<div class="adm-stack">${roles.map((role) => toggle(role.name, setup.editorRoles.includes(role.key), (on) =>
                update(() => (setup.editorRoles = on ? [...setup.editorRoles, role.key] : setup.editorRoles.filter((key) => key !== role.key))),
              ))}</div>`
            : html`<p class="adm-hint">${t()('setupNoRoles')}</p>`}
          <p class="adm-hint">${t()('setupSectionsText', { a: t()('setupPagesName'), b: t()('setupNewsName'), s: SITE_GROUP })}</p>
          ${!state.canCreate ? html`<div class="adm-banner adm-banner-warn">${icon('warning', 'size-5')}<span>${t()('setupNoCreate')}</span></div>` : nothing}
          ${setup.error ? html`<div class="adm-banner adm-banner-warn" id="setup-error">${icon('warning', 'size-5')}<span>${setup.error}</span></div>` : nothing}`;
      case 3:
        return html`<div class="setup-done">
          ${icon('checkCircle', 'size-12')}
          <h2>${t()('setupDone')}</h2>
          <p>${t()('setupDoneText')}</p>
          ${state.group && !state.group.for_guests ? html`<p class="adm-hint">${t()('setupGuestsText')}</p>` : nothing}
        </div>`;
    }
  })();

  const actions = (() => {
    if (step === 3) {
      const news = state.config?.sections.find((section) => section.kind === 'articles');
      return html`${button({ id: 'setup-customize', icon: 'palette', label: t()('customize'), kind: 'soft' }, () => {
          leaveSetup();
          openCustomize();
        })}
        ${news ? button({ id: 'setup-write', icon: 'edit', label: t()('newArticle'), kind: 'primary' }, () => {
          leaveSetup();
          void openEditor({ section: news.id, kind: 'article' });
        }) : nothing}
        ${button({ id: 'setup-view', label: t()('viewSite'), kind: 'ghost' }, () => {
          leaveSetup();
          void go({ kind: 'home' });
        })}`;
    }
    return html`${step > 0 ? button({ label: t()('back'), kind: 'ghost' }, back) : nothing}
      ${step < 2
        ? button({ id: 'setup-next', label: t()('next'), kind: 'primary' }, next)
        : button({ id: 'setup-create', icon: 'sparkles', label: setup.creating ? t()('setupCreating') : t()('setupCreate'), kind: 'primary', disabled: setup.creating || !state.canCreate }, () => void finishSetup())}`;
  })();

  return html`<div class="setup" id="setup">
    <header class="setup-head">
      ${icon('sparkles', 'size-8')}
      <h1>${t()('setupTitle')}</h1>
      <p>${t()('setupIntro')}</p>
    </header>
    <ol class="setup-steps">${steps.map((key, index) => html`<li class=${index === step ? 'is-on' : index < step ? 'is-done' : ''}>${t()(key)}</li>`)}</ol>
    <section class="adm-card setup-body">${body}</section>
    <footer class="setup-actions">${actions}</footer>
  </div>`;
}

export function appView() {
  switch (state.phase) {
    case 'loading':
      return html`<div class="adm-message">${spinner()}<p>${t()('loading')}</p></div>`;
    case 'failed':
      return message(t()('failed'), undefined, button({ label: t()('retry'), kind: 'primary' }, () => location.reload()));
    case 'outdated':
      return message(t()('outdated'));
    case 'previewFrame':
      return message(t()('previewFrame'));
    case 'membersOnly':
      return message(t()('membersOnly'));
    case 'notReady':
      return message(
        state.deniedGuest ? t()('membersOnly') : t()('notReady'),
        state.deniedGuest ? undefined : t()('notReadyText'),
        state.deniedGuest ? button({ label: t()('logIn'), kind: 'primary' }, () => void window.potok.openLogin()) : undefined,
      );
    case 'ready':
      break;
  }

  const screen = (() => {
    switch (state.view) {
      case 'setup':
        return setupView();
      case 'dashboard':
        return dashboardView();
      case 'editor':
        return editorView();
      case 'customize':
        return customizeView();
      case 'site':
        return state.config ? siteView() : nothing;
    }
  })();

  return html`<div class="sajt" data-view=${state.view} data-mode=${state.mode}>${adminBar()}${screen}${toastView()}</div>`;
}
