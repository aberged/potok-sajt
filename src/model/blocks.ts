import { escapeAttr, escapeText, inlineText, safeUrl, sanitizeInline } from './inline';

// An article or a page of a site is a list of blocks. What a reader gets is
// the group's description: HTML made from the blocks, which Potok sanitizes,
// so it holds only tags and attributes the server keeps (`RichContentScrubber`
// in potok-ide: no class, and `data-potok-block` / `data-potok-gallery` to say
// what a block is). The blocks themselves travel in a comment on the first
// line, which the sanitizer takes out of everything a reader gets:
//
//   <!--potok-site {"v":1,"kind":"article","blocks":[...],"hash":"1a2b3c4d"}-->
//   <meta name="description" content="..."><p>...</p>
//
// `hash` is that of the HTML below it, so a hand edit in the group's settings
// shows: such a description opens as one HTML block, never overwritten by old
// blocks. The meta tag is the text of the link's card.

export type Align = 'none' | 'wide' | 'full' | 'left' | 'right';
export type GalleryLook = 'slides' | 'cards' | 'cinema' | 'polaroid';
export const GALLERY_LOOKS: GalleryLook[] = ['slides', 'cards', 'cinema', 'polaroid'];

export type Picture = { src: string; alt: string; caption: string };
export type LinkButton = { label: string; url: string };
/** A document to download: its address in Potok, the words its link shows, its file's name, bytes and kind ("PDF"). */
export type FileItem = { url: string; label: string; name: string; size: number; kind: string };

/** What a documents block takes: the types Potok keeps as an app's documents (`uploadDocument`). */
export const DOCUMENT_ACCEPT = [
  '.pdf',
  '.doc',
  '.docx',
  '.odt',
  '.rtf',
  '.ppt',
  '.pptx',
  '.odp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.presentation',
].join(',');

export type Block =
  | { id: string; type: 'paragraph'; text: string }
  | { id: string; type: 'heading'; level: 2 | 3 | 4; text: string }
  | { id: string; type: 'list'; ordered: boolean; items: string[] }
  | { id: string; type: 'quote'; text: string; cite: string }
  | { id: string; type: 'image'; src: string; alt: string; caption: string; align: Align; link: string }
  | { id: string; type: 'gallery'; look: GalleryLook; images: Picture[] }
  | { id: string; type: 'video'; src: string; poster: string; caption: string }
  | { id: string; type: 'buttons'; items: LinkButton[] }
  | { id: string; type: 'separator' }
  | { id: string; type: 'table'; header: boolean; rows: string[][] }
  | { id: string; type: 'columns'; columns: Block[][] }
  | { id: string; type: 'code'; text: string }
  | { id: string; type: 'callout'; text: string }
  | { id: string; type: 'cover'; src: string; alt: string; text: string }
  | { id: string; type: 'files'; items: FileItem[] }
  | { id: string; type: 'html'; html: string };

export type BlockType = Block['type'];

/** Every type of block this build knows; a description with another opens as HTML. */
export const BLOCK_TYPES: BlockType[] = [
  'paragraph',
  'heading',
  'list',
  'quote',
  'image',
  'gallery',
  'video',
  'buttons',
  'separator',
  'table',
  'columns',
  'code',
  'callout',
  'cover',
  'files',
  'html',
];

/** What may stand in a column: no columns in columns, no galleries or covers. */
export const COLUMN_TYPES: BlockType[] = ['paragraph', 'heading', 'list', 'image', 'buttons', 'quote', 'callout'];

export type DocKind = 'article' | 'page';
export type Doc = { kind: DocKind; blocks: Block[]; excerpt: string };

let counter = 0;
export function newId(): string {
  counter += 1;
  return `b${Date.now().toString(36)}${counter.toString(36)}`;
}

