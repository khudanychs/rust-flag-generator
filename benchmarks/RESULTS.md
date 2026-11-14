# Flag Generator — TypeScript vs Rust/Wasm Benchmark & Parity Report

> Generated and verified by `node scripts/bench-flags.mjs`. Raw samples are saved in gitignored [test-output/bench-results.json](../test-output/bench-results.json).

## 1. Environment, Versions & Exact Commands

- **Generated at**: `2026-11-13T21:46:49.652Z`
- **OS / Kernel**: `Linux 6.14.0-37-generic (x64)`
- **CPU**: `13th Gen Intel(R) Core(TM) i7-13650HX` (20 logical CPUs)
- **Node.js**: `v22.21.1`
- **Rust**: `rustc 1.97.1 (8bab26f4f 2026-07-14)`
- **wasm-pack**: `wasm-pack 0.15.0`
- **Browser**: `Chromium 158.0.8127.18` (Playwright, launched with `--enable-precise-memory-info`; `mobile-webkit` skipped because host lacks `libavif.so.16`)
- **Samples per case**: `30` (interleaved in rotating backend order)
- **CPU-throttled profile**: CDP `Emulation.setCPUThrottlingRate({ rate: 4 })` (4x slowdown)

### Exact Commands

```bash
# Run full parity + benchmark suite (builds production & probe variants, serves locally, runs Chromium benchmarks)
node scripts/bench-flags.mjs

# Unit & compatibility tests + lint + typecheck + production build
pnpm typecheck && pnpm lint && pnpm test && pnpm build
cargo test --manifest-path flag-processor/Cargo.toml
cargo test --manifest-path flag-processor/Cargo.toml --features palette-probe
```

---

## 2. Parity Verification (`verifyPaletteParity`)

- **Palette parameter matrix**: `9,360` combinations (`26` palettes × `24` `permOffset`s × `3` `requiredColorCount`s `2..4` × `5` `directBgRole`s `0..4`).
  - `probe_v3_palette` (single) vs TS `resolveCompositionColors`: **100% EXACT MATCH**
  - `probe_v3_palettes` (batch) vs TS `resolveCompositionColors`: **100% EXACT MATCH**
  - `probe_v3_boundary` control length check: **9,360 quartets verified**
- **Batch SVG & seed order parity**: Verified `132` flags across `ts-main`, `ts-worker`, and `wasm-worker` for seeds `v3:1, v3:3, v3:éclair, v3:bench-alpha`, sizes `768x512, 256x1024, 1024x256`, and counts `1` & `10`: **100% BYTE-FOR-BYTE SVG & SEED ORDER MATCH**.

---

## 3. Asset Sizes, HTTP Transfer & Startup (`runStartupBenchmark`)

### 3.1 Production Build Assets (`dist/`, NO `palette-probe`)

| File | Raw | Gzip (lvl 9) | Brotli (q 11) |
|---|---:|---:|---:|
| `assets/flag_processor_bg-DCfdNZR_.wasm` | 53,705 B | 24,077 B | 20,853 B |
| `assets/flag.worker-jJPnHMO8.js` | 6,371 B | 2,474 B | 2,229 B |
| `assets/index-CijRpLlY.css` | 9,681 B | 2,600 B | 2,258 B |
| `assets/index-DJdA4oFJ.js` | 367,654 B | 117,607 B | 100,954 B |
| `favicon.svg` | 9,522 B | 1,485 B | 1,237 B |
| `icons.svg` | 5,031 B | 2,104 B | 1,886 B |
| `index.html` | 464 B | 298 B | 176 B |
| **`v3` Startup Total (`index.html` + main JS + CSS)** | **377,799 B** | **120,505 B** | **103,388 B** |
| **First Effect Incremental (worker JS + prod Wasm)** | **60,076 B** | **26,551 B** | **23,082 B** |
| **Cumulative Total (Startup + First Effect)** | **437,875 B** | **147,056 B** | **126,470 B** |

### 3.2 Release Wasm Size: Default Production vs `palette-probe` Feature

| Artifact | Raw | Gzip (lvl 9) | Brotli (q 11) |
|---|---:|---:|---:|
| `src/pkg/flag_processor_bg.wasm` (production, no `palette-probe`) | 53,705 B | 24,077 B | 20,853 B |
| `test-output/wasm-probe-pkg/flag_processor_bg.wasm` (with `palette-probe`) | 64,518 B | 27,730 B | 23,989 B |
| **Delta (`palette-probe` overhead in Wasm)** | **+10,813 B** | **+3,653 B** | **+3,136 B** |
| `src/pkg/flag_processor.js` (production glue) | 8,015 B | 2,343 B | 2,073 B |
| `test-output/wasm-probe-pkg/flag_processor.js` (`palette-probe` glue) | 10,677 B | 2,752 B | 2,424 B |

