import { describe, expect, it } from 'vitest';
import { decodeDoc, emptyBlock, encodeDoc, fileKind, fileLabel, hashOf, renderBlocks, sizeText, type Block } from './blocks';
import { draftRoles, isSetUp, normalize, starterConfig } from './config';
import { inlineText, safeUrl, sanitizeInline } from './inline';
import { colors, contrast, contrastWarnings, themeStyle } from './themes';
import { themeSettings } from './config';

// What potok-ide keeps of a description (lib/potok_ide_web/rich_content_scrubber.ex),
// as FeedCreator's src/sanitizer.test.ts holds it: a block that breaks these
// rules looks right in the editor and loses its look for readers.
const STYLED_TAGS = new Set(
  `abbr article b blockquote caption code dd del details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 i kbd li mark
   ol p pre s section small span strong sub summary sup table tbody td th thead tr u ul`.split(/\s+/),
);

const VALUED_ATTRIBUTES = new Map([
  ['div data-potok-gallery', new Set(['slides', 'cards', 'cinema', 'polaroid'])],
  ['div data-potok-block', new Set(['button', 'buttons', 'columns', 'column', 'cover', 'callout', 'wide', 'full', 'left', 'right'])],
  ['p data-potok-block', new Set(['button', 'callout', 'wide', 'full'])],
  ['figure data-potok-block', new Set(['cover', 'wide', 'full', 'left', 'right'])],
  ['ul data-potok-block', new Set(['files'])],
]);

const PLAIN_TAGS = new Map([
  ['a', new Set(['href', 'target', 'rel', 'name', 'title'])],
  ['img', new Set(['src', 'width', 'height', 'title', 'alt'])],
  ['video', new Set(['src', 'poster', 'controls', 'playsinline', 'preload', 'width', 'height', 'title'])],
  ['br', new Set()],
  ['hr', new Set()],
]);

function refusedMarkup(html: string): string[] {
  const refused: string[] = [];
  for (const [, name, attributes] of html.matchAll(/<([a-z][a-z0-9]*)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*>/g)) {
    const plain = PLAIN_TAGS.get(name);
    if (!plain && !STYLED_TAGS.has(name)) refused.push(`<${name}>`);
    for (const [, attribute, value] of attributes.matchAll(/([a-z-]+)(?:="([^"]*)")?/g)) {
      const valued = VALUED_ATTRIBUTES.get(`${name} ${attribute}`);
      if (valued) {
        if (!valued.has(value ?? '')) refused.push(`${name} ${attribute}="${value}"`);
      } else if (!plain?.has(attribute)) refused.push(`${name} ${attribute}`);
    }
  }
  return refused;
}

const PICTURE = 'https://potok.rs/pictures/abc';

/** One of every block, every field filled. */
function everyBlock(): Block[] {
  return [
    { id: '1', type: 'paragraph', text: 'Tekst <b>jako</b> i <a href="https://a.rs">link</a>' },
    { id: '2', type: 'heading', level: 3, text: 'Naslov' },
    { id: '3', type: 'list', ordered: true, items: ['prva', 'druga'] },
    { id: '4', type: 'quote', text: 'Citat', cite: 'Ana' },
    { id: '5', type: 'image', src: PICTURE, alt: 'Most', caption: 'Foto', align: 'right', link: 'https://a.rs' },
    { id: '6', type: 'gallery', look: 'polaroid', images: [{ src: PICTURE, alt: '', caption: 'Prva' }] },
    { id: '7', type: 'video', src: 'https://potok.rs/pictures/v', poster: PICTURE, caption: 'Snimak' },
    { id: '8', type: 'buttons', items: [{ label: 'Prijavi se', url: 'https://a.rs' }] },
    { id: '9', type: 'buttons', items: [{ label: 'A', url: 'https://a.rs' }, { label: 'B', url: 'mailto:a@b.rs' }] },
    { id: '10', type: 'separator' },
    { id: '11', type: 'table', header: true, rows: [['Dan', 'Sat'], ['Pon', '10']] },
    { id: '12', type: 'columns', columns: [[{ id: 'c1', type: 'paragraph', text: 'Levo' }], [{ id: 'c2', type: 'image', src: PICTURE, alt: '', caption: '', align: 'full', link: '' }]] },
    { id: '13', type: 'code', text: 'a < b' },
    { id: '14', type: 'callout', text: 'Važno' },
    { id: '15', type: 'cover', src: PICTURE, alt: 'Reka', text: 'Leto na reci' },
    {
      id: '16',
      type: 'files',
      items: [
        { url: 'https://potok.rs/pictures/z1', label: 'Zapisnik sa I zbora', name: 'zapisnik-1.pdf', size: 432_400, kind: 'PDF' },
        { url: 'https://potok.rs/pictures/z2', label: '', name: 'Zapisnik II.docx', size: 2_516_582, kind: 'DOCX' },
      ],
    },
  ];
}

