import { html, nothing, type TemplateResult } from 'lit-html';
import { newId } from '../model/blocks';
import {
  THEME_DEFAULTS,
  THEME_IDS,
  type HomeBlock,
  type HomeBlockType,
  type ListStyle,
  type MenuItem,
  type SiteConfig,
  type Target,
  type ThemeId,
  type Widget,
  type WidgetType,
} from '../model/config';
import { FONTS, fontOf } from '../model/fonts';
import { contrastWarnings, type Mode } from '../model/themes';
import type { Key } from '../i18n';
import { closeCustomize, customizeChanged, loadChildren, publishLook, reloadLook, uploadPicture } from '../store/admin';
import { state, update, type CustomizeTab } from '../store/state';
import { button, field, segmented, select, textArea, textInput, toggle, ui } from './common';
import { icon, type IconName } from './icons';
import { siteView } from './site';

// The site's look, like a theme customizer: panels on one side, the site
// itself on the other, drawn from the draft as it changes. Nothing reaches
// visitors before "Publish changes"; the draft waits on this device.

const t = () => ui.t;
const draft = () => state.customize!.draft;
const changed = (apply: () => void) => {
  apply();
  customizeChanged();
};

const TABS: { value: CustomizeTab; label: Key; icon: IconName }[] = [
  { value: 'theme', label: 'tabTheme', icon: 'palette' },
  { value: 'identity', label: 'tabIdentity', icon: 'globe' },
  { value: 'colors', label: 'tabColors', icon: 'sparkles' },
  { value: 'type', label: 'tabType', icon: 'text' },
  { value: 'layout', label: 'tabLayout', icon: 'layout' },
  { value: 'menus', label: 'tabMenus', icon: 'menuList' },
  { value: 'home', label: 'tabHome', icon: 'home' },
  { value: 'sidebar', label: 'tabSidebar', icon: 'columns' },
  { value: 'footer', label: 'tabFooter', icon: 'widgets' },
  { value: 'advanced', label: 'tabAdvanced', icon: 'settings' },
];

// ---------- small parts ----------

function moveIn<T>(list: T[], index: number, delta: number) {
  const to = index + delta;
  if (to < 0 || to >= list.length) return;
  const [item] = list.splice(index, 1);
  list.splice(to, 0, item);
}

function rowTools<T>(list: T[], index: number) {
  return html`<span class="cz-row-tools">
    ${button({ icon: 'arrowUp', title: t()('moveUp'), kind: 'ghost', small: true, disabled: index === 0 }, () => changed(() => moveIn(list, index, -1)))}
    ${button({ icon: 'arrowDown', title: t()('moveDown'), kind: 'ghost', small: true, disabled: index === list.length - 1 }, () => changed(() => moveIn(list, index, 1)))}
    ${button({ icon: 'trash', title: t()('remove'), kind: 'ghost', small: true }, () => changed(() => list.splice(index, 1)))}
  </span>`;
}

function colorField(label: string, value: string, onChange: (value: string) => void, id?: string) {
  return html`<label class="cz-color">
    <input type="color" id=${id ?? nothing} .value=${value} @input=${(event: Event) => onChange((event.target as HTMLInputElement).value)} />
    <span>${label}</span><code>${value}</code>
  </label>`;
}

/** The pages and articles an editor may point at, from the dashboard's lists. */
function knownItems(): { value: number; label: string }[] {
  return Object.values(state.children)
    .flatMap((list) => list.groups)
    .map((group) => ({ value: group.id, label: group.name }));
}