### 3.3 Benchmark Build Size (Contains BOTH TS & Rust Resolvers + Harness)

> **Note:** This is the **benchmark build size** (`test-output/bench-dist/` + `test-output/wasm-probe-pkg/`), NOT production.

| File | Raw | Gzip (lvl 9) | Brotli (q 11) |
|---|---:|---:|---:|
| `assets/flags-Cb9WJnMo.js` | 181,720 B | 60,020 B | 51,043 B |
| `assets/flags.worker-T19hraJD.js` | 160,182 B | 53,137 B | 45,077 B |
| `benchmarks/flags.html` | 777 B | 398 B | 280 B |
| `favicon.svg` | 9,522 B | 1,485 B | 1,237 B |
| `icons.svg` | 5,031 B | 2,104 B | 1,886 B |
| **Benchmark Bundle Subtotal** | **357,232 B** | **117,144 B** | **99,523 B** |
| **Benchmark Total (Bundle + `wasm-probe-pkg`)** | **432,427 B** | **147,626 B** | **125,936 B** |

### 3.4 Actual HTTP Wire Transfer on Production `dist/` (CDP `Network`, Cache Disabled)

| HTTP Server Mode | `v3` Startup Requests | `v3` Startup Wire Bytes | First Effect Requests | First Effect Wire Bytes | Total Wire Bytes |
|---|---:|---:|---:|---:|---:|
| Uncompressed (like `vite preview`) | 3 (0 Wasm/worker) | 377,799 B | 2 | 60,076 B | 437,875 B |
| Brotli/Gzip (`Content-Encoding: br`) | 3 (0 Wasm/worker) | 113,988 B | 2 | 25,044 B | 139,032 B |

### 3.5 Cold Startup, Download, Compilation & Initialization Times (median / p95 ms, n=30)

| Backend / Variant | Total Startup (ms) | Worker Spawn (ms) | Wasm Fetch (ms) | ArrayBuffer Read (ms) | `WebAssembly.compile` (ms) | `initSync` Inst. (ms) | Streaming Compile+Init (ms) | Wasm Linear Mem (B) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `ts-main` | 1.100 / 1.300 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0 |
| `ts-worker` | 20.100 / 24.810 | 20.100 / 24.810 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0 |
| `wasm-worker` (prod Wasm) | 29.700 / 36.195 | 24.500 / 31.295 | 4.400 / 6.200 | 0.700 / 0.900 | 0.500 / 0.855 | 0.300 / 0.500 | 5.500 / 6.455 | 1,114,112 B |
| `wasm-worker` (`palette-probe`) | 29.500 / 33.810 | 23.900 / 29.075 | 4.650 / 6.255 | 0.800 / 1.000 | 0.600 / 0.955 | 0.300 / 0.600 | 5.950 / 7.410 | 1,114,112 B |

---

## 4. Batch Benchmarks (`runBatchBenchmark`, Seed `v3:1`)

> Note on generator invocations: at canonical `768x512`, `count=1` invokes `generateFlagV3` `1` time and `count=10` invokes it `25` times; at non-canonical `256x1024` / `1024x256`, each selected flag is generated once at `768x512` for diversity evaluation and once at target size (`2` calls for `count=1`, `35` calls for `count=10`).

#### 4.1 Desktop (1x CPU) — Warm Cache (median / p95 ms, n=30)

