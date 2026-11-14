#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

import { generateFlagBatch } from '../src/flags/batch.ts';
import { generateFlagV3 } from '../src/flags/generate-v3.ts';
import { generateFlagV4 } from '../src/flags/generate-v4.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import { flagSymbols, motifCatalog } from '../src/flags/symbols.ts';
import { V4_COMPOSITIONS } from '../src/flags/v4/compositions.ts';
import { matchesNationalPattern } from '../src/flags/v4/national-patterns.ts';
import {
  V4_VISUAL_SIMILARITY_THRESHOLD,
  areV4VisualsSimilar,
  compareV4Visuals,
  createVisualSignature,
} from '../src/flags/v4/quality.ts';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptsDir, '..');
const testOutputDir = path.join(repoRoot, 'test-output');
const resultsJsonPath = path.join(testOutputDir, 'v4-quality-results.json');
const blindSheetAPath = path.join(testOutputDir, 'v4-blind-sheet-A.html');
const blindSheetBPath = path.join(testOutputDir, 'v4-blind-sheet-B.html');
const blindKeyPath = path.join(testOutputDir, 'v4-blind-key.json');
const assetCreditsPath = path.join(repoRoot, 'ASSET_CREDITS.md');

const CANONICAL_SIZE = Object.freeze({ width: 768, height: 512 });
const BLOCK_SIZE = 50;
const DENSE_GRID_COLS = 96;
const DENSE_GRID_ROWS = 64;
const BORDERLINE_MIN = 0.085;
const BORDERLINE_MAX = 0.135;
const DEFAULT_SAMPLE_COUNT = 100_000;
const BATCH_TIMING_SAMPLES = 30;

function makeFixedSeed(version, index) {
  return version === 'v3'
    ? { version: 'v3', value: `v3:bench-${index}` }
    : { version: 'v4', value: `v4:bench-${index}` };
}

function pointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersects = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInBox(px, py, box) {
  return px >= box.x && px <= box.x + box.width && py >= box.y && py <= box.y + box.height;
}

function hitsLayer(px, py, layer) {
  switch (layer.kind) {
    case 'rect':
      return pointInBox(px, py, layer.box);
    case 'circle':
      return Math.hypot(px - layer.center[0], py - layer.center[1]) <= layer.radius;
    case 'polygon':
      return pointInPolygon(px, py, layer.points);
    case 'symbol':
      return pointInBox(px, py, layer.box);
  }
}

function normalizeSimpleColor(raw) {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'none' || trimmed === 'transparent' || trimmed.length === 0) {
    return null;
  }
  return trimmed;
}

/**
 * Counts distinct visible fills identically for both v3 and v4 designs using
 * a 96x64 field sample grid plus unoccluded symbol layer centers.
 */
function countDenseVisibleColors(design) {
  const { width: w, height: h } = design.size;
  const visible = new Set();

  for (let i = 0; i < design.layers.length; i++) {
    const layer = design.layers[i];
    if (layer.kind !== 'symbol') continue;
    const cx = layer.box.x + layer.box.width * 0.5;
    const cy = layer.box.y + layer.box.height * 0.5;
    let occluded = false;
    for (let j = i + 1; j < design.layers.length; j++) {
      if (hitsLayer(cx, cy, design.layers[j])) {
        occluded = true;
        break;
      }
    }
    if (!occluded) {
      const color = normalizeSimpleColor(layer.fill);
      if (color) visible.add(color);
    }
  }

  for (let r = 0; r < DENSE_GRID_ROWS; r++) {
    const py = ((r + 0.5) / DENSE_GRID_ROWS) * h;
    for (let c = 0; c < DENSE_GRID_COLS; c++) {
      const px = ((c + 0.5) / DENSE_GRID_COLS) * w;
      for (let k = design.layers.length - 1; k >= 0; k--) {
        const layer = design.layers[k];
        if (layer.kind === 'symbol') continue;
        if (hitsLayer(px, py, layer)) {
          const color = normalizeSimpleColor(layer.fill);
          if (color) visible.add(color);
          break;
        }
      }
    }
  }

  return visible.size;
}

