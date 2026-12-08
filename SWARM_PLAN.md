## @worker-1 · Aktivní katalog a usazení znaku

- `src/flags/v8/catalog.ts`
- `src/flags/generate-v8.ts`
- `tests/flags-v8-design.test.ts`

```ts
type ApprovedSymbolId = 'star' | 'crescent' | 'sun' | 'fleur-de-lis' | 'rose' | 'eagle' | 'snowflake' | 'cyclone' | 'maple-leaf' | 'olive-branch' | 'wheat-sheaf' | 'lotus' | 'acorn' | 'cactus' | 'tulip' | 'clover' | 'dove' | 'swan' | 'raven' | 'rooster' | 'nautilus' | 'comet' | 'estoile' | 'spiral-galaxy' | 'greek-cross' | 'maltese-cross' | 'cross-pattee' | 'cross-fleury' | 'cross-potent' | 'celtic-cross' | 'cross-of-lorraine' | 'cross-bottony' | 'cross-moline' | 'brigid-cross' | 'sickle' | 'wheel' | 'axe' | 'pickaxe' | 'gear' | 'key' | 'scales' | 'shears' | 'anchor' | 'compass-rose' | 'sextant' | 'astrolabe' | 'tower' | 'gate' | 'bridge' | 'column' | 'obelisk' | 'dome' | 'pyramid' | 'aqueduct' | 'crown' | 'shield' | 'sword' | 'chalice' | 'torch' | 'gonfalon' | 'trident' | 'cinquefoil' | 'gothic-quatrefoil' | 'bar-knot';
type PlacementMode = 'baseline' | 'candidate';
declare function generateFlagV8(seed: V8Seed, size: FlagSize, mode?: PlacementMode): Promise<V4Design>;
```

- Jediný zdroj aktivních ID je schválených 64 z 130 (42 běžných, 3 historické, 19 dříve mimo oba výběry). Eviduj konkrétní kresby. Pro každé ID dolož dosažitelný seed běžnou produkční cestou. Ponech dostupné i čistě geometrické vlajky.
- Použij stávající konstrukce, palety a kontroly. Pro nové návrhy vybírej znak podle proporcí siluety, využitelného prostoru po okrajích a čitelnosti při 32 px. Ověř kotvu na průsečíku, širokou ratolest v panelu, krajní poměry 1:4 a 4:1, kontrast a zákaz nadbytečného lemu i u rezerv.
- Výchozí režim je candidate. Pouze pro slepý test poskytni baseline se stejnými 64 ID, paletami a konstrukčními pravidly, ale s dosavadním způsobem výběru a usazení. Sdílej existující geometrii a používej reprodukovatelné vstupy.

## @worker-2 · Pestrost kompozic a výběr návrhů

- `src/flags/structure.ts`
- `src/flags/batch.ts`
- `src/flags/preferences/review.ts`
- `src/app/random-v4.ts`
- `tests/flags-v8-diversity.test.ts`
- `tests/flag-review.test.ts`
- `tests/flag-review-historic.spec.ts`
- `tests/flags-v6.test.ts`

```ts
declare function compositionDistance(a: V4VisualSignature, b: V4VisualSignature): number;
declare function drawReviewRound(session: ReviewSession, signal?: AbortSignal, options?: DrawReviewRoundOptions): Promise<ReviewRound>;
```

- U nové edice porovnávej průběh hranic polí, jejich plochy a polohu i velikost hlavního motivu. Přiděl podobné skóre přebarvené či přeznačené kopii, rozliš odlišná dělení i v jedné rodině. Navazuj na stávající podpisy struktur. Historické dávky a explicitní Apply musejí zůstat reprodukovatelné.
- Zapoj do startu, Generate, následných karet dávky a nových hodnoticích devítek včetně rezerv. Hledej pestré kandidáty v omezeném rozpočtu, teprve mezi nimi u Generate použij stávající osobní profil. Nové hodnoticí devítky losuj nezávisle na hlasech. Historická trojice může přijít přirozeně i vůbec, bez povinného minima. Zachovej rušení a stabilitu prefixů dávek.
- Na nejméně 30 pevných devítkách vykresli také neutrální náhledy bez znaků. Porovnej četnost blízkých dvojic před a po při stejném katalogu a rozpočtu, v kole i napříč sousedními koly. Dolož pokles opakování, pokrytí všech devíti rodin, četnost rezerv, čas a úspěšné dokončení. Kontroluj konkrétní podobné a odlišné dvojice nezávisle na novém skóre.

## @worker-3 · Replay, integrace a uložené hlasy

- `src/flags/seed.ts`
- `src/flags/generate-v6.ts`
- `src/app/FlagControls.tsx`
- `src/app/useFlagWorker.ts`
- `src/app/review-store.ts`
- `tests/flags-v8-replay.test.ts`
- `tests/flags.spec.ts`
- `tests/flag-preference-export.test.ts`
- `CONTEXT.md`

```ts
type V8Seed = Readonly<{ version: 'v8'; value: string }>;
declare function generateModernFlag(seed: ModernSeed, size: FlagSize): Promise<V4Design>;
```

- Připoj samostatnou edici v8 k parsování, hashování, vykreslení a efektům. Stejný nový seed musí reprodukovat kartu přes Apply, náhled, ploché SVG i PNG. Ověř staré seedy v1–v7 včetně vlajky s vyřazeným znakem. V katalogu /symbols zůstává archiv všech 130 ID.
- Společně s kontraktem @worker-2 ověř validaci, obnovení rozehraného kola, nové potvrzení a export smíšené relace v4–v8. Zachovej potvrzené hlasy, původní otisky a funkční osobní profil. Testuj na izolované relaci včetně starší oblíbené vlajky s vyřazeným znakem.
- Po integraci spusť typovou kontrolu, jednotkové a dotčené prohlížečové testy. Do CONTEXT.md zapiš skutečné chování, výsledky a reprodukční příkazy. Pravidla v AGENTS.md už odkazují na tento soubor.

## @worker-4 · Slepé porovnání deseti dvojic

- `src/main.tsx`
- `src/App.tsx`
- `src/app/FlagComparison.tsx`
- `src/app/flag-comparison.css`
- `src/flags/preferences/comparison.ts`
- `tests/flag-comparison.spec.ts`

```ts
type PairVote = 'left' | 'right' | 'neither';
type ComparisonPair = Readonly<{ left: V8Seed; right: V8Seed; baselineSide: 'left' | 'right' }>;
declare function drawComparisonPairs(studySeed: string): Promise<readonly ComparisonPair[]>;
```

- Přidej dostupnou podstránku pro deset párů baseline/candidate se stejným katalogem, paletovou politikou, rozměry, plochým zobrazením a srovnatelným rozpočtem. Před hlasováním urči vstupy i skryté náhodné strany. Kontrola používá dosavadní výběr kompozic, kandidát nové řazení a usazení. Osobní profil použij stejně na obou stranách nebo jej pro obě vypni.
- Uživatel vybírá, kterou vlajku by si stáhl, případně žádnou. Do odhalení skryj označení edic a seedy. Rozehraný test obnov ve stejném pořadí a se stejnými obrázky. Ulož verzi režimu, seedy, přiřazení stran a hlasy odděleně od Rate Flags, aby šlo zopakovat i baseline.
- Po dokončení ukaž počty pro původní, nový a žádný návrh, odhal dvojice a nabídni export výsledků. Ověř klávesnici, mobil, reload i opakované potvrzení. Deset dvojic je první uživatelská zpětná vazba, výsledek nech na skutečném hlasování.