function targetPicker(target: Target, onChange: (target: Target) => void): TemplateResult {
  const config = draft();
  const sections = config.sections.map((section) => ({ value: section.id, label: state.sectionNames[section.id] ?? String(section.id) }));
  const items = knownItems();
  const kind = target.type;

  const control = (() => {
    switch (target.type) {
      case 'section':
        return select(target.id, sections, (id) => onChange({ type: 'section', id }));
      case 'item':
        return select(target.id, items.some((item) => item.value === target.id) ? items : [{ value: target.id, label: state.itemNames[target.id] ?? `#${target.id}` }, ...items], (id) =>
          onChange({ type: 'item', id }),
        );
      case 'group':
        return html`<input class="adm-input" type="number" min="1" .value=${String(target.id)} placeholder=${t()('groupId')} @change=${(event: Event) => {
          const id = Number((event.target as HTMLInputElement).value);
          if (Number.isSafeInteger(id) && id > 0) onChange({ type: 'group', id });
        }} />`;
      case 'url':
        return textInput(target.url, (url) => onChange({ type: 'url', url }), { placeholder: 'https://' });
      default:
        return nothing;
    }
  })();

  return html`<div class="cz-target">
    ${select(kind, [
      { value: 'home', label: t()('targetHome') },
      { value: 'section', label: t()('targetSection') },
      { value: 'item', label: t()('targetItem') },
      { value: 'group', label: t()('targetGroup') },
      { value: 'url', label: t()('targetUrl') },
    ] as { value: Target['type']; label: string }[], (type) => {
      if (type === 'home') onChange({ type: 'home' });
      else if (type === 'section') onChange({ type: 'section', id: sections[0]?.value ?? 0 });
      else if (type === 'item') onChange({ type: 'item', id: items[0]?.value ?? 0 });
      else if (type === 'group') onChange({ type: 'group', id: state.group?.id ?? 1 });
      else onChange({ type: 'url', url: 'https://' });
    })}
    ${control}
  </div>`;
}

function sectionChoice(value: number | 'all', onChange: (value: number | 'all') => void) {
  const config = draft();
  return select<number | 'all'>(value, [
    { value: 'all', label: t()('allSections') },
    ...config.sections.filter((section) => section.kind === 'articles').map((section) => ({ value: section.id, label: state.sectionNames[section.id] ?? String(section.id) })),
  ], onChange);
}

function styleChoice(value: ListStyle, onChange: (value: ListStyle) => void) {
  return segmented(value, [
    { value: 'list' as const, label: t()('styleList') },
    { value: 'grid' as const, label: t()('styleGrid') },
    { value: 'cards' as const, label: t()('styleCards') },
  ], onChange);
}

// ---------- panels ----------

function identityPanel() {
  const site = draft().site;
  return html`${field(t()('siteTitle'), textInput(site.title, (title) => changed(() => (site.title = title)), { id: 'cz-title' }))}
    ${field(t()('tagline'), textInput(site.tagline, (tagline) => changed(() => (site.tagline = tagline)), { id: 'cz-tagline' }))}
    ${field(
      t()('logo'),
      html`<div class="adm-row">
        ${site.logo ? html`<img class="cz-logo" src=${site.logo} alt="" />` : nothing}
        <label class="adm-button adm-button-soft adm-button-small">
          ${icon('upload', 'size-4')}<span>${t()('upload')}</span>
          <input type="file" accept="image/*" hidden @change=${async (event: Event) => {
            const input = event.target as HTMLInputElement;
            const file = input.files?.[0];
            input.value = '';
            if (!file) return;
            const url = await uploadPicture(file, 'logo');
            if (url) changed(() => (site.logo = url));
          }} />
        </label>
        ${site.logo ? button({ icon: 'trash', title: t()('remove'), kind: 'ghost', small: true }, () => changed(() => (site.logo = ''))) : nothing}
      </div>`,
      t()('logoHint'),
    )}
    ${field(t()('footerText'), textArea(site.footerText, (text) => changed(() => (site.footerText = text)), { rows: 2 }))}`;
}

function themePanel() {
  const theme = draft().theme;
  const names: Record<ThemeId, [Key, Key]> = {
    novine: ['themeNovine', 'themeNovineHint'],
    blog: ['themeBlog', 'themeBlogHint'],
    portal: ['themePortal', 'themePortalHint'],
    vizitkarta: ['themeVizitkarta', 'themeVizitkartaHint'],
  };
  return html`<div class="cz-themes">
      ${THEME_IDS.map((id) => {
        const defaults = THEME_DEFAULTS[id];
        return html`<button
          type="button"
          class="cz-theme ${theme.id === id ? 'is-on' : ''}"
          id="cz-theme-${id}"
          aria-pressed=${theme.id === id}
          @click=${() =>
            changed(() => {
              const { accent: _accent, ...layout } = defaults;
              Object.assign(theme, layout, { id });
            })}
        >
          <span class="cz-theme-sample" data-theme-sample=${id} style="--sample-accent:${defaults.accent};font-family:${fontOf(defaults.headingFont).stack}">
            <span class="cz-theme-bar"></span><span class="cz-theme-lines"></span>
          </span>
          <strong>${t()(names[id][0])}</strong>
          <small>${t()(names[id][1])}</small>
        </button>`;
      })}
    </div>
    <p class="adm-hint">${t()('themeKeepsSettings')}</p>`;
}

