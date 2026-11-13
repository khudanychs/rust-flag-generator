import type { FlagDesign, FlagLayer, FlagSize, LegacyLayout, SymbolId } from './types.ts';
import type { Seed, V3Seed } from './seed.ts';
import { renderFlagSvg, renderLegacyDesign } from './render.ts';
import { flagSymbols } from './symbols.ts';
import { generateFlag } from './generate.ts';
import { generateFlagV3, type V3Design } from './generate-v3.ts';

export type BatchCountResult =
  | { ok: true; count: number }
  | { ok: false; error: string };

export type BatchRequest = Readonly<{
  rootSeed: Seed;
  count: number;
  size: FlagSize;
}>;

export type BatchFlag = Readonly<{
  seed: Seed;
  seedLabel: string;
  svg: string;
}>;

export type BatchSearchOptions = Readonly<{
  maxCandidates?: number;
  reserveSeeds?: readonly V3Seed[];
  generateV3?: (seed: V3Seed, size: FlagSize) => Promise<V3Design>;
}>;

const BATCH_COUNT_MIN = 1;
const BATCH_COUNT_MAX = 10;
const BATCH_COUNT_RE = /^(?:[1-9]|10)$/;

// Canonical 3:2 evaluation size so candidate selection is invariant to export dimensions.
const EVAL_SIZE_3_2: FlagSize = { width: 768, height: 512 };

const DEFAULT_MAX_CANDIDATES = 160;
const CANDIDATE_LOOKAHEAD = 16;

// Diversity caps chosen so any 10-item batch guarantees >= 5 composition families
// and >= 6 distinct main motifs without depending on the requested count (preserving prefixes).
const MAX_PER_FAMILY = 2;
const MAX_PER_COMPOSITION = 2;
const MAX_PER_MOTIF = 1;
const MAX_NO_MOTIF = 2;

// Verified diverse deterministic reserve across 8 structural families, 16 compositions, and 16 motifs.
const DEFAULT_RESERVE_SEEDS: readonly V3Seed[] = [
  { version: 'v3', value: 'v3:reserve-1' },
  { version: 'v3', value: 'v3:reserve-2' },
  { version: 'v3', value: 'v3:reserve-4' },
  { version: 'v3', value: 'v3:reserve-5' },
  { version: 'v3', value: 'v3:reserve-6' },
  { version: 'v3', value: 'v3:reserve-7' },
  { version: 'v3', value: 'v3:reserve-10' },
  { version: 'v3', value: 'v3:reserve-14' },
  { version: 'v3', value: 'v3:reserve-15' },
  { version: 'v3', value: 'v3:reserve-16' },
  { version: 'v3', value: 'v3:reserve-17' },
  { version: 'v3', value: 'v3:reserve-22' },
  { version: 'v3', value: 'v3:reserve-25' },
  { version: 'v3', value: 'v3:reserve-26' },
  { version: 'v3', value: 'v3:reserve-30' },
  { version: 'v3', value: 'v3:reserve-37' },
];

const textEncoder = new TextEncoder();

/**
 * Parses a batch count input string, accepting only integer strings in 1..10.
 */
export function parseBatchCount(input: string): BatchCountResult {
  if (typeof input !== 'string') {
    return { ok: false, error: 'Batch count must be a string.' };
  }

  const trimmed = input.trim();
  if (!BATCH_COUNT_RE.test(trimmed)) {
    return {
      ok: false,
      error: `Batch count must be an integer between ${BATCH_COUNT_MIN} and ${BATCH_COUNT_MAX}.`,
    };
  }

  return { ok: true, count: Number(trimmed) };
}

function formatSeedLabel(seed: Seed): string {
  switch (seed.version) {
    case 'v1':
      return String(seed.value);
    case 'v2':
      return seed.value;
    case 'v3':
      return seed.value.startsWith('v3:') ? seed.value : `v3:${seed.value}`;
  }
}

/**
 * Deterministically derives a standalone V3Seed for candidate `candidate` from `root`
 * using a domain-separated SHA-256 hash.
 */
export async function deriveBatchSeed(root: Seed, candidate: number): Promise<V3Seed> {
  if (!Number.isSafeInteger(candidate) || candidate < 0) {
    throw new RangeError(`Candidate index must be a non-negative safe integer, got ${candidate}`);
  }

  const rootNamespace =
    root.version === 'v1' ? `v1:${root.value}` : `${root.version}:${root.value}`;
  const payload = `flag-generator:batch:v1|${rootNamespace}|candidate:${candidate}`;

  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(payload),
  );
  const bytes = new Uint8Array(digest, 0, 16);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }

  return { version: 'v3', value: `v3:${hex}` };
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return;
  }
  if (signal.reason instanceof Error) {
    throw signal.reason;
  }
  const message =
    typeof signal.reason === 'string' && signal.reason.length > 0
      ? signal.reason
      : 'Flag batch generation was aborted.';
  throw new DOMException(message, 'AbortError');
}

