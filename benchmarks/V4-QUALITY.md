# Flag Generator — `v4` Quality, Visual Diversity & Provenance Report

> Generated and verified by `node scripts/bench-flags-v4.mjs`. Raw metrics, borderline pair logs, and blinded contact-sheet mappings are saved in gitignored [test-output/v4-quality-results.json](../test-output/v4-quality-results.json) and [test-output/v4-blind-key.json](../test-output/v4-blind-key.json).

## 1. Environment, Sample Design & Reproduction Commands

- **Generated at**: `2026-11-14T18:05:37.456Z`
- **Node.js**: `v22.21.1`
- **OS / Kernel**: `Linux 6.14.0-37-generic (x64)`
- **CPU**: `13th Gen Intel(R) Core(TM) i7-13650HX` (`20` logical CPUs; `12` worker threads used for parallel block evaluation)
- **Sample size**: `100,000` fixed seeds per version (`v3:bench-0`..`v3:bench-99999` vs `v4:bench-0`..`v4:bench-99999`) at canonical `768x512`
- **Block structure**: `2,000` identical blocks of `50` consecutive seeds (`1,225` pairwise comparisons per block; `4,999,950,000` total unordered pairs per version)
- **Shared quality evaluator**: `createVisualSignature`, `compareV4Visuals`, `areV4VisualsSimilar` (`V4_VISUAL_SIMILARITY_THRESHOLD = 0.11`), and `matchesNationalPattern` from `src/flags/v4/quality.ts` and `src/flags/v4/national-patterns.ts` applied identically to both `v3` and `v4`
- **Full 100k run wall time**: `39.47 s` (`25.74 s` for `v3`, `12.95 s` for `v4`, plus batch timings, blinded contact sheets, and provenance checks)

### Exact Commands

```bash
# Run full 100,000-seed v3 vs v4 quality benchmark, batch timings, blinded sheets, and provenance check
node scripts/bench-flags-v4.mjs

# Unit & compatibility tests + lint + typecheck
pnpm test && pnpm lint
```

---

## 2. 100,000-Seed Quality Comparison (`v3` vs `v4`)

### 2.1 Core Quality & Diversity Metrics

| Metric | `v3` (`N = 100,000`) | `v4` (`N = 100,000`) | Improvement / Delta | Target |
|---|---:|---:|---:|---|
| **Unique `V4VisualSignature`s** | `71,028` | `100,000` | `+28,972` unique | — |
| **Exact-match pair rate (`V4VisualSignature`)** | `6.3328e-5` (`316,639` pairs) | `0` (`0` pairs) | **∞ (`> 316,639×` lower)** | `>= 10×` lower (**PASS**) |
| **Unique normalized SVGs** | `71,092` | `100,000` | `+28,908` unique | — |
| **Exact-match pair rate (normalized SVG)** | `6.3314e-5` (`316,565` pairs) | `0` (`0` pairs) | **∞ (`> 316,565×` lower)** | `>= 10×` lower (**PASS**) |
| **50-seed block visual-match rate (`dist < 0.11`)** | `407 / 2,000` (**20.35%**) | `30 / 2,000` (**1.50%**) | **`13.57×` lower** | `>= 3×` lower (**PASS**) |
| **Blocks with motif-bearing visual matches** | `28 / 2,000` (`1.40%`) | `3 / 2,000` (`0.15%`) | `9.33×` lower | — |
| **Blocks with only motif-less visual matches** | `379 / 2,000` (`18.95%`) | `27 / 2,000` (`1.35%`) | `14.04×` lower | — |
| **Total visual-match pairs (`2,000 × 1,225` pairs)** | `482` (`454` plain, `28` motif) | `31` (`28` plain, `3` motif) | `15.55×` fewer pairs | — |
| **National-pattern rate (`matchesNationalPattern`)** | `749 / 100,000` (**0.749%**) | `0 / 100,000` (**0.000%**) | **`0` matches** | Minimize |
| **Motif-less (`plain`) share** | `15,890 / 100,000` (`15.89%`) | `15,720 / 100,000` (`15.72%`) | `-0.17 pp` | — |

### 2.2 Visible Color-Count Distribution (`96×64` Field Grid + Unoccluded Symbol Centers)