function warnings(mode: Mode) {
  const words: Record<string, Key> = { text: 'warnText', links: 'warnLinks', buttons: 'warnButtons' };
  const found = contrastWarnings(draft().theme, mode);
  return found.length ? html`<ul class="cz-warnings">${found.map((warning) => html`<li>${icon('warning', 'size-4')}${t()(words[warning])}</li>`)}</ul>` : nothing;
}

function colorsPanel() {
  const theme = draft().theme;
  const optional = (label: string, value: string | null, fallback: string, onChange: (value: string | null) => void) => html`<div class="cz-optional">
    ${toggle(`${label}: ${value ? '' : t()('themeDefault')}`, value !== null, (on) => onChange(on ? fallback : null))}
    ${value !== null ? colorField(label, value, onChange) : nothing}
  </div>`;

  return html`<h4>${t()('lightMode')}</h4>
    ${colorField(t()('accent'), theme.accent, (accent) => changed(() => (theme.accent = accent)), 'cz-accent')}
    ${optional(t()('background'), theme.background, '#ffffff', (value) => changed(() => (theme.background = value)))}
    ${optional(t()('textColor'), theme.text, '#1a1a1a', (value) => changed(() => (theme.text = value)))}
    ${warnings('light')}
    <h4>${t()('darkMode')}</h4>
    <div class="cz-optional">
      ${toggle(t()('sameAsLight'), theme.accentDark === null, (same) => changed(() => (theme.accentDark = same ? null : theme.accent)))}
      ${theme.accentDark !== null ? colorField(t()('accentDark'), theme.accentDark, (value) => changed(() => (theme.accentDark = value))) : nothing}
    </div>
    ${optional(t()('background'), theme.backgroundDark, '#141414', (value) => changed(() => (theme.backgroundDark = value)))}
    ${optional(t()('textColor'), theme.textDark, '#eeeeee', (value) => changed(() => (theme.textDark = value)))}
    ${warnings('dark')}`;
}

function typePanel() {
  const theme = draft().theme;
  const fontSelect = (value: string, onChange: (value: string) => void, id: string) => html`<div class="cz-fonts" id=${id}>
    ${FONTS.map(
      (font) => html`<button type="button" class="cz-font ${value === font.id ? 'is-on' : ''}" style="font-family:${font.stack}" aria-pressed=${value === font.id} @click=${() => onChange(font.id)}>
        <span class="cz-font-sample">Aa Šđ Жђ</span><span>${font.name}</span>
      </button>`,
    )}
  </div>`;

  return html`${field(t()('headingFont'), fontSelect(theme.headingFont, (font) => changed(() => (theme.headingFont = font)), 'cz-heading-font'))}
    ${field(t()('bodyFont'), fontSelect(theme.bodyFont, (font) => changed(() => (theme.bodyFont = font)), 'cz-body-font'))}
    ${field(t()('baseSize'), segmented(theme.baseSize, ([15, 16, 17, 18] as const).map((size) => ({ value: size, label: `${size}` })), (size) => changed(() => (theme.baseSize = size))))}`;
}