function assertValidSize(size: FlagSize): void {
  if (
    !Number.isFinite(size.width) ||
    size.width <= 0 ||
    !Number.isFinite(size.height) ||
    size.height <= 0
  ) {
    throw new RangeError(
      `FlagSize dimensions must be finite positive numbers, got ${size.width}x${size.height}`,
    );
  }
}

function sameSize(a: FlagSize, b: FlagSize): boolean {
  return a.width === b.width && a.height === b.height;
}

function roundGeom(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function serializeLayerGeometry(layer: FlagLayer): string {
  switch (layer.kind) {
    case 'rect':
      return `r:${roundGeom(layer.box.x)},${roundGeom(layer.box.y)},${roundGeom(layer.box.width)},${roundGeom(layer.box.height)}`;
    case 'polygon':
      return `p:${layer.points.map(([x, y]) => `${roundGeom(x)},${roundGeom(y)}`).join(';')}`;
    case 'circle':
      return `c:${roundGeom(layer.center[0])},${roundGeom(layer.center[1])},${roundGeom(layer.radius)}`;
    case 'symbol':
      return `s:${layer.id}:${roundGeom(layer.box.x)},${roundGeom(layer.box.y)},${roundGeom(layer.box.width)},${roundGeom(layer.box.height)}`;
  }
}

/**
 * Normalizes a FlagDesign by stripping all fill colors so recolored versions
 * of an identical drawing are detected as duplicates.
 */
function normalizeGeometryKey(design: FlagDesign): string {
  return design.layers.map(serializeLayerGeometry).join('|');
}

function extractFirstMotif(design: FlagDesign): SymbolId | null {
  for (const layer of design.layers) {
    if (layer.kind === 'symbol') {
      return layer.id;
    }
  }
  return null;
}

function classifyV2Family(design: FlagDesign): string {
  const baseLayers = design.layers.filter((layer) => layer.kind !== 'symbol');
  const hasCircle = baseLayers.some((layer) => layer.kind === 'circle');
  const rects = baseLayers.filter((layer) => layer.kind === 'rect');
  const polys = baseLayers.filter((layer) => layer.kind === 'polygon');

  if (hasCircle && rects.length >= 3) return 'v2:nordic_cross';
  if (hasCircle) return 'v2:center_disc';
  if (polys.length >= 1 && rects.length === 0) return 'v2:diagonal_split';
  if (polys.some((layer) => layer.kind === 'polygon' && layer.points.length === 4)) {
    return 'v2:diamond_center';
  }
  if (polys.some((layer) => layer.kind === 'polygon' && layer.points.length === 3)) {
    return 'v2:chevron';
  }
  const hasCanton = rects.some(
    (layer) =>
      layer.kind === 'rect' &&
      layer.box.x === 0 &&
      layer.box.y === 0 &&
      layer.box.width < design.size.width * 0.6 &&
      layer.box.height < design.size.height * 0.7,
  );
  if (hasCanton) return 'v2:canton';
  const hasHoistPillar = rects.some(
    (layer) =>
      layer.kind === 'rect' &&
      layer.box.x === 0 &&
      layer.box.y === 0 &&
      Math.abs(layer.box.height - design.size.height) < 1 &&
      layer.box.width < design.size.width * 0.4,
  );
  if (hasHoistPillar) return 'v2:hoist_pillar';
  return 'v2:triband';
}

interface CandidateSummary {
  readonly seed: V3Seed;
  readonly evalDesign: V3Design;
  readonly geometryKey: string;
  readonly compositionFamily: string;
  readonly compositionId: string;
  readonly mainMotif: SymbolId | null;
}

interface DiversityState {
  readonly seenGeometryKeys: Set<string>;
  readonly familyCounts: Map<string, number>;
  readonly compositionCounts: Map<string, number>;
  readonly motifCounts: Map<SymbolId, number>;
  noMotifCount: number;
}

function recordDiversity(
  state: DiversityState,
  geometryKey: string,
  compositionFamily: string,
  compositionId: string,
  mainMotif: SymbolId | null,
): void {
  state.seenGeometryKeys.add(geometryKey);
  state.familyCounts.set(compositionFamily, (state.familyCounts.get(compositionFamily) ?? 0) + 1);
  state.compositionCounts.set(compositionId, (state.compositionCounts.get(compositionId) ?? 0) + 1);
  if (mainMotif !== null) {
    state.motifCounts.set(mainMotif, (state.motifCounts.get(mainMotif) ?? 0) + 1);
  } else {
    state.noMotifCount += 1;
  }
}

/**
 * Ranks a candidate against current batch diversity state:
 * - `0`: ineligible (duplicate geometry or exceeds repetition caps)
 * - `4`: best (unused family + unused non-null motif + unused composition)
 * - `3`: unused family + (unused motif or allowed motif-less) + unused composition
 * - `2`: allowed family (< MAX_PER_FAMILY) + unused non-null motif + unused composition
 * - `1`: eligible within all hard diversity caps
 */
function scoreCandidate(candidate: CandidateSummary, state: DiversityState): 0 | 1 | 2 | 3 | 4 {
  if (state.seenGeometryKeys.has(candidate.geometryKey)) {
    return 0;
  }

  const familyCount = state.familyCounts.get(candidate.compositionFamily) ?? 0;
  if (familyCount >= MAX_PER_FAMILY) {
    return 0;
  }

  const compositionCount = state.compositionCounts.get(candidate.compositionId) ?? 0;
  if (compositionCount >= MAX_PER_COMPOSITION) {
    return 0;
  }

  if (candidate.mainMotif !== null) {
    const motifCount = state.motifCounts.get(candidate.mainMotif) ?? 0;
    if (motifCount >= MAX_PER_MOTIF) {
      return 0;
    }
  } else if (state.noMotifCount >= MAX_NO_MOTIF) {
    return 0;
  }

  const unusedFamily = familyCount === 0;
  const unusedComposition = compositionCount === 0;
  const unusedMotif = candidate.mainMotif !== null;

  if (unusedFamily && unusedMotif && unusedComposition) {
    return 4;
  }
  if (unusedFamily && unusedComposition) {
    return 3;
  }
  if (unusedMotif && unusedComposition) {
    return 2;
  }
  return 1;
}

/**
 * Streams a deterministic, diverse batch of `request.count` flags (1..10).
 * Item 1 matches `request.rootSeed` directly; subsequent items are derived via
 * `deriveBatchSeed`, evaluated at 3:2 aspect ratio, deduplicated without colors,
 * and selected for structural and motif diversity.
 */
export async function* generateFlagBatch(
  request: BatchRequest,
  describeLegacy: (seed: number) => Promise<LegacyLayout>,
  signal?: AbortSignal,
  options?: BatchSearchOptions,
): AsyncIterable<BatchFlag> {
  if (!Number.isInteger(request.count) || request.count < BATCH_COUNT_MIN || request.count > BATCH_COUNT_MAX) {
    throw new RangeError(
      `Batch count must be an integer between ${BATCH_COUNT_MIN} and ${BATCH_COUNT_MAX}, got ${request.count}`,
    );
  }
  assertValidSize(request.size);

  const maxCandidates = options?.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
  if (!Number.isInteger(maxCandidates) || maxCandidates < 0) {
    throw new RangeError(`maxCandidates must be a non-negative integer, got ${maxCandidates}`);
  }
  const reserveSeeds = options?.reserveSeeds ?? DEFAULT_RESERVE_SEEDS;
  const runGenerateV3 = options?.generateV3 ?? generateFlagV3;

  throwIfAborted(signal);

  const diversity: DiversityState = {
    seenGeometryKeys: new Set<string>(),
    familyCounts: new Map<string, number>(),
    compositionCounts: new Map<string, number>(),
    motifCounts: new Map<SymbolId, number>(),
    noMotifCount: 0,
  };

  // Item 1 corresponds directly to request.rootSeed across v1, v2, and v3.
  const isCanonicalSize = sameSize(request.size, EVAL_SIZE_3_2);
  let item1Svg: string;

  if (request.rootSeed.version === 'v1') {
    const layout = await describeLegacy(request.rootSeed.value);
    throwIfAborted(signal);
    const evalDesign = renderLegacyDesign(layout, EVAL_SIZE_3_2);
    const outputDesign = isCanonicalSize ? evalDesign : renderLegacyDesign(layout, request.size);
    item1Svg = renderFlagSvg(outputDesign, flagSymbols);
    recordDiversity(
      diversity,
      normalizeGeometryKey(evalDesign),
      `v1:${layout.type}`,
      `v1:${layout.type}`,
      null,
    );
  } else if (request.rootSeed.version === 'v2') {
    const evalDesign = await generateFlag(request.rootSeed, EVAL_SIZE_3_2);
    throwIfAborted(signal);
    const outputDesign = isCanonicalSize ? evalDesign : await generateFlag(request.rootSeed, request.size);
    throwIfAborted(signal);
    item1Svg = renderFlagSvg(outputDesign, flagSymbols);
    const family = classifyV2Family(evalDesign);
    recordDiversity(
      diversity,
      normalizeGeometryKey(evalDesign),
      family,
      family,
      extractFirstMotif(evalDesign),
    );
  } else {
    const evalV3 = await runGenerateV3(request.rootSeed, EVAL_SIZE_3_2);
    throwIfAborted(signal);
    const outputDesign = isCanonicalSize
      ? evalV3.flag
      : (await runGenerateV3(request.rootSeed, request.size)).flag;
    throwIfAborted(signal);
    item1Svg = renderFlagSvg(outputDesign, flagSymbols);
    recordDiversity(
      diversity,
      normalizeGeometryKey(evalV3.flag),
      evalV3.compositionFamily,
      evalV3.compositionId,
      evalV3.motifIds[0] ?? null,
    );
  }

  yield {
    seed: request.rootSeed,
    seedLabel: formatSeedLabel(request.rootSeed),
    svg: item1Svg,
  };

  if (request.count === 1) {
    return;
  }

  const candidateCache = new Map<number, CandidateSummary>();
  const usedCandidateIndices = new Set<number>();
  let nextCandidateCursor = 1;
  let reserveCursor = 0;

  async function getCandidate(index: number): Promise<CandidateSummary> {
    const cached = candidateCache.get(index);
    if (cached) {
      return cached;
    }
    throwIfAborted(signal);
    const seed = await deriveBatchSeed(request.rootSeed, index);
    throwIfAborted(signal);
    const evalDesign = await runGenerateV3(seed, EVAL_SIZE_3_2);
    const summary: CandidateSummary = {
      seed,
      evalDesign,
      geometryKey: normalizeGeometryKey(evalDesign.flag),
      compositionFamily: evalDesign.compositionFamily,
      compositionId: evalDesign.compositionId,
      mainMotif: evalDesign.motifIds[0] ?? null,
    };
    candidateCache.set(index, summary);
    return summary;
  }

  for (let slot = 2; slot <= request.count; slot++) {
    throwIfAborted(signal);

    let chosenIndex: number | null = null;
    let chosenSummary: CandidateSummary | null = null;
    let bestScore: 0 | 1 | 2 | 3 | 4 = 0;

    // Inspect a bounded lookahead window first to prefer unused families and motifs,
    // advancing monotonically so smaller batch counts stay exact prefixes of larger ones.
    let inspectedInWindow = 0;
    for (let idx = nextCandidateCursor; idx <= maxCandidates; idx++) {
      if (usedCandidateIndices.has(idx)) {
        continue;
      }
      throwIfAborted(signal);
      const summary = await getCandidate(idx);
      const score = scoreCandidate(summary, diversity);
      inspectedInWindow += 1;

      if (score > bestScore) {
        bestScore = score;
        chosenIndex = idx;
        chosenSummary = summary;
        if (score === 4) {
          break;
        }
      }

      // Once we have inspected the lookahead window and found at least one eligible
      // candidate, stop scanning further; otherwise keep scanning until one qualifies.
      if (inspectedInWindow >= CANDIDATE_LOOKAHEAD && bestScore > 0) {
        break;
      }
    }

    if (chosenIndex !== null && chosenSummary !== null) {
      usedCandidateIndices.add(chosenIndex);
      if (chosenIndex === nextCandidateCursor) {
        while (usedCandidateIndices.has(nextCandidateCursor)) {
          nextCandidateCursor += 1;
        }
      }
    } else {
      // Candidate search reached maxCandidates without a match; try deterministic reserve seeds.
      while (reserveCursor < reserveSeeds.length) {
        throwIfAborted(signal);
        const reserveSeed = reserveSeeds[reserveCursor];
        reserveCursor += 1;

        const evalDesign = await runGenerateV3(reserveSeed, EVAL_SIZE_3_2);
        const summary: CandidateSummary = {
          seed: reserveSeed,
          evalDesign,
          geometryKey: normalizeGeometryKey(evalDesign.flag),
          compositionFamily: evalDesign.compositionFamily,
          compositionId: evalDesign.compositionId,
          mainMotif: evalDesign.motifIds[0] ?? null,
        };
        if (scoreCandidate(summary, diversity) > 0) {
          chosenSummary = summary;
          break;
        }
      }
    }

    if (!chosenSummary) {
      throw new Error(
        `Exhausted batch candidate search and reserve after ${slot - 1} of ${request.count} flags.`,
      );
    }

    throwIfAborted(signal);
    const outputDesign = isCanonicalSize
      ? chosenSummary.evalDesign.flag
      : (await runGenerateV3(chosenSummary.seed, request.size)).flag;
    throwIfAborted(signal);

    recordDiversity(
      diversity,
      chosenSummary.geometryKey,
      chosenSummary.compositionFamily,
      chosenSummary.compositionId,
      chosenSummary.mainMotif,
    );

    yield {
      seed: chosenSummary.seed,
      seedLabel: formatSeedLabel(chosenSummary.seed),
      svg: renderFlagSvg(outputDesign, flagSymbols),
    };
  }
}
