import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { selectRandomV4Seed } from '../src/app/random-v4.ts';
import { generateFlagBatch } from '../src/flags/batch.ts';
import { generateModernFlag } from '../src/flags/generate-v6.ts';
import { generateFlagV8, V8_RESERVE_SEEDS } from '../src/flags/generate-v8.ts';
import {
  extractPreferenceFeatures,
  PREFERENCE_FEATURE_KEYS,
  scorePreference,
  type PreferenceProfile,
} from '../src/flags/preferences/ranking.ts';
import {
  createEmptyReviewSession,
  drawReviewRound,
  type ReviewCard,
  type ReviewSession,
} from '../src/flags/preferences/review.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import { createRng, parseSeed, type V8Seed } from '../src/flags/seed.ts';
import {
  areCompositionsSimilar,
  COMPOSITION_SIMILARITY_THRESHOLD,
  compositionDistance,
} from '../src/flags/structure.ts';
import { flagSymbols } from '../src/flags/symbols.ts';
import type { FlagDesign, FlagLayer, FlagSize, Point, SymbolId } from '../src/flags/types.ts';
import { createVisualSignature, type V4VisualSignature } from '../src/flags/v4/quality.ts';
import {
  APPROVED_HISTORIC_SYMBOL_IDS,
  APPROVED_SYMBOL_ID_SET,
} from '../src/flags/v8/catalog.ts';

const SIZE: FlagSize = { width: 768, height: 512 };
const OUT_DIR = path.resolve(process.cwd(), 'test-output/v8-diversity');
const NEUTRAL_GRAYS = ['#e2e8f0', '#94a3b8', '#475569', '#cbd5e1', '#1e293b'] as const;

/**
 * Strips all symbols and maps field fills in first-appearance order to a fixed
 * neutral grayscale palette so compositions can be inspected without color or
 * motif identity bias.
 */
function toNeutralFlagDesign(design: FlagDesign): FlagDesign {
  const map = new Map<string, string>();
  const layers: FlagLayer[] = [];
  for (const layer of design.layers) {
    if (layer.kind === 'symbol') continue;
    const key = layer.fill.trim().toLowerCase();
    let neutral = map.get(key);
    if (!neutral) {
      neutral = NEUTRAL_GRAYS[map.size % NEUTRAL_GRAYS.length];
      map.set(key, neutral);
    }
    layers.push({ ...layer, fill: neutral });
  }
  return { size: design.size, layers };
}

// ---------------------------------------------------------------------------
// Independent 48x32 geometric/pixel metric (does NOT call compositionDistance
// or any function from src/flags/structure.ts).
// ---------------------------------------------------------------------------
const IND_COLS = 48;
const IND_ROWS = 32;
const IND_N = IND_COLS * IND_ROWS;

interface IndependentNeutralRaster {
  readonly labels: Uint8Array;
  readonly edges: Uint8Array;
  readonly motifBoxes: readonly Readonly<{ cx: number; cy: number; area: number }>[];
}

