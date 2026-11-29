import { html, nothing, type TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { repeat } from 'lit-html/directives/repeat.js';
import { COLUMN_TYPES, DOCUMENT_ACCEPT, emptyBlock, GALLERY_LOOKS, newId, sizeText, type Align, type Block, type BlockType } from '../model/blocks';
import { decodeEntities, escapeText, inlineText, sanitizeInline, textToInline } from '../model/inline';
import type { Key } from '../i18n';
import { editorChanged, uploadDocument, uploadPicture } from '../store/admin';
import { state, update, type EditorState } from '../store/state';
import { button, segmented, select, ui } from './common';
import { icon, type IconName } from './icons';

// The block editor. Blocks live in the editor's state; text blocks are
// `contenteditable` elements that the page draws once per block and then
// leaves to the browser (lit-html never touches what it did not render), so
// typing keeps its caret. What they hold goes back to the state, sanitized,
// on every input. A block is found by its path: "3" is the fourth block, and
// "3.1.0" the first block of the second column of the fourth.

const t = () => ui.t;

export const BLOCK_MENU: { type: BlockType; icon: IconName; label: Key }[] = [
  { type: 'paragraph', icon: 'paragraph', label: 'blockParagraph' },
  { type: 'heading', icon: 'h2', label: 'blockHeading' },
  { type: 'list', icon: 'listBullet', label: 'blockList' },
  { type: 'quote', icon: 'quote', label: 'blockQuote' },
  { type: 'image', icon: 'image', label: 'blockImage' },
  { type: 'gallery', icon: 'gallery', label: 'blockGallery' },
  { type: 'video', icon: 'video', label: 'blockVideo' },
  { type: 'files', icon: 'page', label: 'blockFiles' },
  { type: 'buttons', icon: 'button', label: 'blockButtons' },
  { type: 'cover', icon: 'cover', label: 'blockCover' },
  { type: 'columns', icon: 'columns', label: 'blockColumns' },
  { type: 'table', icon: 'table', label: 'blockTable' },
  { type: 'callout', icon: 'callout', label: 'blockCallout' },
  { type: 'separator', icon: 'separator', label: 'blockSeparator' },
  { type: 'code', icon: 'code', label: 'blockCode' },
  { type: 'html', icon: 'html', label: 'blockHtml' },
];

const editor = () => state.editor!;

// ---------- paths ----------

/** The list a block stands in, and its place there. */
function locate(blocks: Block[], path: string): { list: Block[]; index: number } | null {
  const parts = path.split('.').map(Number);
  let list = blocks;
  while (parts.length > 1) {
    const [index, column] = [parts.shift()!, parts.shift()!];
    const block = list[index];
    if (!block || block.type !== 'columns' || !block.columns[column]) return null;
    list = block.columns[column];
  }
  return { list, index: parts[0] };
}

function listAt(containerPath: string): Block[] | null {
  if (containerPath === '') return editor().blocks;
  const parts = containerPath.split('.').map(Number);
  const owner = locate(editor().blocks, parts.slice(0, -1).join('.'));
  const block = owner?.list[owner.index];
  return block?.type === 'columns' ? (block.columns[parts[parts.length - 1]] ?? null) : null;
}

const containerOf = (path: string) => path.split('.').slice(0, -1).join('.');
const indexOf = (path: string) => Number(path.split('.').pop());
const join = (container: string, index: number) => (container === '' ? String(index) : `${container}.${index}`);

// ---------- focus ----------

/**
 * Puts the caret in a block's text, at its start or end, once the page has
 * drawn it: right after the draw (`update` draws in a microtask queued before
 * this one), so what is typed next lands there.
 */
function focusBlock(id: string, at: 'start' | 'end' = 'end') {
  queueMicrotask(() => {
    const el = document.querySelector<HTMLElement>(`[data-block="${id}"] [contenteditable]`) ?? document.querySelector<HTMLElement>(`[data-block="${id}"] input, [data-block="${id}"] textarea`);
    if (!el) return;
    el.focus();
    if (el.isContentEditable) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(at === 'start');
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  });
}

function caretAt(el: HTMLElement, where: 'start' | 'end'): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  const probe = document.createRange();
  probe.selectNodeContents(el);
  if (where === 'start') probe.setEnd(range.startContainer, range.startOffset);
  else probe.setStart(range.endContainer, range.endOffset);
  return probe.toString().length === 0 && (where === 'end' || !probe.cloneContents().querySelector?.('img'));
}