export function emptyBlock(type: BlockType): Block {
  const id = newId();
  switch (type) {
    case 'paragraph':
      return { id, type, text: '' };
    case 'heading':
      return { id, type, level: 2, text: '' };
    case 'list':
      return { id, type, ordered: false, items: [''] };
    case 'quote':
      return { id, type, text: '', cite: '' };
    case 'image':
      return { id, type, src: '', alt: '', caption: '', align: 'none', link: '' };
    case 'gallery':
      return { id, type, look: 'slides', images: [] };
    case 'video':
      return { id, type, src: '', poster: '', caption: '' };
    case 'buttons':
      return { id, type, items: [{ label: '', url: '' }] };
    case 'separator':
      return { id, type };
    case 'table':
      return { id, type, header: true, rows: [['', ''], ['', '']] };
    case 'columns':
      return { id, type, columns: [[emptyBlock('paragraph')], [emptyBlock('paragraph')]] };
    case 'code':
      return { id, type, text: '' };
    case 'callout':
      return { id, type, text: '' };
    case 'cover':
      return { id, type, src: '', alt: '', text: '' };
    case 'files':
      return { id, type, items: [] };
    case 'html':
      return { id, type, html: '' };
  }
}

/** A file's size as a reader takes it in: "120 KB", "2,4 MB". */
export function sizeText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const tenths = Math.round((bytes * 10) / (1024 * 1024));
  return `${Math.floor(tenths / 10)},${tenths % 10} MB`;
}

/** The kind of a file by its name: "PDF", "DOCX"; empty without an extension. */
export function fileKind(name: string): string {
  const match = /\.([a-z0-9]{1,8})$/i.exec(name.trim());
  return match ? match[1].toUpperCase() : '';
}

/** The words a document's link shows when the editor gave none: its name without the extension. */
export function fileLabel(name: string): string {
  return name.trim().replace(/\.[a-z0-9]{1,8}$/i, '');
}

function fileLink(item: FileItem): string {
  const url = safeUrl(item.url, { mail: false, relative: false });
  const label = escapeText((item.label.trim() || fileLabel(item.name)).trim());
  if (!url || !label) return '';
  const about = [item.kind.trim().toUpperCase(), sizeText(item.size)].filter(Boolean).join(' · ');
  return `<li><a href="${escapeAttr(url)}">${label}</a>${about ? ` <small>${escapeText(about)}</small>` : ''}</li>`;
}

// ---------- HTML ----------

const blockAttr = (kind: string | null) => (kind ? ` data-potok-block="${kind}"` : '');

function picture(src: string, alt: string): string {
  const url = safeUrl(src);
  return url ? `<img src="${escapeAttr(url)}" alt="${escapeAttr(alt)}">` : '';
}

function caption(text: string): string {
  const inline = sanitizeInline(text);
  return inline ? `<figcaption>${inline}</figcaption>` : '';
}

function link(button: LinkButton): string {
  const url = safeUrl(button.url, { relative: false });
  const label = escapeText(button.label.trim());
  return url && label ? `<a href="${escapeAttr(url)}">${label}</a>` : '';
}