function hashSignature(sig) {
  const h = crypto.createHash('sha256');
  h.update(sig.fieldSamples.join(','));
  h.update('|');
  for (const m of sig.motifs) {
    h.update(`${m.id}:${m.box.x},${m.box.y},${m.box.width},${m.box.height}:${m.fill};`);
  }
  return h.digest('base64url');
}

function hashNormalizedSvg(design) {
  const svg = renderFlagSvg(design.flag, flagSymbols);
  return crypto.createHash('sha256').update(svg).digest('base64url');
}

async function evaluateBlockRange(version, startBlock, endBlock) {
  const sigHashes = [];
  const svgHashes = [];
  const colorCounts = { 2: 0, 3: 0, 4: 0, 5: 0, other: 0 };
  const exactColorHistogram = {};
  const compositionCounts = {};
  const familyCounts = {};
  const motifCounts = {};
  let nationalMatches = 0;
  let noMotifCount = 0;
  let matchingBlocks = 0;
  let totalVisualMatchPairs = 0;
  let motiflessMatchPairs = 0;
  let withMotifMatchPairs = 0;
  let blocksWithMotifMatch = 0;
  const borderlineSamples = [];
  const nationalSamples = [];
  const nearMatchExamples = [];

  for (let b = startBlock; b < endBlock; b++) {
    const blockDesigns = new Array(BLOCK_SIZE);
    const blockSigs = new Array(BLOCK_SIZE);

    for (let k = 0; k < BLOCK_SIZE; k++) {
      const idx = b * BLOCK_SIZE + k;
      const seed = makeFixedSeed(version, idx);
      let design;
      let sig;
      if (version === 'v3') {
        design = await generateFlagV3(seed, CANONICAL_SIZE);
        sig = createVisualSignature(design.flag);
      } else {
        design = await generateFlagV4(seed, CANONICAL_SIZE);
        sig = design.visualSignature;
      }

      blockDesigns[k] = design;
      blockSigs[k] = sig;

      sigHashes.push(hashSignature(sig));
      svgHashes.push(hashNormalizedSvg(design));

      if (matchesNationalPattern(sig)) {
        nationalMatches += 1;
        if (nationalSamples.length < 15) {
          nationalSamples.push({
            seed: seed.value,
            compositionId: design.compositionId,
            motifIds: design.motifIds,
          });
        }
      }

      const colorCount = countDenseVisibleColors(design.flag);
      exactColorHistogram[colorCount] = (exactColorHistogram[colorCount] ?? 0) + 1;
      if (colorCount === 2 || colorCount === 3 || colorCount === 4 || colorCount === 5) {
        colorCounts[colorCount] += 1;
      } else {
        colorCounts.other += 1;
      }

      compositionCounts[design.compositionId] = (compositionCounts[design.compositionId] ?? 0) + 1;
      familyCounts[design.compositionFamily] = (familyCounts[design.compositionFamily] ?? 0) + 1;

      if (design.motifIds.length === 0) {
        noMotifCount += 1;
      } else {
        for (const motifId of design.motifIds) {
          motifCounts[motifId] = (motifCounts[motifId] ?? 0) + 1;
        }
      }
    }

    let blockHasMatch = false;
    let blockHasMotifMatch = false;
    for (let i = 0; i < BLOCK_SIZE; i++) {
      for (let j = i + 1; j < BLOCK_SIZE; j++) {
        const dist = compareV4Visuals(blockSigs[i], blockSigs[j]);
        const similar = dist < V4_VISUAL_SIMILARITY_THRESHOLD;
        if (similar !== areV4VisualsSimilar(blockSigs[i], blockSigs[j])) {
          throw new Error('Inconsistent areV4VisualsSimilar vs compareV4Visuals result');
        }
        if (similar) {
          blockHasMatch = true;
          totalVisualMatchPairs += 1;
          const a = blockDesigns[i];
          const c = blockDesigns[j];
          const motifless = a.motifIds.length === 0 && c.motifIds.length === 0;
          if (motifless) {
            motiflessMatchPairs += 1;
          } else {
            withMotifMatchPairs += 1;
            blockHasMotifMatch = true;
          }
          if (nearMatchExamples.length < 15) {
            nearMatchExamples.push({
              block: b,
              seedA: makeFixedSeed(version, b * BLOCK_SIZE + i).value,
              seedB: makeFixedSeed(version, b * BLOCK_SIZE + j).value,
              distance: Number(dist.toFixed(6)),
              compositionA: a.compositionId,
              compositionB: c.compositionId,
              motifsA: a.motifIds,
              motifsB: c.motifIds,
            });
          }
        }
        if (dist >= BORDERLINE_MIN && dist <= BORDERLINE_MAX && borderlineSamples.length < 30) {
          const a = blockDesigns[i];
          const c = blockDesigns[j];
          borderlineSamples.push({
            block: b,
            seedA: makeFixedSeed(version, b * BLOCK_SIZE + i).value,
            seedB: makeFixedSeed(version, b * BLOCK_SIZE + j).value,
            distance: Number(dist.toFixed(6)),
            similar,
            compositionA: a.compositionId,
            compositionB: c.compositionId,
            motifsA: a.motifIds,
            motifsB: c.motifIds,
          });
        }
      }
    }
    if (blockHasMatch) matchingBlocks += 1;
    if (blockHasMotifMatch) blocksWithMotifMatch += 1;
  }

  return {
    version,
    startBlock,
    endBlock,
    sigHashes,
    svgHashes,
    colorCounts,
    exactColorHistogram,
    compositionCounts,
    familyCounts,
    motifCounts,
    nationalMatches,
    noMotifCount,
    matchingBlocks,
    totalVisualMatchPairs,
    motiflessMatchPairs,
    withMotifMatchPairs,
    blocksWithMotifMatch,
    borderlineSamples,
    nationalSamples,
    nearMatchExamples,
  };
}