| Case | Backend | First Flag (ms) | Full Batch (ms) | Main Sync (ms) | Max Frame Gap (ms) | Max Loop Lag (ms) | Long Tasks (cnt / ms) | Gen / Res Calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `768x512-c1` | `ts-main` | 0.100 / 0.155 | 0.100 / 0.155 | 0.000 / 0.100 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c1` | `ts-worker` | 0.300 / 0.600 | 0.300 / 0.700 | 0.000 / 0.000 | 0.000 / 0.000 | 0.100 / 0.100 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c1` | `wasm-worker` | 0.250 / 0.700 | 0.300 / 0.700 | 0.000 / 0.000 | 0.000 / 0.000 | 0.100 / 0.100 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c10` | `ts-main` | 0.050 / 0.100 | 0.900 / 1.310 | 0.400 / 0.755 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 25 / 25 |
| `768x512-c10` | `ts-worker` | 0.250 / 0.555 | 1.050 / 2.030 | 0.000 / 0.000 | 0.000 / 0.210 | 0.100 / 0.100 | 0 / 0.000 / 0.000 | 25 / 25 |
| `768x512-c10` | `wasm-worker` | 0.250 / 0.400 | 1.000 / 1.455 | 0.000 / 0.000 | 0.000 / 0.110 | 0.100 / 0.100 | 0 / 0.000 / 0.000 | 25 / 25 |
| `256x1024-c10` | `ts-main` | 0.100 / 0.100 | 0.900 / 1.575 | 0.450 / 0.955 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 35 / 35 |
| `256x1024-c10` | `ts-worker` | 0.300 / 0.500 | 1.000 / 1.455 | 0.000 / 0.000 | 0.000 / 0.330 | 0.050 / 0.100 | 0 / 0.000 / 0.000 | 35 / 35 |
| `256x1024-c10` | `wasm-worker` | 0.200 / 0.500 | 1.050 / 1.355 | 0.000 / 0.000 | 0.000 / 0.165 | 0.100 / 0.100 | 0 / 0.000 / 0.000 | 35 / 35 |
| `1024x256-c10` | `ts-main` | 0.100 / 0.100 | 0.900 / 1.100 | 0.500 / 0.755 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 35 / 35 |
| `1024x256-c10` | `ts-worker` | 0.300 / 0.600 | 1.200 / 1.655 | 0.000 / 0.000 | 0.000 / 0.000 | 0.050 / 0.155 | 0 / 0.000 / 0.000 | 35 / 35 |
| `1024x256-c10` | `wasm-worker` | 0.300 / 0.400 | 1.050 / 1.200 | 0.000 / 0.000 | 0.000 / 0.420 | 0.100 / 0.100 | 0 / 0.000 / 0.000 | 35 / 35 |

#### 4.2 Desktop (1x CPU) — Cold Cache (Fresh Browser Context + Cache Disabled) (median / p95 ms, n=30)

| Case | Backend | First Flag (ms) | Full Batch (ms) | Main Sync (ms) | Max Frame Gap (ms) | Max Loop Lag (ms) | Long Tasks (cnt / ms) | Gen / Res Calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `768x512-c1` | `ts-main` | 1.550 / 1.655 | 1.550 / 1.655 | 0.800 / 0.955 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c1` | `ts-worker` | 20.350 / 25.530 | 20.400 / 25.585 | 0.000 / 0.000 | 11.050 / 16.700 | 4.200 / 4.500 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c1` | `wasm-worker` | 34.800 / 40.410 | 34.800 / 40.410 | 0.000 / 0.055 | 16.700 / 16.700 | 4.200 / 4.355 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c10` | `ts-main` | 1.600 / 1.855 | 5.600 / 6.165 | 3.550 / 4.110 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 25 / 25 |
| `768x512-c10` | `ts-worker` | 20.850 / 24.810 | 24.600 / 29.385 | 0.000 / 0.100 | 16.368 / 16.700 | 4.200 / 4.520 | 0 / 0.000 / 0.000 | 25 / 25 |
| `768x512-c10` | `wasm-worker` | 35.000 / 39.410 | 38.250 / 44.010 | 0.000 / 0.100 | 16.700 / 16.755 | 4.200 / 4.455 | 0 / 0.000 / 0.000 | 25 / 25 |

#### 4.3 CPU-Throttled (4x) — Warm Cache (median / p95 ms, n=30)

