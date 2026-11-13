# Flag Generator

Deterministic flag generator and responsive batch gallery built with React, TypeScript, Vite, and a Rust/WebAssembly (`flag-processor`) Web Worker for legacy layout generation and pixel post-processing.

## Prerequisites

Install the following tools before running or building the project:

- **Node.js 22.13+** (required for `--experimental-strip-types` and ESM tooling)
  - Recommended via [nvm](https://github.com/nvm-sh/nvm): `nvm install 22 && nvm use 22`
- **pnpm 11+** (the repository uses a single `pnpm-lock.yaml` lockfile)
  - Via Corepack: `corepack enable && corepack prepare pnpm@latest-11 --activate`
  - Or via npm: `npm install -g pnpm@^11`
- **Rust toolchain (`rustc` and `cargo`)** with the WebAssembly target:
  - Install via [rustup](https://rustup.rs/):
    ```bash
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
    rustup target add wasm32-unknown-unknown
    ```
- **`wasm-pack`**:
  - Install via Cargo: `cargo install wasm-pack` (or via the [wasm-pack installer](https://rustwasm.github.io/wasm-pack/installer/))

## Quick Start

From a clean repository copy, run the local launcher script:

```bash
node scripts/dev-local.mjs
```

This checks Node.js 22.13+, pnpm 11+, `rustc`, `cargo`, and `wasm-pack`, installs JavaScript dependencies with `pnpm install --frozen-lockfile`, compiles `flag-processor` to WebAssembly in `src/pkg/`, and starts the Vite dev server on `http://localhost:5173`.

If you prefer running the steps manually:

```bash
pnpm install --frozen-lockfile
pnpm dev
```

## Build, Typecheck & Preview

Run strict TypeScript checks across app, Node config, and test files (building WASM automatically if `src/pkg` is absent):

```bash
pnpm typecheck
```

Create a production build (compiles WASM with `--release --locked`, runs TypeScript checks, and bundles with Vite):

```bash
pnpm build
```

Preview the production bundle locally:

```bash
pnpm preview
```

Run ESLint checks:

```bash
pnpm lint
```

## Testing

### Unit Tests

Run WASM build, TypeScript checks, and the Node.js unit test suite (`tests/flags.test.ts` and `tests/flags-v3.test.ts` via `node:test --experimental-strip-types`):

```bash
pnpm test
```

### End-to-End Tests (Playwright: Desktop Chromium & Mobile WebKit)

Install both Playwright browser binaries (Chromium desktop and WebKit with the `iPhone 15` mobile profile):

```bash
pnpm exec playwright install chromium webkit
```

On Linux systems missing browser shared libraries (for example `libavif16`, `libgav1-1`, and `libyuv0` required by WebKit on Ubuntu 24.04 / Linux Mint 22.x), install OS dependencies as well:

```bash
pnpm exec playwright install --with-deps chromium webkit
```

Run the Playwright E2E suite against the Vite dev server:

```bash
pnpm test:e2e
```

Run the E2E suite against the production `vite preview` server (after `pnpm build`):

```bash
PLAYWRIGHT_PREVIEW=1 pnpm test:e2e
```

Run a single browser project (for example Chromium only):

```bash
pnpm exec playwright test --project=chromium
```

Playwright retains failure traces (`trace: "retain-on-failure"`) and writes visual verification screenshots and the 124-motif 32px/96px catalog sheet into the gitignored `test-output/` directory.

## Batch Gallery & Export (Counts `1–10`)

- **Batch count (`1–10`)**: Enter an integer from `1` to `10` (default `1`) in the **Batch count (1–10)** field. Empty values, `0`, `11`, and decimals are rejected with an inline error.
  - Card `#1` always corresponds directly to the entered root seed (`v1`, `v2`, or `v3`).
  - Additional cards (`#2`..`#10`) are deterministically derived from the root seed, evaluated at a canonical 3:2 aspect ratio (so resizing does not alter chosen batch seeds), deduplicated without colors, and diversified across structural families and motifs. Increasing the batch count preserves earlier cards as a strict prefix, and every card's displayed `seedLabel` reproduces that exact flag standalone.
  - **Generate** creates a fresh random `v3` batch; **Apply** (or pressing **Enter**) replays the batch from the entered seed and count.
- **Responsive Previews & Downloads**:
  - Flat previews render directly from SVG; when 3D fabric or a pixel filter (`grayscale`, `invert`, `vignette`) is active, previews are rasterized via the Rust/WASM worker (concurrency capped at 2 jobs).
  - **Export PNG** rasterizes and downloads that card's flag at the full configured `Width` × `Height` with active filter/fabric effects applied (`flag-<seed>.png`).
  - **Export SVG (Flat)** downloads the clean, standalone flat vector SVG (`flag-<seed>-flat.svg`) without pixel filters or fabric shading.

## Seed Versions (`v1`, `v2`, `v3`)

Seeds deterministically control flag composition, motif selection, geometry, and palette across sessions, browsers, and aspect ratios (`1:4` to `4:1` adaptive geometry without clipping):

- **`v1` legacy seeds** (`0` to `1000000` as bare decimal integers, e.g. `2`, `10`): Preserve the original 7 legacy layouts from the Rust/WASM `describe_layout` engine.
- **`v2` deterministic seeds** (hashed with Web Crypto `SHA-256` and `xoshiro128**`):
  - **Explicit `v2:` prefix**: Forces the `v2` generator even for integers in `0..1000000` (for example, `2` renders the `v1` Nordic star, whereas `v2:2` renders a `v2` diamond-center crescent).
  - **Text and large numeric seeds**: Any non-empty input without `v3:` (trimmed and NFC-normalized, 1–256 UTF-8 bytes) — such as `Czechia`, `v2:solstice`, or large decimal integers like `999999999999999999999999999991` — routes to `v2`.
  - **Random `v2` seeds**: `createRandomSeed()` defaults to `v2:<32 hex>`.
- **`v3` expanded deterministic seeds** (explicit `v3:` prefix):
  - **Explicit `v3:` prefix**: Routes to the `v3` generator (`v3:42`, `v3:aurora`, `v3:<32 hex>`), validating 1–256 UTF-8 bytes of content after `v3:` (after trim and NFC normalization). Inputs exceeding 256 bytes are rejected without truncation.
  - **Random `v3` seeds**: Generated by the UI **Generate** button via `createRandomSeed('v3')` in `v3:<32 hex>` format.
  - **26 compositions across 9 families & >= 3:1 contrast**: Covers divided fields (including motif-free flags), crosses, saltires, cantons, wedges/chevrons, diagonal stripes, bordered fields, and centered/hoist emblems across curated 2–4 color palettes.

Note that Web Crypto `SHA-256` requires a secure context (`http://localhost` or `https://`).

### Selected Reproducible Examples

| Seed | Version | Notes |
| --- | --- | --- |
| `2` | `v1` | Legacy Nordic star |
| `10` | `v1` | Legacy rising sun |
| `v2:2` | `v2` | Diamond center + `crescent` (`#b91c1c`, `#ffffff`) |
| `v2:3` | `v2` | Nordic cross + `eagle` (`#4c1d95`, `#fbbf24`, `#f8fafc`) |
| `v2:15` | `v2` | Diamond center + `mountain` (`#0b2545`, `#ffd100`) |
| `v2:46` | `v2` | Canton over stripes + `fleur-de-lis` (`#bf0a30`, `#002868`, `#ffffff`) |
| `v3:2` | `v3` | Distinct `v3` layout (differs from both `2` and `v2:2`) |
| `v3:24` | `v3` | Deterministic `v3` design |
| `v3:42` | `v3` | 10-card `v3` gallery benchmark seed (saltire + `eagle` on card #1) |

## Symbol Catalog & Licenses

The offline catalog bundles **124 distinct monochrome SVG motifs** across 12 families (`celestial`, `crosses`, `weather`, `land-water`, `plants`, `birds`, `land-animals`, `sea-life`, `tools`, `navigation`, `architecture`, `heraldry`) with zero network requests:

- **7 legacy motifs** in [`src/flags/symbols.ts`](src/flags/symbols.ts): `star`, `crescent`, `sun`, `mountain` (original `CC0-1.0` / Public Domain), plus adapted `fleur-de-lis`, `rose`, and `eagle`.
- **58 nature motifs** in [`src/flags/symbols-nature.ts`](src/flags/symbols-nature.ts): original `CC0-1.0` / Public Domain vector silhouettes.
- **59 heraldry, cross, tool, navigation & architecture motifs** in [`src/flags/symbols-heraldry.ts`](src/flags/symbols-heraldry.ts): original `CC0-1.0` / Public Domain vector silhouettes.

See [`ASSET_CREDITS.md`](ASSET_CREDITS.md) for source URLs, license verification details, 32px slot discipline, and geometry guidelines.

## Troubleshooting

- **Missing `src/pkg` or WASM import errors**: `src/pkg/` is gitignored and generated during build/dev. Run `node scripts/dev-local.mjs`, `pnpm dev`, `pnpm build`, or manually build with:
  ```bash
  wasm-pack build flag-processor --target web --out-dir ../src/pkg --release --locked
  ```
- **Rust error `can't find crate for 'core'` / missing `wasm32-unknown-unknown` target**: Add the target with `rustup target add wasm32-unknown-unknown`.
- **`pnpm install --frozen-lockfile` fails or lockfile mismatch**: Do not use `npm install` or regenerate `package-lock.json`; this repository uses `pnpm-lock.yaml` exclusively.
- **Node.js errors on `--experimental-strip-types`**: Confirm `node -v` reports `v22.13.0` or higher.
- **Playwright cannot launch Chromium or WebKit**: Run `pnpm exec playwright install --with-deps chromium webkit` on Linux to install browser binaries and shared system libraries (`libavif16`, `libgav1-1`, `libyuv0`, etc.).
- **WASM or Web Worker fails to load**: Always access the app through the Vite dev/preview server on `http://localhost` rather than opening `index.html` over `file://`.
