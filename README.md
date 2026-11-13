# Flag Generator

Deterministic flag generator built with React, TypeScript, Vite, and a Rust/WebAssembly (`flag-processor`) Web Worker for layout generation and pixel post-processing.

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

## Build & Preview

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

Run the Node.js unit test suite (uses `node:test` with `--experimental-strip-types`):

```bash
pnpm test
```

### End-to-End Tests (Playwright + Chromium)

Install the Playwright Chromium browser binary once:

```bash
pnpm exec playwright install chromium
```

On Linux systems missing browser shared libraries, install OS dependencies as well:

```bash
pnpm exec playwright install --with-deps chromium
```

Run the Playwright E2E test suite:

```bash
pnpm test:e2e
```

## PNG & SVG Export

- **Preview & PNG Export**: The flag design is rendered as SVG, rasterized at the configured export dimensions (`width` × `height`), and processed by the Rust/WASM worker for optional 3D fabric shading and color filters (`none`, `grayscale`, `invert`, `vignette`). **Export PNG** downloads the exact post-processed canvas image (`flag-<seed>.png`).
- **SVG Export**: **Export SVG (Flat)** downloads the clean, standalone vector SVG (`flag-<seed>-flat.svg`) without pixel filters or fabric shading so it scales cleanly at any resolution.

## Seed Usage

Seeds deterministically control the flag composition, motif, geometry, and color palette across sessions, browsers, and dimensions (changing aspect ratio adapts placement while preserving the seed's motif, composition, and palette).

### `v1` vs `v2` Seed Formats

- **`v1` legacy seeds** (`0` to `1000000` as bare decimal integers, e.g. `2`, `10`): Preserve the original 7 legacy layouts from the Rust/WASM `describe_layout` engine.
- **`v2` deterministic seeds** (hashed with Web Crypto `SHA-256` and `xoshiro128**`):
  - **Explicit `v2:` prefix**: Forces the `v2` generator even for integers in `0..1000000` (for example, `2` renders the `v1` Nordic star, whereas `v2:2` renders a `v2` diamond-center crescent).
  - **Text and large numeric seeds**: Any non-empty input (trimmed and NFC-normalized, 1–256 UTF-8 bytes) — such as `aurora-flag`, `v2:solstice`, or large decimal integers like `9007199254740991` — routes to `v2`. Inputs exceeding 256 UTF-8 bytes are rejected without truncation.
  - **Random `v2` seeds**: Generated in `v2:<32 hex>` format from 16 random bytes (e.g. `v2:9f3c1a7b04e28d51c6a09b2e4f1738d0`).

Enter a seed in the text field and confirm with **Enter** or the apply button, or generate a random `v2:` seed. Note that Web Crypto `SHA-256` requires a secure context (`http://localhost` or `https://`).

### Selected Reproducible Designs

| Seed | Version | Composition & Motif | Palette |
| --- | --- | --- | --- |
| `2` | `v1` | Legacy Nordic star | Legacy v1 palette |
| `10` | `v1` | Legacy rising sun | Legacy v1 palette |
| `v2:2` | `v2` | Diamond center + `crescent` | `#b91c1c`, `#ffffff` |
| `v2:3` | `v2` | Nordic cross + `eagle` | `#4c1d95`, `#fbbf24`, `#f8fafc` |
| `v2:5` | `v2` | Diagonal split + `rose` | `#ffd100`, `#0b2545` |
| `v2:12` | `v2` | Triband + 3 `star`s | `#ffffff`, `#ce1126`, `#006847` |
| `v2:15` | `v2` | Diamond center + `mountain` | `#0b2545`, `#ffd100` |
| `v2:27` | `v2` | Center disc + `sun` | `#7f1d1d`, `#f8fafc` |
| `v2:40` | `v2` | Center disc + `crescent` | `#fbbf24`, `#4c1d95`, `#f8fafc` |
| `v2:46` | `v2` | Canton over stripes + `fleur-de-lis` | `#bf0a30`, `#002868`, `#ffffff` |

## Symbol Catalog & Licenses

All 7 `v2` flag motifs (`star`, `crescent`, `sun`, `mountain`, `fleur-de-lis`, `rose`, `eagle`) are bundled locally in [`src/flags/symbols.ts`](src/flags/symbols.ts) as monochrome SVG path geometries so rendering and SVG export work completely offline:

- **`star`, `crescent`, `sun`, `mountain`**: Original geometric constructions (`CC0 1.0` / Public Domain).
- **`fleur-de-lis`**: Adapted from *Fleur de Lys* by `lemmling` (Openclipart, `CC0 1.0` Public Domain).
- **`rose`**: Adapted from *Heraldic Rose* by `werewolves` (Openclipart, `CC0 1.0` Public Domain).
- **`eagle`**: Adapted from *Meuble héraldique Aigle éployée* by `Syryatsu` (Wikimedia Commons, `PD-self` Public Domain).

See [`ASSET_CREDITS.md`](ASSET_CREDITS.md) for source URLs, license verification details, and geometry modifications.

## Troubleshooting

- **Missing `src/pkg` or WASM import errors**: `src/pkg/` is gitignored and generated during build/dev. Run `pnpm dev`, `pnpm build`, or manually build with:
  ```bash
  wasm-pack build flag-processor --target web --out-dir ../src/pkg --release --locked
  ```
- **Rust error `can't find crate for 'core'` / missing `wasm32-unknown-unknown` target**: Add the target with `rustup target add wasm32-unknown-unknown`.
- **`pnpm install --frozen-lockfile` fails or lockfile mismatch**: Do not use `npm install` or regenerate `package-lock.json`; this repository uses `pnpm-lock.yaml` exclusively.
- **Node.js errors on `--experimental-strip-types`**: Confirm `node -v` reports `v22.13.0` or higher.
- **Playwright cannot launch Chromium**: Run `pnpm exec playwright install chromium` (or `pnpm exec playwright install --with-deps chromium` on Linux).
- **WASM or Web Worker fails to load**: Always access the app through the Vite dev/preview server on `http://localhost` rather than opening `index.html` over `file://`.