function pointInPoly(px: number, py: number, pts: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function rasterizeNeutralIndependent(design: FlagDesign): IndependentNeutralRaster {
  const { width, height } = design.size;
  const fieldLayers = design.layers.filter((l) => l.kind !== 'symbol');
  const colorToLabel = new Map<string, number>();
  const labels = new Uint8Array(IND_N);

  for (let y = 0; y < IND_ROWS; y++) {
    const py = ((y + 0.5) / IND_ROWS) * height;
    const row = y * IND_COLS;
    for (let x = 0; x < IND_COLS; x++) {
      const px = ((x + 0.5) / IND_COLS) * width;
      let hit = '#000000';
      for (let i = fieldLayers.length - 1; i >= 0; i--) {
        const layer = fieldLayers[i];
        if (layer.kind === 'rect') {
          if (
            px >= layer.box.x &&
            px <= layer.box.x + layer.box.width &&
            py >= layer.box.y &&
            py <= layer.box.y + layer.box.height
          ) {
            hit = layer.fill.trim().toLowerCase();
            break;
          }
        } else if (layer.kind === 'circle') {
          const dx = px - layer.center[0];
          const dy = py - layer.center[1];
          if (dx * dx + dy * dy <= layer.radius * layer.radius) {
            hit = layer.fill.trim().toLowerCase();
            break;
          }
        } else if (layer.kind === 'polygon' && pointInPoly(px, py, layer.points)) {
          hit = layer.fill.trim().toLowerCase();
          break;
        }
      }
      let lbl = colorToLabel.get(hit);
      if (lbl === undefined) {
        lbl = colorToLabel.size;
        colorToLabel.set(hit, lbl);
      }
      labels[row + x] = lbl;
    }
  }

  // Color-independent boundary pixel mask on 48x32
  const edges = new Uint8Array(IND_N);
  for (let y = 0; y < IND_ROWS; y++) {
    const row = y * IND_COLS;
    for (let x = 0; x < IND_COLS; x++) {
      const cur = labels[row + x];
      if (
        (x + 1 < IND_COLS && labels[row + x + 1] !== cur) ||
        (y + 1 < IND_ROWS && labels[row + IND_COLS + x] !== cur)
      ) {
        edges[row + x] = 1;
      }
    }
  }

  const motifBoxes = design.layers
    .filter((l): l is Extract<FlagLayer, { kind: 'symbol' }> => l.kind === 'symbol')
    .map((l) => ({
      cx: (l.box.x + l.box.width * 0.5) / width,
      cy: (l.box.y + l.box.height * 0.5) / height,
      area: (l.box.width * l.box.height) / (width * height),
    }));

  return { labels, edges, motifBoxes };
}

/**
 * Independent Rand-index partition distance + 1px-dilated boundary overlap distance +
 * raw motif center/area distance computed directly from 48x32 neutral rasterization.
 */
function independentLayoutDistance(
  a: IndependentNeutralRaster,
  b: IndependentNeutralRaster,
): number {
  // 1. Rand Index distance on color-blind partition (1 - RI, scaled to [0, 1])
  let maxA = 0;
  let maxB = 0;
  for (let i = 0; i < IND_N; i++) {
    if (a.labels[i] > maxA) maxA = a.labels[i];
    if (b.labels[i] > maxB) maxB = b.labels[i];
  }
  const kA = maxA + 1;
  const kB = maxB + 1;
  const table = new Int32Array(kA * kB);
  const sumA = new Int32Array(kA);
  const sumB = new Int32Array(kB);
  for (let i = 0; i < IND_N; i++) {
    const la = a.labels[i];
    const lb = b.labels[i];
    table[la * kB + lb]++;
    sumA[la]++;
    sumB[lb]++;
  }
  const comb2 = (n: number) => (n * (n - 1)) / 2;
  let sumNij = 0;
  for (let i = 0; i < table.length; i++) sumNij += comb2(table[i]);
  let sumAi = 0;
  for (let i = 0; i < kA; i++) sumAi += comb2(sumA[i]);
  let sumBj = 0;
  for (let j = 0; j < kB; j++) sumBj += comb2(sumB[j]);
  const totalPairs = comb2(IND_N);
  const disagree = sumAi + sumBj - 2 * sumNij;
  const randDist = Math.min(1, (2 * disagree) / totalPairs);

  // 2. Symmetric 1px-dilated neutral boundary mismatch at 48x32
  const hasNeighborEdge = (mask: Uint8Array, x: number, y: number): boolean => {
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= IND_ROWS) continue;
      const row = ny * IND_COLS;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= IND_COLS) continue;
        if (mask[row + nx]) return true;
      }
    }
    return false;
  };
  let countA = 0;
  let hitA = 0;
  let countB = 0;
  let hitB = 0;
  for (let y = 0; y < IND_ROWS; y++) {
    const row = y * IND_COLS;
    for (let x = 0; x < IND_COLS; x++) {
      const idx = row + x;
      if (a.edges[idx]) {
        countA++;
        if (hasNeighborEdge(b.edges, x, y)) hitA++;
      }
      if (b.edges[idx]) {
        countB++;
        if (hasNeighborEdge(a.edges, x, y)) hitB++;
      }
    }
  }
  let edgeDist: number;
  if (countA === 0 && countB === 0) edgeDist = 0;
  else if (countA === 0 || countB === 0) edgeDist = 1;
  else edgeDist = 1 - 0.5 * (hitA / countA + hitB / countB);

  // 3. Raw motif presence / center / area distance
  let motifDist: number;
  if (a.motifBoxes.length === 0 && b.motifBoxes.length === 0) {
    motifDist = 0;
  } else if (a.motifBoxes.length === 0 || b.motifBoxes.length === 0) {
    motifDist = 1;
  } else {
    const ma = a.motifBoxes[0];
    const mb = b.motifBoxes[0];
    const cDist = Math.min(1, Math.hypot((ma.cx - mb.cx) * 1.5, ma.cy - mb.cy) / 0.75);
    const aDist = Math.min(
      1,
      Math.abs(Math.sqrt(ma.area) - Math.sqrt(mb.area)) /
        Math.max(Math.sqrt(ma.area), Math.sqrt(mb.area), 0.1),
    );
    motifDist = 0.7 * cDist + 0.3 * aDist;
  }

  if (kA === 1 && kB === 1) return motifDist;
  return 0.45 * edgeDist + 0.3 * randDist + 0.25 * motifDist;
}