function layoutPanel() {
  const theme = draft().theme;
  return html`${field(t()('width'), segmented(theme.width, [
      { value: 'narrow' as const, label: t()('widthNarrow') },
      { value: 'normal' as const, label: t()('widthNormal') },
      { value: 'wide' as const, label: t()('widthWide') },
    ], (width) => changed(() => (theme.width = width))))}
    ${field(t()('radius'), segmented(theme.radius, [
      { value: 'none' as const, label: t()('radiusNone') },
      { value: 'small' as const, label: t()('radiusSmall') },
      { value: 'large' as const, label: t()('radiusLarge') },
    ], (radius) => changed(() => (theme.radius = radius))))}
    ${field(t()('headerLayout'), segmented(theme.headerLayout, [
      { value: 'left' as const, label: t()('headerLeft') },
      { value: 'center' as const, label: t()('headerCenter') },
    ], (layout) => changed(() => (theme.headerLayout = layout))))}
    ${field(t()('menuPlace'), segmented(theme.menuPlace, [
      { value: 'inline' as const, label: t()('menuInline') },
      { value: 'below' as const, label: t()('menuBelow') },
    ], (place) => changed(() => (theme.menuPlace = place))))}
    ${toggle(t()('sticky'), theme.sticky, (sticky) => changed(() => (theme.sticky = sticky)))}
    ${field(t()('sidebar'), segmented(theme.sidebar, [
      { value: 'left' as const, label: t()('sidebarLeft') },
      { value: 'right' as const, label: t()('sidebarRight') },
      { value: 'none' as const, label: t()('sidebarNone') },
    ], (side) => changed(() => (theme.sidebar = side))))}
    ${field(t()('footerColumns'), segmented(theme.footerColumns, ([1, 2, 3] as const).map((n) => ({ value: n, label: String(n) })), (n) => changed(() => (theme.footerColumns = n))))}`;
}

function menuEditor(items: MenuItem[], title: string, id: string) {
  const rows = (list: MenuItem[], depth: number, parent: MenuItem | null): TemplateResult[] =>
    list.flatMap((item, index) => [
      html`<li class="cz-menu-item" data-depth=${depth}>
        <div class="cz-menu-head">
          ${textInput(item.label, (label) => changed(() => (item.label = label)), { placeholder: t()('label') })}
          ${rowTools(list, index)}
          ${depth === 0 && index > 0
            ? button({ icon: 'indent', title: t()('indent'), kind: 'ghost', small: true }, () =>
                changed(() => {
                  const [moved] = list.splice(index, 1);
                  list[index - 1].children.push(moved, ...moved.children);
                  moved.children = [];
                }),
              )
            : nothing}
          ${depth === 1 && parent
            ? button({ icon: 'outdent', title: t()('outdent'), kind: 'ghost', small: true }, () =>
                changed(() => {
                  const [moved] = list.splice(index, 1);
                  items.splice(items.indexOf(parent) + 1, 0, moved);
                }),
              )
            : nothing}
        </div>
        ${field(t()('target'), targetPicker(item.target, (target) => changed(() => (item.target = target))))}
      </li>`,
      ...rows(item.children, depth + 1, item),
    ]);

  return html`<section class="cz-group" id=${id}>
    <h4>${title}</h4>
    ${items.length ? html`<ul class="cz-menu">${rows(items, 0, null)}</ul>` : html`<p class="adm-empty">${t()('noMenuItems')}</p>`}
    ${button({ icon: 'plus', label: t()('addMenuItem'), kind: 'soft', small: true }, () =>
      changed(() => items.push({ id: newId(), label: '', target: { type: 'home' }, children: [] })),
    )}
  </section>`;
}

function menusPanel() {
  return html`${menuEditor(draft().menus.main, t()('mainMenu'), 'cz-main-menu')}${menuEditor(draft().menus.footer, t()('footerMenu'), 'cz-footer-menu')}`;
}

const HOME_TYPES: { type: HomeBlockType; label: Key }[] = [
  { type: 'hero', label: 'homeHero' },
  { type: 'latest', label: 'homeLatest' },
  { type: 'page', label: 'homePage' },
  { type: 'text', label: 'homeText' },
  { type: 'gallery', label: 'homeGallery' },
  { type: 'tiles', label: 'homeTiles' },
  { type: 'cta', label: 'homeCta' },
];

