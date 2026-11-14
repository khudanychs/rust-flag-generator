# SWARM_PLAN.md

## `@worker-1`

- `src/App.tsx`
- `src/App.css`
- `src/app/FlagControls.tsx`
- `src/app/useFlagBatch.ts`
- `src/app/useFlagPreviews.ts`
- `src/app/useFlagExport.ts`
- `src/app/useFlagWorker.ts`
- `src/app/raster.ts`
- `src/app/gallery.css`

```ts
declare function App(): JSX.Element;
declare function FlagControls(props: FlagControlsProps): JSX.Element;
```

- App propojí ovládání, běh dávky, náhledy a galerii. Zachovej výchozí hodnoty, Apply/Enter, Generate, retry, živý region a stávající rozhraní galerie.
- Styly galerie a PNG dialogu přesuň do `gallery.css`. Zachovej pořadí kaskády, mobilní rozložení, fokus a dotykové cíle.

```ts
declare function useFlagWorker(): {
  describeLegacy(seed: number): Promise<LegacyLayout>;
  applyEffects(pixels: Uint8ClampedArray, size: FlagSize, effects: FlagEffects): Promise<Uint8ClampedArray>;
};
declare function useFlagBatch(options: FlagBatchOptions): FlagBatchState;
```

- Worker spouštěj při prvním `v1` či efektu. Zachovej cache legacy layoutů, přenos vlastněných bufferů, ukončení workeru a odmítnutí čekajících požadavků při chybě.
- Zachovej postupné doručování karet, zrušení běhu a ochranu před výsledky starého seedu, rozměrů nebo retry.

```ts
type FlagEffects = Readonly<{ fabric: boolean; filter: 'none' | 'grayscale' | 'invert' | 'vignette' }>;
type EnqueueRaster = <T>(priority: 'high' | 'normal', task: () => Promise<T>) => Promise<T>;
declare function createRasterLimiter(maxConcurrent: number): EnqueueRaster;
declare function useFlagPreviews(options: FlagPreviewOptions): FlagPreviewState;
declare function useFlagExport(options: FlagExportOptions): FlagExportActions;
```

- Sdílej jeden limit dvou rasterizací s prioritou exportu. Zachovej ploché SVG, náhledové rozlišení, cache rastru a původní rozměry všech PNG presetů.
- Vlastník náhledu či exportu uvolní své objektové URL. Při změně vstupu nebo unmountu odfiltruj dokončené zastaralé úlohy včetně chyb a stažení.

## `@worker-2`

- `src/flags/compositions.ts`
- `src/flags/compositions/types.ts`
- `src/flags/compositions/colors.ts`
- `src/flags/compositions/geometry.ts`
- `src/flags/compositions/divided.ts`
- `src/flags/compositions/cross.ts`
- `src/flags/compositions/saltire.ts`
- `src/flags/compositions/canton.ts`
- `src/flags/compositions/wedge.ts`
- `src/flags/compositions/diagonal.ts`
- `src/flags/compositions/bordered.ts`
- `src/flags/compositions/center-emblem.ts`
- `src/flags/compositions/hoist-emblem.ts`
- `src/flags/generate.ts`
- `src/flags/v2/colors.ts`
- `src/flags/v2/geometry.ts`
- `src/flags/generate-v3.ts`
- `src/flags/batch.ts`
- `src/flags/batch/diversity.ts`

```ts
type ResolveV3Colors = (
  paletteIndex: number,
  permOffset: number,
  comp: CompositionDefinition,
) => CompositionPalette;
declare function resolveCompositionColors(
  ...args: Parameters<ResolveV3Colors>
): CompositionPalette;
declare const V3_COMPOSITIONS: readonly CompositionDefinition[];
declare function generateFlagV3(seed: V3Seed, size: FlagSize, resolveColors?: ResolveV3Colors): Promise<V3Design>;
```