describe('blocks as HTML', () => {
  it('give only what the server keeps', () => {
    const html = renderBlocks(everyBlock());
    expect(refusedMarkup(html)).toEqual([]);
    for (const kind of ['button', 'buttons', 'columns', 'column', 'callout', 'cover', 'right', 'full']) {
      expect(html).toContain(`data-potok-block="${kind}"`);
    }
    expect(html).toContain('data-potok-gallery="polaroid"');
    expect(html).toContain('<pre><code>a &lt; b</code></pre>');
    expect(html).toContain(
      '<ul data-potok-block="files"><li><a href="https://potok.rs/pictures/z1">Zapisnik sa I zbora</a> <small>PDF · 422 KB</small></li>' +
        '<li><a href="https://potok.rs/pictures/z2">Zapisnik II</a> <small>DOCX · 2,4 MB</small></li></ul>',
    );
  });

  it('name a document as a reader takes it in', () => {
    expect(sizeText(0)).toBe('');
    expect(sizeText(300)).toBe('1 KB');
    expect(sizeText(1_047_552)).toBe('1023 KB');
    expect(sizeText(1_048_576)).toBe('1,0 MB');
    expect(sizeText(20 * 1_048_576)).toBe('20,0 MB');
    expect(fileKind('Записник I збора.pdf')).toBe('PDF');
    expect(fileKind('bez-ekstenzije')).toBe('');
    expect(fileLabel('Zapisnik VI zbor.docx')).toBe('Zapisnik VI zbor');
  });

  it('leave out a document without an address or words', () => {
    const html = renderBlocks([
      {
        id: 'f',
        type: 'files',
        items: [
          { url: 'javascript:alert(1)', label: 'X', name: 'x.pdf', size: 1, kind: 'PDF' },
          { url: '/pictures/relative', label: 'Y', name: 'y.pdf', size: 1, kind: 'PDF' },
          { url: 'https://potok.rs/pictures/z', label: '', name: '', size: 1, kind: '' },
        ],
      },
    ]);
    expect(html).toBe('');
  });

  it('leave out empty blocks and unsafe addresses', () => {
    const html = renderBlocks([
      emptyBlock('paragraph'),
      { id: 'x', type: 'image', src: 'javascript:alert(1)', alt: '', caption: '', align: 'none', link: '' },
      { id: 'y', type: 'buttons', items: [{ label: 'X', url: 'javascript:alert(1)' }] },
    ]);
    expect(html).toBe('');
  });
});

describe('a description', () => {
  it('opens as the blocks it was written from', () => {
    const doc = { kind: 'article' as const, blocks: everyBlock(), excerpt: '' };
    const decoded = decodeDoc(encodeDoc(doc), 'html', 'page');
    expect(decoded.state).toBe('site');
    expect(decoded.doc).toEqual(doc);
  });

  it('carries the card text, cut between words', () => {
    const long = 'reč '.repeat(80);
    const description = encodeDoc({ kind: 'article', blocks: [{ id: '1', type: 'paragraph', text: long }], excerpt: '' });
    const meta = /<meta name="description" content="([^"]*)">/.exec(description)![1];
    expect(meta.length).toBeLessThanOrEqual(200);
    expect(meta.endsWith('…')).toBe(true);
  });

  it('keeps no comment end inside its marker', () => {
    const description = encodeDoc({ kind: 'page', blocks: [{ id: '1', type: 'paragraph', text: 'a --> b <!-- c' }], excerpt: '' });
    const comment = /^<!--([\s\S]*?)-->/.exec(description)![1];
    expect(comment).not.toContain('<');
    expect(comment).not.toContain('>');
    expect(decodeDoc(description, 'html', 'article').state).toBe('site');
  });

  it('changed by hand, opens as its HTML', () => {
    const description = encodeDoc({ kind: 'article', blocks: everyBlock(), excerpt: '' }).replace('<h3>Naslov</h3>', '<h3>Drugi naslov</h3>');
    const decoded = decodeDoc(description, 'html', 'article');
    expect(decoded.state).toBe('changed');
    expect(decoded.doc.blocks).toHaveLength(1);
    expect(decoded.doc.blocks[0]).toMatchObject({ type: 'html' });
    expect((decoded.doc.blocks[0] as { html: string }).html).toContain('Drugi naslov');
  });

  it('with a block a newer build wrote, opens as its HTML instead of breaking', () => {
    const html = '<p>Novo</p>';
    const marker = (blocks: unknown[]) => `<!--potok-site ${JSON.stringify({ v: 1, kind: 'article', blocks, excerpt: '', hash: hashOf(html) })}-->\n${html}`;

    const unknown = decodeDoc(marker([{ id: '1', type: 'timeline', events: [] }]), 'html', 'article');
    expect(unknown.state).toBe('changed');
    expect(unknown.doc.blocks).toEqual([expect.objectContaining({ type: 'html', html })]);

    const inColumns = decodeDoc(marker([{ id: '1', type: 'columns', columns: [[{ id: 'c', type: 'timeline' }]] }]), 'html', 'article');
    expect(inColumns.state).toBe('changed');
  });

  it('written elsewhere, opens as free text', () => {
    expect(decodeDoc('<p>x</p>', 'html', 'page')).toMatchObject({ state: 'free', doc: { kind: 'page', blocks: [{ type: 'html', html: '<p>x</p>' }] } });
    const markdown = decodeDoc('prvi\n\ndrugi', 'markdown', 'article');
    expect(markdown.doc.blocks.map((block) => block.type)).toEqual(['paragraph', 'paragraph']);
    expect(decodeDoc('', 'html', 'article').doc.blocks).toHaveLength(1);
  });

  it('hashes as FeedCreator does', () => {
    expect(hashOf(' <p>a</p>\r\n ')).toBe(hashOf('<p>a</p>'));
  });
});

