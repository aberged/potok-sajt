import './dev-theme.css';

// Dev only: a site to look at without a Potok server. `?seed=site` fills the
// dev mock (src/potok-dev.ts) with sections, articles and pages and a config;
// `?seed=empty` leaves a public group without a site, for the setup; nothing
// changes what is there. `?lang=en` or `?lang=sr-Cyrl` sets the language and
// `?viewer=guest` (the mock's) shows the site as a guest.

import { encodeDoc, renderBlocks, type Block } from './model/blocks';
import { SITE_GROUP, starterConfig, themeSettings, type SiteConfig } from './model/config';
import type { PotokChild } from './potok';

const PICTURE = (seed: number) => `https://picsum.photos/seed/potok${seed}/960/600`;

function child(id: number, name: string, extra: Partial<PotokChild> = {}): PotokChild {
  const now = new Date(Date.now() - (200 - id) * 3_600_000).toISOString();
  return {
    id,
    name,
    description_html: null,
    app_description: null,
    uses_api: false,
    picture_url: PICTURE(id),
    has_picture: false,
    is_public: true,
    inherits_members: true,
    creator_id: 1,
    inserted_at: now,
    published_at: now,
    last_value_at: null,
    comment_count: 0,
    reactions: [],
    can_react: true,
    description: '',
    description_format: 'html',
    can_edit: true,
    inherit_role_keys: [],
    member_count: 12,
    updated_at: now,
    key: null,
    lat: null,
    lng: null,
    pin: null,
    parent_id: 1,
    for_guests: true,
    public_chat: false,
    publish_at: null,
    publish_failure: null,
    ...extra,
  };
}

function article(id: number, parent: number, name: string, blocks: Block[], extra: Partial<PotokChild> = {}): PotokChild {
  const description = encodeDoc({ kind: 'article', blocks, excerpt: '' });
  return child(id, name, { parent_id: parent, description, description_html: renderBlocks(blocks), comment_count: id % 4, ...extra });
}

const p = (id: string, text: string): Block => ({ id, type: 'paragraph', text });