/** Cuts the text after the caret out of `el` and gives it as inline HTML. */
function splitAtCaret(el: HTMLElement): string {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return '';
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const tail = document.createRange();
  tail.setStart(range.endContainer, range.endOffset);
  tail.setEnd(el, el.childNodes.length);
  const box = document.createElement('div');
  box.appendChild(tail.extractContents());
  return sanitizeInline(box.innerHTML);
}

// ---------- editable text ----------

const bound = new WeakMap<HTMLElement, string>();

type TextOptions = {
  placeholder: string;
  className?: string;
  onEnter?: (el: HTMLElement) => void;
  onBackspaceAtStart?: (el: HTMLElement) => boolean;
  onPasteParagraphs?: (parts: string[]) => void;
  onSlash?: (filter: string | null) => void;
};

/** A field of inline text, drawn once for `key` and then left to the browser. */
export function editableText(key: string, value: string, onChange: (value: string) => void, options: TextOptions): TemplateResult {
  const fullKey = `${editor().generation}:${key}`;
  const read = (el: HTMLElement) => {
    if (el.innerHTML === '<br>') el.innerHTML = '';
    const text = sanitizeInline(el.innerHTML);
    onChange(text);
    if (options.onSlash) {
      const plain = inlineText(text);
      options.onSlash(/^\/\S*$/.test(plain) ? plain.slice(1) : null);
    }
  };

  return html`<div
    class="ed-text ${options.className ?? ''}"
    contenteditable="true"
    role="textbox"
    aria-multiline="true"
    data-placeholder=${options.placeholder}
    ${ref((el) => {
      if (el instanceof HTMLElement && bound.get(el) !== fullKey) {
        el.innerHTML = value;
        bound.set(el, fullKey);
      }
    })}
    @input=${(event: Event) => read(event.currentTarget as HTMLElement)}
    @keydown=${(event: KeyboardEvent) => {
      const el = event.currentTarget as HTMLElement;
      if (event.key === 'Enter' && !event.shiftKey && options.onEnter) {
        event.preventDefault();
        options.onEnter(el);
      } else if (event.key === 'Backspace' && options.onBackspaceAtStart && caretAt(el, 'start')) {
        if (options.onBackspaceAtStart(el)) event.preventDefault();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        addLink();
      }
    }}
    @paste=${(event: ClipboardEvent) => {
      event.preventDefault();
      const data = event.clipboardData;
      const rich = data?.getData('text/html');
      const plain = data?.getData('text/plain') ?? '';
      const parts = plain.split(/\r?\n\s*\r?\n/).filter((part) => part.trim() !== '');
      if (!rich && parts.length > 1 && options.onPasteParagraphs) {
        document.execCommand('insertHTML', false, textToInline(parts[0]));
        read(event.currentTarget as HTMLElement);
        options.onPasteParagraphs(parts.slice(1).map(textToInline));
        return;
      }
      document.execCommand('insertHTML', false, rich ? sanitizeInline(rich) : textToInline(plain));
      read(event.currentTarget as HTMLElement);
    }}
  ></div>`;
}

function addLink() {
  const url = window.prompt(t()('linkPrompt'), 'https://');
  if (url && /^(https?:\/\/|mailto:)/i.test(url.trim())) document.execCommand('createLink', false, url.trim());
}