function makeSimpleFlag(layers: FlagLayer[]): FlagDesign {
  return { size: SIZE, layers };
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function writeNeutralComparisonHtml(
  outPath: string,
  baselineRounds: readonly {
    roundIndex: number;
    cards: readonly { seed: string; compositionId: string; neutralSvg: string }[];
  }[],
  candidateRounds: readonly {
    roundIndex: number;
    cards: readonly { seed: string; compositionId: string; neutralSvg: string }[];
  }[],
  metrics: Record<string, unknown>,
): void {
  const renderSection = (
    title: string,
    rounds: readonly {
      roundIndex: number;
      cards: readonly { seed: string; compositionId: string; neutralSvg: string }[];
    }[],
  ) =>
    `<section><h2>${escapeHtml(title)}</h2>` +
    rounds
      .map(
        (r) =>
          `<div class="round"><h3>Round ${r.roundIndex}</h3><div class="grid">` +
          r.cards
            .map(
              (c) =>
                `<figure>${c.neutralSvg}<figcaption>${escapeHtml(c.compositionId)} · ${escapeHtml(c.seed)}</figcaption></figure>`,
            )
            .join('') +
          `</div></div>`,
      )
      .join('') +
    `</section>`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>v8 Neutral (Motif-Free) 30-Round Diversity Comparison</title>
<style>
  body { font-family: ui-monospace, monospace; background: #111827; color: #e5e7eb; margin: 20px; }
  pre { background: #1f2937; padding: 12px; border-radius: 6px; overflow-x: auto; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
  .round { margin-bottom: 18px; padding: 10px; background: #1f2937; border-radius: 6px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  figure { margin: 0; }
  figure svg { width: 100%; height: auto; display: block; border: 1px solid #374151; }
  figcaption { font-size: 10px; color: #9ca3af; margin-top: 2px; word-break: break-all; }
</style>
</head>
<body>
<h1>v8 Neutral (Motif-Free, Decolorized) 30-Round Comparison</h1>
<pre>${escapeHtml(JSON.stringify(metrics, null, 2))}</pre>
<div class="cols">
${renderSection('Before (baseline selection, same 64-symbol catalog & budget)', baselineRounds)}
${renderSection('After (candidate compositionDistance selection, same 64-symbol catalog & budget)', candidateRounds)}
</div>
</body>
</html>\n`;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
}

test('compositionDistance gives low distance to recolored/symbol-swapped copies and separates distinct within-family partitions (independently verified)', async () => {
  const W = SIZE.width;
  const H = SIZE.height;

  // Concrete controlled flag pairs covering recoloring, symbol swapping, and within-family partitions
  const horizBicolorA = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H / 2 }, fill: '#1d4ed8' },
    { kind: 'rect', box: { x: 0, y: H / 2, width: W, height: H / 2 }, fill: '#f8fafc' },
  ]);
  const horizBicolorRecolored = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H / 2 }, fill: '#b91c1c' },
    { kind: 'rect', box: { x: 0, y: H / 2, width: W, height: H / 2 }, fill: '#facc15' },
  ]);
  const horizTricolor = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H / 3 }, fill: '#1d4ed8' },
    { kind: 'rect', box: { x: 0, y: H / 3, width: W, height: H / 3 }, fill: '#f8fafc' },
    { kind: 'rect', box: { x: 0, y: (2 * H) / 3, width: W, height: H / 3 }, fill: '#b91c1c' },
  ]);
  const vertBicolor = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W / 2, height: H }, fill: '#1d4ed8' },
    { kind: 'rect', box: { x: W / 2, y: 0, width: W / 2, height: H }, fill: '#f8fafc' },
  ]);
  const quartered = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H }, fill: '#1d4ed8' },
    { kind: 'rect', box: { x: W / 2, y: 0, width: W / 2, height: H / 2 }, fill: '#f8fafc' },
    { kind: 'rect', box: { x: 0, y: H / 2, width: W / 2, height: H / 2 }, fill: '#f8fafc' },
  ]);

  const centeredCross = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H }, fill: '#1e3a8a' },
    { kind: 'rect', box: { x: W * 0.42, y: 0, width: W * 0.16, height: H }, fill: '#f8fafc' },
    { kind: 'rect', box: { x: 0, y: H * 0.38, width: W, height: H * 0.24 }, fill: '#f8fafc' },
  ]);
  const nordicCross = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H }, fill: '#1e3a8a' },
    { kind: 'rect', box: { x: W * 0.26, y: 0, width: W * 0.16, height: H }, fill: '#f8fafc' },
    { kind: 'rect', box: { x: 0, y: H * 0.38, width: W, height: H * 0.24 }, fill: '#f8fafc' },
  ]);
  const crossWithStarHub = makeSimpleFlag([
    ...centeredCross.layers,
    { kind: 'symbol', id: 'star', box: { x: W * 0.43, y: H * 0.39, width: W * 0.14, height: H * 0.21 }, fill: '#b91c1c' },
  ]);
  const crossWithAnchorHubRecolored = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H }, fill: '#14532d' },
    { kind: 'rect', box: { x: W * 0.42, y: 0, width: W * 0.16, height: H }, fill: '#facc15' },
    { kind: 'rect', box: { x: 0, y: H * 0.38, width: W, height: H * 0.24 }, fill: '#facc15' },
    { kind: 'symbol', id: 'anchor', box: { x: W * 0.44, y: H * 0.385, width: W * 0.12, height: H * 0.22 }, fill: '#111827' },
  ]);
  const crossWithQuarterMotif = makeSimpleFlag([
    ...centeredCross.layers,
    { kind: 'symbol', id: 'star', box: { x: W * 0.11, y: H * 0.08, width: W * 0.14, height: H * 0.21 }, fill: '#facc15' },
  ]);

  const plainCenterEmblem = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H }, fill: '#1e3a8a' },
    { kind: 'symbol', id: 'sun', box: { x: W * 0.36, y: H * 0.29, width: W * 0.28, height: H * 0.42 }, fill: '#facc15' },
  ]);
  const plainCenterEmblemSwapped = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H }, fill: '#7f1d1d' },
    { kind: 'symbol', id: 'olive-branch', box: { x: W * 0.33, y: H * 0.34, width: W * 0.34, height: H * 0.32 }, fill: '#f8fafc' },
  ]);
  const plainHoistEmblem = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H }, fill: '#1e3a8a' },
    { kind: 'symbol', id: 'sun', box: { x: W * 0.10, y: H * 0.29, width: W * 0.28, height: H * 0.42 }, fill: '#facc15' },
  ]);

  const wedgeHoist = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H }, fill: '#1e3a8a' },
    { kind: 'polygon', points: [[0, 0], [W * 0.46, H / 2], [0, H]], fill: '#facc15' },
  ]);
  const wedgeChevron = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: W, height: H }, fill: '#1e3a8a' },
    { kind: 'polygon', points: [[0, 0], [W * 0.16, 0], [W * 0.56, H / 2], [W * 0.16, H], [0, H]], fill: '#facc15' },
    { kind: 'polygon', points: [[0, H * 0.16], [W * 0.34, H / 2], [0, H * 0.84]], fill: '#b91c1c' },
  ]);

  const similarPairs: ReadonlyArray<[string, FlagDesign, FlagDesign]> = [
    ['recolored horizontal bicolor', horizBicolorA, horizBicolorRecolored],
    ['recolored + symbol-swapped cross hub', crossWithStarHub, crossWithAnchorHubRecolored],
    ['recolored + aspect-swapped center emblem', plainCenterEmblem, plainCenterEmblemSwapped],
  ];

  const distinctPairs: ReadonlyArray<[string, FlagDesign, FlagDesign]> = [
    ['divided: horizontal bicolor vs vertical bicolor', horizBicolorA, vertBicolor],
    ['divided: horizontal bicolor vs horizontal tricolor', horizBicolorA, horizTricolor],
    ['divided: horizontal bicolor vs quartered', horizBicolorA, quartered],
    ['cross: centered cross vs nordic cross', centeredCross, nordicCross],
    ['cross: hub motif vs quarter motif', crossWithStarHub, crossWithQuarterMotif],
    ['plain field: center emblem vs hoist emblem', plainCenterEmblem, plainHoistEmblem],
    ['wedge: plain hoist wedge vs chevron', wedgeHoist, wedgeChevron],
  ];

  for (const [label, a, b] of similarPairs) {
    const sigA = createVisualSignature(a);
    const sigB = createVisualSignature(b);
    const compDist = compositionDistance(sigA, sigB);
    const compRev = compositionDistance(sigB, sigA);
    const indDist = independentLayoutDistance(
      rasterizeNeutralIndependent(a),
      rasterizeNeutralIndependent(b),
    );
    assert.ok(Math.abs(compDist - compRev) < 1e-12, `Symmetry failed for ${label}`);
    assert.ok(compDist < 0.06, `Expected small compositionDistance for "${label}", got ${compDist}`);
    assert.equal(areCompositionsSimilar(sigA, sigB), true, `Expected similar for "${label}"`);
    assert.ok(indDist < 0.08, `Independent neutral metric should also see "${label}" as similar, got ${indDist}`);
  }

  for (const [label, a, b] of distinctPairs) {
    const sigA = createVisualSignature(a);
    const sigB = createVisualSignature(b);
    const compDist = compositionDistance(sigA, sigB);
    const compRev = compositionDistance(sigB, sigA);
    const indDist = independentLayoutDistance(
      rasterizeNeutralIndependent(a),
      rasterizeNeutralIndependent(b),
    );
    assert.ok(Math.abs(compDist - compRev) < 1e-12, `Symmetry failed for ${label}`);
    assert.ok(
      compDist >= 0.14,
      `Expected distinct compositionDistance for "${label}", got ${compDist}`,
    );
    assert.ok(
      indDist >= 0.12,
      `Independent neutral metric should also separate "${label}", got ${indDist}`,
    );
  }
});

test('30 fixed 9-card v8 rounds: candidate mode reduces near-duplicates within & across rounds vs baseline on same catalog & budget, covers all 9 families, and renders neutral previews', async () => {
  const ROUNDS = 30;
  const BUDGET = 180;
  const INDEPENDENT_NEAR_DUP_THRESHOLD = 0.22;

  async function runFixed30Rounds(selectionMode: 'baseline' | 'candidate') {
    let session: ReviewSession = createEmptyReviewSession();
    const rng = createRng([0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00]);
    let seedCounter = 0;
    let generatorCalls = 0;
    const designBySeed = new Map<string, Awaited<ReturnType<typeof generateFlagV8>>>();
    const rasterBySeed = new Map<string, IndependentNeutralRaster>();
    const families = new Set<string>();
    const approvedHistoricSeen = new Map<string, number>(
      APPROVED_HISTORIC_SYMBOL_IDS.map((id) => [id, 0]),
    );
    let roundsWithZeroHistoric = 0;
    let reserveCardCount = 0;

    const roundsData: Array<{
      roundIndex: number;
      cards: readonly ReviewCard[];
      neutralCards: Array<{ seed: string; compositionId: string; neutralSvg: string }>;
    }> = [];

    const t0 = performance.now();
    for (let r = 0; r < ROUNDS; r++) {
      const round = await drawReviewRound(session, undefined, {
        maxCandidates: BUDGET,
        selectionMode,
        createSeed: (): V8Seed => ({
          version: 'v8',
          value: `v8:div-study-${seedCounter++}`,
        }),
        generateV8: async (seed, size) => {
          generatorCalls++;
          const design = await generateFlagV8(seed, size, 'candidate');
          designBySeed.set(seed.value, design);
          return design;
        },
        random: () => rng.nextFloat(),
      });

      assert.equal(round.cards.length, 9);
      const roundEmblems = new Set<SymbolId>();
      const roundFamilies = new Map<string, number>();
      let roundHistoric = 0;
      const neutralCards: Array<{ seed: string; compositionId: string; neutralSvg: string }> = [];

      for (const card of round.cards) {
        assert.equal(card.seed.version, 'v8');
        const design =
          designBySeed.get(card.seed.value) ??
          (await generateFlagV8(card.seed, SIZE, 'candidate'));
        designBySeed.set(card.seed.value, design);
        assert.equal(Boolean(design.redundantBorder), false);
        families.add(design.compositionFamily);
        roundFamilies.set(
          design.compositionFamily,
          (roundFamilies.get(design.compositionFamily) ?? 0) + 1,
        );
        if (card.seed.value.startsWith('v8:reserve-')) {
          reserveCardCount++;
        }

        for (const m of card.motifIds) {
          assert.ok(APPROVED_SYMBOL_ID_SET.has(m), `Unexpected symbol ${m} outside 64-ID catalog`);
          assert.equal(roundEmblems.has(m), false, `Duplicate emblem ${m} in round ${r + 1}`);
          roundEmblems.add(m);
          if (approvedHistoricSeen.has(m)) {
            approvedHistoricSeen.set(m, (approvedHistoricSeen.get(m) ?? 0) + 1);
            roundHistoric++;
          }
        }

        const neutralDesign = toNeutralFlagDesign(design.flag);
        const neutralSvg = renderFlagSvg(neutralDesign, flagSymbols);
        assert.equal(neutralSvg.includes('<path'), false, 'Neutral preview must contain no symbols');
        neutralCards.push({
          seed: card.seed.value,
          compositionId: card.compositionId,
          neutralSvg,
        });
        rasterBySeed.set(card.seed.value, rasterizeNeutralIndependent(design.flag));
      }

      if (roundHistoric === 0) roundsWithZeroHistoric++;
      for (const [, count] of roundFamilies) {
        assert.ok(count <= 2, `Family appeared ${count} times in round ${r + 1}`);
      }

      roundsData.push({ roundIndex: r + 1, cards: round.cards, neutralCards });
      session = {
        ...session,
        rounds: [...session.rounds, { ...round, status: 'confirmed', selected: [] }],
      };
    }
    const elapsedMs = performance.now() - t0;

    let withinPairs = 0;
    let withinCompNearDup = 0;
    let withinIndNearDup = 0;
    let withinSameBase = 0;
    let withinCompDistSum = 0;
    let withinIndDistSum = 0;

    let adjPairs = 0;
    let adjCompNearDup = 0;
    let adjIndNearDup = 0;
    let adjCompDistSum = 0;
    let adjIndDistSum = 0;

    for (let r = 0; r < ROUNDS; r++) {
      const cards = roundsData[r].cards;
      for (let i = 0; i < cards.length; i++) {
        const da = designBySeed.get(cards[i].seed.value)!;
        const ra = rasterBySeed.get(cards[i].seed.value)!;
        for (let j = i + 1; j < cards.length; j++) {
          const db = designBySeed.get(cards[j].seed.value)!;
          const rb = rasterBySeed.get(cards[j].seed.value)!;
          const cDist = compositionDistance(da.visualSignature, db.visualSignature);
          const iDist = independentLayoutDistance(ra, rb);
          withinPairs++;
          withinCompDistSum += cDist;
          withinIndDistSum += iDist;
          if (cDist < COMPOSITION_SIMILARITY_THRESHOLD) withinCompNearDup++;
          if (iDist < INDEPENDENT_NEAR_DUP_THRESHOLD) withinIndNearDup++;
          if (da.compositionId.split('/')[0] === db.compositionId.split('/')[0]) withinSameBase++;
        }
      }

      if (r > 0) {
        const prev = roundsData[r - 1].cards;
        for (const ca of cards) {
          const da = designBySeed.get(ca.seed.value)!;
          const ra = rasterBySeed.get(ca.seed.value)!;
          for (const cb of prev) {
            const db = designBySeed.get(cb.seed.value)!;
            const rb = rasterBySeed.get(cb.seed.value)!;
            const cDist = compositionDistance(da.visualSignature, db.visualSignature);
            const iDist = independentLayoutDistance(ra, rb);
            adjPairs++;
            adjCompDistSum += cDist;
            adjIndDistSum += iDist;
            if (cDist < COMPOSITION_SIMILARITY_THRESHOLD) adjCompNearDup++;
            if (iDist < INDEPENDENT_NEAR_DUP_THRESHOLD) adjIndNearDup++;
          }
        }
      }
    }

    return {
      roundsData,
      metrics: {
        selectionMode,
        rounds: ROUNDS,
        totalCards: ROUNDS * 9,
        budgetPerRound: BUDGET,
        generatorCalls,
        avgCallsPerRound: Number((generatorCalls / ROUNDS).toFixed(1)),
        elapsedMs: Number(elapsedMs.toFixed(1)),
        msPerRound: Number((elapsedMs / ROUNDS).toFixed(1)),
        familiesCovered: families.size,
        reserveCardCount,
        reserveRate: Number((reserveCardCount / (ROUNDS * 9)).toFixed(4)),
        roundsWithZeroHistoric,
        approvedHistoricSeen: Object.fromEntries(approvedHistoricSeen),
        withinPairs,
        withinCompNearDup,
        withinCompNearDupRate: Number((withinCompNearDup / withinPairs).toFixed(4)),
        withinIndNearDup,
        withinIndNearDupRate: Number((withinIndNearDup / withinPairs).toFixed(4)),
        withinSameBase,
        withinMeanCompDist: Number((withinCompDistSum / withinPairs).toFixed(3)),
        withinMeanIndDist: Number((withinIndDistSum / withinPairs).toFixed(3)),
        adjPairs,
        adjCompNearDup,
        adjCompNearDupRate: Number((adjCompNearDup / adjPairs).toFixed(4)),
        adjIndNearDup,
        adjIndNearDupRate: Number((adjIndNearDup / adjPairs).toFixed(4)),
        adjMeanCompDist: Number((adjCompDistSum / adjPairs).toFixed(3)),
        adjMeanIndDist: Number((adjIndDistSum / adjPairs).toFixed(3)),
      },
    };
  }

  const before = await runFixed30Rounds('baseline');
  const after = await runFixed30Rounds('candidate');

  const report = { before: before.metrics, after: after.metrics };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'metrics.json'), JSON.stringify(report, null, 2) + '\n');
  writeNeutralComparisonHtml(
    path.join(OUT_DIR, 'neutral-previews-before-vs-after.html'),
    before.roundsData.map((r) => ({ roundIndex: r.roundIndex, cards: r.neutralCards })),
    after.roundsData.map((r) => ({ roundIndex: r.roundIndex, cards: r.neutralCards })),
    report,
  );

  console.log('v8 30x9 diversity comparison:', JSON.stringify(report));

  // All 9 structural families covered & completed cleanly
  assert.equal(after.metrics.familiesCovered, 9, 'Candidate mode must cover all 9 structural families');
  assert.equal(after.metrics.totalCards, ROUNDS * 9);
  assert.ok(after.metrics.roundsWithZeroHistoric > 0, 'Rounds with 0 historic motifs must occur naturally');

  // Strict near-duplicate reduction within rounds (both compositionDistance AND independent neutral metric)
  assert.equal(after.metrics.withinCompNearDup, 0, 'Expected 0 within-round composition near-duplicates');
  assert.ok(
    after.metrics.withinCompNearDup < before.metrics.withinCompNearDup,
    `Expected within-round composition near-dups to drop (${before.metrics.withinCompNearDup} -> ${after.metrics.withinCompNearDup})`,
  );
  assert.ok(
    after.metrics.withinIndNearDup < before.metrics.withinIndNearDup,
    `Expected independent within-round neutral near-dups to drop (${before.metrics.withinIndNearDup} -> ${after.metrics.withinIndNearDup})`,
  );

  // Strict near-duplicate reduction across adjacent rounds (both compositionDistance AND independent metric)
  assert.ok(
    after.metrics.adjCompNearDup < before.metrics.adjCompNearDup,
    `Expected adjacent-round composition near-dups to drop (${before.metrics.adjCompNearDup} -> ${after.metrics.adjCompNearDup})`,
  );
  assert.ok(
    after.metrics.adjIndNearDup < before.metrics.adjIndNearDup,
    `Expected independent adjacent-round neutral near-dups to drop (${before.metrics.adjIndNearDup} -> ${after.metrics.adjIndNearDup})`,
  );

  // Mean structural separation improves on both metrics
  assert.ok(after.metrics.withinMeanCompDist > before.metrics.withinMeanCompDist);
  assert.ok(after.metrics.adjMeanCompDist > before.metrics.adjMeanCompDist);
});

test('drawReviewRound v8 stays strictly vote-independent and falls back to v8 reserves within budget', async () => {
  const baseSession = createEmptyReviewSession();
  let c1 = 0;
  const r1 = await drawReviewRound(baseSession, undefined, {
    createSeed: () => ({ version: 'v8', value: `v8:vi-r1-${c1++}` }),
    random: () => 0.37,
  });

  const sessionNone: ReviewSession = {
    ...baseSession,
    rounds: [{ ...r1, status: 'confirmed', selected: [] }],
  };
  const sessionAll: ReviewSession = {
    ...baseSession,
    rounds: [{ ...r1, status: 'confirmed', selected: r1.cards.map((c) => c.seed.value) }],
  };

  let c2a = 0;
  const nextA = await drawReviewRound(sessionNone, undefined, {
    createSeed: () => ({ version: 'v8', value: `v8:vi-r2-${c2a++}` }),
    random: () => 0.61,
  });
  let c2b = 0;
  const nextB = await drawReviewRound(sessionAll, undefined, {
    createSeed: () => ({ version: 'v8', value: `v8:vi-r2-${c2b++}` }),
    random: () => 0.61,
  });

  assert.deepEqual(
    nextA.cards.map((c) => c.seed.value),
    nextB.cards.map((c) => c.seed.value),
  );
  assert.deepEqual(
    nextA.cards.map((c) => c.svgHash),
    nextB.cards.map((c) => c.svgHash),
  );

  // Reserve fallback within budget: primary seeds always repeat the same seed, so v8 reserves step in.
  const stuckSeed: V8Seed = { version: 'v8', value: 'v8:stuck-single-seed' };
  const reserveRound = await drawReviewRound(createEmptyReviewSession(), undefined, {
    maxCandidates: 40,
    createSeed: () => stuckSeed,
    v8ReserveSeeds: V8_RESERVE_SEEDS,
    random: () => 0.25,
  });
  assert.equal(reserveRound.cards.length, 9);
  assert.ok(
    reserveRound.cards.some((c) => c.seed.value.startsWith('v8:reserve-')),
    'Expected reserve seeds to fill round when primary seeds stall',
  );
});

test('v8 batch of 10 enforces compositionDistance separation, prefix stability, reserve fallback, and AbortSignal', async () => {
  const rootSeed: V8Seed = { version: 'v8', value: 'v8:batch-diversity-root-1' };
  const collect = async (count: number, signal?: AbortSignal) => {
    const out = [];
    for await (const item of generateFlagBatch(
      { rootSeed, count, size: SIZE },
      () => {
        throw new Error('Unexpected legacy call');
      },
      signal,
    )) {
      out.push(item);
    }
    return out;
  };

  const batch10 = await collect(10);
  assert.equal(batch10.length, 10);

  const batch4 = await collect(4);
  assert.deepEqual(batch10.slice(0, 4), batch4);

  const families = new Set<string>();
  const motifs = new Set<string>();
  const sigs: V4VisualSignature[] = [];

  for (const item of batch10) {
    const parsed = parseSeed(item.seedLabel);
    assert.ok(parsed.ok && parsed.seed.version === 'v8');
    const replay = await generateModernFlag(parsed.seed, SIZE);
    assert.equal(renderFlagSvg(replay.flag, flagSymbols), item.svg);
    assert.equal(Boolean(replay.redundantBorder), false);
    families.add(replay.compositionFamily);
    for (const m of replay.motifIds) {
      assert.ok(APPROVED_SYMBOL_ID_SET.has(m));
      assert.equal(motifs.has(m), false, `Duplicate motif ${m} in v8 batch`);
      motifs.add(m);
    }
    for (const prevSig of sigs) {
      assert.ok(
        compositionDistance(replay.visualSignature, prevSig) >= COMPOSITION_SIMILARITY_THRESHOLD,
        `Near-duplicate composition pair inside v8 batch for ${item.seedLabel}`,
      );
    }
    sigs.push(replay.visualSignature);
  }
  assert.ok(families.size >= 5, `Expected >= 5 families in v8 batch of 10, got ${families.size}`);

  // Reserve fallback with maxCandidates: 0 succeeds using V8_RESERVE_SEEDS
  const fromReserves = [];
  for await (const item of generateFlagBatch(
    { rootSeed, count: 4, size: SIZE },
    () => {
      throw new Error('Unexpected legacy call');
    },
    undefined,
    { maxCandidates: 0 },
  )) {
    fromReserves.push(item);
  }
  assert.equal(fromReserves.length, 4);
  assert.ok(fromReserves.slice(1).every((item) => item.seedLabel.startsWith('v8:reserve-')));

  // Exhaustion fails cleanly when both search and reserves are empty
  await assert.rejects(
    async () => {
      const drained: string[] = [];
      for await (const item of generateFlagBatch(
        { rootSeed, count: 2, size: SIZE },
        () => {
          throw new Error('Unexpected legacy call');
        },
        undefined,
        { maxCandidates: 0, v8ReserveSeeds: [] },
      )) {
        drained.push(item.seedLabel);
      }
      assert.ok(drained.length < 2);
    },
    /Exhausted v8 batch candidate search and reserve/,
  );

  // AbortSignal cancellation
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    async () => collect(5, ac.signal),
    (err: unknown) => err instanceof Error && err.name === 'AbortError',
  );
});

test('selectRandomV4Seed defaults to v8, filters for composition diversity BEFORE applying personal profile, and uses v8 reserves', async () => {
  // Startup returns a clean v8 seed
  const startup = await selectRandomV4Seed([]);
  assert.equal(startup.version, 'v8');
  const startupDesign = await generateFlagV8(startup, SIZE);
  assert.equal(Boolean(startupDesign.redundantBorder), false);

  // Build synthetic v8 candidates: cand-dup is a recolored copy of `recent` with the HIGHEST preference score;
  // cand-div-low and cand-div-high are genuinely diverse from `recent`.
  // The personal profile must ONLY choose among diverse candidates -> must pick cand-div-high, NOT cand-dup!
  const recentFlag = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: SIZE.width, height: SIZE.height }, fill: '#1e3a8a' },
    { kind: 'rect', box: { x: SIZE.width * 0.42, y: 0, width: SIZE.width * 0.16, height: SIZE.height }, fill: '#ffffff' },
    { kind: 'rect', box: { x: 0, y: SIZE.height * 0.38, width: SIZE.width, height: SIZE.height * 0.24 }, fill: '#ffffff' },
  ]);
  const recoloredDupFlag = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: SIZE.width, height: SIZE.height }, fill: '#7f1d1d' },
    { kind: 'rect', box: { x: SIZE.width * 0.42, y: 0, width: SIZE.width * 0.16, height: SIZE.height }, fill: '#facc15' },
    { kind: 'rect', box: { x: 0, y: SIZE.height * 0.38, width: SIZE.width, height: SIZE.height * 0.24 }, fill: '#facc15' },
  ]);
  const diverseWedgeFlag = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: SIZE.width, height: SIZE.height }, fill: '#14532d' },
    { kind: 'polygon', points: [[0, 0], [SIZE.width * 0.48, SIZE.height / 2], [0, SIZE.height]], fill: '#facc15' },
  ]);
  const diverseDividedFlag = makeSimpleFlag([
    { kind: 'rect', box: { x: 0, y: 0, width: SIZE.width, height: SIZE.height / 2 }, fill: '#0f172a' },
    { kind: 'rect', box: { x: 0, y: SIZE.height / 2, width: SIZE.width, height: SIZE.height / 2 }, fill: '#f8fafc' },
  ]);

  const recentSig = createVisualSignature(recentFlag);
  const mockDesigns = new Map<string, Awaited<ReturnType<typeof generateFlagV8>>>([
    [
      'v8:cand-dup',
      {
        flag: recoloredDupFlag,
        compositionFamily: 'cross',
        compositionId: 'cross-symmetric/center',
        motifIds: [],
        motifFamily: null,
        visualSignature: createVisualSignature(recoloredDupFlag),
      },
    ],
    [
      'v8:cand-div-low',
      {
        flag: diverseDividedFlag,
        compositionFamily: 'divided',
        compositionId: 'divided-horizontal/bicolor',
        motifIds: [],
        motifFamily: null,
        visualSignature: createVisualSignature(diverseDividedFlag),
      },
    ],
    [
      'v8:cand-div-high',
      {
        flag: diverseWedgeFlag,
        compositionFamily: 'wedge',
        compositionId: 'wedge-hoist',
        motifIds: [],
        motifFamily: null,
        visualSignature: createVisualSignature(diverseWedgeFlag),
      },
    ],
  ]);

  const weights: Record<string, number> = {};
  for (const k of PREFERENCE_FEATURE_KEYS) weights[k] = 0;
  weights['compFamily:cross'] = 10; // highest preference, but recolored near-duplicate of recent!
  weights['compFamily:wedge'] = 3;
  weights['compFamily:divided'] = -1;
  const profile: PreferenceProfile = { featureVersion: 1, weights };

  const pool: V8Seed[] = [
    { version: 'v8', value: 'v8:cand-dup' },
    { version: 'v8', value: 'v8:cand-div-low' },
    { version: 'v8', value: 'v8:cand-div-high' },
  ];
  let idx = 0;
  const chosen = await selectRandomV4Seed([recentSig], undefined, profile, {
    maxCandidates: pool.length,
    createCandidateSeed: () => pool[idx++],
    generateV8: async (seed) => mockDesigns.get(seed.value)!,
  });

  // Confirm cand-dup actually has higher raw profile score yet was excluded by composition diversity guard.
  const dupScore = scorePreference(profile, extractPreferenceFeatures(mockDesigns.get('v8:cand-dup')!));
  const wedgeScore = scorePreference(profile, extractPreferenceFeatures(mockDesigns.get('v8:cand-div-high')!));
  assert.ok(dupScore > wedgeScore);
  assert.equal(chosen.value, 'v8:cand-div-high');

  // Reserve fallback when all primary candidates have redundantBorder
  const fallbackReserve = await selectRandomV4Seed([recentSig], undefined, undefined, {
    maxCandidates: 1,
    createCandidateSeed: () => ({ version: 'v8', value: 'v8:bad-border' }),
    generateV8: async (seed, size) => {
      if (seed.value === 'v8:bad-border') {
        return { ...mockDesigns.get('v8:cand-div-low')!, redundantBorder: true };
      }
      return generateFlagV8(seed, size);
    },
  });
  assert.equal(fallbackReserve.version, 'v8');
  assert.ok(fallbackReserve.value.startsWith('v8:reserve-'));
});
