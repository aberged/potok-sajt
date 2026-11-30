import { html, nothing, type TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { unsafeHTML } from 'lit-html/directives/unsafe-html.js';
import type { HomeBlock, ListStyle, MenuItem, SiteConfig, Target, Widget } from '../model/config';
import { articleSections, sectionRef } from '../model/config';
import { themeStyle } from '../model/themes';
import type { PotokSubgroup } from '../potok';
import { isDraft } from '../store/admin';
import { go, hrefOf, loadLatest, loadSection, pickAndReact, react, routeOf, routeOfHref, search, shownTarget } from '../store/site';
import { shownConfig, state, update, type ListPage, type Route } from '../store/state';
import { formatDate, spinner, ui } from './common';
import { icon } from './icons';

// The site as a visitor sees it, drawn from the config (the customizer's
// draft while it is open) and the groups Potok lets the visitor see. The
// theme is CSS variables and data attributes on `.site`; style.css does the
// rest. Links have Potok's real addresses, so a new tab opens the same page,
// and a click inside the site moves to it as a page of its own.

const t = () => ui.t;

// ---------- links ----------

function routeAttr(route: Route | null): string | typeof nothing {
  if (!route) return nothing;
  if (route.kind === 'home') return 'home';
  if (route.kind === 'section' || route.kind === 'item') return `${route.kind}:${route.id}`;
  return nothing;
}

function parseRoute(value: string): Route | null {
  if (value === 'home') return { kind: 'home' };
  const [kind, raw] = value.split(':');
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return kind === 'section' ? { kind: 'section', id } : kind === 'item' ? { kind: 'item', id } : null;
}

function targetLink(target: Target, content: unknown, className = ''): TemplateResult {
  const outside = target.type === 'url' || target.type === 'group';
  return html`<a
    class=${className}
    href=${hrefOf(target)}
    data-route=${routeAttr(routeOf(target))}
    data-group=${target.type === 'group' ? target.id : nothing}
    rel=${outside ? 'noopener' : nothing}
    >${content}</a
  >`;
}

function groupLink(group: PotokSubgroup, content: unknown, className = ''): TemplateResult {
  return targetLink({ type: 'item', id: group.id }, content, className);
}

/** Clicks inside the site: its own pages move as pages, Potok's groups open in Potok. */
function onSiteClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = (event.target as Element | null)?.closest?.('a');
  if (!anchor) return;

  const routeValue = anchor.getAttribute('data-route');
  const route = routeValue ? parseRoute(routeValue) : routeOfHref(anchor.getAttribute('href') ?? '');
  if (route) {
    event.preventDefault();
    void go(route);
    return;
  }

  const groupId = Number(anchor.getAttribute('data-group'));
  if (Number.isSafeInteger(groupId) && groupId > 0) {
    event.preventDefault();
    void window.potok.openGroup(groupId, { tab: 'description' }).then((reply) => {
      // Potok opens only groups near the app; any other opens as a link.
      if (!reply.ok) window.open(anchor.href, '_blank', 'noopener');
    });
  }
}

// ---------- layout ----------

function menuItems(items: MenuItem[], depth = 0): TemplateResult[] {
  return items
    .filter((item) => shownTarget(item.target))
    .map((item) => {
      const children = depth === 0 ? item.children.filter((child) => shownTarget(child.target)) : [];
      const label = item.label || labelOf(item.target);
      if (children.length === 0) return html`<li>${targetLink(item.target, label, 'site-menu-link')}</li>`;
      return html`<li class="site-menu-parent">
        ${targetLink(item.target, html`${label}${icon('down', 'size-4')}`, 'site-menu-link')}
        <ul class="site-submenu">${menuItems(children, 1)}</ul>
      </li>`;
    });
}