| Visible Colors | `v3` Count (`N = 100,000`) | `v3` Share | `v4` Count (`N = 100,000`) | `v4` Share | `v4` Target Weight |
|---|---:|---:|---:|---:|---:|
| **2 colors** | `31,896` | `31.90%` | `42,150` | `42.15%` | `42%` |
| **3 colors** | `58,392` | `58.39%` | `44,887` | `44.89%` | `45%` |
| **4 colors** | `9,712` | `9.71%` | `11,003` | `11.00%` | `11%` |
| **5 colors** | `0` | `0.00%` | `1,960` | `1.96%` | `2%` |
| **Other (`<= 1` or `>= 6`)** | `0` | `0.00%` | `0` | `0.00%` | `0%` |

### 2.3 Family & Motif Coverage Across 100,000 `v4` Flags

- **Balanced structural families (`9` total)**: `divided` (`11,146`), `center-emblem` (`11,051`), `wedge` (`11,079`), `cross` (`11,128`), `saltire` (`11,081`), `canton` (`11,182`), `hoist-emblem` (`11,199`), `bordered` (`11,179`), `diagonal` (`10,955`) — each within `10.96%–11.20%`.
- **Distinct `v4` compositions observed**: all `33` compositions in `V4_COMPOSITIONS`.
- **Distinct motifs observed**: all `124 / 124` catalog motifs exercised (`251`–`1,023` occurrences per motif depending on slot eligibility across `small` / `wide` / `tall` / `center`).
- **Pre-tuning diagnostic context**: An initial 100k benchmark prior to `v4` palette/composition tuning revealed a `52.65%` (`1,053 / 2,000` blocks) visual-match block rate caused by (1) `56.04%` motif-less flags (`7` of `9` families lacked 2-color motif compositions) and (2) `~56.8%` of dominant `field` colors landing in near-neutral `veryLight`/`veryDark` OKLab endpoints. Adding 2-color motif support across all `9` families, `0.82` motif-composition weighting, and 6-band chromatic `field` OKLCH sampling reduced the `v4` visual-match block rate from `52.65%` to **`1.50%`** (`35.1×` improvement over pre-tuning; `13.57×` better than `v3`).

---

## 3. Blinded Contact-Sheet Methodology & Visual Inspection

### 3.1 Methodology

- Fixed sample: Block `0` (`50` consecutive seeds: `v3:bench-0..49` and `v4:bench-0..49`) at `768×512`, serialized with `renderFlagSvg` and laid out at identical `240×160` (`3:2`) card dimensions in a 5-column dark-neutral grid:
  - [test-output/v4-blind-sheet-A.html](../test-output/v4-blind-sheet-A.html) (blinded `A-01`..`A-50`, decoded in `v4-blind-key.json` as **`v4`**)
  - [test-output/v4-blind-sheet-B.html](../test-output/v4-blind-sheet-B.html) (blinded `B-01`..`B-50`, decoded in `v4-blind-key.json` as **`v3`**)
- Both HTML sheets were rendered to full-page PNGs via Playwright Chromium (`1320×1960` viewport) and inspected visually without version/seed overlays before decoding `test-output/v4-blind-key.json`.

### 3.2 Visual Inspection Findings

1. **Silhouettes & structural variety**:
   - **Sheet A (`v4`)**: Exhibits strong geometric diversity across all 9 structural families in 50 flags — quartered (`A-24`), vertical/horizontal divided (`A-01`, `A-05`, `A-19`, `A-22`, `A-26`, `A-28`), hoist wedges/palls (`A-03`, `A-04`, `A-12`, `A-27`, `A-45`), offset crosses (`A-06`, `A-10`, `A-14`, `A-35`, `A-41`, `A-43`), diagonal bends (`A-16`, `A-29`, `A-33`, `A-42`, `A-44`, `A-46`, `A-50`), saltires with medallions/lozenges (`A-07`, `A-11`, `A-31`, `A-40`, `A-47`), bordered frames (`A-15`, `A-32`, `A-36`, `A-38`), cantons (`A-08`, `A-13`, `A-17`, `A-30`, `A-49`), and hoist/center emblems (`A-02`, `A-09`, `A-18`, `A-20`, `A-21`, `A-23`, `A-25`, `A-34`, `A-37`, `A-39`, `A-48`).
   - **Sheet B (`v3`)**: Displays noticeably more repeated symmetric layouts (`B-07`, `B-44` horizontal tricolors; `B-31`, `B-45` plain quartered; `B-19`, `B-41` fish-in-saltire-lozenge; `B-08`, `B-22` canyon motif).