/** Bold, italic, a link and a clean-up, for the text that has the caret. */
function formatBar() {
  const keep = (event: Event) => event.preventDefault();
  return html`<div class="ed-format" role="toolbar">
    <button type="button" title=${t()('bold')} @mousedown=${keep} @click=${() => document.execCommand('bold')}>${icon('bold', 'size-4')}</button>
    <button type="button" title=${t()('italic')} @mousedown=${keep} @click=${() => document.execCommand('italic')}>${icon('italic', 'size-4')}</button>
    <button type="button" title=${t()('link')} @mousedown=${keep} @click=${addLink}>${icon('link', 'size-4')}</button>
    <button type="button" title=${t()('clearFormat')} @mousedown=${keep} @click=${() => { document.execCommand('removeFormat'); document.execCommand('unlink'); }}>${icon('close', 'size-4')}</button>
  </div>`;
}

// ---------- operations ----------

function insertAt(containerPath: string, index: number, block: Block) {
  const list = listAt(containerPath);
  if (!list) return;
  list.splice(index, 0, block);
  editorChanged();
  focusBlock(block.id, 'start');
}

function removeAt(path: string) {
  const found = locate(editor().blocks, path);
  if (!found) return;
  found.list.splice(found.index, 1);
  if (containerOf(path) === '' && editor().blocks.length === 0) editor().blocks.push(emptyBlock('paragraph'));
  editorChanged();
}

function moveBy(path: string, delta: number) {
  const found = locate(editor().blocks, path);
  if (!found) return;
  const to = found.index + delta;
  if (to < 0 || to >= found.list.length) return;
  const [block] = found.list.splice(found.index, 1);
  found.list.splice(to, 0, block);
  editorChanged();
}

function duplicateAt(path: string) {
  const found = locate(editor().blocks, path);
  if (!found) return;
  const copy = renew(structuredClone(found.list[found.index]));
  found.list.splice(found.index + 1, 0, copy);
  editorChanged();
}

/** A copy with ids of its own, inner blocks too. */
function renew(block: Block): Block {
  block.id = newId();
  if (block.type === 'columns') block.columns = block.columns.map((column) => column.map(renew));
  return block;
}

/** Replaces the block at `path` with a new one of `type` (the "/" menu of an empty paragraph). */
function replaceAt(path: string, type: BlockType) {
  const found = locate(editor().blocks, path);
  if (!found) return;
  const block = emptyBlock(type);
  found.list.splice(found.index, 1, block);
  update((s) => (s.editor!.inserter = null));
  editorChanged();
  focusBlock(block.id, 'start');
}

// ---------- the "+" menu ----------

function inserterMenu(containerPath: string, index: number, replacing: string | null): TemplateResult {
  const inserter = editor().inserter;
  const types = containerPath === '' ? BLOCK_MENU : BLOCK_MENU.filter((entry) => COLUMN_TYPES.includes(entry.type));
  const filter = (inserter?.filter ?? '').toLowerCase();
  const shown = types.filter((entry) => !filter || t()(entry.label).toLowerCase().includes(filter) || entry.type.includes(filter));

  const pick = (type: BlockType) => {
    if (replacing !== null) replaceAt(replacing, type);
    else {
      update((s) => (s.editor!.inserter = null));
      insertAt(containerPath, index, emptyBlock(type));
    }
  };

  return html`<div class="ed-menu" role="menu" id="ed-block-menu">
    ${replacing === null
      ? html`<input
          class="adm-input ed-menu-filter"
          placeholder=${t()('typeToFilter')}
          .value=${inserter?.filter ?? ''}
          ${ref((el) => el instanceof HTMLInputElement && requestAnimationFrame(() => el.isConnected && document.activeElement !== el && el.focus()))}
          @input=${(event: Event) => update((s) => (s.editor!.inserter = { ...s.editor!.inserter!, filter: (event.target as HTMLInputElement).value }))}
          @keydown=${(event: KeyboardEvent) => {
            if (event.key === 'Escape') update((s) => (s.editor!.inserter = null));
            if (event.key === 'Enter' && shown[0]) {
              event.preventDefault();
              pick(shown[0].type);
            }
          }}
        />`
      : nothing}
    <div class="ed-menu-grid">
      ${shown.map(
        (entry) => html`<button type="button" role="menuitem" class="ed-menu-item" data-type=${entry.type} @mousedown=${(event: Event) => event.preventDefault()} @click=${() => pick(entry.type)}>
          ${icon(entry.icon, 'size-5')}<span>${t()(entry.label)}</span>
        </button>`,
      )}
    </div>
  </div>`;
}