describe('inline text', () => {
  it('keeps marks and links, and nothing else', () => {
    expect(sanitizeInline('<span style="color:red">a</span> <b>b</b> <script>x</script><a href="https://a.rs" onclick="y">c</a>')).toBe(
      'a <b>b</b> <a href="https://a.rs">c</a>',
    );
  });

  it('closes what it opens, and drops a link without an address', () => {
    expect(sanitizeInline('<b>a <i>b</b> c')).toBe('<b>a <i>b</i></b> c');
    expect(sanitizeInline('<a href="javascript:x">a</a> <strong>b</strong>')).toBe('a <strong>b</strong>');
  });

  it('turns blocks into line breaks and stray brackets into text', () => {
    expect(sanitizeInline('<div>a</div><div>b</div>')).toBe('a<br>b');
    expect(sanitizeInline('1 < 2 > 0')).toBe('1 &lt; 2 &gt; 0');
    expect(inlineText('a&nbsp;<b>b</b><br>c')).toBe('a b c');
  });

  it('takes addresses of the web, mail and Potok only', () => {
    expect(safeUrl('https://a.rs')).toBe('https://a.rs');
    expect(safeUrl('/pictures/x')).toBe('/pictures/x');
    expect(safeUrl('//evil.rs')).toBeNull();
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('/x', { relative: false })).toBeNull();
  });
});

describe('the config', () => {
  it('fills in whatever is missing or broken', () => {
    const config = normalize({ theme: { id: 'nope', accent: 'red', baseSize: 99 }, sections: [{ id: 5 }, { id: 5 }, { id: -1 }], menus: { main: [{ label: 'x', target: { type: 'url', url: '' } }] } }, 'MZ');
    expect(config.site.title).toBe('MZ');
    expect(config.theme.id).toBe('portal');
    expect(config.theme.accent).toBe('#0a5bc4');
    expect(config.theme.baseSize).toBe(16);
    expect(config.sections).toEqual([{ id: 5, kind: 'articles', style: 'cards', perPage: 12 }]);
    expect(config.menus.main).toEqual([]);
    expect(config.public).toBe(true);
  });

  it('starts a site with its sections, a hero and the newest articles', () => {
    const words = { welcome: 'Dobro došli', news: 'Vesti', about: 'O nama', latestTitle: 'Najnovije', home: 'Početna', newsMenu: 'Vesti' };
    const config = starterConfig({ title: 'MZ', theme: 'novine', editorRoles: ['urednik'], pages: 11, articles: 12, words });
    expect(isSetUp(config)).toBe(true);
    expect(config.sections.map((section) => section.kind)).toEqual(['pages', 'articles']);
    expect(config.home.map((block) => block.type)).toEqual(['hero', 'latest']);
    expect(normalize(JSON.parse(JSON.stringify(config)))).toEqual(config);
    expect(draftRoles(config)).toEqual(['admin', 'urednik']);
  });

  it('is not set up before its sections are there', () => {
    expect(isSetUp(null)).toBe(false);
    expect(isSetUp({ v: 1, sections: [] })).toBe(false);
  });
});

describe('themes', () => {
  it('read in both modes as they come', () => {
    for (const id of ['novine', 'blog', 'portal', 'vizitkarta'] as const) {
      for (const mode of ['light', 'dark'] as const) {
        expect(contrastWarnings(themeSettings(id), mode)).toEqual([]);
      }
    }
  });

  it('warn about a pale accent, and make the dark one lighter', () => {
    const theme = { ...themeSettings('portal'), accent: '#fff9c4' };
    expect(contrastWarnings(theme, 'light')).toContain('links');
    const dark = colors(themeSettings('portal'), 'dark');
    expect(contrast(dark.accent, dark.background)).toBeGreaterThan(contrast(themeSettings('portal').accent, dark.background));
    expect(themeStyle(themeSettings('blog'), 'light')).toContain("--site-body-font:'Literata'");
  });
});
