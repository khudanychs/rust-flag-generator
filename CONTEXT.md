# Flag Generator Architecture & Context

## 1. Overview & Hybrid Execution Model

Flag Generator deterministically synthesizes vexillological flags from seeds (`v1:<seed>`), renders crisp scalable SVG graphics, and applies high-resolution raster fabric/filter shading cleanly for download (up to 4K UHD `3840x2560`).

- **Server-side (`server/index.ts`, Node 22 `--experimental-strip-types`)**:
  - Serves the production static SPA (`dist/`) and protects internal generation mechanics (`src/flags/v1/*`, `src/flags/generate.ts`, `src/flags/random.ts`) from shipping in client JavaScript bundles.
  - Exposes rate-limited REST APIs (`server/api.ts`) for `v1` seed selection (`POST /api/flags/random`), byte-identical batch generation (`POST /api/flags/batch`), 10-round Flag Duel generation (`POST /api/compare/duel`), anonymized duel telemetry logging (`POST /api/compare/telemetry` -> JSONL at `FLAG_TELEMETRY_PATH`), and container health checks (`GET /api/health`, `edition: "v1"`).
  - Returns `404` on `/symbols` and `/rate` in production.
- **Client-side (`src/` + `flag-processor/` Rust/WASM)**:
  - Runs the WebWorker (`src/workers/flag.worker.ts`) backed by compiled Rust/WASM (`src/pkg/flag_processor*`) for CPU-heavy per-pixel 3D fabric shading, weave displacement, and color filters without adding server load.
  - Persists Flag Duel progress in `localStorage` (`src/app/duel-store.ts`).

## 2. Single `v1` Flag Generation Engine (`src/flags/`)

All legacy generator editions (`v2`–`v8`), `Recommended: On/Off` personal profile ranking toggle, and dual-mode A/B codepaths have been removed in favor of the unified `v1` release (`REVIEW_GENERATOR_REVISION = 'v1-1'`):

- **Seeds (`src/flags/seed.ts`)**: Single canonical format `Seed = Readonly<{ version: 'v1'; value: string }>`. `parseSeed` normalizes optional `v1:` prefix, bare text, or decimal integers into `v1:<nfc-text>` within 1–256 UTF-8 bytes; `createRandomSeed()` generates `v1:<32-hex>`.
- **Core Pipeline (`src/flags/generate.ts` & `src/flags/v1/*`)**:
  - Evaluates structural recipes (`V1_ARCHETYPES` across all 9 families: `cross`, `wedge`, `diagonal`, `saltire`, `divided`, `canton`, `bordered`, `center-emblem`, `hoist-emblem`), slot geometry (`v1/geometry.ts`), 64 approved symbols (`v1/catalog.ts`), WCAG >= 3:1 emblem contrast (`v1/colors.ts`, `v1/contrast.ts`), non-redundant border enforcement, national-pattern rejection (`v1/national-patterns.ts`), and 24 vetted `V1_RESERVE_SEEDS`.
- **Random & Batch Diversity (`src/flags/random.ts`, `src/flags/batch.ts`, `src/flags/structure.ts`, `src/flags/v1/quality.ts`)**:
  - `selectRandomSeed` and `generateFlagBatch` screen candidates using normalized structural distance (`compositionDistance`) and Oklab visual distance so consecutive flags and 1–10 card batches remain varied.
- **SVG & Pixel Rasterizer (`src/flags/render.ts`, `flag-processor/src/lib.rs`)**:
  - `renderFlagSvg` merges adjacent same-fill `<rect>` bands on both axes to eliminate subpixel anti-aliasing seams at arbitrary preview/export dimensions.
  - `flag-processor` provides `FabricField` and `apply_flag_effects` (`none`, `grayscale`, `invert`, `vintage`, `vignette`) compiled via `wasm-pack` (`pnpm run wasm`).

## 3. UI & Routing (`src/`)

- **`/` (Generator)**: Borderless tonal hierarchy (`#root`, gallery cards, controls bar using `light-dark()`, `dvh`/`dvw`, and soft shadow elevation instead of nested outlined boxes). Supports direct `/?seed=v1:...` links and responsive desktop/mobile stacking.
- **`/compare` (Flag Duel)**: 10-round pairwise duel (`Pick the better flag, or skip both.`) with 1-click voting, centered borderless `Neither` pill directly beneath the flags, `Undo`, automatic reload recovery, results summary with `Open in Generator` + JSON export, and single anonymized telemetry submission on completion. Keyboard badges (`1`, `2`, `3`, `Z`) are hidden on touch screens and shown only under `@media (hover: hover) and (pointer: fine)`.
- **`/symbols` & `/rate` (Dev/Localhost Only)**: `SymbolCatalog` (all 130 local monochrome SVG motifs) and `RateFlagsPage` (`src/app/local-tools.ts`) load only when `import.meta.env.DEV && isLocalToolsEnabled()`. Production builds strip them completely from `dist/`.

## 4. Production Docker Deployment & Telemetry Analysis

- **Docker Files**: `.dockerignore`, multi-stage non-root `Dockerfile` (native `binaryen` `wasm-opt -Oz` + `wasm-pack --no-opt` for `aarch64`/`amd64` -> Vite frontend build -> `node:22-alpine` runtime with `/data` telemetry volume & `HEALTHCHECK`), hardened `docker-compose.yml` (`127.0.0.1:${PORT:-3002}:3000` loopback bind behind Caddy/Cloudflare, `restart: unless-stopped`, `read_only: true`, `cap_drop: ALL`, `no-new-privileges`), and one-command `./deploy.sh`.
- **Reverse-Proxy Rate Limiting**: `server/rate-limit.ts` prioritizes `CF-Connecting-IP` (when behind Cloudflare + Caddy loopback) before falling back to `X-Forwarded-For` / socket IP.
- **Scripts**: `scripts/analyze-compare-telemetry.mjs` aggregates `/data/compare-telemetry.jsonl` win/skip rates by composition family, symbol, and seed.

## 5. Verification Commands

- Rust crate: `cargo test --manifest-path flag-processor/Cargo.toml`
- WASM build: `pnpm run wasm`
- Typecheck & lint: `pnpm run typecheck && pnpm run lint`
- Unit & API tests: `pnpm test` (`tests/*.test.ts`)
- Production build: `pnpm run build`
- E2E suite (desktop Chromium + mobile WebKit): `pnpm exec playwright test`
