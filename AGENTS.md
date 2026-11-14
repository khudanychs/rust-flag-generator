# Flag Generator — Project Guide

> **Maintenance Rule:** Whenever any key feature, breaking change, or architectural improvement is added or modified in this repository, `AGENTS.md` **must** be updated in the same change with the relevant information.

Deterministic procedural flag generator built with React, TypeScript, and a Rust/WebAssembly pixel-processing worker.

## Architecture & Key Modules

### Seeds & PRNG (`src/flags/seed.ts`)
- **Versioned parsing (`parseSeed`)**: Dispatches inputs across three deterministic pipelines while keeping untruncated error messages:
  - `v1`: Bare decimal integers in `0..1000000` (legacy Rust/WASM layout compatibility).
  - `v2`: Explicit `v2:` prefix, arbitrary text, or integers outside `0..1000000`.
  - `v3`: Explicit `v3:` prefix (also the default produced by `createRandomSeed("v3")` for random UI generation).
- **Normalization & bounds**: Both `v2` and `v3` trim input, apply Unicode NFC normalization, and enforce `1–256` UTF-8 bytes of seed content.
- **Hashing & PRNG**: `seedState` derives 128-bit state via SHA-256 to seed `Xoshiro128StarStar`.

### Symbol Catalog & Provenance (`src/flags/types.ts`, `src/flags/symbols.ts`, `src/flags/symbols-nature.ts`, `src/flags/symbols-heraldry.ts`, `src/flags/symbols/*`, `ASSET_CREDITS.md`)
- **Catalog exports**: `motifCatalog` pairs vector geometry with slot eligibility, family, and provenance; `flagSymbols` exposes geometry for rendering; `assertUniqueSymbolIds` validates ID uniqueness across symbol modules at load time (and per-category helpers check uniqueness inside `natureSymbols` and `heraldrySymbols` prior to merging).
- **124 monochrome local SVG silhouettes**: `7` legacy symbols (`src/flags/symbols.ts`), `58` nature motifs (`src/flags/symbols-nature.ts`, aggregated from `src/flags/symbols/weather.ts`, `land-water.ts`, `plants.ts`, `birds.ts`, `land-animals.ts`, and `sea-life.ts`), and `59` heraldic/geometric motifs (`src/flags/symbols-heraldry.ts`, aggregated from `src/flags/symbols/celestial.ts`, `crosses.ts`, `tools.ts`, `navigation.ts`, `architecture.ts`, and `heraldry.ts`).
- **Geometry & licensing discipline**: Every symbol uses local monochrome path data (no external URLs, strokes, gradients, or `<use>`), a tight `(0, 0)` `viewBox`, strict `32px` legibility gating across `small`, `wide`, `tall`, and `center` slot types, and verified `'original'` or CC0 / Public Domain provenance documented in `ASSET_CREDITS.md`.

### Generators & Batch Pipeline (`src/flags/render.ts`, `src/flags/generate.ts`, `src/flags/v2/*`, `src/flags/compositions.ts`, `src/flags/compositions/*`, `src/flags/generate-v3.ts`, `src/flags/batch.ts`, `src/flags/batch/diversity.ts`)
- **Single-flag generators**:
  - `renderLegacyDesign` (`v1`): Converts WASM-described legacy layouts into `FlagDesign` layers.
  - `generateFlag` (`v2`): Deterministic procedural flag generator for `v2` seeds, delegating palette contrast resolution to `src/flags/v2/colors.ts` (`V2_PALETTES`, `resolveV2Colors`) and geometry realization to `src/flags/v2/geometry.ts` (`realizeV2Design`).
  - `generateFlagV3` (`v3`): Combines `26` compositions (`V3_COMPOSITIONS`, barrel-exported via `src/flags/compositions.ts` from `src/flags/compositions/{types,colors,geometry,divided,cross,saltire,canton,wedge,diagonal,bordered,center-emblem,hoist-emblem}.ts`) across `9` structural families (`divided`, `cross`, `saltire`, `canton`, `wedge`, `diagonal`, `bordered`, `center-emblem`, `hoist-emblem`), enforcing `>= 3:1` WCAG contrast (`contrastRatio`, `resolveCompositionColors`) and aspect-ratio invariance from `1:4` to `4:1`. Accepts an optional `ResolveV3Colors` callback so benchmarks can inject alternative resolvers over the identical generation pipeline; production calls use the TypeScript `resolveCompositionColors` without loading WASM.
- **Streaming batch pipeline (`generateFlagBatch`)**:
  - `parseBatchCount` validates batch sizes `1–10`; `deriveBatchSeed` derives candidate `v3` seeds via domain-separated SHA-256.
  - Evaluates `v3` candidates at canonical `3:2` (`768x512`), delegates colorless geometry deduplication and diversity scoring (`normalizeGeometryKey`, `extractFirstMotif`, `classifyV2Family`, `recordDiversity`, `scoreCandidate`) to `src/flags/batch/diversity.ts`, preserves prefixes across requested counts, falls back to a deterministic reserve (`DEFAULT_RESERVE_SEEDS`) when needed, and supports `AbortSignal` cancellation.