function newHomeBlock(type: HomeBlockType): HomeBlock {
  const id = newId();
  switch (type) {
    case 'hero':
      return { id, type, title: draft().site.title, text: '', image: '', buttons: [] };
    case 'latest':
      return { id, type, title: t()('setupLatest'), section: 'all', count: 6, style: 'cards' };
    case 'page':
      return { id, type, item: null };
    case 'text':
      return { id, type, title: '', text: '' };
    case 'gallery':
      return { id, type, title: '', images: [] };
    case 'tiles':
      return { id, type, title: '', items: [] };
    case 'cta':
      return { id, type, title: '', text: '', button: { label: '', target: { type: 'home' } } };
  }
}

function homeBlockForm(block: HomeBlock) {
  switch (block.type) {
    case 'hero':
      return html`${textInput(block.title, (title) => changed(() => (block.title = title)), { placeholder: t()('title') })}
        ${textArea(block.text, (text) => changed(() => (block.text = text)), { placeholder: t()('text'), rows: 2 })}
        ${imageField(block.image, (image) => changed(() => (block.image = image)), `hero-${block.id}`)}
        ${block.buttons.map((entry, index) => html`<div class="cz-subrow">
          ${textInput(entry.label, (label) => changed(() => (entry.label = label)), { placeholder: t()('buttonLabel') })}
          ${targetPicker(entry.target, (target) => changed(() => (entry.target = target)))}
          ${button({ icon: 'trash', title: t()('remove'), kind: 'ghost', small: true }, () => changed(() => block.buttons.splice(index, 1)))}
        </div>`)}
        ${block.buttons.length < 3 ? button({ icon: 'plus', label: t()('addButton'), kind: 'ghost', small: true }, () => changed(() => block.buttons.push({ label: '', target: { type: 'home' } }))) : nothing}`;
    case 'latest':
      return html`${textInput(block.title, (title) => changed(() => (block.title = title)), { placeholder: t()('title') })}
        ${field(t()('latestFrom'), sectionChoice(block.section, (section) => changed(() => (block.section = section))))}
        ${field(t()('howMany'), select(block.count, [3, 4, 6, 8, 9, 12].map((n) => ({ value: n, label: String(n) })), (count) => changed(() => (block.count = count))))}
        ${styleChoice(block.style, (style) => changed(() => (block.style = style)))}`;
    case 'page':
      return field(t()('targetItem'), select(block.item ?? 0, [{ value: 0, label: t()('pickItem') }, ...knownItems()], (item) => changed(() => (block.item = item || null))));
    case 'text':
      return html`${textInput(block.title, (title) => changed(() => (block.title = title)), { placeholder: t()('title') })}
        ${textArea(block.text, (text) => changed(() => (block.text = text)), { placeholder: t()('text'), rows: 4 })}`;
    case 'gallery':
      return html`${textInput(block.title, (title) => changed(() => (block.title = title)), { placeholder: t()('title') })}
        <div class="cz-thumbs">
          ${block.images.map((image, index) => html`<span class="cz-thumb"><img src=${image.src} alt="" />${button({ icon: 'close', title: t()('remove'), kind: 'ghost', small: true }, () => changed(() => block.images.splice(index, 1)))}</span>`)}
        </div>
        ${imageField('', (src) => src && changed(() => block.images.push({ src, caption: '' })), `gallery-${block.id}`)}`;
    case 'tiles':
      return html`${textInput(block.title, (title) => changed(() => (block.title = title)), { placeholder: t()('title') })}
        ${block.items.map((item, index) => html`<div class="cz-subcard">
          ${textInput(item.label, (label) => changed(() => (item.label = label)), { placeholder: t()('label') })}
          ${textInput(item.text, (text) => changed(() => (item.text = text)), { placeholder: t()('text') })}
          ${targetPicker(item.target, (target) => changed(() => (item.target = target)))}
          ${rowTools(block.items, index)}
        </div>`)}
        ${button({ icon: 'plus', label: t()('addTile'), kind: 'ghost', small: true }, () => changed(() => block.items.push({ label: '', text: '', target: { type: 'home' } })))}`;
    case 'cta':
      return html`${textInput(block.title, (title) => changed(() => (block.title = title)), { placeholder: t()('title') })}
        ${textArea(block.text, (text) => changed(() => (block.text = text)), { placeholder: t()('text'), rows: 2 })}
        ${textInput(block.button.label, (label) => changed(() => (block.button.label = label)), { placeholder: t()('buttonLabel') })}
        ${targetPicker(block.button.target, (target) => changed(() => (block.button.target = target)))}`;
  }
}