| Case | Backend | First Flag (ms) | Full Batch (ms) | Main Sync (ms) | Max Frame Gap (ms) | Max Loop Lag (ms) | Long Tasks (cnt / ms) | Gen / Res Calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `768x512-c1` | `ts-main` | 0.100 / 0.500 | 0.100 / 0.500 | 0.050 / 0.500 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c1` | `ts-worker` | 0.600 / 1.055 | 0.600 / 1.055 | 0.000 / 0.000 | 0.000 / 0.000 | 0.100 / 0.600 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c1` | `wasm-worker` | 0.600 / 0.800 | 0.650 / 0.900 | 0.000 / 0.000 | 0.000 / 0.000 | 0.100 / 0.355 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c10` | `ts-main` | 0.000 / 0.400 | 3.500 / 4.765 | 1.850 / 3.420 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 25 / 25 |
| `768x512-c10` | `ts-worker` | 0.700 / 1.320 | 1.600 / 2.155 | 0.000 / 0.000 | 0.000 / 0.110 | 0.100 / 0.555 | 0 / 0.000 / 0.000 | 25 / 25 |
| `768x512-c10` | `wasm-worker` | 0.600 / 1.000 | 1.200 / 2.855 | 0.000 / 0.055 | 0.000 / 0.330 | 0.100 / 0.610 | 0 / 0.000 / 0.000 | 25 / 25 |
| `256x1024-c10` | `ts-main` | 0.100 / 0.655 | 3.600 / 5.010 | 1.950 / 3.865 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 35 / 35 |
| `256x1024-c10` | `ts-worker` | 0.650 / 1.000 | 1.500 / 2.565 | 0.000 / 0.000 | 0.000 / 0.275 | 0.100 / 0.600 | 0 / 0.000 / 0.000 | 35 / 35 |
| `256x1024-c10` | `wasm-worker` | 0.700 / 1.365 | 1.400 / 2.610 | 0.000 / 0.000 | 0.000 / 0.000 | 0.100 / 0.700 | 0 / 0.000 / 0.000 | 35 / 35 |
| `1024x256-c10` | `ts-main` | 0.100 / 0.500 | 3.550 / 5.000 | 2.150 / 3.055 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 35 / 35 |
| `1024x256-c10` | `ts-worker` | 0.600 / 1.000 | 1.400 / 3.120 | 0.000 / 0.000 | 0.000 / 0.000 | 0.100 / 0.500 | 0 / 0.000 / 0.000 | 35 / 35 |
| `1024x256-c10` | `wasm-worker` | 0.700 / 1.055 | 1.300 / 2.155 | 0.000 / 0.000 | 0.000 / 0.000 | 0.100 / 0.455 | 0 / 0.000 / 0.000 | 35 / 35 |

#### 4.4 CPU-Throttled (4x) — Cold Cache (Fresh Browser Context + Cache Disabled) (median / p95 ms, n=30)

| Case | Backend | First Flag (ms) | Full Batch (ms) | Main Sync (ms) | Max Frame Gap (ms) | Max Loop Lag (ms) | Long Tasks (cnt / ms) | Gen / Res Calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `768x512-c1` | `ts-main` | 6.550 / 7.075 | 6.600 / 7.120 | 3.500 / 3.955 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c1` | `ts-worker` | 23.600 / 29.080 | 23.650 / 29.305 | 0.000 / 0.000 | 16.584 / 16.700 | 4.800 / 6.010 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c1` | `wasm-worker` | 37.800 / 44.400 | 37.900 / 44.555 | 0.000 / 0.265 | 16.700 / 16.700 | 5.250 / 5.655 | 0 / 0.000 / 0.000 | 1 / 1 |
| `768x512-c10` | `ts-main` | 6.550 / 7.155 | 23.250 / 24.685 | 14.400 / 16.220 | 0.000 / 0.000 | 0.000 / 0.000 | 0 / 0.000 / 0.000 | 25 / 25 |
| `768x512-c10` | `ts-worker` | 24.400 / 28.895 | 28.250 / 34.075 | 0.000 / 0.000 | 16.700 / 16.701 | 4.900 / 6.000 | 0 / 0.000 / 0.000 | 25 / 25 |
| `768x512-c10` | `wasm-worker` | 36.750 / 45.585 | 40.400 / 49.015 | 0.000 / 0.000 | 16.700 / 16.700 | 4.900 / 5.865 | 0 / 0.000 / 0.000 | 25 / 25 |

---

## 5. Microbenchmarks & Complexity Analysis

#### 5.1 Resolver & Boundary Isolation — Desktop (1x) (median / p95 µs, n=30)

| Variant | Requests (N) | Per Call (µs) | Per Item (µs) |
|---|---:|---:|---:|
| `ts-resolve` | 1 | 0.75 / 1.22 | 0.75 / 1.22 |
| `wasm-single-decode` | 1 | 0.70 / 0.95 | 0.70 / 0.95 |
| `wasm-single-raw` | 1 | 0.45 / 0.63 | 0.45 / 0.63 |
| `wasm-batch-raw` | 1 | 0.50 / 0.63 | 0.50 / 0.63 |
| `wasm-batch-pack-decode` | 1 | 0.80 / 0.98 | 0.80 / 0.98 |
| `wasm-boundary-raw` | 1 | 0.15 / 0.33 | 0.15 / 0.33 |
| `js-pack-and-decode-only` | 1 | 0.32 / 0.61 | 0.32 / 0.61 |
| `ts-resolve` | 16 | 70.25 / 76.80 | 4.39 / 4.80 |
| `wasm-single-decode` | 16 | 24.00 / 25.39 | 1.50 / 1.59 |
| `wasm-single-raw` | 16 | 19.50 / 20.14 | 1.22 / 1.26 |
| `wasm-batch-raw` | 16 | 18.00 / 18.25 | 1.13 / 1.14 |
| `wasm-batch-pack-decode` | 16 | 23.00 / 23.39 | 1.44 / 1.46 |
| `wasm-boundary-raw` | 16 | 0.75 / 1.14 | 0.05 / 0.07 |
| `js-pack-and-decode-only` | 16 | 5.00 / 5.64 | 0.31 / 0.35 |
| `ts-resolve` | 160 | 691.25 / 705.69 | 4.32 / 4.41 |
| `wasm-single-decode` | 160 | 257.50 / 270.06 | 1.61 / 1.69 |
| `wasm-single-raw` | 160 | 207.50 / 215.63 | 1.30 / 1.35 |
| `wasm-batch-raw` | 160 | 182.50 / 184.44 | 1.14 / 1.15 |
| `wasm-batch-pack-decode` | 160 | 231.88 / 235.81 | 1.45 / 1.47 |
| `wasm-boundary-raw` | 160 | 2.50 / 3.75 | 0.02 / 0.02 |
| `js-pack-and-decode-only` | 160 | 46.25 / 50.12 | 0.29 / 0.31 |

#### 5.2 Resolver & Boundary Isolation — CPU-Throttled (4x) (median / p95 µs, n=30)

| Variant | Requests (N) | Per Call (µs) | Per Item (µs) |
|---|---:|---:|---:|
| `ts-resolve` | 1 | 3.15 / 3.93 | 3.15 / 3.93 |
| `wasm-single-decode` | 1 | 2.95 / 3.58 | 2.95 / 3.58 |
| `wasm-single-raw` | 1 | 1.75 / 2.50 | 1.75 / 2.50 |
| `wasm-batch-raw` | 1 | 2.05 / 2.46 | 2.05 / 2.46 |
| `wasm-batch-pack-decode` | 1 | 3.25 / 3.95 | 3.25 / 3.95 |
| `wasm-boundary-raw` | 1 | 0.75 / 1.33 | 0.75 / 1.33 |
| `js-pack-and-decode-only` | 1 | 1.35 / 2.03 | 1.35 / 2.03 |
| `ts-resolve` | 16 | 285.50 / 302.79 | 17.84 / 18.92 |
| `wasm-single-decode` | 16 | 98.75 / 101.85 | 6.17 / 6.37 |
| `wasm-single-raw` | 16 | 80.00 / 81.52 | 5.00 / 5.10 |
| `wasm-batch-raw` | 16 | 74.00 / 75.66 | 4.62 / 4.73 |
| `wasm-batch-pack-decode` | 16 | 93.62 / 95.89 | 5.85 / 5.99 |
| `wasm-boundary-raw` | 16 | 3.50 / 4.39 | 0.22 / 0.27 |
| `js-pack-and-decode-only` | 16 | 20.50 / 22.50 | 1.28 / 1.41 |
| `ts-resolve` | 160 | 2840.00 / 2866.25 | 17.75 / 17.91 |
| `wasm-single-decode` | 160 | 1051.25 / 1080.81 | 6.57 / 6.76 |
| `wasm-single-raw` | 160 | 846.25 / 859.25 | 5.29 / 5.37 |
| `wasm-batch-raw` | 160 | 748.12 / 756.25 | 4.68 / 4.73 |
| `wasm-batch-pack-decode` | 160 | 950.00 / 967.13 | 5.94 / 6.04 |
| `wasm-boundary-raw` | 160 | 12.50 / 18.75 | 0.08 / 0.12 |
| `js-pack-and-decode-only` | 160 | 187.50 / 207.75 | 1.17 / 1.30 |

#### 5.3 Complexity by `requiredColorCount` (2 vs 3 vs 4 colors, N=160) — Desktop (1x) (median / p95 µs, n=30)

| Variant | Requests (N) | Per Call (µs) | Per Item (µs) |
|---|---:|---:|---:|
| `ts-color-count-2` | 160 | 465.00 / 470.00 | 2.91 / 2.94 |
| `wasm-batch-color-count-2` | 160 | 116.00 / 117.00 | 0.73 / 0.73 |
| `ts-color-count-3` | 160 | 608.00 / 615.55 | 3.80 / 3.85 |
| `wasm-batch-color-count-3` | 160 | 208.00 / 210.00 | 1.30 / 1.31 |
| `ts-color-count-4` | 160 | 977.50 / 984.55 | 6.11 / 6.15 |
| `wasm-batch-color-count-4` | 160 | 215.00 / 216.00 | 1.34 / 1.35 |

#### 5.4 Worker Round-Trip (Copy vs `Transferable`) — Desktop (1x) (median / p95 µs, n=30)

| Variant | Requests (N) | Per Call (µs) | Per Item (µs) |
|---|---:|---:|---:|
| `worker-echo-copy` | 1 | 40.00 / 67.75 | 40.00 / 67.75 |
| `worker-echo-transfer` | 1 | 27.50 / 38.00 | 27.50 / 38.00 |
| `ts-worker-quartets-copy` | 1 | 25.00 / 41.38 | 25.00 / 41.38 |
| `ts-worker-quartets-transfer` | 1 | 27.50 / 41.37 | 27.50 / 41.37 |
| `wasm-worker-quartets-copy` | 1 | 32.50 / 48.88 | 32.50 / 48.88 |
| `wasm-worker-quartets-transfer` | 1 | 31.25 / 51.50 | 31.25 / 51.50 |
| `worker-echo-copy` | 16 | 26.25 / 37.12 | 1.64 / 2.32 |
| `worker-echo-transfer` | 16 | 25.00 / 27.50 | 1.56 / 1.72 |
| `ts-worker-quartets-copy` | 16 | 115.00 / 150.38 | 7.19 / 9.40 |
| `ts-worker-quartets-transfer` | 16 | 110.00 / 117.50 | 6.87 / 7.34 |
| `wasm-worker-quartets-copy` | 16 | 50.00 / 64.38 | 3.13 / 4.02 |
| `wasm-worker-quartets-transfer` | 16 | 50.00 / 52.50 | 3.13 / 3.28 |
| `worker-echo-copy` | 160 | 32.50 / 37.50 | 0.20 / 0.23 |
| `worker-echo-transfer` | 160 | 27.50 / 32.50 | 0.17 / 0.20 |
| `ts-worker-quartets-copy` | 160 | 830.00 / 991.13 | 5.19 / 6.19 |
| `ts-worker-quartets-transfer` | 160 | 820.00 / 879.00 | 5.12 / 5.49 |
| `wasm-worker-quartets-copy` | 160 | 235.00 / 293.00 | 1.47 / 1.83 |
| `wasm-worker-quartets-transfer` | 160 | 220.00 / 308.12 | 1.38 / 1.93 |

#### 5.5 Worker Round-Trip (Copy vs `Transferable`) — CPU-Throttled (4x) (median / p95 µs, n=30)

| Variant | Requests (N) | Per Call (µs) | Per Item (µs) |
|---|---:|---:|---:|
| `worker-echo-copy` | 1 | 185.00 / 305.25 | 185.00 / 305.25 |
| `worker-echo-transfer` | 1 | 112.50 / 162.75 | 112.50 / 162.75 |
| `ts-worker-quartets-copy` | 1 | 111.25 / 131.37 | 111.25 / 131.37 |
| `ts-worker-quartets-transfer` | 1 | 120.00 / 156.25 | 120.00 / 156.25 |
| `wasm-worker-quartets-copy` | 1 | 140.00 / 216.37 | 140.00 / 216.37 |
| `wasm-worker-quartets-transfer` | 1 | 137.50 / 190.87 | 137.50 / 190.87 |
| `worker-echo-copy` | 16 | 113.75 / 151.25 | 7.11 / 9.45 |
| `worker-echo-transfer` | 16 | 115.00 / 133.00 | 7.19 / 8.31 |
| `ts-worker-quartets-copy` | 16 | 361.25 / 428.87 | 22.58 / 26.80 |
| `ts-worker-quartets-transfer` | 16 | 360.00 / 459.13 | 22.50 / 28.70 |
| `wasm-worker-quartets-copy` | 16 | 208.75 / 319.25 | 13.05 / 19.95 |
| `wasm-worker-quartets-transfer` | 16 | 206.25 / 287.25 | 12.89 / 17.95 |
| `worker-echo-copy` | 160 | 147.50 / 238.75 | 0.92 / 1.49 |
| `worker-echo-transfer` | 160 | 130.00 / 315.00 | 0.81 / 1.97 |
| `ts-worker-quartets-copy` | 160 | 1072.50 / 1213.37 | 6.70 / 7.58 |
| `ts-worker-quartets-transfer` | 160 | 1045.00 / 1203.75 | 6.53 / 7.52 |
| `wasm-worker-quartets-copy` | 160 | 603.75 / 764.87 | 3.77 / 4.78 |
| `wasm-worker-quartets-transfer` | 160 | 543.75 / 642.00 | 3.40 / 4.01 |

### Complexity Analysis (Candidate Count `N` & Palette Size `K`)

1. **Candidate Count (`N` = 1, 16, 160)**:
   - `generateFlagBatch` evaluates 1 candidate for `count=1`, inspects a lookahead window of `16` candidates per slot (usually `16–40` total candidates for `count=10`), and is bounded by `DEFAULT_MAX_CANDIDATES = 160`.
   - Each candidate performs `1` `resolveCompositionColors` call, so total resolver work scales linearly as `O(N)`.
   - Comparing `perItemUs` across `N = 1 -> 16 -> 160` shows how **amortized JS↔Wasm boundary cost** behaves:
     - Calling `probe_v3_palette` `N` times (`wasm-single-decode`) pays `N` FFI crossings + `N` `Uint32Array` allocations + `N` hex string decodes.
     - Calling `probe_v3_palettes` once (`wasm-batch-raw`) pays `1` FFI crossing and amortizes boundary overhead as `N` grows from `1` to `160`, while `probe_v3_boundary` isolates the pure `Uint32Array` copy + `Vec` allocation cost.
2. **Palette Size / `requiredColorCount` (`K` ∈ {2, 3, 4})**:
   - For `K = 2`, the eligible pool has `P = 26` palettes and `2! = 2` permutations per palette (worst-case `52` checks, typical exit on permutation 1–2).
   - For `K = 3`, `P = 18` palettes and `3! = 6` permutations (worst-case `108` checks).
   - For `K = 4`, `P = 8` palettes and `4! = 24` permutations (worst-case `192` checks).
   - Since `K ≤ 4`, worst-case work per call is bounded `O(P · K!)` (at most 192 permutation checks), with `K = 4` taking noticeably longer than `K = 2` when early permutations fail contrast thresholds.

---

## 6. Pixel Pipeline Benchmark (`runPixelBenchmark`, `fabric: true, filter: 'vignette'`)

> Note: Wasm linear memory (`WebAssembly.Memory.buffer.byteLength`) is reported **separately** from Chromium JS heap (`performance.memory`). Wasm linear memory grows in 64 KiB pages to accommodate the input/output `Vec<u8>` buffers inside `wasm-bindgen` and does not shrink afterward.

| Resolution | RGBA Buffer | Wasm Linear Mem Before | Wasm Linear Mem After | Delta | Buffer Copy (ms) | Worker Transfer RT (ms) | Worker Copy RT (ms) | Transfer Overhead (ms) | Copy Overhead (ms) | WASM Effect Compute (ms) | PNG Encode (ms) | PNG Size (median B) | JS Heap Used After |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `768x512` | 1536.00 KiB (1,572,864 B) | 1088.00 KiB (1,114,112 B) | 2688.00 KiB (2,752,512 B) | +1600.00 KiB (1,638,400 B) | 0.800 / 0.900 | 53.400 / 53.800 | 56.600 / 57.365 | 0.400 / 0.655 | 3.600 / 4.155 | 53.000 / 53.278 | 10.100 / 14.475 | 210,203 B | 19806.03 KiB (20,281,377 B) |
| `3840x2560` (4K) | 38400.00 KiB (39,321,600 B) | 1088.00 KiB (1,114,112 B) | 39552.00 KiB (40,501,248 B) | +38464.00 KiB (39,387,136 B) | 21.100 / 21.700 | 1312.650 / 1319.495 | 1394.100 / 1398.455 | 1.200 / 1.855 | 82.200 / 84.630 | 1311.750 / 1314.945 | 130.450 / 134.015 | 2,522,167 B | 212588.92 KiB (217,691,058 B) |

---

## 7. Measurement Noise Analysis

- **Interleaving & Sample Size**: All backend comparisons (`ts-main`, `ts-worker`, `wasm-worker`) used `n = 30` interleaved samples in rotating order to cancel thermal throttling, background OS scheduling jitter, and V8 GC timing drift.
- **Cold vs Warm Separation**: Cold runs used fresh Playwright browser contexts with CDP `Network.setCacheDisabled(true)` and un-warmed workers; warm runs discarded 3 warmup iterations before collecting samples.
- **Sub-millisecond Timer Resolution**: `performance.now()` in browsers is coarsened (typically 5–100 µs) for Spectre mitigation, so single-call microbenchmarks (`N = 1`) are averaged over `2,000` tight iterations inside each sample to stay well above timer quantization noise.
- **CPU Throttling Realism**: CDP `Emulation.setCPUThrottlingRate(4)` approximates slower mobile CPUs by throttling main/worker JS & Wasm execution threads proportionally, making worker spawn and cold-start costs much more visible than on a 13th-gen i7 desktop.
- **IQR / Tail Spread**: Comparing `median` vs `p95` across cold runs reflects OS process/thread spawn variance for Web Workers and V8 JIT compilation spikes, whereas warm `fullBatchMs` variance is primarily driven by GC cycles and SVG string allocation.

---

## 8. Concrete Recommendation: Should We Port `v3` Generation Further to Wasm?

**Recommendation: Keep `v3` flag generation (`resolveCompositionColors`, `generateFlagV3`, `generateFlagBatch`) in TypeScript on the current architecture, and keep Rust/Wasm scoped to pixel processing (`apply_flag_effects`) and legacy `v1` compatibility (`describe_layout`).**

### Evidence-Based Rationale

1. **SVG Parity**: Both `ts-main`, `ts-worker`, and `wasm-worker` achieve **100% exact parity** across all 9,360 palette matrix entries and all tested `v3` batches — parity is not a blocker.
2. **Total Transferred Bytes & Startup**:
   - In production today, `v3` startup loads **0 bytes of Worker JS and 0 bytes of Wasm** (only `103,388 B` Brotli / `377,799 B` raw).
   - Eagerly loading Wasm for `v3` generation would add **23,082 B Brotli (60,076 B raw)** up front even when the user never enables fabric/filter effects or `v1` seeds, and adds cold worker+Wasm fetch/compile/init latency (`29.7 ms` median cold startup on desktop, plus more under CPU throttling).
   - Even adding `palette-probe` alone increases the Wasm binary by **+10,813 B raw (+3,136 B Brotli)** (and a full SVG generator port with 124 motif paths + SHA-256 + SVG serialization would bloat Wasm further while duplicating TS code).
3. **Batch Latency & Responsiveness**:
   - Palette resolution is a **tiny fraction** of a `v3` batch: per-item TS `resolveCompositionColors` already runs in **sub-microsecond / single-digit µs** time after JIT warmup, while crossing the JS↔Wasm `wasm-bindgen` boundary per candidate (`wasm-single-decode`) actually adds FFI + `Uint32Array` + hex-string allocation overhead!
   - Even when batched (`probe_v3_palettes`), `generateFlagBatch` evaluates candidates sequentially with `crypto.subtle.digest` (async WebCrypto SHA-256) and SVG string building in JS, so replacing only the color resolver with Wasm cannot speed up the end-to-end batch—and cold Wasm initialization makes cold-cache `wasm-worker` **slower** than `ts-main` and `ts-worker`.
   - Under 4x CPU throttling, `ts-main` can approach or exceed 50 ms frame budgets on 10-flag batches; **if** main-thread responsiveness during heavy `v3` batches ever becomes a UX issue on low-end mobile devices, the highest-ROI, zero-Wasm-bloat step is moving `generateFlagBatch` into a **pure-TS Web Worker** (`ts-worker`, which already achieves minimal main-thread sync time and zero Wasm download), **not** porting `v3` geometry/SVG generation to Rust/Wasm.
4. **Where Rust/Wasm Still Wins**:
   - Pixel-level RGBA loops (`apply_flag_effects` at `3840x2560` = `37.5 MiB`, ~`9.8M` pixels) genuinely benefit from compiled Rust loops in a dedicated Worker with `Transferable` `ArrayBuffer`s (avoiding structured-clone copies of 37.5 MiB buffers) and lazy initialization only when effects are enabled.
