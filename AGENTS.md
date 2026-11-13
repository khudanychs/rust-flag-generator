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

### Symbol Catalog & Provenance (`src/flags/types.ts`, `src/flags/symbols.ts`, `src/flags/symbols-nature.ts`, `src/flags/symbols-heraldry.ts`, `ASSET_CREDITS.md`)
- **Catalog exports**: `motifCatalog` pairs vector geometry with slot eligibility, family, and provenance; `flagSymbols` exposes geometry for rendering; `assertUniqueSymbolIds` validates ID uniqueness across symbol modules at load time.
- **124 monochrome local SVG silhouettes**: `7` legacy symbols (`src/flags/symbols.ts`), `58` nature motifs (`src/flags/symbols-nature.ts`), and `59` heraldry, tools, navigation, architecture, crosses, and celestial motifs (`src/flags/symbols-heraldry.ts`).
- **Geometry & licensing discipline**: Every symbol uses local monochrome path data (no external URLs, strokes, gradients, or `<use>`), a tight `(0, 0)` `viewBox`, strict `32px` legibility gating across `small`, `wide`, `tall`, and `center` slot types, and verified `'original'` or CC0 / Public Domain provenance documented in `ASSET_CREDITS.md`.

### Generators & Batch Pipeline (`src/flags/render.ts`, `src/flags/generate.ts`, `src/flags/compositions.ts`, `src/flags/generate-v3.ts`, `src/flags/batch.ts`)
- **Single-flag generators**:
  - `renderLegacyDesign` (`v1`): Converts WASM-described legacy layouts into `FlagDesign` layers.
  - `generateFlag` (`v2`): Deterministic procedural flag generator for `v2` seeds.
  - `generateFlagV3` (`v3`): Combines `26` compositions (`V3_COMPOSITIONS`) across `9` structural families (`divided`, `cross`, `saltire`, `canton`, `wedge`, `diagonal`, `bordered`, `center-emblem`, `hoist-emblem`), enforcing `>= 3:1` WCAG contrast (`contrastRatio`, `resolveCompositionColors`) and aspect-ratio invariance from `1:4` to `4:1`.
- **Streaming batch pipeline (`generateFlagBatch`)**:
  - `parseBatchCount` validates batch sizes `1–10`; `deriveBatchSeed` derives candidate `v3` seeds via domain-separated SHA-256.
  - Evaluates `v3` candidates at canonical `3:2` (`768x512`) using colorless geometry signatures for deduplication, enforces composition-family and motif diversity, preserves prefixes across requested counts, falls back to a deterministic reserve (`DEFAULT_RESERVE_SEEDS`) when needed, and supports `AbortSignal` cancellation.

### SVG/Canvas Rendering & Rust/WASM Worker (`src/flags/render.ts`, `src/workers/flag.worker.ts`, `flag-processor/src/lib.rs`)
- **Vector & raster helpers**: `renderFlagSvg` serializes a `FlagDesign` into a standalone flat SVG; `rewriteSvgRootDimensions` and `rasterizeFlag` rasterize SVG strings at exact target pixel dimensions in the browser.
- **Worker & WASM (`handleRequest`)**: `src/workers/flag.worker.ts` exposes `describe_layout` (for `v1` seeds) and `apply_flag_effects` (from `flag-processor/src/lib.rs`) to apply optional 3D fabric shading and `none`, `grayscale`, `invert`, or `vignette` RGBA filters off the main thread.

### Responsive Gallery & Export UX (`src/App.tsx`, `src/FlagGallery.tsx`, `src/App.css`)
- **Responsive UI (`FlagGallery`)**: Scales from `320px` mobile layouts to multi-column desktop grids with `>= 44px` touch targets and a single polite `aria-live` status region.
- **Preview pipeline**: Renders direct SVG previews when no pixel effects are active, and HiDPI rasterized + WASM-processed previews when fabric shading or filters are enabled (`computePreviewSize` capped at `1536px` long edge, throttled by `createRasterLimiter` with concurrency `2`).
- **Exports**: Supports flat SVG download and a native modal `<dialog>` (`png-export-dialog`) for PNG export with `5` aspect-preserving presets (`Original`, `HD 720p` `1280px`, `Full HD 1080p` `1920px`, `2K QHD` `2560px`, and `4K UHD` `3840px`).

### Tooling & Verification (`scripts/dev-local.mjs`, `package.json`, `tsconfig.tests.json`, `tests/flags.test.ts`, `tests/flags-v3.test.ts`, `tests/flags.spec.ts`)
- **Local dev & build**: `launchLocal` (`scripts/dev-local.mjs`) runs the local dev server; `pnpm typecheck` builds WASM if missing and runs `tsc -b` (covering app, node, and `tsconfig.tests.json`); `pnpm build` builds the WASM package, typechecks, and bundles with Vite.
- **Unit & regression tests (`pnpm test`)**: Builds WASM, runs `pnpm typecheck`, and executes `tests/flags.test.ts` (including deterministic SVG regression fingerprints for `v1` and `v2`) and `tests/flags-v3.test.ts` (`v3` seeds, contrast, `1:4`/`4:1` bounds, batch invariants, `AbortSignal`).
- **End-to-end tests (`pnpm test:e2e`)**: Runs `tests/flags.spec.ts` via `playwright.config.ts` across desktop Chromium (`Desktop Chrome`) and mobile WebKit (`iPhone 15`).