function imageField(value: string, onChange: (value: string) => void, key: string) {
  return html`<div class="adm-row">
    ${value ? html`<img class="cz-logo" src=${value} alt="" />` : nothing}
    <label class="adm-button adm-button-soft adm-button-small">
      ${icon('image', 'size-4')}<span>${t()('upload')}</span>
      <input type="file" accept="image/*" hidden @change=${async (event: Event) => {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        const url = await uploadPicture(file, key);
        if (url) onChange(url);
      }} />
    </label>
    ${value ? button({ icon: 'trash', title: t()('remove'), kind: 'ghost', small: true }, () => onChange('')) : nothing}
  </div>`;
}

function homePanel() {
  const home = draft().home;
  return html`<section class="cz-group" id="cz-home">
    ${home.length === 0 ? html`<p class="adm-empty">${t()('noHomeBlocks')}</p>` : nothing}
    ${home.map(
      (block, index) => html`<div class="cz-card" data-type=${block.type}>
        <header class="cz-card-head"><strong>${t()(HOME_TYPES.find((entry) => entry.type === block.type)!.label)}</strong>${rowTools(home, index)}</header>
        ${homeBlockForm(block)}
      </div>`,
    )}
    <div class="cz-add">
      ${HOME_TYPES.map((entry) => button({ icon: 'plus', label: t()(entry.label), kind: 'ghost', small: true, id: `cz-add-home-${entry.type}` }, () => changed(() => home.push(newHomeBlock(entry.type)))))}
    </div>
  </section>`;
}

const WIDGET_TYPES: { type: WidgetType; label: Key }[] = [
  { type: 'about', label: 'widgetAbout' },
  { type: 'latest', label: 'widgetLatest' },
  { type: 'sections', label: 'widgetSections' },
  { type: 'search', label: 'widgetSearch' },
  { type: 'links', label: 'widgetLinks' },
];

function newWidget(type: WidgetType): Widget {
  const id = newId();
  switch (type) {
    case 'about':
      return { id, type, title: draft().site.title, text: '' };
    case 'latest':
      return { id, type, title: t()('setupLatest'), section: 'all', count: 5 };
    case 'sections':
      return { id, type, title: t()('sections') };
    case 'search':
      return { id, type, title: '' };
    case 'links':
      return { id, type, title: '', items: [] };
  }
}

function widgetsPanel(widgets: Widget[], id: string) {
  return html`<section class="cz-group" id=${id}>
    ${widgets.length === 0 ? html`<p class="adm-empty">${t()('noWidgets')}</p>` : nothing}
    ${widgets.map(
      (widget, index) => html`<div class="cz-card" data-type=${widget.type}>
        <header class="cz-card-head"><strong>${t()(WIDGET_TYPES.find((entry) => entry.type === widget.type)!.label)}</strong>${rowTools(widgets, index)}</header>
        ${textInput(widget.title, (title) => changed(() => (widget.title = title)), { placeholder: t()('title') })}
        ${widget.type === 'about' ? textArea(widget.text, (text) => changed(() => (widget.text = text)), { placeholder: t()('text'), rows: 3 }) : nothing}
        ${widget.type === 'latest'
          ? html`${sectionChoice(widget.section, (section) => changed(() => (widget.section = section)))}
              ${select(widget.count, [3, 5, 8, 10].map((n) => ({ value: n, label: String(n) })), (count) => changed(() => (widget.count = count)))}`
          : nothing}
        ${widget.type === 'links'
          ? html`${widget.items.map((item, itemIndex) => html`<div class="cz-subrow">
                ${textInput(item.label, (label) => changed(() => (item.label = label)), { placeholder: t()('label') })}
                ${targetPicker(item.target, (target) => changed(() => (item.target = target)))}
                ${button({ icon: 'trash', title: t()('remove'), kind: 'ghost', small: true }, () => changed(() => widget.items.splice(itemIndex, 1)))}
              </div>`)}
              ${button({ icon: 'plus', label: t()('addMenuItem'), kind: 'ghost', small: true }, () => changed(() => widget.items.push({ label: '', target: { type: 'home' } })))}`
          : nothing}
      </div>`,
    )}
    <div class="cz-add">
      ${WIDGET_TYPES.map((entry) => button({ icon: 'plus', label: t()(entry.label), kind: 'ghost', small: true }, () => changed(() => widgets.push(newWidget(entry.type)))))}
    </div>
  </section>`;
}