function plusBetween(containerPath: string, index: number) {
  const inserter = editor().inserter;
  const open = inserter && inserter.path === containerPath && inserter.index === index && !inserter.filter.startsWith('\u0000slash');
  return html`<div class="ed-plus ${open ? 'is-open' : ''}">
    <button
      type="button"
      class="ed-plus-button"
      title=${t()('addBlock')}
      aria-label=${t()('addBlock')}
      @click=${() => update((s) => (s.editor!.inserter = open ? null : { path: containerPath, index, filter: '' }))}
    >
      ${icon('plus', 'size-4')}
    </button>
    ${open ? inserterMenu(containerPath, index, null) : nothing}
  </div>`;
}

// ---------- one block ----------

// The bar of a block floats over it: one that took room when the block got the
// focus would move what is under the pointer between press and release, and
// the click would land beside its button.
function toolbar(path: string, block: Block, extra: unknown = nothing) {
  const entry = BLOCK_MENU.find((item) => item.type === block.type)!;
  const text = block.type === 'paragraph' || block.type === 'list' || block.type === 'quote' || block.type === 'callout';
  return html`<div class="ed-block-bar">
    <span class="ed-block-kind">${icon(entry.icon, 'size-4')}${t()(entry.label)}</span>
    ${extra}
    ${text ? formatBar() : nothing}
    <span class="ed-block-bar-end">
      ${button({ icon: 'arrowUp', title: t()('moveUp'), kind: 'ghost', small: true }, () => moveBy(path, -1))}
      ${button({ icon: 'arrowDown', title: t()('moveDown'), kind: 'ghost', small: true }, () => moveBy(path, 1))}
      ${button({ icon: 'gallery', title: t()('duplicate'), kind: 'ghost', small: true }, () => duplicateAt(path))}
      ${button({ icon: 'trash', title: t()('deleteBlock'), kind: 'ghost', small: true }, () => removeAt(path))}
    </span>
  </div>`;
}

function changed(apply: () => void) {
  apply();
  editorChanged();
}

/** A text block's keys: Enter splits it, Backspace at its start joins it with the one above. */
function textKeys(path: string, block: Block & { text: string }): Partial<TextOptions> {
  return {
    onEnter: (el) => {
      const tail = splitAtCaret(el);
      block.text = sanitizeInline(el.innerHTML);
      const next: Block = { id: newId(), type: 'paragraph', text: tail };
      insertAt(containerOf(path), indexOf(path) + 1, next);
    },
    onBackspaceAtStart: () => {
      const found = locate(editor().blocks, path);
      if (!found) return false;
      const previous = found.list[found.index - 1];
      if (block.text === '' && found.list.length > 1) {
        found.list.splice(found.index, 1);
        editorChanged();
        if (previous) focusBlock(previous.id, 'end');
        return true;
      }
      if (previous && (previous.type === 'paragraph' || previous.type === 'heading') && block.type === 'paragraph') {
        previous.text = sanitizeInline(previous.text + block.text);
        found.list.splice(found.index, 1);
        editor().generation += 1;
        editorChanged();
        focusBlock(previous.id, 'end');
        return true;
      }
      return false;
    },
    onPasteParagraphs: (parts) => {
      const at = indexOf(path) + 1;
      const list = listAt(containerOf(path));
      if (!list) return;
      list.splice(at, 0, ...parts.map((text) => ({ id: newId(), type: 'paragraph', text }) as Block));
      editorChanged();
    },
  };
}