- Rozděl typy, výběr barev, geometrické pomocné funkce a devět rodin. Zachovej veřejné exporty z `compositions.ts`, pořadí všech 26 kompozic, palet i permutací, zaokrouhlování a pořadí vrstev.
- Volitelný synchronní resolver zpřístupní benchmarku tutéž generovací cestu. Produkční volání používají současný TS resolver a načítají se bez Wasm.

```ts
declare function generateFlag(seed: Extract<Seed, { version: 'v2' }>, size: FlagSize): Promise<FlagDesign>;
declare function generateFlagBatch(
  request: BatchRequest,
  describeLegacy: (seed: number) => Promise<LegacyLayout>,
  signal?: AbortSignal,
  options?: BatchSearchOptions,
): AsyncIterable<BatchFlag>;
```

- Ve `v2` odděl palety a geometrii od seedu a volby varianty. Zachovej dosavadní kontrast, pořadí čtení PRNG a SVG otisky.
- Z dávky vyčleň porovnání geometrie a pravidla rozmanitosti. Zachovej pořadí, prefixy, hodnocení při 3:2, rezervu, chování při vyčerpání a body zrušení.

## `@worker-3`

- `src/flags/symbols-nature.ts`
- `src/flags/symbols-heraldry.ts`
- `src/flags/symbols/weather.ts`
- `src/flags/symbols/land-water.ts`
- `src/flags/symbols/plants.ts`
- `src/flags/symbols/birds.ts`
- `src/flags/symbols/land-animals.ts`
- `src/flags/symbols/sea-life.ts`
- `src/flags/symbols/celestial.ts`
- `src/flags/symbols/crosses.ts`
- `src/flags/symbols/tools.ts`
- `src/flags/symbols/navigation.ts`
- `src/flags/symbols/architecture.ts`
- `src/flags/symbols/heraldry.ts`

```ts
declare const natureSymbols: typeof weather & typeof landWater & typeof plants
  & typeof birds & typeof landAnimals & typeof seaLife;
declare const heraldrySymbols: typeof celestial & typeof crosses & typeof tools
  & typeof navigation & typeof architecture & typeof heraldry;
```

- Přesuň položky po rodinách včetně cest, metadat a licencí. Zachovej doslovné typy klíčů a přesné pořadí `Object.keys(motifCatalog)`.
- Zachovej kontrolu duplicit v celém katalogu i uvnitř nových skupin před jejich spojením.

## `@worker-4`

- `flag-processor/Cargo.toml`
- `flag-processor/src/lib.rs`
- `flag-processor/src/palette_probe.rs`

```rust
pub fn probe_v3_palette(
    palette_index: u32,
    perm_offset: u32,
    required_color_count: u32,
    direct_bg_role: u32,
) -> Result<Box<[u32]>, JsValue>;

pub fn probe_v3_palettes(requests: &[u32]) -> Result<Box<[u32]>, JsValue>;

pub fn probe_v3_boundary(requests: &[u32]) -> Result<Box<[u32]>, JsValue>;
```

- Pod Cargo feature `palette-probe` portuj celý deterministický výběr barev `v3` z referenčního commitu. Zachovej pořadí, kontrast a fallbacky. Výchozí produkční sestavení tyto exporty vynechá.
- Požadavek tvoří čtveřice v pořadí parametrů. Role kóduj `0` bez role, `1` primary, `2` secondary, `3` accent, `4` detail. Výsledek obsahuje šest `0xRRGGBB` hodnot v pořadí primary, secondary, accent, detail, motif, directBg. Odmítni neplatné počty barev, role a neúplné čtveřice.
- Hromadný export vyhodnotí vstupy v pořadí v jednom volání. Kontrolní export přijme stejný buffer a vrátí šest pevných hodnot na čtveřici pro odhad ceny volání, alokace a kopírování. Přidej Rust testy pro validaci a shodu jednotlivých a hromadných výsledků.

## `@worker-5`

- `scripts/bench-flags.mjs`
- `benchmarks/flags.html`
- `benchmarks/flags.ts`
- `benchmarks/flags.worker.ts`
- `benchmarks/flag-backends.ts`
- `benchmarks/RESULTS.md`