2. **Dominant motifs & 240×160 legibility**:
   - **Sheet A (`v4`)**: Monochrome silhouettes (`sun` `A-02`, `caravel` `A-04`, `helmet` `A-07`, `crab` `A-08`, `key` `A-09`, `sword` `A-15`, `cross-of-lorraine` `A-18`, `elephant` `A-21`, `fleur-de-lis` `A-24`, `nautilus` `A-27`, `torch` `A-37`, `trident` `A-45`, `maple-leaf` `A-50`) and multi-motif rhythm arrays (`4×` `cross-of-lorraine` `A-13`, `3×` `lightning-bolt` `A-16`, `4×` `obelisk` `A-17`, `3×` `cactus` `A-19`, `3×` `dolphin` `A-28`, `4×` `wheel` `A-30`, `3×` `hare` `A-32`, `3×` `rainbow-arch` `A-34`, `3×` `hammer` `A-36`, `4×` `tulip` `A-49`) remain sharp and recognizable at thumbnail scale.
   - Notable edge check: `A-03` (`v4:bench-2`, `wedge-fly-motif`, `#140b07` `scroll` on `#009f61` emerald field) passes WCAG `>= 3:1` luminance contrast at **`5.67:1`**, though the dark-on-medium-green value pairing reads subtler at `240×160` than light-on-dark emblems. `A-33` (`v4:bench-32`, `diagonal-corner-motif`, `gonfalon`) renders at `123.37×171.35` px on `768×512`, well above the `32 px` legibility floor.
3. **National-flag similarity**:
   - **Sheet A (`v4`)**: Zero national-flag lookalikes (`0` matches in `matchesNationalPattern` across all 100,000 seeds).
   - **Sheet B (`v3`)**: `B-07` (`v3:bench-6`, `divided-tricolor-horizontal`, `['#ffffff', '#002868', '#bf0a30']`) visually resembles the Russian tricolor (`matchesNationalPattern` returned `false` only because `#002868`/`#bf0a30` lie slightly outside the `0.11` OKLab tolerance from `#0039a6`/`#d52b1e`); `B-14` (`v3:bench-13`) evokes a Canadian pale with `pine-tree`; `B-25` (`v3:bench-24`) resembles a Belgian/Romanian-style vertical tricolor. Across the full 100k sample, `v3` also produced `749` exact `matchesNationalPattern` hits (e.g. `v3:bench-327`, `v3:bench-389`, `v3:bench-481`, `v3:bench-512`, `v3:bench-543`).

### 3.3 Concrete Sample Seeds & Borderline Similarity Pairs (`V4_VISUAL_SIMILARITY_THRESHOLD = 0.11`)

Neither Sheet A (`v4` Block 0) nor Sheet B (`v3` Block 0) contained any pairs with `compareV4Visuals <= 0.16`. Across the full `2,000`-block (`100,000`-seed) evaluation, representative close and borderline pairs are:

| Version | Seed A | Seed B | `compareV4Visuals` | `areV4VisualsSimilar` | Composition(s) | Motif(s) | Palette A | Palette B |
|---|---|---|---:|:---:|---|---|---|---|
| `v4` | `v4:bench-28721` | `v4:bench-28747` | `0.040532` | `true` (close match) | `bordered-plain` | `—` | `#ba3c8c, #f7f5ed` | `#8856be, #f6f9f4` |
| `v4` | `v4:bench-57632` | `v4:bench-57634` | `0.105988` | `true` (borderline) | `center-rhythm-motif` | `oak-leaf` | `#3c0042, #f1f0eb, #001217` | `#280172, #fefaf3, #030a0d` |
| `v4` | `v4:bench-56751` | `v4:bench-56793` | `0.108584` | `true` (borderline) | `wedge-divided-plain` | `—` | `#950000, #8fdf9c` | `#872100, #f8f6f0` |
| `v4` | `v4:bench-10733` | `v4:bench-10734` | `0.110208` | `false` (borderline) | `wedge-divided-plain` | `—` | `#6d1b00, #000d1d, #fbf5e5` | `#005020, #000d16, #eaf2f1` |
| `v4` | `v4:bench-2503` | `v4:bench-2537` | `0.110597` | `false` (borderline) | `saltire-lozenge-motif` | `pine-tree` | `#2c3400, #dac06d` | `#2c2f00, #f0efec` |
| `v3` | `v3:bench-3784` | `v3:bench-3786` | `0.108257` | `true` (borderline) | `divided-tricolor-horizontal` | `—` | `#f8fafc, #e11d48, #0f172a` | `#f8fafc, #e11d48, #0f172a` |
| `v3` | `v3:bench-2802` | `v3:bench-2826` | `0.113786` | `false` (borderline) | `divided-quartered` | `—` | `#14532d, #ffd100` | `#003580, #ffd100` |
| `v3` | `v3:bench-3522` | `v3:bench-3544` | `0.116982` | `false` (borderline) | `cross-symmetric-center` | `compass-rose` | `#ffffff, #0038a8` | `#ffffff, #14532d` |

---

## 4. Batch Generation Latency (`generateFlagBatch`, `768×512`, `n = 30`)

Measured in Node.js (`v22.21.1`) after 3 warmup iterations per `(version, count)` pair across `30` distinct root seeds (`v3:bench-950000..950029` vs `v4:bench-950000..950029`):

| Version | Batch Count | First Flag Median / p95 (ms) | Full Batch Median / p95 (ms) | First Flag Mean (ms) | Full Batch Mean (ms) |
|---|---:|---:|---:|---:|---:|
| `v3` | `1` | `0.040 / 0.072` | `0.040 / 0.072` | `0.047` | `0.047` |
| `v4` | `1` | `0.252 / 0.700` | `0.253 / 0.701` | `0.289` | `0.290` |
| `v3` | `5` | `0.034 / 0.064` | `0.390 / 0.581` | `0.039` | `0.404` |
| `v4` | `5` | `0.170 / 0.631` | `6.304 / 8.354` | `0.219` | `6.302` |
| `v3` | `10` | `0.029 / 0.045` | `0.877 / 1.095` | `0.032` | `0.898` |
| `v4` | `10` | `0.150 / 0.567` | `9.448 / 13.988` | `0.196` | `9.747` |

- **Interactive responsiveness**: `v4` streams item 1 (`rootSeed`) in **`0.15–0.25 ms` median** (`< 0.71 ms` p95) and completes a full 10-flag visually-deduplicated batch (with up to `16` lookahead candidates per slot, OKLab color-history scoring, and `V4VisualSignature` comparisons) in **`9.45 ms` median** (`13.99 ms` p95) — well under a single `16.67 ms` animation frame.

---

## 5. `ASSET_CREDITS.md` Provenance & License Verification

Programmatic verification inside `scripts/bench-flags-v4.mjs` (`verifyAssetCreditsProvenance`) cross-checked every entry in `motifCatalog` (`src/flags/symbols.ts`) and every motif ID emitted across all `100,000` `v4` flags (`33` `V4_COMPOSITIONS`) against [ASSET_CREDITS.md](../ASSET_CREDITS.md):

- **Total motifs in `motifCatalog`**: `124` (`0` invalid `origin` records; `0` missing in `ASSET_CREDITS.md`)
- **Observed distinct motifs in 100k `v4` run**: `124 / 124` (`0` unverified motifs)
- **License breakdown**:
  - `original` (project-authored CC0 1.0 / Public Domain vector silhouettes): `121`
  - `CC0-1.0` (verified external Openclipart assets with documented modifications): `2` (`fleur-de-lis`, `rose`)
  - `Public Domain` (verified external Wikimedia Commons `PD-self` asset with documented modifications): `1` (`eagle`)
- **Result**: **PASS** (`100%` of `v4` motifs carry verified CC0 1.0 / Public Domain provenance and documented license terms in `ASSET_CREDITS.md`).