function uploadButton(key: string, accept: string, multiple: boolean, onFiles: (files: File[]) => void, label: Key = 'upload') {
  const progress = editor().uploads[key];
  return html`<label class="adm-button adm-button-soft ed-upload">
    ${icon('upload', 'size-5')}<span>${progress !== undefined ? t()('uploading', { n: Math.round(progress) }) : t()(label)}</span>
    <input type="file" accept=${accept} ?multiple=${multiple} hidden @change=${(event: Event) => {
      const input = event.target as HTMLInputElement;
      const files = Array.from(input.files ?? []);
      input.value = '';
      if (files.length) onFiles(files);
    }} />
  </label>`;
}

function plainInput(value: string, placeholder: string, onInput: (value: string) => void, className = '') {
  return html`<input class="adm-input ${className}" .value=${value} placeholder=${placeholder} @input=${(event: Event) => onInput((event.target as HTMLInputElement).value)} />`;
}

function blockView(path: string, block: Block): TemplateResult {
  const key = block.id;
  const slashOpen = editor().inserter?.path === path && editor().inserter?.filter.startsWith('\u0000slash');

  switch (block.type) {
    case 'paragraph':
      return html`${toolbar(path, block)}
        ${editableText(key, block.text, (text) => (block.text = text), {
          placeholder: t()('paragraphPlaceholder'),
          className: 'ed-paragraph',
          ...textKeys(path, block),
          onSlash: (filter) => {
            if (filter === null && !slashOpen) {
              editorChanged();
              return;
            }
            update((s) => (s.editor!.inserter = filter === null ? null : { path, index: 0, filter: `\u0000slash${filter}` }));
            editorChanged();
          },
        })}
        ${slashOpen ? slashMenu(path) : nothing}`;
    case 'heading':
      return html`${toolbar(
          path,
          block,
          segmented(block.level, [2, 3, 4].map((level) => ({ value: level as 2 | 3 | 4, label: `H${level}` })), (level) => changed(() => (block.level = level))),
        )}
        ${editableText(key, block.text, (text) => (block.text = text), { placeholder: t()('headingPlaceholder'), className: `ed-heading ed-h${block.level}`, ...textKeys(path, block) })}`;
    case 'list':
      return html`${toolbar(path, block, segmented(block.ordered ? 'ordered' : 'bullets', [{ value: 'bullets', label: '•' }, { value: 'ordered', label: '1.' }], (kind) => changed(() => (block.ordered = kind === 'ordered'))))}
        <div class="ed-list ${block.ordered ? 'is-ordered' : ''}">
          ${block.items.map((item, index) =>
            html`<div class="ed-list-item" data-item=${index}>
              ${editableText(`${key}:${index}:${block.items.length}`, item, (text) => (block.items[index] = text), {
                placeholder: t()('listPlaceholder'),
                onEnter: (el) => {
                  const tail = splitAtCaret(el);
                  block.items[index] = sanitizeInline(el.innerHTML);
                  if (block.items[index] === '' && tail === '' && index === block.items.length - 1 && block.items.length > 1) {
                    block.items.splice(index, 1);
                    insertAt(containerOf(path), indexOf(path) + 1, emptyBlock('paragraph'));
                    return;
                  }
                  block.items.splice(index + 1, 0, tail);
                  editor().generation += 1;
                  editorChanged();
                  queueMicrotask(() => document.querySelector<HTMLElement>(`[data-block="${block.id}"] [data-item="${index + 1}"] [contenteditable]`)?.focus());
                },
                onBackspaceAtStart: () => {
                  if (block.items[index] !== '' || block.items.length === 1) return false;
                  block.items.splice(index, 1);
                  editor().generation += 1;
                  editorChanged();
                  return true;
                },
              })}
            </div>`,
          )}
        </div>`;
    case 'quote':
      return html`${toolbar(path, block)}
        <blockquote class="ed-quote">
          ${editableText(key, block.text, (text) => (block.text = text), { placeholder: t()('quotePlaceholder') })}
          ${plainInput(block.cite, t()('citePlaceholder'), (cite) => changed(() => (block.cite = cite)), 'ed-cite')}
        </blockquote>`;
    case 'callout':
      return html`${toolbar(path, block)}
        <div class="ed-callout">${editableText(key, block.text, (text) => (block.text = text), { placeholder: t()('calloutPlaceholder'), ...textKeys(path, block) })}</div>`;
    case 'image':
      return html`${toolbar(path, block, segmented<Align>(block.align, (['none', 'wide', 'full', 'left', 'right'] as Align[]).map((align) => ({ value: align, label: t()(`align${align[0].toUpperCase()}${align.slice(1)}` as Key) })), (align) => changed(() => (block.align = align))))}
        ${pictureField(key, block.src, (src) => (block.src = src))}
        ${block.src
          ? html`<div class="ed-fields">
              ${plainInput(decodeEntities(block.caption.replace(/<[^>]*>/g, '')), t()('caption'), (caption) => changed(() => (block.caption = escapeText(caption))))}
              ${plainInput(block.alt, t()('altText'), (alt) => changed(() => (block.alt = alt)))}
              ${plainInput(block.link, t()('linkAddress'), (link) => changed(() => (block.link = link)))}
            </div>`
          : nothing}`;
    case 'cover':
      return html`${toolbar(path, block)}
        ${pictureField(key, block.src, (src) => (block.src = src))}
        <div class="ed-fields">
          ${plainInput(block.text, t()('coverTextPlaceholder'), (text) => changed(() => (block.text = text)))}
          ${plainInput(block.alt, t()('altText'), (alt) => changed(() => (block.alt = alt)))}
        </div>`;
    case 'gallery':
      return html`${toolbar(path, block, select(block.look, GALLERY_LOOKS.map((look) => ({ value: look, label: t()(`look${look[0].toUpperCase()}${look.slice(1)}` as Key) })), (look) => changed(() => (block.look = look))))}
        <div class="ed-gallery">
          ${block.images.map(
            (image, index) => html`<figure class="ed-gallery-item">
              <img src=${image.src} alt="" />
              <input class="adm-input" .value=${decodeEntities(image.caption.replace(/<[^>]*>/g, ''))} placeholder=${t()('caption')} @input=${(event: Event) => changed(() => (image.caption = escapeText((event.target as HTMLInputElement).value)))} />
              <div class="ed-gallery-tools">
                ${button({ icon: 'left', title: t()('moveUp'), kind: 'ghost', small: true, disabled: index === 0 }, () => changed(() => block.images.splice(index - 1, 0, ...block.images.splice(index, 1))))}
                ${button({ icon: 'right', title: t()('moveDown'), kind: 'ghost', small: true, disabled: index === block.images.length - 1 }, () => changed(() => block.images.splice(index + 1, 0, ...block.images.splice(index, 1))))}
                ${button({ icon: 'trash', title: t()('remove'), kind: 'ghost', small: true }, () => changed(() => block.images.splice(index, 1)))}
              </div>
            </figure>`,
          )}
          <div class="ed-gallery-add">
            ${uploadButton(key, 'image/*', true, async (files) => {
              for (const file of files) {
                const url = await uploadPicture(file, key);
                if (url) changed(() => block.images.push({ src: url, alt: '', caption: '' }));
              }
            })}
          </div>
        </div>`;
    case 'files':
      return html`${toolbar(path, block)}
        <div class="ed-files">
          ${block.items.map(
            (item, index) => html`<div class="ed-file">
              <span class="ed-file-mark">${icon('page', 'size-5')}</span>
              <div class="ed-file-main">
                ${plainInput(item.label, t()('documentLabel'), (label) => changed(() => (item.label = label)))}
                <span class="adm-hint">${[item.name, item.kind, sizeText(item.size)].filter(Boolean).join(' · ')}</span>
              </div>
              <div class="ed-file-tools">
                ${button({ icon: 'arrowUp', title: t()('moveUp'), kind: 'ghost', small: true, disabled: index === 0 }, () => changed(() => block.items.splice(index - 1, 0, ...block.items.splice(index, 1))))}
                ${button({ icon: 'arrowDown', title: t()('moveDown'), kind: 'ghost', small: true, disabled: index === block.items.length - 1 }, () => changed(() => block.items.splice(index + 1, 0, ...block.items.splice(index, 1))))}
                ${button({ icon: 'trash', title: t()('remove'), kind: 'ghost', small: true }, () => changed(() => block.items.splice(index, 1)))}
              </div>
            </div>`,
          )}
          <div class="ed-files-add">
            ${uploadButton(
              key,
              DOCUMENT_ACCEPT,
              true,
              async (files) => {
                for (const file of files) {
                  const item = await uploadDocument(file, key);
                  if (item) changed(() => block.items.push(item));
                }
              },
              'addDocuments',
            )}
            <span class="adm-hint">${t()('documentsHint')}</span>
          </div>
        </div>`;
    case 'video':
      return html`${toolbar(path, block)}
        ${block.src
          ? html`<video class="ed-video" src=${block.src} controls playsinline preload="metadata"></video>`
          : html`<div class="ed-empty-media">
              ${uploadButton(key, 'video/mp4,video/webm,video/quicktime', false, async ([file]) => {
                const url = await uploadPicture(file, key, true);
                if (url) changed(() => (block.src = url));
              })}
              ${plainInput('', t()('videoAddress'), (src) => changed(() => (block.src = src.trim())))}
            </div>`}
        <div class="ed-fields">${plainInput(decodeEntities(block.caption.replace(/<[^>]*>/g, '')), t()('caption'), (caption) => changed(() => (block.caption = escapeText(caption))))}</div>`;
    case 'buttons':
      return html`${toolbar(path, block)}
        <div class="ed-buttons">
          ${block.items.map(
            (item, index) => html`<div class="ed-button-row">
              ${plainInput(item.label, t()('buttonLabel'), (label) => changed(() => (item.label = label)))}
              ${plainInput(item.url, t()('buttonUrl'), (url) => changed(() => (item.url = url)))}
              ${block.items.length > 1 ? button({ icon: 'trash', title: t()('remove'), kind: 'ghost', small: true }, () => changed(() => block.items.splice(index, 1))) : nothing}
            </div>`,
          )}
          ${block.items.length < 4 ? button({ icon: 'plus', label: t()('addButton'), kind: 'ghost', small: true }, () => changed(() => block.items.push({ label: '', url: '' }))) : nothing}
        </div>`;
    case 'separator':
      return html`${toolbar(path, block)}<hr class="ed-separator" />`;
    case 'table':
      return html`${toolbar(path, block, html`<label class="adm-toggle ed-inline-toggle"><input type="checkbox" .checked=${block.header} @change=${(event: Event) => changed(() => (block.header = (event.target as HTMLInputElement).checked))} /><span>${t()('tableHeader')}</span></label>`)}
        <div class="ed-table-wrap">
          <table class="ed-table">
            ${block.rows.map(
              (row, r) => html`<tr>
                ${row.map(
                  (cell, c) => html`<td class=${block.header && r === 0 ? 'is-head' : ''}>
                    <input class="ed-cell" .value=${decodeEntities(cell.replace(/<[^>]*>/g, ''))} @input=${(event: Event) => changed(() => (block.rows[r][c] = escapeText((event.target as HTMLInputElement).value)))} />
                  </td>`,
                )}
                <td class="ed-table-tool">${block.rows.length > 1 ? button({ icon: 'trash', title: t()('removeRow'), kind: 'ghost', small: true }, () => changed(() => block.rows.splice(r, 1))) : nothing}</td>
              </tr>`,
            )}
          </table>
        </div>
        <div class="ed-table-tools">
          ${button({ icon: 'plus', label: t()('addRow'), kind: 'ghost', small: true }, () => changed(() => block.rows.push(block.rows[0].map(() => ''))))}
          ${button({ icon: 'plus', label: t()('addColumn'), kind: 'ghost', small: true, disabled: block.rows[0].length >= 6 }, () => changed(() => block.rows.forEach((row) => row.push(''))))}
          ${block.rows[0].length > 1 ? button({ icon: 'trash', label: t()('removeColumn'), kind: 'ghost', small: true }, () => changed(() => block.rows.forEach((row) => row.pop()))) : nothing}
        </div>`;
    case 'columns':
      return html`${toolbar(
          path,
          block,
          segmented(block.columns.length, [2, 3].map((n) => ({ value: n, label: String(n) })), (n) =>
            changed(() => {
              while (block.columns.length < n) block.columns.push([emptyBlock('paragraph')]);
              while (block.columns.length > n) block.columns[block.columns.length - 2].push(...block.columns.pop()!);
            }),
          ),
        )}
        <div class="ed-columns" data-count=${block.columns.length}>
          ${block.columns.map((column, c) => html`<div class="ed-column">${blockList(column, `${path}.${c}`)}</div>`)}
        </div>`;
    case 'code':
      return html`${toolbar(path, block)}
        <textarea class="adm-input adm-mono ed-code" rows="5" .value=${block.text} placeholder=${t()('codePlaceholder')} @input=${(event: Event) => changed(() => (block.text = (event.target as HTMLTextAreaElement).value))}></textarea>`;
    case 'html':
      return html`${toolbar(path, block)}
        <textarea class="adm-input adm-mono ed-code" rows="8" .value=${block.html} placeholder=${t()('htmlPlaceholder')} @input=${(event: Event) => changed(() => (block.html = (event.target as HTMLTextAreaElement).value))}></textarea>`;
  }
}

