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

- Seeds deterministically control the flag composition, geometry, and palette across sessions and dimensions.
- Current numeric seeds use the legacy range `0` to `1000000`. Adjust the seed control directly to reproduce a specific design or click **Generate** for a new random seed.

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