if (!isMainThread && workerData?.role === 'v4-quality-worker') {
  const { version, startBlock, endBlock } = workerData;
  const result = await evaluateBlockRange(version, startBlock, endBlock);
  parentPort.postMessage(result);
}

function mergeCountMaps(target, source) {
  for (const [k, v] of Object.entries(source)) {
    target[k] = (target[k] ?? 0) + v;
  }
}

function computeExactMatchStats(hashes) {
  const freq = new Map();
  for (const h of hashes) {
    freq.set(h, (freq.get(h) ?? 0) + 1);
  }
  let duplicatePairs = 0;
  let maxCluster = 0;
  for (const count of freq.values()) {
    if (count > 1) {
      duplicatePairs += (count * (count - 1)) / 2;
    }
    if (count > maxCluster) {
      maxCluster = count;
    }
  }
  const n = hashes.length;
  const totalPairs = (n * (n - 1)) / 2;
  return {
    totalItems: n,
    uniqueCount: freq.size,
    duplicatePairs,
    totalPairs,
    pairRate: totalPairs > 0 ? duplicatePairs / totalPairs : 0,
    maxCluster,
  };
}

async function runVersionParallel(version, totalBlocks, workerCount) {
  if (totalBlocks <= 4 || workerCount <= 1) {
    const single = await evaluateBlockRange(version, 0, totalBlocks);
    return aggregateWorkerResults(version, [single], totalBlocks);
  }

  const effectiveWorkers = Math.min(workerCount, totalBlocks);
  const baseBlocks = Math.floor(totalBlocks / effectiveWorkers);
  const rem = totalBlocks % effectiveWorkers;
  const jobs = [];
  let cursor = 0;

  for (let w = 0; w < effectiveWorkers; w++) {
    const span = baseBlocks + (w < rem ? 1 : 0);
    const startBlock = cursor;
    const endBlock = cursor + span;
    cursor = endBlock;
    jobs.push(
      new Promise((resolve, reject) => {
        const worker = new Worker(fileURLToPath(import.meta.url), {
          workerData: {
            role: 'v4-quality-worker',
            version,
            startBlock,
            endBlock,
          },
        });
        worker.on('message', resolve);
        worker.on('error', reject);
        worker.on('exit', (code) => {
          if (code !== 0) {
            reject(new Error(`Quality worker exited with code ${code}`));
          }
        });
      }),
    );
  }

  const partials = await Promise.all(jobs);
  return aggregateWorkerResults(version, partials, totalBlocks);
}

