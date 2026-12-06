# Flag Design Review — `v6` Visual & Structural Acceptance Report

> **Vote separation note:** All blind evaluations recorded in this report are **worker acceptance votes** stored solely in `benchmarks/FLAG-DESIGN-REVIEW.md` and `tests/fixtures/flag-design-review.json`. They are strictly separate from user preference sessions stored in IndexedDB.

## Reproduction Command

```bash
pnpm test
pnpm exec playwright test tests/flag-design-visual.spec.ts --project=chromium
```

Full Chromium visual & pixel acceptance suite runtime: **6.6 s** total (`inspectFlagBatches` across 18 `v6` seeds × 3 aspect ratios `3:2`, `1:4`, `4:1`: **985 ms**; 0 pixel findings).

---

## 1. Frozen Pre-Edit Baseline & Reproduced `v5` Defects

Before modifying any generator code, output SHA-256 fingerprints were frozen in `tests/fixtures/flag-design-review.json` across `v2`, `v3`, `v4`, and `v5` seeds and verified bit-for-bit in `tests/flags-v6.test.ts`.

| Study Seed | `v5` Composition ID | Reproduced Visual Defect |
| --- | --- | --- |
| `v5:review-study-0` | `pale/step/paired/horizontal/plain` | Staircase step contour colliding with vertical pale and broken paired stripe |
| `v5:review-study-2` | `pale/peak/band/horizontal/plain` | Splayed chevron/peak arms merging arbitrarily into vertical pale |
| `v5:review-study-5` | `halves/peak/band/horizontal/plain` | Kink at vertical dividing seam where peak apex does not align with divider |

`v6` eliminates these defects by construction: shared axes, miter joints, exact perpendicular border offsets, upright aspect-locked emblems, and post-sRGB neighborhood ink auditing.

---

## 2. 30 Rounds × 9 Measurement Series (`bench-s-0..`)

Predetermined series run through `drawReviewRound` (`30` rounds × `9` = `270` flags per edition at canonical `768×512`):

| Edition | Total Flags | Candidates Consumed | Elapsed (ms) | Unique Compositions | Unique Motifs | Plain (0-motif) | Cross-Session Skeleton Repeats | Families Covered |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `v4` (classic baseline) | 270 | 1,765 | 448 | 33 | 91 | 98 | 149 | 9 / 9 |
| `v5` (previous baseline) | 270 | 456 | 1,200 | 116 | 13 | 132 | 67 | 9 / 9 (skewed: `divided=91`, `bordered=2`, `hoist-emblem=1`) |
| `v6` (constructed fix) | 270 | 414 | 1,722 | 137 | 67 | 113 | 132 (0 within any 3-round window) | 9 / 9 (balanced: `19..44` per family) |

### Family Distribution Across 270 Flags (`30 × 9`)

| Family | `v4` | `v5` | `v6` |
| --- | ---: | ---: | ---: |
| `wedge` | 31 | 58 | 44 |
| `divided` | 36 | 91 | 34 |
| `cross` | 33 | 32 | 32 |
| `diagonal` | 35 | 72 | 32 |
| `saltire` | 28 | 3 | 29 |
| `hoist-emblem` | 25 | 1 | 28 |
| `canton` | 34 | 8 | 27 |
| `center-emblem` | 25 | 3 | 25 |
| `bordered` | 23 | 2 | 19 |

---

## 3. Independent Pixel & Export Verification (`tests/flag-design-visual.spec.ts`)

| Check | Scope | Result |
| --- | --- | --- |
| Promised symmetry axis mask (1 px AA tolerance) | `wedge-hoist`, `cross-nordic`, 18 `v6` seeds × (`3:2`, `1:4`, `4:1`) | **PASS** (0 findings) |
| Stripe continuity (4-connected edge-to-edge BFS) | `cross-nordic` H/V arms, `diagonal-bend` | **PASS** |
| Perpendicular border thickness across arms | `wedge-hoist` upper & lower arms (`±2.5 px` tolerance) | **PASS** |
| Emblem perimeter clearance buffer | `canton` + all 18 `v6` seeds × (`3:2`, `1:4`, `4:1`) | **PASS** (0 intrusions) |
| Valid asymmetric canton positive control | `canton` (`fieldSymmetry === 'asymmetric'`) | **PASS** (passes asymmetric check & fails horizontal symmetry check as expected) |
| Negative control: intentionally shifted cross arm (+14 px) | Synthetic broken SVG | **PASS** (symmetry check correctly FAILS) |
| Negative control: intentionally broken wedge border (30 px gap) | Synthetic broken SVG | **PASS** (border thickness check correctly FAILS) |
| UI preview vs downloaded flat SVG vs downloaded flat PNG (effect=none) | `v6:parity-wedge-1`, `v6:parity-cross-2`, `v6:parity-canton-3` | **PASS** (max channel diff `<= 2`) |

### Generated Side-by-Side Comparison Sheets (`cmp-tune-0..8`)

- `test-output/design-review/compare-v4-grid1.png`
- `test-output/design-review/compare-v5-grid1.png`
- `test-output/design-review/compare-v6-grid1.png`
- `test-output/design-review/batch-{768x512,192x768,768x192}-sheet-{1,2}.png`