function slashMenu(path: string) {
  const filter = editor().inserter!.filter.replace('\u0000slash', '').toLowerCase();
  const types = containerOf(path) === '' ? BLOCK_MENU : BLOCK_MENU.filter((entry) => COLUMN_TYPES.includes(entry.type));
  const shown = types.filter((entry) => !filter || t()(entry.label).toLowerCase().includes(filter) || entry.type.includes(filter));
  if (shown.length === 0) return nothing;
  return html`<div class="ed-menu ed-slash-menu" role="menu">
    <div class="ed-menu-grid">
      ${shown.map(
        (entry) => html`<button type="button" role="menuitem" class="ed-menu-item" data-type=${entry.type} @mousedown=${(event: Event) => event.preventDefault()} @click=${() => replaceAt(path, entry.type)}>
          ${icon(entry.icon, 'size-5')}<span>${t()(entry.label)}</span>
        </button>`,
      )}
    </div>
  </div>`;
}

/** A picture of a block: its preview, or a way to upload one or give its address. */
function pictureField(key: string, src: string, set: (src: string) => void) {
  if (src) {
    return html`<div class="ed-picture">
      <img src=${src} alt="" />
      <div class="ed-picture-tools">${button({ icon: 'trash', title: t()('remove'), kind: 'soft', small: true }, () => changed(() => set('')))}</div>
    </div>`;
  }
  return html`<div class="ed-empty-media">
    ${uploadButton(key, 'image/*', false, async ([file]) => {
      const url = await uploadPicture(file, key);
      if (url) changed(() => set(url));
    })}
    <input
      class="adm-input"
      placeholder=${t()('orAddress')}
      @change=${(event: Event) => {
        const value = (event.target as HTMLInputElement).value.trim();
        if (/^https?:\/\//.test(value)) changed(() => set(value));
      }}
    />
  </div>`;
}

/** A list of blocks, with a "+" between them. */
export function blockList(blocks: Block[], containerPath = ''): TemplateResult {
  return html`<div class="ed-blocks">
    ${repeat(
      blocks,
      (block) => block.id,
      (block, index) => {
        const path = join(containerPath, index);
        return html`${plusBetween(containerPath, index)}
          <div class="ed-block" data-block=${block.id} data-type=${block.type}>${blockView(path, block)}</div>`;
      },
    )}
    ${plusBetween(containerPath, blocks.length)}
  </div>`;
}

export function isEditing(editorState: EditorState | null): editorState is EditorState {
  return editorState !== null;
}