### SVG/Canvas Rendering & Rust/WASM Worker (`src/flags/render.ts`, `src/workers/flag.worker.ts`, `flag-processor/Cargo.toml`, `flag-processor/src/lib.rs`, `flag-processor/src/palette_probe.rs`)
- **Vector & raster helpers**: `renderFlagSvg` serializes a `FlagDesign` into a standalone flat SVG; `rewriteSvgRootDimensions` and `rasterizeFlag` rasterize SVG strings at exact target pixel dimensions in the browser.
- **Worker & WASM (`handleRequest`)**: `src/workers/flag.worker.ts` exposes `describe_layout` (for `v1` seeds) and `apply_flag_effects` (from `flag-processor/src/lib.rs`) to apply optional 3D fabric shading and `none`, `grayscale`, `invert`, or `vignette` RGBA filters off the main thread.
- **Experimental `palette-probe` Cargo feature**: `flag-processor/src/palette_probe.rs` implements `probe_v3_palette`, `probe_v3_palettes`, and `probe_v3_boundary` behind the optional `palette-probe` Cargo feature (`default = []`). Default production `wasm-pack` builds omit it to avoid `+10,813 B` raw (`+3,136 B` Brotli) WASM size overhead; per the `benchmarks/RESULTS.md` findings, the Rust `v3` color resolver port remains in the test/benchmark path only and is not deployed to production `v3` generation.

### Responsive Gallery, Hooks & Export UX (`src/App.tsx`, `src/FlagGallery.tsx`, `src/App.css`, `src/app/*`)
- **App orchestration & hooks**: `App` (`src/App.tsx`) wires `FlagControls` (`src/app/FlagControls.tsx`), `useFlagWorker` (`src/app/useFlagWorker.ts`, lazy worker spawn, `v1` layout cache, transferable buffers), `useFlagBatch` (`src/app/useFlagBatch.ts`), `useFlagPreviews` (`src/app/useFlagPreviews.ts`), `useFlagExport` (`src/app/useFlagExport.ts`), and `FlagGallery` (`src/FlagGallery.tsx`). Gallery and PNG modal styles live in `src/app/gallery.css`.
- **Responsive UI (`FlagGallery`)**: Scales from `320px` mobile layouts to multi-column desktop grids with `>= 44px` touch targets and a single polite `aria-live` status region.
- **Preview pipeline & shared raster limiter**: Renders direct SVG previews when no pixel effects are active, and HiDPI rasterized + WASM-processed previews when fabric shading or filters are enabled (`computePreviewSize` capped at `1536px` long edge in `src/app/raster.ts`). Preview rasterization and PNG exports share `sharedRasterLimiter = createRasterLimiter(2)` with `'high'` priority for user-triggered exports and `'normal'` priority for background previews.
- **Exports**: Supports flat SVG download and a native modal `<dialog>` (`png-export-dialog`) for PNG export with `5` aspect-preserving presets (`Original`, `HD 720p` `1280px`, `Full HD 1080p` `1920px`, `2K QHD` `2560px`, and `4K UHD` `3840px`).

### Tooling, Compatibility & Benchmarks (`scripts/dev-local.mjs`, `scripts/bench-flags.mjs`, `benchmarks/*`, `package.json`, `tsconfig.tests.json`, `tests/*.test.ts`, `tests/fixtures/flag-output.json`, `tests/flags.spec.ts`)
- **Local dev & build**: `launchLocal` (`scripts/dev-local.mjs`) runs the local dev server; `pnpm typecheck` builds WASM if missing and runs `tsc -b` (covering app, node, and `tsconfig.tests.json`); `pnpm lint` runs ESLint; `pnpm build` builds the default production WASM package (without `palette-probe`), typechecks, and bundles with Vite.
- **Unit & compatibility tests (`pnpm test`, `cargo test`)**: `pnpm test` builds WASM, runs `pnpm typecheck`, and executes `tests/flags.test.ts` (including deterministic SVG regression fingerprints for `v1` and `v2`), `tests/flags-v3.test.ts` (`v3` seeds, contrast, `1:4`/`4:1` bounds, batch invariants, `AbortSignal`), and `tests/flags-compat.test.ts` (`verifyFlagCompatibility` checking ordered `compositionIds`, `motifIds`, and SHA-256 SVG outputs against `tests/fixtures/flag-output.json` captured from pre-refactor `f3a85f3f8b71`). Rust unit tests run via `cargo test --manifest-path flag-processor/Cargo.toml` and `cargo test --manifest-path flag-processor/Cargo.toml --features palette-probe`.
- **End-to-end tests (`pnpm test:e2e`)**: Runs `tests/flags.spec.ts` via `playwright.config.ts` across desktop Chromium (`Desktop Chrome`) and mobile WebKit (`iPhone 15`).
- **Parity & performance benchmark suite (`node scripts/bench-flags.mjs`)**: Builds production and `palette-probe` WASM variants (into `test-output/wasm-probe-pkg`), runs Playwright Chromium benchmarks (`benchmarks/flags.html`, `benchmarks/flags.ts`, `benchmarks/flags.worker.ts`, `benchmarks/flag-backends.ts` exposing `verifyPaletteParity`, `runBatchBenchmark`, `runStartupBenchmark`, `runPixelBenchmark`), writes raw samples to `test-output/bench-results.json`, and records parity, byte budgets, cold/warm desktop & 4x-throttled timings, microbenchmarks, and pixel/memory results in `benchmarks/RESULTS.md`.