function labelOf(target: Target): string {
  if (target.type === 'home') return t()('home');
  if (target.type === 'section') return state.sectionNames[target.id] ?? t()('untitled');
  if (target.type === 'item') return state.itemNames[target.id] ?? t()('untitled');
  if (target.type === 'url') return target.url.replace(/^https?:\/\//, '');
  return t()('openInPotok');
}

const focused = new WeakSet<HTMLInputElement>();

function searchForm(id: string, autofocus = false) {
  return html`<form
    class="site-search"
    role="search"
    @submit=${(event: Event) => {
      event.preventDefault();
      const input = (event.currentTarget as HTMLFormElement).querySelector('input')!;
      void search(input.value);
    }}
  >
    <input
      id=${id}
      type="search"
      .value=${state.route.kind === 'search' ? state.route.q : ''}
      placeholder=${t()('searchPlaceholder')}
      aria-label=${t()('search')}
      ${ref((el) => {
        // A frame of another origin may not autofocus: the bar takes the focus once, as it opens.
        if (autofocus && el instanceof HTMLInputElement && !focused.has(el)) {
          focused.add(el);
          queueMicrotask(() => el.focus());
        }
      })}
    />
    <button type="submit" aria-label=${t()('search')}>${icon('search', 'size-5')}</button>
  </form>`;
}

function header(config: SiteConfig) {
  const brand = html`<a class="site-brand" href=${hrefOf({ type: 'home' })} data-route="home">
    ${config.site.logo ? html`<img class="site-logo" src=${config.site.logo} alt="" />` : nothing}
    <span class="site-brand-text">
      <span class="site-title">${config.site.title}</span>
      ${config.site.tagline ? html`<span class="site-tagline">${config.site.tagline}</span>` : nothing}
    </span>
  </a>`;

  return html`<header class="site-header">
    <div class="site-header-inner">
      ${brand}
      <nav class="site-nav" aria-label=${t()('menu')}><ul class="site-menu">${menuItems(config.menus.main)}</ul></nav>
      <div class="site-header-tools">
        <button type="button" class="site-icon-button" id="site-search-toggle" aria-label=${t()('search')} @click=${() => update((s) => (s.searchOpen = !s.searchOpen))}>
          ${icon('search', 'size-5')}
        </button>
        <button type="button" class="site-icon-button site-menu-toggle" id="site-menu-toggle" aria-label=${t()('menu')} aria-expanded=${state.menuOpen} @click=${() => update((s) => (s.menuOpen = !s.menuOpen))}>
          ${icon(state.menuOpen ? 'close' : 'menu', 'size-6')}
        </button>
      </div>
    </div>
    ${state.searchOpen ? html`<div class="site-search-bar">${searchForm('site-search-input', true)}</div>` : nothing}
    ${state.menuOpen
      ? html`<nav class="site-drawer" id="site-drawer" aria-label=${t()('menu')}><ul class="site-drawer-menu">${menuItems(config.menus.main)}</ul></nav>`
      : nothing}
  </header>`;
}

function footer(config: SiteConfig) {
  const links = config.menus.footer.filter((item) => shownTarget(item.target));
  return html`<footer class="site-footer">
    <div class="site-footer-inner" data-columns=${config.theme.footerColumns}>
      ${config.footer.map((widget) => html`<div class="site-footer-widget">${widgetView(widget)}</div>`)}
    </div>
    ${links.length || config.site.footerText
      ? html`<div class="site-footer-bottom">
          ${links.length
            ? html`<ul class="site-footer-menu">${links.map((item) => html`<li>${targetLink(item.target, item.label || labelOf(item.target))}</li>`)}</ul>`
            : nothing}
          ${config.site.footerText ? html`<p class="site-footer-text">${config.site.footerText}</p>` : nothing}
        </div>`
      : nothing}
  </footer>`;
}

export function siteView(): TemplateResult {
  const config = shownConfig()!;
  const theme = config.theme;
  const withSidebar = theme.sidebar !== 'none' && config.sidebar.length > 0 && state.route.kind !== 'home';

  return html`<div
    class="site"
    id="site"
    data-site-theme=${theme.id}
    data-width=${theme.width}
    data-header=${theme.headerLayout}
    data-menu=${theme.menuPlace}
    data-sticky=${theme.sticky ? 'yes' : 'no'}
    data-sidebar=${withSidebar ? theme.sidebar : 'none'}
    data-route=${state.route.kind}
    style=${themeStyle(theme, state.mode)}
    @click=${onSiteClick}
  >
    <a class="site-skip" href="#site-main">${t()('skipToContent')}</a>
    ${header(config)}
    <div class="site-body">
      <main id="site-main" class="site-main" tabindex="-1">${mainView(config)}</main>
      ${withSidebar ? html`<aside class="site-sidebar">${config.sidebar.map((widget) => html`<section class="site-widget">${widgetView(widget)}</section>`)}</aside>` : nothing}
    </div>
    ${footer(config)}
  </div>`;
}

function mainView(config: SiteConfig) {
  const route = state.route;
  switch (route.kind) {
    case 'home':
      return homeView(config);
    case 'section':
      return sectionView(config, route.id);
    case 'item':
      return itemView(config);
    case 'search':
      return searchView(route.q);
    case 'missing':
      return missingView();
  }
}

// ---------- lists ----------

function badges(group: PotokSubgroup) {
  if (!state.manage) return nothing;
  const child = group as PotokSubgroup & { inherit_role_keys?: string[]; publish_at?: string | null };
  if (isDraft(child)) return html`<span class="site-badge">${child.publish_at ? t()('scheduledBadge') : t()('draftBadge')}</span>`;
  if (!group.is_public) return html`<span class="site-badge">${t()('membersBadge')}</span>`;
  return nothing;
}

function card(group: PotokSubgroup, style: ListStyle) {
  const date = formatDate(group.published_at ?? group.inserted_at);
  const picture = group.has_picture && style !== 'list' ? html`<div class="site-card-picture"><img src=${group.picture_url} alt="" loading="lazy" /></div>` : nothing;
  return html`<article class="site-card">
    ${groupLink(group, picture, 'site-card-picture-link')}
    <div class="site-card-body">
      <h3 class="site-card-title">${groupLink(group, group.name)} ${badges(group)}</h3>
      <p class="site-card-meta">${date}${group.comment_count > 0 ? html` · ${t().plural('comments', group.comment_count)}` : nothing}</p>
      ${group.summary ? html`<p class="site-card-summary">${group.summary}</p>` : nothing}
    </div>
  </article>`;
}

function listView(page: ListPage | undefined, style: ListStyle, emptyText: string, more?: () => void) {
  if (!page || (page.loading && page.groups.length === 0)) return html`<div class="site-loading">${spinner()}</div>`;
  if (page.groups.length === 0) return html`<p class="site-empty">${page.failed ? t()('failed') : emptyText}</p>`;
  return html`<div class="site-list" data-style=${style}>${page.groups.map((group) => card(group, style))}</div>
    ${page.hasMore && more
      ? html`<div class="site-more"><button type="button" class="site-button site-button-soft" id="site-older" ?disabled=${page.loading} @click=${more}>${t()('older')}</button></div>`
      : nothing}`;
}

/** A list of the newest, loaded the first time it is drawn. */
function latest(section: number | 'all', count: number): ListPage | undefined {
  const page = state.lists[`latest:${section}:${count}`];
  if (!page) queueMicrotask(() => void loadLatest(section, count));
  return page;
}

// ---------- home ----------

function homeView(config: SiteConfig) {
  if (config.home.length === 0) return html`<p class="site-empty">${t()('empty')}</p>`;
  return html`<div class="site-home">${config.home.map((block) => homeBlock(config, block))}</div>`;
}

function homeBlock(config: SiteConfig, block: HomeBlock) {
  switch (block.type) {
    case 'hero':
      return html`<section class="site-hero ${block.image ? 'has-image' : ''}" style=${block.image ? `--hero-image:url("${block.image.replace(/"/g, '%22')}")` : nothing}>
        <div class="site-hero-inner">
          ${block.title ? html`<h1>${block.title}</h1>` : nothing}
          ${block.text ? html`<p>${block.text}</p>` : nothing}
          ${block.buttons.length
            ? html`<div class="site-hero-buttons">
                ${block.buttons.filter((button) => shownTarget(button.target)).map((button, index) => targetLink(button.target, button.label || labelOf(button.target), `site-button ${index === 0 ? 'site-button-primary' : 'site-button-soft'}`))}
              </div>`
            : nothing}
        </div>
      </section>`;
    case 'latest': {
      // A section gone from the site, or from Potok, shows the newest of all.
      const section =
        block.section !== 'all' && sectionRef(config, block.section) && shownTarget({ type: 'section', id: block.section }) ? block.section : 'all';
      return html`<section class="site-block">
        ${block.title ? html`<h2 class="site-block-title">${block.title}</h2>` : nothing}
        ${listView(latest(section, block.count), block.style, t()('emptySection'))}
        ${section !== 'all' ? html`<p class="site-block-more">${targetLink({ type: 'section', id: section }, html`${t()('readMore')} ${icon('right', 'size-4')}`)}</p>` : nothing}
      </section>`;
    }
    case 'page':
      return block.item ? embeddedPage(block.item) : nothing;
    case 'text':
      return html`<section class="site-block site-text-block">
        ${block.title ? html`<h2 class="site-block-title">${block.title}</h2>` : nothing}
        ${block.text.split(/\n\s*\n/).filter(Boolean).map((paragraph) => html`<p>${paragraph}</p>`)}
      </section>`;
    case 'gallery':
      return block.images.length
        ? html`<section class="site-block">
            ${block.title ? html`<h2 class="site-block-title">${block.title}</h2>` : nothing}
            <div class="rich-content"><div data-potok-gallery="cards"><div data-gallery-strip>
              ${block.images.map((image) => html`<figure><img src=${image.src} alt="" loading="lazy" />${image.caption ? html`<figcaption>${image.caption}</figcaption>` : nothing}</figure>`)}
            </div></div></div>
          </section>`
        : nothing;
    case 'tiles':
      return html`<section class="site-block">
        ${block.title ? html`<h2 class="site-block-title">${block.title}</h2>` : nothing}
        <div class="site-tiles">
          ${block.items.filter((item) => shownTarget(item.target)).map((item) =>
            targetLink(item.target, html`<span class="site-tile-label">${item.label || labelOf(item.target)}</span>${item.text ? html`<span class="site-tile-text">${item.text}</span>` : nothing}`, 'site-tile'),
          )}
        </div>
      </section>`;
    case 'cta':
      return html`<section class="site-cta">
        ${block.title ? html`<h2>${block.title}</h2>` : nothing}
        ${block.text ? html`<p>${block.text}</p>` : nothing}
        ${shownTarget(block.button.target) ? targetLink(block.button.target, block.button.label || labelOf(block.button.target), 'site-button site-button-primary') : nothing}
      </section>`;
  }
}

const embedded: Record<number, { html: string | null; name: string } | 'loading' | 'missing'> = {};

function embeddedPage(id: number) {
  const known = embedded[id];
  if (!known) {
    embedded[id] = 'loading';
    void window.potok.getSubgroup(id).then((reply) => update(() => (embedded[id] = reply.ok ? { html: reply.group.description_html, name: reply.group.name } : 'missing')));
  }
  if (!known || known === 'loading') return html`<div class="site-loading">${spinner()}</div>`;
  if (known === 'missing') return nothing;
  return html`<section class="site-block"><div class="site-prose rich-content">${unsafeHTML(known.html ?? '')}</div></section>`;
}

export function forgetEmbedded() {
  for (const key of Object.keys(embedded)) delete embedded[Number(key)];
}

// ---------- a section ----------

function sectionView(config: SiteConfig, id: number) {
  const ref = sectionRef(config, id);
  if (!ref) return missingView();
  const page = state.lists[`section:${id}`];
  return html`<div class="site-section">
    <h1 class="site-page-title">${state.sectionNames[id] ?? ''}</h1>
    ${listView(page, ref.style, t()('emptySection'), () => void loadSection(id, true))}
  </div>`;
}

// ---------- an article or a page ----------

function reactions(group: PotokSubgroup) {
  return html`<div class="site-reactions">
    ${group.reactions.map(
      (reaction) => html`<button
        type="button"
        class="site-reaction ${reaction.mine ? 'is-mine' : ''}"
        ?disabled=${!group.can_react}
        aria-pressed=${reaction.mine}
        @click=${() => void react(group, reaction.emoji)}
      >
        <span>${reaction.emoji}</span><span>${reaction.count}</span>
      </button>`,
    )}
    ${group.can_react
      ? html`<button type="button" class="site-reaction site-reaction-add" id="site-react" aria-label=${t()('react')} @click=${() => void pickAndReact(group)}>${icon('smile', 'size-5')}</button>`
      : nothing}
  </div>`;
}

function itemView(config: SiteConfig) {
  const item = state.item;
  if (state.itemLoading || !item) return html`<div class="site-loading">${spinner()}</div>`;

  const ref = sectionRef(config, item.parent_id);
  const article = ref?.kind === 'articles';
  const commentsShown = !config.hiddenComments.includes(item.id) && (article || config.commentsOnPages);
  const { previous, next } = state.neighbours;

  return html`<article class="site-article" id="site-article" data-kind=${article ? 'article' : 'page'}>
    <header class="site-article-head">
      ${article && ref ? html`<p class="site-kicker">${targetLink({ type: 'section', id: ref.id }, state.sectionNames[ref.id] ?? '')}</p>` : nothing}
      <h1 class="site-page-title">${item.name} ${badges(item)}</h1>
      ${article ? html`<p class="site-article-meta">${formatDate(item.published_at ?? item.inserted_at)}</p>` : nothing}
    </header>
    ${item.has_picture && article ? html`<figure class="site-article-cover"><img src=${item.picture_url} alt="" /></figure>` : nothing}
    <div class="site-prose rich-content">${unsafeHTML(item.description_html ?? '')}</div>
    ${item.description_html === null && !state.profile
      ? html`<p class="site-note">${t()('missingGuest')} <button type="button" class="site-button site-button-soft" @click=${() => void window.potok.openLogin()}>${t()('logIn')}</button></p>`
      : nothing}
    <footer class="site-article-foot">
      ${reactions(item)}
      <div class="site-article-actions">
        <button type="button" class="site-button site-button-soft" id="site-share" @click=${() => void window.potok.shareGroup(item.id, { inApp: true })}>
          ${icon('share', 'size-5')}<span>${t()('share')}</span>
        </button>
        ${commentsShown
          ? html`<button type="button" class="site-button site-button-soft" id="site-comments" @click=${() => void (state.profile ? window.potok.openGroup(item.id) : window.potok.openLogin())}>
              ${icon('comment', 'size-5')}<span>${item.comment_count > 0 ? t().plural('comments', item.comment_count) : t()('writeComment')}</span>
            </button>`
          : nothing}
      </div>
    </footer>
    ${article && (previous || next)
      ? html`<nav class="site-neighbours" aria-label=${t()('following')}>
          ${previous ? groupLink(previous, html`<span class="site-neighbour-label">${icon('left', 'size-4')}${t()('newer')}</span><span>${previous.name}</span>`, 'site-neighbour') : html`<span></span>`}
          ${next ? groupLink(next, html`<span class="site-neighbour-label">${t()('older')}${icon('right', 'size-4')}</span><span>${next.name}</span>`, 'site-neighbour site-neighbour-next') : nothing}
        </nav>`
      : nothing}
  </article>`;
}

// ---------- search, missing ----------

function searchView(q: string) {
  const page = state.lists.search;
  return html`<div class="site-search-page">
    <h1 class="site-page-title">${q ? t()('searchTitle', { name: q }) : t()('search')}</h1>
    ${searchForm('site-search-page-input')}
    ${q.length < 2 ? html`<p class="site-empty">${t()('searchShort')}</p>` : listView(page, 'list', t()('searchNone'))}
  </div>`;
}

function missingView() {
  return html`<div class="site-missing">
    <h1 class="site-page-title">${t()('missing')}</h1>
    ${!state.profile ? html`<p>${t()('missingGuest')}</p><p><button type="button" class="site-button site-button-soft" @click=${() => void window.potok.openLogin()}>${t()('logIn')}</button></p>` : nothing}
    <p>${targetLink({ type: 'home' }, t()('toHome'), 'site-button site-button-primary')}</p>
  </div>`;
}

// ---------- widgets ----------

function widgetView(widget: Widget) {
  const title = widget.title ? html`<h2 class="site-widget-title">${widget.title}</h2>` : nothing;
  switch (widget.type) {
    case 'about':
      return html`${title}${widget.text.split(/\n\s*\n/).filter(Boolean).map((paragraph) => html`<p>${paragraph}</p>`)}`;
    case 'search':
      return html`${title}${searchForm(`site-widget-search-${widget.id}`)}`;
    case 'sections': {
      const config = shownConfig()!;
      return html`${title}<ul class="site-widget-list">
        ${articleSections(config)
          .filter((ref) => ref.id in state.sectionNames)
          .map((ref) => html`<li>${targetLink({ type: 'section', id: ref.id }, state.sectionNames[ref.id])}</li>`)}
      </ul>`;
    }
    case 'latest': {
      const page = latest(widget.section, widget.count);
      return html`${title}${page && !page.loading
        ? html`<ul class="site-widget-list">${page.groups.map((group) => html`<li>${groupLink(group, group.name)}<span class="site-widget-date">${formatDate(group.published_at ?? group.inserted_at)}</span></li>`)}</ul>`
        : spinner()}`;
    }
    case 'links':
      return html`${title}<ul class="site-widget-list">
        ${widget.items.filter((item) => shownTarget(item.target)).map((item) => html`<li>${targetLink(item.target, item.label || labelOf(item.target))}</li>`)}
      </ul>`;
  }
}