export function seedDevSite() {
  const params = new URLSearchParams(location.search);
  const lang = params.get('lang');
  if (lang) document.documentElement.lang = lang;
  const seed = params.get('seed');
  if (!seed) return;

  for (const key of Object.keys(localStorage)) if (key.startsWith('potok-dev:') || key.startsWith('sajt:')) localStorage.removeItem(key);
  localStorage.setItem('potok-dev:group', JSON.stringify({ name: 'MZ Topolik', is_public: true, for_guests: true }));
  if (seed === 'empty') return;

  // The sections in the site's `.site`, as Potok's kind makes it.
  const siteGroup = child(100, SITE_GROUP);
  const sections = [
    child(101, 'Stranice', { parent_id: 100 }),
    child(102, 'Vesti', { parent_id: 100 }),
    child(103, 'Sport', { parent_id: 100 }),
  ];

  const news = [
    article(110, 102, 'Čišćenje obale u subotu', [
      p('a1', 'U subotu od <b>9 časova</b> čistimo obalu reke, od mosta do kupališta. Rukavice i kese obezbeđuje mesna zajednica.'),
      { id: 'a2', type: 'image', src: PICTURE(110), alt: 'Obala reke', caption: 'Obala posle prošle akcije', align: 'wide', link: '' },
      p('a3', 'Okupljanje je kod spomenika. Ponesite vodu i dobro raspoloženje.'),
      { id: 'a4', type: 'buttons', items: [{ label: 'Prijavi se', url: 'https://potok.rs' }] },
    ], { has_picture: true, reactions: [{ emoji: '👍', count: 4, mine: false }] }),
    article(111, 102, 'Novo radno vreme doma zdravlja', [
      p('b1', 'Od ponedeljka dom zdravlja radi od 7 do 20 časova, a subotom od 8 do 14.'),
      { id: 'b2', type: 'table', header: true, rows: [['Dan', 'Vreme'], ['Radnim danom', '7–20'], ['Subota', '8–14']] },
    ]),
    article(112, 102, 'Zbor građana: budžet za 2027.', [
      { id: 'c1', type: 'callout', text: 'Zbor je u četvrtak u 18 časova u sali mesne zajednice.' },
      p('c2', 'Na dnevnom redu su predlozi za uređenje parka i nova rasveta u ulici Lipa.'),
      { id: 'c3', type: 'quote', text: 'Svaki glas se računa.', cite: 'Savet MZ' },
    ], { has_picture: true }),
    article(113, 102, 'Nacrt: plan za zimu', [p('d1', 'Još se piše.')], { is_public: false, inherit_role_keys: ['admin'], published_at: null }),
  ];

  const sport = [
    article(120, 103, 'Turnir u malom fudbalu', [
      p('e1', 'Prijave ekipa do kraja meseca. Igra se na terenu kod škole.'),
      { id: 'e2', type: 'gallery', look: 'cards', images: [{ src: PICTURE(121), alt: '', caption: 'Finale' }, { src: PICTURE(122), alt: '', caption: 'Publika' }] },
    ], { has_picture: true }),
  ];

  const pages = [
    child(130, 'O nama', {
      parent_id: 101,
      description: encodeDoc({ kind: 'page', blocks: [p('f1', 'Mesna zajednica Topolik okuplja stanare šest ulica uz reku.'), { id: 'f2', type: 'columns', columns: [[p('f3', '<b>Savet MZ</b><br>Sastaje se svakog prvog utorka.')], [p('f4', '<b>Kancelarija</b><br>Radnim danom 9–15.')]] }], excerpt: '' }),
    }),
    child(131, 'Kontakt', { parent_id: 101, description: encodeDoc({ kind: 'page', blocks: [p('g1', 'Piši nam na <a href="mailto:mz@example.rs">mz@example.rs</a>.')], excerpt: '' }) }),
  ];
  for (const page of pages) page.description_html = renderBlocks((JSON.parse(/^<!--potok-site (\{[\s\S]*?\})-->/.exec(page.description!)![1]) as { blocks: Block[] }).blocks);

  localStorage.setItem('potok-dev:children', JSON.stringify([siteGroup]));
  localStorage.setItem('potok-dev:subgroups', JSON.stringify({ [SITE_GROUP]: sections, Stranice: pages, Vesti: news, Sport: sport }));

  const config: SiteConfig = starterConfig({
    title: 'MZ Topolik',
    theme: (params.get('theme') as SiteConfig['theme']['id']) || 'novine',
    editorRoles: [],
    pages: 101,
    articles: 102,
    words: { welcome: 'Vesti, zborovi i akcije našeg kraja.', news: 'Sve vesti', about: 'Mesna zajednica Topolik.', latestTitle: 'Najnovije', home: 'Početna', newsMenu: 'Vesti' },
  });
  config.theme = { ...themeSettings(config.theme.id) };
  config.sections.push({ id: 103, kind: 'articles', style: 'grid', perPage: 12 });
  config.menus.main.push(
    { id: 'm3', label: 'Sport', target: { type: 'section', id: 103 }, children: [] },
    { id: 'm4', label: 'O nama', target: { type: 'item', id: 130 }, children: [{ id: 'm5', label: 'Kontakt', target: { type: 'item', id: 131 }, children: [] }] },
  );
  config.home.push({ id: 'h3', type: 'tiles', title: 'Brzo', items: [{ label: 'Kontakt', text: 'Piši nam', target: { type: 'item', id: 131 } }, { label: 'Sport', text: 'Turniri i treninzi', target: { type: 'section', id: 103 } }] });
  config.sidebar = [
    { id: 's1', type: 'search', title: '' },
    { id: 's2', type: 'latest', title: 'Najnovije', section: 'all', count: 5 },
    { id: 's3', type: 'sections', title: 'Rubrike' },
  ];

  localStorage.setItem('potok-dev:config:default', JSON.stringify({ id: 1, revision: 1, data: config, updated_at: new Date().toISOString() }));
}