---

## 4. Worker Blind Visual Review (Card Size `300×200` & Thumbnail `48×32`)

Each blind round evaluated **8 whole untuned 3×3 grids** (`4` fresh `v5` rounds + `4` fresh `v6` rounds = `72` flags per round) shuffled behind blind labels `A..H` at both card size and 32 px height. Every flag was marked *Keep* ("nechal bych si"), *Clash* ("rušivé dvojice"), or *Construction defect* ("vadná napojení") **before** opening `test-output/design-review/blind-key.json`.

### Blind Round 1 (`blind-holdout`, pre-color-refinement)

| Edition | Blind Grids | Keep ("nechal bych si") | Clashing Pairs | Confirmed Construction Defects |
| --- | --- | ---: | ---: | ---: |
| `v5` | C, D, E, F | 13 / 36 (36.1%) | 2 / 36 (5.6%) | **21 / 36 (58.3%)** |
| `v6` | A, B, G, H | 31 / 36 (86.1%) | 5 / 36 (13.9%) | **0 / 36 (0.0%)** |

**Iteration triggered by Round 1:** Although `v6` had 0 construction defects, 5 `v6` flags (`A#3`, `B#9`, `G#1`, `G#8`, `H#7`) showed cool chromatic non-metal fields (`teal`/`royal-blue`) directly bordering `plum`/`navy`/`forest`. We tightened `areCompetingSaturatedFields` in `src/flags/v6/colors.ts` (chromatic threshold `0.115 -> 0.070`, same-quadrant hue proximity guard `< 75°`, neutral-anchored 3-clique triads) and repeated the blind review on a **fresh untouched series** (`blind-holdout-r2`).

### Blind Round 2 — Acceptance Series (`blind-holdout-r2`, fresh untuned series)

| Edition | Blind Grids | Keep ("nechal bych si") | Clashing Pairs | Confirmed Construction Defects |
| --- | --- | ---: | ---: | ---: |
| `v5` | B, D, G, H | 8 / 36 (22.2%) | 2 / 36 (5.6%) | **26 / 36 (72.2%)** |
| `v6` | A, C, E, F | **35 / 36 (97.2%)** | **1 / 36 (2.8%)** | **0 / 36 (0.0%)** |

#### Round 2 Blind Sheet Manifest & Seeds (`test-output/design-review/`)

| Blind Grid | Edition | Card Sheet / 32px Sheet | Keep / Clash / Defect | Seeds (`#1..#9`) |
| --- | --- | --- | --- | --- |
| **A** | `v6` | `blind-grid-A-card.png`, `blind-grid-A-32px.png` | **9 / 0 / 0** | `v6:blind-holdout-r2-16`, `19`, `21`, `15`, `27`, `20`, `22`, `23`, `24` |
| **B** | `v5` | `blind-grid-B-card.png`, `blind-grid-B-32px.png` | 2 / 0 / 7 | `v5:blind-holdout-r2-43`, `46`, `40`, `41`, `42`, `48`, `49`, `50`, `39` |
| **C** | `v6` | `blind-grid-C-card.png`, `blind-grid-C-32px.png` | **9 / 0 / 0** | `v6:blind-holdout-r2-45`, `39`, `42`, `50`, `40`, `53`, `44`, `37`, `38` |
| **D** | `v5` | `blind-grid-D-card.png`, `blind-grid-D-32px.png` | 1 / 1 / 7 | `v5:blind-holdout-r2-34`, `25`, `38`, `33`, `29`, `36`, `37`, `30`, `31` |
| **E** | `v6` | `blind-grid-E-card.png`, `blind-grid-E-32px.png` | **9 / 0 / 0** | `v6:blind-holdout-r2-1`, `6`, `2`, `3`, `5`, `7`, `10`, `14`, `0` |
| **F** | `v6` | `blind-grid-F-card.png`, `blind-grid-F-32px.png` | **8 / 1 / 0** | `v6:blind-holdout-r2-30`, `31`, `29`, `34`, `35`, `32`, `33`, `36`, `28` |
| **G** | `v5` | `blind-grid-G-card.png`, `blind-grid-G-32px.png` | 2 / 0 / 7 | `v5:blind-holdout-r2-14`, `11`, `23`, `13`, `16`, `19`, `18`, `24`, `10` |
| **H** | `v5` | `blind-grid-H-card.png`, `blind-grid-H-32px.png` | 3 / 1 / 5 | `v5:blind-holdout-r2-6`, `0`, `9`, `5`, `2`, `7`, `8`, `3`, `1` |

---

## 5. Acceptance Verdict

- **Zero confirmed construction defects in `v6`:** **PASSED** (`0 / 36` in Round 1, `0 / 36` in Round 2, `0` pixel defects across `3:2`, `1:4`, `4:1`).
- **Higher blind keep rate vs `v5`:** **PASSED** (`97.2%` vs `22.2%` on fresh acceptance series `blind-holdout-r2`).
- **Preserved structural & motif diversity:** **PASSED** (`9/9` balanced families, `137` distinct compositions, `67` unique emblems across 30 rounds).
