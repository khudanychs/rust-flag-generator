# SWARM_PLAN.md

## `@worker-1`

- `tsconfig.json`
- `tsconfig.tests.json`
- `package.json`
- `tests/flags.test.ts`

```ts
declare function verifyBaseline(): Promise<void>;
```

- Fáze A. Přenes existující necommitnuté `tests/flags.test.ts`, `tests/flags.spec.ts`, `playwright.config.ts` a změnu `.gitignore` do společného základu všech worktrees se zachováním aktuálních změn. Ověř výchozí stav z čistého checkoutu.
- Přidej do kořenového projektu striktní `tsconfig.tests.json` s typy `node`, knihovnami ES a DOM a zahrnutím testů i Playwright konfigurace. `pnpm typecheck` a produkční build musí kontrolovat i testy. `pnpm test` sestaví WASM, zkontroluje typy a spustí všechny `tests/*.test.ts`.
- Oprav zúžení typů pro `rising_sun`, `FlagLayer` a `Seed` pomocí ověření jejich diskriminantů, také před předáním do callbacku. Zachovej stávající runtime kontroly. Ulož stabilní SVG otisky seedů `2`, `10` a alespoň šesti existujících `v2:` seedů. Fáze B začíná po úspěšném typechecku, buildu a současných testech.

## `@worker-2`

- `src/flags/types.ts`
- `src/flags/symbols.ts`
- `src/flags/symbols-nature.ts`
- `ASSET_CREDITS.md`

```ts
type SymbolFamily = 'celestial' | 'crosses' | 'weather' | 'land-water' | 'plants'
  | 'birds' | 'land-animals' | 'sea-life' | 'tools' | 'navigation' | 'architecture' | 'heraldry';
type CatalogEntry = Readonly<{
  geometry: SymbolGeometry;
  family: SymbolFamily;
  label: string;
  slots: readonly ('small' | 'wide' | 'tall' | 'center')[];
  origin: 'original' | Readonly<{ url: string; author: string; license: 'CC0-1.0' | 'Public Domain'; changes: string }>;
}>;
type SymbolCatalog = Readonly<Record<string, SymbolGeometry>>;
type LegacySymbolId = 'star' | 'crescent' | 'sun' | 'mountain' | 'fleur-de-lis' | 'rose' | 'eagle';
declare const motifCatalog: Readonly<Record<LegacySymbolId, CatalogEntry>> & typeof natureSymbols & typeof heraldrySymbols;
type SymbolId = keyof typeof motifCatalog;
declare const flagSymbols: SymbolCatalog;
declare function assertUniqueSymbolIds(...collections: readonly Readonly<Record<string, CatalogEntry>>[]): void;
```