function advancedPanel(config: SiteConfig) {
  const roles = state.roles.filter((role) => role.key !== 'admin' && role.key !== 'everyone');
  return html`${field(
      t()('editorRoles'),
      roles.length
        ? html`<div class="adm-stack">${roles.map((role) =>
            toggle(role.name, config.editorRoles.includes(role.key), (on) =>
              changed(() => (config.editorRoles = on ? [...config.editorRoles, role.key] : config.editorRoles.filter((key) => key !== role.key))),
            ),
          )}</div>`
        : html`<p class="adm-hint">${t()('setupNoRoles')}</p>`,
      t()('editorRolesHint'),
    )}
    ${toggle(t()('commentsOnPages'), config.commentsOnPages, (on) => changed(() => (config.commentsOnPages = on)))}`;
}

function panel(tab: CustomizeTab) {
  switch (tab) {
    case 'identity':
      return identityPanel();
    case 'theme':
      return themePanel();
    case 'colors':
      return colorsPanel();
    case 'type':
      return typePanel();
    case 'layout':
      return layoutPanel();
    case 'menus':
      return menusPanel();
    case 'home':
      return homePanel();
    case 'sidebar':
      return widgetsPanel(draft().sidebar, 'cz-sidebar');
    case 'footer':
      return widgetsPanel(draft().footer, 'cz-footer');
    case 'advanced':
    case 'sections':
      return advancedPanel(draft());
  }
}

let itemsAsked = false;

export function customizeView() {
  const customize = state.customize;
  if (!customize) return nothing;

  if (!itemsAsked) {
    itemsAsked = true;
    queueMicrotask(() => state.config?.sections.forEach((section) => void loadChildren(section.id)));
  }

  return html`<div class="cz" id="cz" data-device=${customize.device}>
    <aside class="cz-panel">
      <header class="cz-head">
        ${button({ id: 'cz-close', icon: 'close', title: t()('close'), kind: 'ghost' }, () => {
          if (!customize.dirty || window.confirm(t()('discardConfirm'))) closeCustomize(true);
        })}
        <h1>${t()('customizeTitle')}</h1>
        ${button({ id: 'cz-publish', label: t()('publishChanges'), kind: 'primary', disabled: !customize.dirty || customize.saving }, () => void publishLook())}
      </header>
      ${customize.conflict
        ? html`<div class="adm-banner adm-banner-warn" id="cz-conflict">
            ${icon('warning', 'size-5')}<span>${t()('configConflict')}</span>
            ${button({ label: t()('reloadTheirs'), kind: 'soft', small: true }, reloadLook)}
            ${button({ label: t()('overwrite'), kind: 'primary', small: true }, () => void publishLook(true))}
          </div>`
        : nothing}
      <nav class="cz-tabs" role="tablist">
        ${TABS.map(
          (entry) => html`<button type="button" role="tab" id="cz-tab-${entry.value}" aria-selected=${customize.tab === entry.value} class=${customize.tab === entry.value ? 'is-on' : ''} @click=${() => update(() => (customize.tab = entry.value))}>
            ${icon(entry.icon, 'size-5')}<span>${t()(entry.label)}</span>
          </button>`,
        )}
      </nav>
      <div class="cz-body">${panel(customize.tab)}</div>
      <footer class="cz-foot">
        ${segmented(customize.device, [
          { value: 'desktop' as const, label: t()('previewDesktop') },
          { value: 'phone' as const, label: t()('previewPhone') },
        ], (device) => update(() => (customize.device = device)))}
      </footer>
    </aside>
    <div class="cz-preview" aria-label=${t()('previewTitle')}>
      <div class="cz-preview-frame">${siteView()}</div>
    </div>
  </div>`;
}
