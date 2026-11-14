# SWARM_PLAN.md

## `@worker-1`

- `src/flags/v4/palette.ts`
- `tests/flags-v4-palette.test.ts`

```ts
type V4ColorCount = 2 | 3 | 4 | 5;
type V4ColorRole = 'field' | 'secondary' | 'motif' | 'accent' | 'trim';
type V4ColorPair = readonly [V4ColorRole, V4ColorRole];
type V4Palette = Readonly<Partial<Record<V4ColorRole, string>>>;
type V4PaletteRequest = Readonly<{
  roles: readonly V4ColorRole[];
  neighbors: readonly V4ColorPair[];
  focalPairs: readonly V4ColorPair[];
}>;

declare function createV4Palette(
  request: V4PaletteRequest,
  rng: Xoshiro128StarStar,
): V4Palette;
```

- Losuj vztahy mezi barvami v OKLCH. Střídej tmavé a světlé pole, klidnější příbuzné odstíny a výraznější kontrastní dvojice. Akcent a lem mají menší plochu. Výsledné odstíny převeď deterministicky do sRGB `#rrggbb` pro SVG i PNG. [W3C CSS Color 4](https://www.w3.org/TR/css-color-4/)
- Po převodu ověř rozlišitelnost sousedních polí a ≥ 3:1 pro ohnisko nebo znak proti každému bezprostřednímu pozadí. Viditelné role mají různé barvy. Použij omezený počet pokusů a ověřenou náhradní paletu pro stejný počet rolí. [W3C Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- Testuj determinismus, kontrast po zaokrouhlení, všechny počty barev a funkčnost náhradní palety. Fixuj pravidla převodu a zaokrouhlení pro reprodukovatelné seedy.

## `@worker-2`

- `src/flags/v4/compositions.ts`
- `tests/flags-v4-compositions.test.ts`

```ts
type V4Shape = {
  [Kind in FlagLayer['kind']]: Omit<Extract<FlagLayer, { kind: Kind }>, 'fill'> & {
    readonly role: V4ColorRole;
  };
}[FlagLayer['kind']];
type V4Layout = Readonly<{
  compositionId: string;
  family: string;
  size: FlagSize;
  shapes: readonly V4Shape[];
  palette: V4PaletteRequest;
}>;
type V4LayoutRecipe = (size: FlagSize) => V4Layout;
type V4Composition = Readonly<{
  id: string;
  family: string;
  colorCounts: readonly V4ColorCount[];
  sample: (colorCount: V4ColorCount, rng: Xoshiro128StarStar) => V4LayoutRecipe;
}>;

declare const V4_COMPOSITIONS: readonly V4Composition[];
```

- Definuj kompozice po rodinách a parametrizuj viditelné vlastnosti, např. hloubku klínu, šířku kříže, polohu pruhu nebo velikost pole. Připrav alespoň osm kompozic použitelných bez znaku napříč nejméně čtyřmi rodinami. Zahrň třeba dělené pole s klínem od žerdi, posunutý příčný pruh a diagonální dělení s lemem. Varianty musí být rozlišitelné v malém náhledu.
- Jedno ohnisko, souvislé pozadí, omezený počet polí. Umísti znak podle volné plochy a sousedních barev. Využij existující katalog a sloty, přidej vybraná uspořádání jednoho znaku či rytmického opakování stejné siluety. Přizpůsob geometrii rozsahu 1:4 až 4:1 ze stejného receptu. Zaokrouhluj sdílené hrany společně a souvislé pole stav na celoplošné podkladové vrstvě.
- Barvy se počítají z opravdu viditelných rolí. Testuj krytí plochy, čitelnost znaku při rasterizaci na 32 px v jeho slotu, viditelné rozestupy a validní tvary na krajních poměrech. Na kontaktním archu označ mezery, které by později vyřešily nové znaky. [Good Flag, Bad Flag](https://www.nava.org/good-flag-bad-flag)

## `@worker-3`

- `src/flags/generate-v4.ts`
- `src/flags/v4/quality.ts`
- `src/flags/v4/national-patterns.ts`
- `tests/flags-v4.test.ts`

```ts
type V4VisualSignature = Readonly<{
  fieldSamples: readonly string[];
  motifs: readonly Readonly<{ id: SymbolId; box: Box; fill: string }>[];
}>;
type V4Design = V3Design & Readonly<{ visualSignature: V4VisualSignature }>;

declare function generateFlagV4(seed: V4Seed, size: FlagSize): Promise<V4Design>;
declare function createVisualSignature(design: FlagDesign): V4VisualSignature;
declare function compareV4Visuals(a: V4VisualSignature, b: V4VisualSignature): number;
declare function areV4VisualsSimilar(a: V4VisualSignature, b: V4VisualSignature): boolean;
declare function matchesNationalPattern(signature: V4VisualSignature): boolean;
```

- Odvozuj volby pro počet barev, kompozici a paletu odděleně ze seedu. Výchozí váhy pro 2/3/4/5 skutečně viditelných barev jsou 42/45/11/2 %. Mezi způsobilými kompozicemi vyvažuj rodiny, aby velká rodina šablon nepřebrala většinu losování. V omezeném počtu pokusů vyber první čitelný návrh pro vylosovaný počet barev. Rezervní recept musí projít stejnými kontrolami včetně podobnosti se státními vzory.
- Podpis sestav na kanonickém 3:2 z viditelných polí na pravidelné mřížce a z normalizované polohy, velikosti, identity a barvy motivů. Porovnávej tvary i percepční vzdálenost barev. Katalog státních vzorů odvoď z doložených barev, struktur a tolerancí proporcí. Začni u jednoduchých trikolór, bikolór a křížů. Vzdálenost 0 znamená shodu. Vynech těsné shody, dovol zřetelně odlišné varianty a testuj obojí.
- Vyber recept na 3:2 a vyrenderuj jej v požadovaném rozměru. Testuj opakovatelnost, vlastnosti při změně poměru stran a výběr dalšího kandidáta po odmítnutí.

## `@worker-4`

- `src/flags/seed.ts`
- `src/flags/batch.ts`
- `src/app/useFlagWorker.ts`
- `tests/flags-compat.test.ts`
- `tests/flags-v4-batch.test.ts`

```ts
type V4Seed = Readonly<{ version: 'v4'; value: string }>;

declare function parseSeed(input: string): SeedResult;
declare function createRandomSeed(version?: 'v2' | 'v3' | 'v4'): string;
```

- Přidej `V4Seed` do `Seed`, explicitní prefix `v4:`, NFC a limit 1–256 UTF-8 bajtů obsahu. Generuj 128bitové náhodné seedy a odděl hash jmenným prostorem verze. Zachovej dosavadní význam seedu bez prefixu i výchozí návrat `createRandomSeed()`.
- Doplň `v4` do odvození seedu látky. Ověř, že stejné uložené seedy `v1–v3` dál dávají původní SVG a pořadí karet. Stávající kompatibilitní otisky ponech jako pevné regresní testy.

```ts
declare function deriveV4BatchSeed(root: V4Seed, candidate: number): Promise<V4Seed>;

declare function generateFlagBatch(
  request: BatchRequest,
  describeLegacy: (seed: number) => Promise<LegacyLayout>,
  signal?: AbortSignal,
  options?: BatchSearchOptions,
): AsyncIterable<BatchFlag>;
```

- Pro kořen `v4` odvozuj další karty v prostoru `v4`. První karta odpovídá kořenu. Dávka upřednostní různé rodiny, znaky a barvy, vynechá blízké vizuální shody a má omezený počet pokusů i vlastní deterministickou rezervu. Při vyčerpání oznam chybu dávky. K položce `BatchFlag` přidej volitelný `visualSignature?: V4VisualSignature` pro `v4`.
- Zachovej postupné zobrazování a zrušení přes `AbortSignal`. Ověř prefixy pro počty 1–10, nové použití libovolného zobrazeného seedu přes Apply a stabilní výběr kandidátů při změně rozměru. Historie aplikace nemění výsledek explicitního seedu.

## `@worker-5`

- `src/App.tsx`
- `src/app/FlagControls.tsx`
- `src/app/random-v4.ts`
- `tests/flags.spec.ts`
- `scripts/bench-flags-v4.mjs`
- `benchmarks/V4-QUALITY.md`
- `AGENTS.md`

```ts
declare function selectRandomV4Seed(
  recent: readonly V4VisualSignature[],
  signal?: AbortSignal,
): Promise<V4Seed>;
```

- Výchozí vlajka a Generate používají `v4`. Pro Generate porovnej nejvýše osm kořenových kandidátů s posledními 64 zobrazenými `v4` kartami v paměti aktuální relace. Vezmi první dostatečně odlišný, jinak nejvzdálenější. Zobraz skutečně vybraný seed.
- Apply, novější Generate a ukončení komponenty zruší starší výběr. Zachovej průběžný stav, stabilní lištu galerie, SVG/PNG export a volbu látky. Ověř náhodný `v4`, opakování přes Apply i export a zachovej testy starších verzí.

```ts
declare function benchmarkV4Quality(sampleCount: number): Promise<void>;
```

- Porovnej 100 000 pevných seedů každé verze při 768×512 ve stejných blocích po 50. Vykaž četnost přesných shod v celém vzorku, vizuálních shod ve stejných blocích, státních vzorů a počtů barev. U přesných shod počítej podíl shodných dvojic, u vizuálních podíl bloků s alespoň jednou shodou. Pro obě verze použij stejný podpis a práh. Cíl je nejméně 10× nižší četnost přesných a 3× nižší četnost vizuálních shod oproti `v3`.
- Sestav při stejné velikosti zaslepené kontaktní archy `v3` a `v4` s předem zvoleným vzorkem. Zkontroluj siluetu, dominantní motiv, čitelnost a podobnost se státními vlajkami. Přilož ukázky včetně hraničních shod, změř čas do první vlajky a celé dávky a spusť typy, lint, unit testy a produkční Playwright v Chromiu i WebKitu.
- Po integraci doplň `AGENTS.md` o pravidla `v4`, testy, zdroje motivů a postup měření. Z katalogu použij jen položky s doloženým původem a podmínkami použití z `ASSET_CREDITS.md`.