```ts
type BenchmarkBackend = 'ts-main' | 'ts-worker' | 'wasm-worker';
type BenchmarkRequest = Readonly<{ seed: V3Seed; size: FlagSize; count: 1 | 10 }>;
declare function verifyPaletteParity(): Promise<void>;
declare function runBatchBenchmark(backend: BenchmarkBackend, request: BenchmarkRequest): Promise<void>;
```

- Ověř přesnou shodu TS a Rustu pro všechny indexy palet, offsety 0–23, počty barev 2–4 a všech pět rolí. Pak porovnej SVG a pořadí seedů v dávkách. Adapter `wasm-worker` vloží Rustový resolver workera 4 přes rozhraní workera 2. TS a Wasm ve workeru sdílejí stejný protokol a zbytek algoritmu.
- Měř čas do první vlajky i celé dávky na pevných seedech při 768×512, 1:4 a 4:1. Počítej volání generátoru, sleduj práci hlavního vlákna a změř varianty s teplou i studenou cache. Střídej varianty, na stejném prohlížeči a stroji měř alespoň 30 vzorků na případ a vykaž medián a p95 pro desktop i opakovatelný zpomalený profil.
- Mikroměření oddělí TS a Wasm resolver, jednotlivá a hromadná volání a kontrolní export. Změř převod dat, alokace a round trip workeru včetně kopie oproti transferu. Porovnej cenu na položku pro 1, 16 a 160 požadavků a popiš složitost podle počtu kandidátů a velikosti palety.

```ts
type AssetBytes = Readonly<{ raw: number; gzip: number; brotli: number }>;
declare function runStartupBenchmark(backend: BenchmarkBackend): Promise<void>;
declare function runPixelBenchmark(size: FlagSize): Promise<void>;
```

- Produkční JS, worker a Wasm vykazuj po souborech i v součtu pro start `v3` a první efekt. Změř rozdíl release Wasm s feature a bez ní, testovací buildy, skutečný HTTP přenos a dobu stažení, kompilace a inicializace. Při streamované kompilaci vykaž i společný čas. Pokud testovací build obsahuje oba resolvery, označ jeho velikost jako velikost benchmarku.
- U 768×512 a 3840×2560 změř velikost RGBA a Wasm lineární paměti před a po efektu, cenu přenosu/kopií, efektu a převodu do PNG. Kapacitu lineární paměti vykazuj odděleně od paměti procesu.
- `node scripts/bench-flags.mjs` sestaví release varianty a uloží vzorky pod `test-output/`. Do `RESULTS.md` zapiš příkazy, verze, podmínky, výsledky a doporučení pro další port podle shody SVG, součtu přenesených bajtů, startu a odezvy. Zohledni šum měření.

## `@worker-6`

- `tests/flags-compat.test.ts`
- `tests/fixtures/flag-output.json`
- `AGENTS.md`

```ts
type FlagFixture = Readonly<{
  seed: string;
  size: FlagSize;
  count: 1 | 10;
  expectedSeedLabels: readonly string[];
  expectedSvgSha256: readonly string[];
}>;
type FlagCompatibilityFixtures = Readonly<{
  revision: string;
  compositionIds: readonly string[];
  motifIds: readonly string[];
  flags: readonly FlagFixture[];
}>;
declare function verifyFlagCompatibility(fixtures: FlagCompatibilityFixtures): Promise<void>;
```

- Otisky vygeneruj před refaktorem z `f3a85f3f8b71`. Pokryj `v1/v2/v3`, Unicode po NFC, motiv i variantu bez motivu, 3:2 a oba krajní poměry, desetikusové dávky a jejich jednoprvkové prefixy. Zaznamenej i přesné pořadí ID kompozic a motivů.
- Po integraci spusť `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `PLAYWRIGHT_PREVIEW=1 pnpm test:e2e` a Rust testy s feature i bez ní. Spusť i benchmark na integrovaném stromu a ověř jeho report.
- Aktualizuj `AGENTS.md` podle výsledné architektury a přidej příkaz benchmarku. Experimentální port zůstane v testovací cestě, o nasazení rozhodnou výsledky.