function aggregateWorkerResults(version, partials, totalBlocks) {
  const totalItems = totalBlocks * BLOCK_SIZE;
  const allSigHashes = [];
  const allSvgHashes = [];
  const colorCounts = { 2: 0, 3: 0, 4: 0, 5: 0, other: 0 };
  const exactColorHistogram = {};
  const compositionCounts = {};
  const familyCounts = {};
  const motifCounts = {};
  let nationalMatches = 0;
  let noMotifCount = 0;
  let matchingBlocks = 0;
  let totalVisualMatchPairs = 0;
  let motiflessMatchPairs = 0;
  let withMotifMatchPairs = 0;
  let blocksWithMotifMatch = 0;
  const borderlineSamples = [];
  const nationalSamples = [];
  const nearMatchExamples = [];

  for (const part of partials) {
    allSigHashes.push(...part.sigHashes);
    allSvgHashes.push(...part.svgHashes);
    for (const key of ['2', '3', '4', '5', 'other']) {
      colorCounts[key] += part.colorCounts[key];
    }
    mergeCountMaps(exactColorHistogram, part.exactColorHistogram);
    mergeCountMaps(compositionCounts, part.compositionCounts);
    mergeCountMaps(familyCounts, part.familyCounts);
    mergeCountMaps(motifCounts, part.motifCounts);
    nationalMatches += part.nationalMatches;
    noMotifCount += part.noMotifCount;
    matchingBlocks += part.matchingBlocks;
    totalVisualMatchPairs += part.totalVisualMatchPairs;
    motiflessMatchPairs += part.motiflessMatchPairs;
    withMotifMatchPairs += part.withMotifMatchPairs;
    blocksWithMotifMatch += part.blocksWithMotifMatch;
    if (borderlineSamples.length < 30) {
      borderlineSamples.push(...part.borderlineSamples.slice(0, 30 - borderlineSamples.length));
    }
    if (nationalSamples.length < 15) {
      nationalSamples.push(...part.nationalSamples.slice(0, 15 - nationalSamples.length));
    }
    if (nearMatchExamples.length < 15) {
      nearMatchExamples.push(...part.nearMatchExamples.slice(0, 15 - nearMatchExamples.length));
    }
  }

  return {
    version,
    sampleCount: totalItems,
    blockCount: totalBlocks,
    blockSize: BLOCK_SIZE,
    exactSignature: computeExactMatchStats(allSigHashes),
    exactSvg: computeExactMatchStats(allSvgHashes),
    visualMatch: {
      matchingBlocks,
      totalBlocks,
      blockRate: matchingBlocks / totalBlocks,
      blocksWithMotifMatch,
      blocksOnlyMotiflessMatch: matchingBlocks - blocksWithMotifMatch,
      totalVisualMatchPairs,
      motiflessMatchPairs,
      withMotifMatchPairs,
    },
    nationalPattern: {
      matches: nationalMatches,
      rate: nationalMatches / totalItems,
      samples: nationalSamples,
    },
    colorCounts,
    exactColorHistogram,
    noMotifCount,
    noMotifRate: noMotifCount / totalItems,
    compositionCounts,
    familyCounts,
    motifCounts,
    distinctMotifsUsed: Object.keys(motifCounts).length,
    borderlineSamples,
    nearMatchExamples,
  };
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const p = (q) => {
    const idx = (sorted.length - 1) * q;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] * (1 - (idx - lo)) + sorted[hi] * (idx - lo);
  };
  const mean = sorted.reduce((acc, v) => acc + v, 0) / sorted.length;
  return {
    n: sorted.length,
    min: sorted[0],
    median: p(0.5),
    p95: p(0.95),
    max: sorted[sorted.length - 1],
    mean,
  };
}

