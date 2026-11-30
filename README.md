# potok sajt

Sajt grupe, nalik WordPress-u: Potok aplikacija koju donosi šablon **Sajt** u meniju „Kreiraj podgrupu“. Urednici i admini grupe upravljaju menijima, rasporedom, temama, člancima i stranicama, a posetioci (članovi, prijavljeni nečlanovi i, uz prekidač „Opis vidljiv i bez prijave“, ljudi bez naloga) čitaju. Napravljena je po šablonu [potok-vite](https://github.com/aberged/potok-vite/tree/align-alt-descriptions): Vite, TypeScript, Tailwind, daisyUI sa prefiksom `d-` i lit-html.

Kako je složena (u potok-ide su pozivi iz `GroupLive.Show.AppApi`):

- **rubrike** su podgrupe podgrupe `.site` grupe sajta, koju Potok pravi uz šablon, kao što Feed dobija `.feed`; aplikacija ih pravi sa `createChild({under: ".site", editorsOnly: true})`, a `.site` sama napravi samo kad je nema: podgrupe u njih dodaju samo oni koji smeju da menjaju grupu, pa članovi ne mogu da ubace svoje grupe među članke;
- **članci i stranice** su podgrupe rubrika (`under` sa id-jem rubrike, dva nivoa ispod grupe sajta): imaju svoj čet (komentari), reakcije i karticu linka, a nacrt je grupa koja nasleđuje samo urednike i admine (`inheritRoleKeys`), pa nacrt vide svi urednici, a datum objave dobija tek kad se otvori;
- tekst članka je opis njegove grupe: HTML napravljen iz blokova, koji Potok prečišćava (`data-potok-block` kaže šta je koji blok), a sami blokovi putuju u komentaru `<!--potok-site …-->` na početku, koji čitaoci ne dobijaju;
- **podešavanja sajta** (teme, meniji, početna, vidžeti, uloge urednika) su konfiguracija aplikacije (`getConfig`, `saveConfig`) sa `public: true`, pa je čita svako ko otvori sajt;
- adresa prati stranicu (`?at=<grupa>`), a svaka stranica je korak istorije pretraživača (`linkGroup(id, {push: true})`, `onLinkedGroupChange`), pa dugme Nazad radi kao na svakom sajtu;
- pretraga (`searchSubgroups` sa `root: ".site"`), premeštanje članka u drugu rubriku (`moveChild`) i zakazana objava (`publishAt`) idu preko servera;
- slova služi Potok (`/fonts/site/fonts.css`), pa pregledači posetilaca ne pitaju nikog drugog.

## Brzi start

```sh
npm install
npm run dev      # lokalno, na portu 5181, uz dev mock potok API-ja
npm test
npm run build    # tsc + vite build → dist/potok-build.html, uz proveru veličine (do 350 KB)
```

Posle builda kopija ide u potok-ide `priv/apps/sajt.html` (samo ta jedna izrada, pa `mix potok.app_builds`), a „Osveži na najnoviju“ je donosi postojećim sajtovima.

U dev režimu:

- `?seed=site` puni dev mock primerom sajta (rubrike, članci, stranice, meniji), `?seed=empty` počinje bez sajta, za čarobnjak;
- `?theme=blog` (ili `novine`, `portal`, `vizitkarta`) uz `?seed=site` bira temu primera;
- `?viewer=guest` (i ostali gledaoci dev mock-a) i `?lang=en` ili `?lang=sr-Cyrl`.

## Šta ume

- **Sajt**: zaglavlje sa logom i menijem (padajući nivo, fioka na telefonu), početna od blokova (istaknuto, najnovije, sadržaj stranice, tekst, galerija, pločice, poziv na akciju), rubrike kao lista, mreža ili kartice sa „Starije“, članak sa naslovnom slikom, reakcijama, deljenjem, komentarima i susednim člancima, stranice, pretraga, bočna traka i podnožje sa vidžetima.
- **Teme**: Novine, Blog, Portal i Vizitkarta, uz boje (posebno za tamnu temu, uz proveru kontrasta), slova, veličinu, širinu, zaobljenje, raspored zaglavlja, bočnu traku i kolone podnožja; svetla i tamna prate Potok.
- **Uređivanje**: traka za urednike nad sajtom, kontrolna tabla (članci po rubrikama sa stanjem nacrt, zakazano, objavljeno), blok editor (pasus, naslov, lista, citat, slika, galerija, video, dokumenti za preuzimanje (`uploadDocument`), dugme, slika sa naslovom, kolone, tabela, istaknuto, razdelnik, kod, HTML; „/“ i „+“ za blok, Enter i Backspace kao u tekstu), objava za sve, za članove ili u zadato vreme, vraćanje u nacrt, premeštanje, prilagođavanje izgleda sa živim pregledom i čarobnjak pri prvom otvaranju.

## Licenca

[MIT](LICENSE). Ikone su Heroicons ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