- Fáze B. Dodej nejméně 50 nových různých siluet ze skupin počasí, krajina a voda, rostliny, ptáci, suchozemská a vodní zvířata. Například blesk, vlna, dubový list, palma, sokol, lev, jelen, ryba a mušle. `motifCatalog` spojí původní znaky, `natureSymbols` a `heraldrySymbols` se zachováním doslovných typů klíčů. Duplicitní ID je chyba.
- Zachovej původních sedm geometrií a jejich ID beze změny. Nové znaky ukládej jako lokální jednobarevné SVG cesty s těsným `viewBox`. Do malých slotů zařaď pouze siluety čitelné při 32 px, detailnější znaky patří do větších slotů. Symboly se do SVG vkládají bez síťových požadavků.
- Zapiš původ a licenci každé převzaté grafiky přímo do katalogu. V kreditech popiš zdroje a pravidla pro přidávání. Ověř konkrétní soubor včetně vektorového zpracování. [Traceable Heraldic Art](https://www.heraldicart.org/source-info) · [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:SVG_coat_of_arms_elements_-_charges) · [Openclipart](https://openclipart.org/faq)

## `@worker-3`

- `src/flags/symbols-heraldry.ts`

```ts
type HeraldryCatalog<Id extends string> = Readonly<Record<Id, CatalogEntry>>;
```

- Fáze B. Dodej nejméně 50 dalších siluet z nebeských motivů, křížů, nástrojů, navigace, architektury a heraldiky. Povinné jsou samostatný srp, řecký a maltézský kříž, kotva, kompasová růžice, věž, brána, kolo a koruna.
- Exportuj `heraldrySymbols` s doslovnými klíči podle kontraktu `CatalogEntry` workera 2. Podobné siluety a pouhé barevné varianty se do minima počítají jednou. Sdílej seznam ID s workerem 2 před integrací. [Heraldické srpy](https://heraldicart.org/sickle/) · [Heraldické kříže](https://heraldicart.org/cross/)

## `@worker-4`

- `src/flags/seed.ts`
- `src/flags/generate-v3.ts`
- `src/flags/compositions.ts`

```ts
type V3Seed = Readonly<{ version: 'v3'; value: string }>;
type V3Design = Readonly<{
  flag: FlagDesign;
  compositionFamily: string;
  compositionId: string;
  motifIds: readonly SymbolId[];
  motifFamily: SymbolFamily | null;
}>;
declare function parseSeed(input: string): SeedResult;
declare function createRandomSeed(version?: 'v2' | 'v3'): string;
declare function generateFlagV3(seed: V3Seed, size: FlagSize): Promise<V3Design>;
```

- Rozšiř `Seed` o `V3Seed`. Explicitní `v3:` používá nový generátor. Holá čísla a historické textové seedy včetně `v2:` zachovají původní mapování. Ponech výchozí chování `createRandomSeed()` pro existující volání a aplikaci přepni na explicitní `v3`. `v3` přijímá 1–256 bajtů obsahu po ořezu a NFC.
- Generuj nejméně 18 kompozic z nejméně 8 strukturálních rodin. Zahrň dělené vlajky bez znaku, kříž přes pole, saltire, kanton s opakováním, klín, diagonální pruh, lemované pole a středový či žerďový znak. Každý aktivní motiv musí mít dosažitelnou kompozici. Typ slotu, hierarchie a orientace vychází z motivu a šablony. [NAVA Good Flag, Bad Flag](https://www.nava.org/good-flag-bad-flag)
- Generuj s vybranými paletami o 2–4 barvách a kontrastem motivu alespoň 3:1 proti plochám pod ním. Při změně rozměrů zachovej rodinu, motiv a paletu a přizpůsob geometrii bez ořezu i pro poměry 1:4 a 4:1. Mapování seedu, pořadí katalogu a voleb je stabilní.

## `@worker-5`

- `src/flags/batch.ts`

```ts
type BatchCountResult = { ok: true; count: number } | { ok: false; error: string };
type BatchRequest = Readonly<{ rootSeed: Seed; count: number; size: FlagSize }>;
type BatchFlag = Readonly<{ seed: Seed; seedLabel: string; svg: string }>;
declare function parseBatchCount(input: string): BatchCountResult;
declare function deriveBatchSeed(root: Seed, candidate: number): Promise<V3Seed>;
declare function generateFlagBatch(
  request: BatchRequest,
  describeLegacy: (seed: number) => Promise<LegacyLayout>,
  signal?: AbortSignal,
): AsyncIterable<BatchFlag>;
```

- Přijmi pouze celé číslo 1–10. První položka odpovídá samostatnému zadání seedu včetně `v1` a `v2`. Další kandidáty odvoď ze seedu a indexu přes hash s odděleným jmenným prostorem. Každý zobrazený seed musí samostatně reprodukovat svou vlajku. Vyšší počet zachová dosavadní prefix a pořadí.
- Odmítej shodnou kresbu bez ohledu na barvy a omez opakování hlavní kompozice a siluety. U deseti položek vyžaduj alespoň pět rodin kompozic a šest různých hlavních motivů. Po prvním prvku dej přednost dosud nepoužité rodině i motivu. Kresbu hodnoť při 3:2, aby změna rozměrů neměnila seedy v dávce.
- Hledání má pevnou horní mez a deterministickou rezervu ověřených seedů. V případě vyčerpání vrať chybu a zachovej dokončené položky. Mezi kandidáty respektuj zrušení. U čerstvé náhodné dávky použij nový náhodný `v3` kořen.

## `@worker-6`

- `src/App.tsx`
- `src/App.css`
- `src/FlagGallery.tsx`

```ts
type GalleryCard = BatchFlag & (
  { status: 'pending' } | { status: 'ready'; previewUrl: string } | { status: 'error'; message: string }
);
type FlagGalleryProps = Readonly<{
  cards: readonly GalleryCard[];
  pending: boolean;
  onPng: (flag: BatchFlag) => Promise<void>;
  onSvg: (flag: BatchFlag) => void;
  onRetry: (flag: BatchFlag) => void;
}>;
declare function FlagGallery(props: FlagGalleryProps): React.JSX.Element;
declare function App(): React.JSX.Element;
```

- Výchozí počet 1. Označené pole s numerickou mobilní klávesnicí přijme 1–10. `Generate` vytvoří novou náhodnou dávku. `Apply` nebo Enter zopakuje dávku ze zadaného seedu. Karty zobrazuj postupně v pořadí s vlastním seedem a stažením PNG/SVG.
- Použij responzivní mřížku s jedním sloupcem na úzkém telefonu a více sloupci podle dostupného místa. Při 320 px udrž čitelné ovládání, prostor mezi kartami, 44px dotykové cíle, viditelný fokus a zalomení dlouhých seedů. Stav dávky oznam jedním živým regionem.
- Pro ploché náhledy použij přímo SVG, efekty počítej v náhledovém rozlišení a PNG rasterizuj v cílovém rozlišení až na vyžádání. Omez souběh rasterizace na dvě úlohy, uvolňuj URL a ignoruj dokončení zastaralých úloh včetně exportu. Filtry a látku zachovej v PNG a SVG ponech ploché.

## `@worker-7`

- `tests/flags-v3.test.ts`
- `tests/flags.spec.ts`
- `playwright.config.ts`
- `README.md`

```ts
declare function verifyV3CatalogAndBatches(): Promise<void>;
```

- Fáze B. Testuj alespoň 100 odlišných siluet s licencemi nebo vlastním původem. U `v3:1` až `v3:4096` ověř dosažitelnost alespoň 100 symbolů a 18 kompozic, kontrast, rozměry a stabilitu. Porovnej kresby po odebrání barev, aby přebarvení nenafukovalo rozmanitost.
- Testuj počty 1 a 10, odmítnutí prázdné hodnoty, nuly, 11 a desetinných čísel. Ověř shodu prefixů, reprodukci každé karty ze seedu, strukturu všech deseti položek, ukončení výběru při vyčerpání kandidátů a zrušení rozpracované dávky.

```ts
declare function verifyResponsiveGallery(): Promise<void>;
```

- Zachovej dosavadní scénáře a přidej desktop Chromium a mobilní WebKit s profilem iPhonu. Ověř 320 px bez horizontálního posunu, klávesnici, dlouhý seed, deset karet, rychlou změnu dávky a správný PNG/SVG export i z poslední karty. Porovnej ploché PNG s rasterizovaným SVG a ověř efekty na nečtvercovém exportu.
- Přilož do test reportu snímky pevné desetikusové dávky na telefonu a desktopu, mřížku všech motivů při 32 a 96 px a při selhání Playwright trace. Projdi čitelnost siluet, přetékání a kompozice při ruční kontrole. [Playwright emulace](https://playwright.dev/docs/emulation)
- Po integraci aktualizuj README o počtu 1–10, verzích seedů, místním spuštění a instalaci Chromium i WebKit. Z čistého checkoutu ověř `pnpm typecheck`, `pnpm build`, `pnpm test` a `pnpm test:e2e` proti vývojové i produkční verzi.