async function measureBatchTimings() {
  const dummyDescribeLegacy = async () => {
    throw new Error('Legacy describe should not be invoked for v3/v4 batches');
  };

  for (const version of ['v3', 'v4']) {
    for (const count of [1, 5, 10]) {
      for (let w = 0; w < 3; w++) {
        const seed = makeFixedSeed(version, 900_000 + w);
        for await (const item of generateFlagBatch(
          { rootSeed: seed, count, size: CANONICAL_SIZE },
          dummyDescribeLegacy,
        )) {
          void item;
        }
      }
    }
  }

  const results = { v3: {}, v4: {} };
  for (const count of [1, 5, 10]) {
    for (const version of ['v3', 'v4']) {
      const firstFlagMs = [];
      const fullBatchMs = [];
      for (let s = 0; s < BATCH_TIMING_SAMPLES; s++) {
        const seed = makeFixedSeed(version, 950_000 + s);
        const start = performance.now();
        let first = null;
        for await (const item of generateFlagBatch(
          { rootSeed: seed, count, size: CANONICAL_SIZE },
          dummyDescribeLegacy,
        )) {
          void item;
          if (first === null) {
            first = performance.now() - start;
          }
        }
        const total = performance.now() - start;
        firstFlagMs.push(first ?? total);
        fullBatchMs.push(total);
      }
      results[version][`count_${count}`] = {
        firstFlagMs: summarize(firstFlagMs),
        fullBatchMs: summarize(fullBatchMs),
      };
    }
  }
  return results;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildContactSheetHtml(sheetLabel, cards) {
  const cardMarkup = cards
    .map((card) => {
      const inlineSvg = card.svg
        .replace(/^<\?xml[^>]*>\s*/i, '')
        .replace(/width="768"\s+height="512"/, 'width="240" height="160"');
      return `<figure class="card">
  <div class="flag-box">${inlineSvg}</div>
  <figcaption>${escapeHtml(card.blindId)}</figcaption>
</figure>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Blinded Flag Contact Sheet ${escapeHtml(sheetLabel)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 20px; font-family: system-ui, -apple-system, sans-serif; background: #14181f; color: #e5e7eb; }
  h1 { margin: 0 0 12px; font-size: 18px; font-weight: 600; }
  .grid { display: grid; grid-template-columns: repeat(5, 240px); gap: 14px; }
  .card { margin: 0; padding: 8px; background: #1e2530; border: 1px solid #303a4a; border-radius: 6px; }
  .flag-box { width: 240px; height: 160px; overflow: hidden; background: #0f1318; border: 1px solid #3f4b5e; }
  .flag-box svg { display: block; width: 240px; height: 160px; }
  figcaption { margin-top: 6px; font-size: 12px; font-family: ui-monospace, monospace; color: #cbd5e1; text-align: center; }
</style>
</head>
<body>
<h1>Blinded Flag Contact Sheet ${escapeHtml(sheetLabel)} (50 samples, 768x512 scaled to 240x160)</h1>
<div class="grid">
${cardMarkup}
</div>
</body>
</html>
`;
}

async function generateBlindedContactSheets() {
  fs.mkdirSync(testOutputDir, { recursive: true });
  const sampleIndices = Array.from({ length: BLOCK_SIZE }, (_, idx) => idx);
  const v3Cards = [];
  const v4Cards = [];

  for (const idx of sampleIndices) {
    const v3Seed = makeFixedSeed('v3', idx);
    const v3Design = await generateFlagV3(v3Seed, CANONICAL_SIZE);
    const v3Sig = createVisualSignature(v3Design.flag);
    v3Cards.push({
      version: 'v3',
      seed: v3Seed.value,
      compositionFamily: v3Design.compositionFamily,
      compositionId: v3Design.compositionId,
      motifIds: v3Design.motifIds,
      colorCount: countDenseVisibleColors(v3Design.flag),
      matchesNational: matchesNationalPattern(v3Sig),
      svg: renderFlagSvg(v3Design.flag, flagSymbols),
      sig: v3Sig,
    });

    const v4Seed = makeFixedSeed('v4', idx);
    const v4Design = await generateFlagV4(v4Seed, CANONICAL_SIZE);
    v4Cards.push({
      version: 'v4',
      seed: v4Seed.value,
      compositionFamily: v4Design.compositionFamily,
      compositionId: v4Design.compositionId,
      motifIds: v4Design.motifIds,
      colorCount: countDenseVisibleColors(v4Design.flag),
      matchesNational: matchesNationalPattern(v4Design.visualSignature),
      svg: renderFlagSvg(v4Design.flag, flagSymbols),
      sig: v4Design.visualSignature,
    });
  }

  // Deterministic coin flip for Sheet A vs Sheet B blinding based on seed hash.
  const coin = crypto.createHash('sha256').update('v4-blind-sheet-assignment-v1').digest()[0] & 1;
  const sheetACards = coin === 0 ? v3Cards : v4Cards;
  const sheetBCards = coin === 0 ? v4Cards : v3Cards;

  const labeledA = sheetACards.map((c, i) => ({
    ...c,
    blindId: `A-${String(i + 1).padStart(2, '0')}`,
  }));
  const labeledB = sheetBCards.map((c, i) => ({
    ...c,
    blindId: `B-${String(i + 1).padStart(2, '0')}`,
  }));

  fs.writeFileSync(blindSheetAPath, buildContactSheetHtml('A', labeledA));
  fs.writeFileSync(blindSheetBPath, buildContactSheetHtml('B', labeledB));

  const summarizeSheetPairs = (cards) => {
    const similarPairs = [];
    const borderlinePairs = [];
    for (let i = 0; i < cards.length; i++) {
      for (let j = i + 1; j < cards.length; j++) {
        const dist = compareV4Visuals(cards[i].sig, cards[j].sig);
        if (dist < V4_VISUAL_SIMILARITY_THRESHOLD) {
          similarPairs.push({
            a: cards[i].seed,
            b: cards[j].seed,
            blindA: cards[i].blindId,
            blindB: cards[j].blindId,
            distance: Number(dist.toFixed(6)),
            compA: cards[i].compositionId,
            compB: cards[j].compositionId,
            motifsA: cards[i].motifIds,
            motifsB: cards[j].motifIds,
          });
        } else if (dist <= 0.16) {
          borderlinePairs.push({
            a: cards[i].seed,
            b: cards[j].seed,
            blindA: cards[i].blindId,
            blindB: cards[j].blindId,
            distance: Number(dist.toFixed(6)),
            compA: cards[i].compositionId,
            compB: cards[j].compositionId,
            motifsA: cards[i].motifIds,
            motifsB: cards[j].motifIds,
          });
        }
      }
    }
    return { similarPairs, borderlinePairs };
  };

  const keyPayload = {
    sheetA: {
      version: sheetACards[0].version,
      items: labeledA.map(({ blindId, seed, compositionFamily, compositionId, motifIds, colorCount, matchesNational }) => ({
        blindId,
        seed,
        compositionFamily,
        compositionId,
        motifIds,
        colorCount,
        matchesNational,
      })),
      pairAnalysis: summarizeSheetPairs(labeledA),
    },
    sheetB: {
      version: sheetBCards[0].version,
      items: labeledB.map(({ blindId, seed, compositionFamily, compositionId, motifIds, colorCount, matchesNational }) => ({
        blindId,
        seed,
        compositionFamily,
        compositionId,
        motifIds,
        colorCount,
        matchesNational,
      })),
      pairAnalysis: summarizeSheetPairs(labeledB),
    },
  };

  fs.writeFileSync(blindKeyPath, JSON.stringify(keyPayload, null, 2));
  return keyPayload;
}

function verifyAssetCreditsProvenance(v4MotifCounts) {
  const creditsContent = fs.readFileSync(assetCreditsPath, 'utf8');
  const catalogIds = Object.keys(motifCatalog);
  const missingInCredits = [];
  const invalidOrigin = [];
  const licenseBreakdown = { original: 0, 'CC0-1.0': 0, 'Public Domain': 0 };

  for (const id of catalogIds) {
    const entry = motifCatalog[id];
    const origin = entry.origin;
    if (origin === 'original') {
      licenseBreakdown.original += 1;
    } else if (
      origin &&
      (origin.license === 'CC0-1.0' || origin.license === 'Public Domain') &&
      typeof origin.url === 'string' &&
      origin.url.trim().length > 0 &&
      typeof origin.author === 'string' &&
      origin.author.trim().length > 0 &&
      typeof origin.changes === 'string' &&
      origin.changes.trim().length > 0
    ) {
      licenseBreakdown[origin.license] += 1;
    } else {
      invalidOrigin.push(id);
    }

    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const backtickPattern = new RegExp(`\`${escaped}\``);
    if (!backtickPattern.test(creditsContent)) {
      missingInCredits.push(id);
    }
  }

  const v4ObservedMotifs = Object.keys(v4MotifCounts);
  const unverifiedObserved = v4ObservedMotifs.filter(
    (id) => !Object.prototype.hasOwnProperty.call(motifCatalog, id) || invalidOrigin.includes(id) || missingInCredits.includes(id),
  );

  return {
    totalCatalogMotifs: catalogIds.length,
    v4CompositionCount: V4_COMPOSITIONS.length,
    v4ObservedDistinctMotifs: v4ObservedMotifs.length,
    licenseBreakdown,
    invalidOrigin,
    missingInCredits,
    unverifiedObserved,
    passed:
      invalidOrigin.length === 0 &&
      missingInCredits.length === 0 &&
      unverifiedObserved.length === 0,
  };
}

export async function benchmarkV4Quality(sampleCount = DEFAULT_SAMPLE_COUNT) {
  if (!Number.isInteger(sampleCount) || sampleCount <= 0 || sampleCount % BLOCK_SIZE !== 0) {
    throw new RangeError(
      `sampleCount must be a positive integer multiple of ${BLOCK_SIZE}, got ${sampleCount}`,
    );
  }

  const totalBlocks = sampleCount / BLOCK_SIZE;
  const workerCount = Math.max(1, Math.min(12, os.cpus().length - 2 || 4));

  const startAll = performance.now();
  const tV3 = performance.now();
  const v3 = await runVersionParallel('v3', totalBlocks, workerCount);
  const v3ElapsedMs = performance.now() - tV3;

  const tV4 = performance.now();
  const v4 = await runVersionParallel('v4', totalBlocks, workerCount);
  const v4ElapsedMs = performance.now() - tV4;

  const batchTimings = await measureBatchTimings();
  const blindSheets = await generateBlindedContactSheets();
  const provenance = verifyAssetCreditsProvenance(v4.motifCounts);

  const exactSigRatio =
    v4.exactSignature.pairRate === 0
      ? Infinity
      : v3.exactSignature.pairRate / v4.exactSignature.pairRate;
  const exactSvgRatio =
    v4.exactSvg.pairRate === 0 ? Infinity : v3.exactSvg.pairRate / v4.exactSvg.pairRate;
  const visualBlockRatio =
    v4.visualMatch.blockRate === 0
      ? Infinity
      : v3.visualMatch.blockRate / v4.visualMatch.blockRate;

  const summary = {
    generatedAt: new Date().toISOString(),
    environment: {
      nodeVersion: process.version,
      platform: `${os.type()} ${os.release()} (${os.arch()})`,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      logicalCpus: os.cpus().length,
    },
    sampleCount,
    blockSize: BLOCK_SIZE,
    blockCount: totalBlocks,
    canonicalSize: CANONICAL_SIZE,
    similarityThreshold: V4_VISUAL_SIMILARITY_THRESHOLD,
    timings: {
      v3SampleElapsedMs: Number(v3ElapsedMs.toFixed(1)),
      v4SampleElapsedMs: Number(v4ElapsedMs.toFixed(1)),
      totalElapsedMs: Number((performance.now() - startAll).toFixed(1)),
      workerCount,
    },
    v3,
    v4,
    targets: {
      exactSignatureImprovementFactor: exactSigRatio,
      exactSignatureImprovementLabel:
        v4.exactSignature.duplicatePairs === 0
          ? `Infinity (0 v4 duplicates vs ${v3.exactSignature.duplicatePairs} v3 duplicates; >${v3.exactSignature.duplicatePairs}x)`
          : `${exactSigRatio.toFixed(2)}x`,
      exactSvgImprovementFactor: exactSvgRatio,
      exactSvgImprovementLabel:
        v4.exactSvg.duplicatePairs === 0
          ? `Infinity (0 v4 duplicates vs ${v3.exactSvg.duplicatePairs} v3 duplicates; >${v3.exactSvg.duplicatePairs}x)`
          : `${exactSvgRatio.toFixed(2)}x`,
      exactTargetRequired: 10,
      exactTargetMet:
        v4.exactSignature.pairRate === 0
          ? v3.exactSignature.pairRate > 0
          : exactSigRatio >= 10,
      visualBlockImprovementFactor: visualBlockRatio,
      visualBlockImprovementLabel:
        v4.visualMatch.matchingBlocks === 0
          ? `Infinity (0 v4 blocks vs ${v3.visualMatch.matchingBlocks} v3 blocks)`
          : `${visualBlockRatio.toFixed(2)}x`,
      visualTargetRequired: 3,
      visualTargetMet: visualBlockRatio >= 3,
    },
    batchTimings,
    blindSheets: {
      sheetAPath: path.relative(repoRoot, blindSheetAPath),
      sheetBPath: path.relative(repoRoot, blindSheetBPath),
      keyPath: path.relative(repoRoot, blindKeyPath),
      sheetAVersion: blindSheets.sheetA.version,
      sheetBVersion: blindSheets.sheetB.version,
      sheetAPairAnalysis: blindSheets.sheetA.pairAnalysis,
      sheetBPairAnalysis: blindSheets.sheetB.pairAnalysis,
    },
    provenance,
  };

  fs.mkdirSync(testOutputDir, { recursive: true });
  fs.writeFileSync(resultsJsonPath, JSON.stringify(summary, null, 2));
  return summary;
}

const isDirectCli =
  isMainThread &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  const requested = Number(process.env.BENCH_V4_SAMPLES ?? DEFAULT_SAMPLE_COUNT);
  const summary = await benchmarkV4Quality(requested);
  console.log(
    JSON.stringify(
      {
        sampleCount: summary.sampleCount,
        timings: summary.timings,
        v3: {
          exactSigPairRate: summary.v3.exactSignature.pairRate,
          exactSvgPairRate: summary.v3.exactSvg.pairRate,
          visualBlockRate: summary.v3.visualMatch.blockRate,
          matchingBlocks: summary.v3.visualMatch.matchingBlocks,
          nationalRate: summary.v3.nationalPattern.rate,
          noMotifRate: summary.v3.noMotifRate,
          colorCounts: summary.v3.colorCounts,
        },
        v4: {
          exactSigPairRate: summary.v4.exactSignature.pairRate,
          exactSvgPairRate: summary.v4.exactSvg.pairRate,
          visualBlockRate: summary.v4.visualMatch.blockRate,
          matchingBlocks: summary.v4.visualMatch.matchingBlocks,
          nationalRate: summary.v4.nationalPattern.rate,
          noMotifRate: summary.v4.noMotifRate,
          colorCounts: summary.v4.colorCounts,
        },
        targets: summary.targets,
        provenancePassed: summary.provenance.passed,
      },
      null,
      2,
    ),
  );
}