function blockHtml(block: Block): string {
  switch (block.type) {
    case 'paragraph': {
      const text = sanitizeInline(block.text);
      return text ? `<p>${text}</p>` : '';
    }
    case 'heading': {
      const text = sanitizeInline(block.text);
      return text ? `<h${block.level}>${text}</h${block.level}>` : '';
    }
    case 'list': {
      const items = block.items.map(sanitizeInline).filter(Boolean);
      const tag = block.ordered ? 'ol' : 'ul';
      return items.length ? `<${tag}>${items.map((item) => `<li>${item}</li>`).join('')}</${tag}>` : '';
    }
    case 'quote': {
      const text = sanitizeInline(block.text);
      if (!text) return '';
      const cite = escapeText(block.cite.trim());
      return `<blockquote><p>${text}</p>${cite ? `<p><small>— ${cite}</small></p>` : ''}</blockquote>`;
    }
    case 'image': {
      const img = picture(block.src, block.alt);
      if (!img) return '';
      const href = safeUrl(block.link, { relative: false });
      const inner = href ? `<a href="${escapeAttr(href)}">${img}</a>` : img;
      return `<figure${blockAttr(block.align === 'none' ? null : block.align)}>${inner}${caption(block.caption)}</figure>`;
    }
    case 'gallery': {
      const figures = block.images
        .map((image) => {
          const img = picture(image.src, image.alt);
          return img ? `<figure>${img}${caption(image.caption)}</figure>` : '';
        })
        .filter(Boolean);
      return figures.length ? `<div data-potok-gallery="${block.look}"><div>${figures.join('')}</div></div>` : '';
    }
    case 'video': {
      const src = safeUrl(block.src, { mail: false, relative: false });
      if (!src) return '';
      const poster = safeUrl(block.poster, { mail: false, relative: false });
      const posterAttr = poster ? ` poster="${escapeAttr(poster)}"` : '';
      return `<figure><video src="${escapeAttr(src)}"${posterAttr} controls playsinline preload="metadata"></video>${caption(block.caption)}</figure>`;
    }
    case 'buttons': {
      const links = block.items.map(link).filter(Boolean);
      if (links.length === 0) return '';
      return links.length === 1
        ? `<p data-potok-block="button">${links[0]}</p>`
        : `<div data-potok-block="buttons">${links.join('')}</div>`;
    }
    case 'separator':
      return '<hr>';
    case 'table': {
      const rows = block.rows.filter((row) => row.some((cell) => inlineText(cell) !== ''));
      if (rows.length === 0) return '';
      const cells = (row: string[], tag: 'th' | 'td') => row.map((cell) => `<${tag}>${sanitizeInline(cell)}</${tag}>`).join('');
      const [first, ...rest] = rows;
      const head = block.header ? `<thead><tr>${cells(first, 'th')}</tr></thead>` : '';
      const body = (block.header ? rest : rows).map((row) => `<tr>${cells(row, 'td')}</tr>`).join('');
      return `<table>${head}${body ? `<tbody>${body}</tbody>` : ''}</table>`;
    }
    case 'columns': {
      const columns = block.columns.map((column) => `<div data-potok-block="column">${renderBlocks(column)}</div>`);
      return block.columns.some((column) => renderBlocks(column) !== '')
        ? `<div data-potok-block="columns">${columns.join('')}</div>`
        : '';
    }
    case 'code':
      return block.text.trim() ? `<pre><code>${escapeText(block.text)}</code></pre>` : '';
    case 'callout': {
      const text = sanitizeInline(block.text);
      return text ? `<div data-potok-block="callout"><p>${text}</p></div>` : '';
    }
    case 'cover': {
      const img = picture(block.src, block.alt);
      if (!img) return '';
      const text = escapeText(block.text.trim());
      return `<figure data-potok-block="cover">${img}${text ? `<figcaption>${text}</figcaption>` : ''}</figure>`;
    }
    case 'files': {
      const items = block.items.map(fileLink).filter(Boolean);
      return items.length ? `<ul data-potok-block="files">${items.join('')}</ul>` : '';
    }
    case 'html':
      return block.html.trim();
  }
}

/** The HTML of the blocks, one after another. */
export function renderBlocks(blocks: Block[]): string {
  return blocks.map(blockHtml).filter(Boolean).join('\n');
}

// ---------- Summary ----------

/** The text of the blocks, for a card, the meta description and a search. */
export function blocksText(blocks: Block[]): string {
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.type === 'paragraph' || block.type === 'callout' || block.type === 'quote') parts.push(inlineText(block.text));
    else if (block.type === 'list') parts.push(...block.items.map(inlineText));
    else if (block.type === 'columns') parts.push(...block.columns.map(blocksText));
  }
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

/** At most `max` characters, cut between words. */
export function cut(text: string, max = 200): string {
  if (text.length <= max) return text;
  const short = text.slice(0, max - 1);
  const space = short.lastIndexOf(' ');
  return `${(space > max / 2 ? short.slice(0, space) : short).trimEnd()}…`;
}

