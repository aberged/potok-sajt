// The words inside a block: text with a few marks (bold, italic, a link...),
// as `contenteditable` writes them and as they go into an article's HTML.
// Only these tags and only `href` on a link survive; everything else keeps its
// text and loses its tag, and scripts and styles go with their text. It works
// on strings, so the same code runs in the page and in the tests.

const KEPT = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'del', 'code', 'mark', 'sub', 'sup', 'a']);
const VOID = new Set(['br']);
const DROPPED_WITH_TEXT = new Set(['script', 'style', 'template', 'noscript', 'title', 'head']);
// Tags that end a line where a browser joins two blocks (a paste, an old `<div>`).
const BREAKING = new Set(['div', 'p', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote']);
// What stands open for a link without an address it may have.
const NO_LINK = '#';

/** An address a link or a picture may have: the web, mail, or Potok's own paths. */
export function safeUrl(url: string, { mail = true, relative = true } = {}): string | null {
  const trimmed = url.trim();
  if (trimmed === '') return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (mail && /^mailto:/i.test(trimmed)) return trimmed;
  if (relative && trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  return null;
}

export function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function escapeAttr(text: string): string {
  return escapeText(text).replace(/"/g, '&quot;');
}

/** Entities back to characters, for text read out of HTML. */
export function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&');
}

function attribute(attrs: string, name: string): string | null {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(attrs);
  if (!match) return null;
  return decodeEntities(match[1] ?? match[2] ?? match[3] ?? '');
}

/** The inline HTML that may stay in a block, with every tag closed. */
export function sanitizeInline(html: string): string {
  const out: string[] = [];
  const open: string[] = [];
  let dropping: string | null = null;
  const token = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>|([^<]+)|(<)/g;
  let match: RegExpExecArray | null;

  while ((match = token.exec(html)) !== null) {
    const [whole, rawName, attrs, text, stray] = match;

    if (dropping) {
      if (rawName && whole.startsWith('</') && rawName.toLowerCase() === dropping) dropping = null;
      continue;
    }

    if (text !== undefined) {
      out.push(text.replace(/>/g, '&gt;'));
      continue;
    }

    if (stray !== undefined) {
      out.push('&lt;');
      continue;
    }

    if (!rawName) continue; // a comment

    const name = rawName.toLowerCase();
    const closing = whole.startsWith('</');

    if (DROPPED_WITH_TEXT.has(name)) {
      if (!closing && !whole.endsWith('/>')) dropping = name;
      continue;
    }

    if (VOID.has(name)) {
      if (!closing) out.push('<br>');
      continue;
    }

    if (BREAKING.has(name)) {
      if (closing && out.length > 0 && !out[out.length - 1].endsWith('<br>')) out.push('<br>');
      continue;
    }

    if (!KEPT.has(name)) continue;

    if (closing) {
      const at = name === 'a' ? Math.max(open.lastIndexOf('a'), open.lastIndexOf(NO_LINK)) : open.lastIndexOf(name);
      if (at < 0) continue;
      while (open.length > at) close(open.pop()!);
      continue;
    }

    if (name === 'a') {
      const href = safeUrl(attribute(attrs ?? '', 'href') ?? '', { relative: false });
      if (!href) {
        // Its text stays, with no tag of its own.
        open.push(NO_LINK);
        continue;
      }
      out.push(`<a href="${escapeAttr(href)}">`);
    } else {
      out.push(`<${name}>`);
    }
    open.push(name);
  }

  while (open.length > 0) close(open.pop()!);

  function close(name: string) {
    if (name !== NO_LINK) out.push(`</${name}>`);
  }

  return out
    .join('')
    .replace(/(<br>)+$/, '')
    .trim();
}

/** The text of inline HTML, without marks. */
export function inlineText(html: string): string {
  return decodeEntities(html.replace(/<br>/g, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

/** Plain text (a paste) as inline HTML: lines become `<br>`. */
export function textToInline(text: string): string {
  return escapeText(text).replace(/\r?\n/g, '<br>');
}