/** The first picture of the blocks, for an article without a cover picture. */
export function firstPicture(blocks: Block[]): string | null {
  for (const block of blocks) {
    if ((block.type === 'image' || block.type === 'cover') && safeUrl(block.src)) return block.src;
    if (block.type === 'gallery' && block.images[0] && safeUrl(block.images[0].src)) return block.images[0].src;
  }
  return null;
}

// ---------- Description ----------

/** FNV-1a. Line endings and outer spaces do not count. */
export function hashOf(html: string): string {
  let hash = 0x811c9dc5;
  for (const unit of html.replace(/\r/g, '').trim()) {
    hash ^= unit.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** JSON that no comment can end inside of. */
function commentSafe(json: string): string {
  return json.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/--/g, '-\\u002d');
}

const MARKER = /^<!--potok-site (\{[\s\S]*?\})-->\n?/;
const META = /^<meta name="description" content="[^"]*">/;

/** The group's description: the marker, the card's text and the HTML. */
export function encodeDoc(doc: Doc): string {
  const html = renderBlocks(doc.blocks);
  const card = cut(doc.excerpt.trim() || blocksText(doc.blocks));
  const meta = card ? `<meta name="description" content="${escapeAttr(card)}">` : '';
  const marker = commentSafe(JSON.stringify({ v: 1, kind: doc.kind, blocks: doc.blocks, excerpt: doc.excerpt, hash: hashOf(html) }));
  return `<!--potok-site ${marker}-->\n${meta}${html}`;
}

export type Decoded =
  /** Written here and untouched since. */
  | { state: 'site'; doc: Doc }
  /** Written here, then changed by hand: its HTML wins. */
  | { state: 'changed'; doc: Doc }
  /** Never written here: free text. */
  | { state: 'free'; doc: Doc };

function validBlocks(value: unknown): value is Block[] {
  return Array.isArray(value) && value.every((block) => block && typeof block === 'object' && typeof block.type === 'string');
}

/** Whether every block, those in columns too, is of a type this build knows. */
function knownBlocks(blocks: Block[]): boolean {
  return blocks.every(
    (block) =>
      BLOCK_TYPES.includes(block.type) &&
      (block.type !== 'columns' || (Array.isArray(block.columns) && block.columns.every((column) => validBlocks(column) && knownBlocks(column)))),
  );
}

/** Paragraphs of plain text, as a description in Markdown gets them. */
function paragraphsOf(text: string): Block[] {
  return text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => ({ id: newId(), type: 'paragraph', text: escapeText(part).replace(/\n/g, '<br>') }) as Block);
}

/** The blocks of a group's description, however it was written. */
export function decodeDoc(description: string | null, format: 'html' | 'markdown', fallbackKind: DocKind): Decoded {
  const source = description ?? '';
  const match = MARKER.exec(source);

  if (match) {
    try {
      const data = JSON.parse(match[1]);
      const rest = source.slice(match[0].length).replace(META, '');
      const kind: DocKind = data.kind === 'page' ? 'page' : 'article';
      const excerpt = typeof data.excerpt === 'string' ? data.excerpt : '';

      if (validBlocks(data.blocks)) {
        const doc = { kind, blocks: data.blocks, excerpt };
        // A block of a type a newer build wrote would have no editor here: the
        // HTML it made stands as it is, as after a hand edit.
        if (data.hash === hashOf(rest) && knownBlocks(data.blocks)) return { state: 'site', doc };
        return { state: 'changed', doc: { kind, excerpt, blocks: [{ id: newId(), type: 'html', html: rest.trim() }] } };
      }
    } catch {
      // A broken marker: what follows is all there is.
    }
  }

  const blocks: Block[] =
    source.trim() === ''
      ? [emptyBlock('paragraph')]
      : format === 'html'
        ? [{ id: newId(), type: 'html', html: source.replace(MARKER, '').trim() }]
        : paragraphsOf(source);

  return { state: 'free', doc: { kind: fallbackKind, blocks, excerpt: '' } };
}
