import {
  BATCH_COUNT_MAX,
  BATCH_COUNT_MIN,
  parseBatchCount,
  type BatchCountResult,
} from './batch-count.ts';
import {
  MAX_PER_COMPOSITION,
  MAX_PER_FAMILY,
  MAX_PER_MOTIF,
  createDiversityState,
  normalizeGeometryKey,
  recordDiversity,
  type CandidateScore,
  type DiversityState,
} from './batch/diversity.ts';
import { generateFlag, V1_RESERVE_SEEDS, type GeneratedFlag } from './generate.ts';
import { renderFlagSvg } from './render.ts';
import type { Seed } from './seed.ts';
import { areCompositionsSimilar, compositionDistance } from './structure.ts';
import { flagSymbols } from './symbols.ts';
import type { FlagDesign, FlagSize, SymbolId } from './types.ts';
import {
  areV4VisualsSimilar,
  compareV4Visuals,
  oklabDistance,
  type V4VisualSignature,
} from './v1/quality.ts';

export { parseBatchCount, type BatchCountResult };

export type BatchRequest = Readonly<{
  rootSeed: Seed;
  count: number;
  size: FlagSize;
}>;

export type BatchFlag = Readonly<{
  seed: Seed;
  seedLabel: string;
  svg: string;
  visualSignature?: V4VisualSignature;
}>;

export type BatchSearchOptions = Readonly<{
  maxCandidates?: number;
  reserveSeeds?: readonly Seed[];
  generateFlag?: (seed: Seed, size: FlagSize) => Promise<GeneratedFlag>;
}>;

// Canonical 3:2 evaluation size so candidate selection is invariant to export dimensions.
const EVAL_SIZE_3_2: FlagSize = { width: 768, height: 512 };
const DEFAULT_MAX_CANDIDATES = 160;
const CANDIDATE_LOOKAHEAD = 16;
const PRIMARY_COLOR_OKLAB_DIST = 0.16;
const PALETTE_COLOR_OKLAB_DIST = 0.12;
const MAX_NO_MOTIF_V1 = 4;

const textEncoder = new TextEncoder();

function formatSeedLabel(seed: Seed): string {
  return seed.value.startsWith('v1:') ? seed.value : `v1:${seed.value}`;
}

async function sha256HexPrefix16(payload: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(payload),
  );
  const bytes = new Uint8Array(digest, 0, 16);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Deterministically derives a standalone `v1` Seed for candidate `candidate` from `root`.
 */
export async function deriveBatchSeed(root: Seed, candidate: number): Promise<Seed> {
  if (!Number.isSafeInteger(candidate) || candidate < 0) {
    throw new RangeError(`Candidate index must be a non-negative safe integer, got ${candidate}`);
  }
  const hex = await sha256HexPrefix16(`batch:v1|${formatSeedLabel(root)}|${candidate}`);
  return { version: 'v1', value: `v1:${hex}` };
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

type CandidateSummary = Readonly<{
  seed: Seed;
  evalDesign: GeneratedFlag;
  geometryKey: string;
  compositionFamily: string;
  compositionId: string;
  mainMotif: SymbolId | null;
  primaryColor: string | null;
  paletteColors: readonly string[];
}>;

type CandidateRank = Readonly<{
  structuralScore: CandidateScore;
  colorScore: number;
  minVisualDistance: number;
  minCompositionDistance: number;
}>;

type ColorHistory = {
  readonly primaryColors: string[];
  readonly allColors: string[];
  readonly allColorSet: Set<string>;
};

function extractDesignColors(design: FlagDesign): {
  primaryColor: string | null;
  paletteColors: readonly string[];
} {
  let primaryColor: string | null = null;
  const seen = new Set<string>();

  for (const layer of design.layers) {
    const normalized = layer.fill.trim().toLowerCase();
    if (!normalized || normalized === 'none' || normalized === 'transparent') {
      continue;
    }
    if (primaryColor === null && layer.kind !== 'symbol') {
      primaryColor = normalized;
    }
    seen.add(normalized);
  }

  if (primaryColor === null && seen.size > 0) {
    primaryColor = seen.values().next().value ?? null;
  }

  return { primaryColor, paletteColors: [...seen] };
}

function recordColors(history: ColorHistory, design: FlagDesign): void {
  const { primaryColor, paletteColors } = extractDesignColors(design);
  if (primaryColor !== null) {
    history.primaryColors.push(primaryColor);
  }
  for (const color of paletteColors) {
    if (!history.allColorSet.has(color)) {
      history.allColorSet.add(color);
      history.allColors.push(color);
    }
  }
}

function buildCandidateSummary(seed: Seed, evalDesign: GeneratedFlag): CandidateSummary {
  const { primaryColor, paletteColors } = extractDesignColors(evalDesign.flag);
  return {
    seed,
    evalDesign,
    geometryKey: normalizeGeometryKey(evalDesign.flag),
    compositionFamily: evalDesign.compositionFamily,
    compositionId: evalDesign.compositionId,
    mainMotif: evalDesign.motifIds[0] ?? null,
    primaryColor,
    paletteColors,
  };
}

function rankCandidate(
  summary: CandidateSummary,
  diversity: DiversityState,
  acceptedSignatures: readonly V4VisualSignature[],
  colorHistory: ColorHistory,
): CandidateRank | null {
  if (summary.evalDesign.redundantBorder || diversity.seenGeometryKeys.has(summary.geometryKey)) {
    return null;
  }

  const familyCount = diversity.familyCounts.get(summary.compositionFamily) ?? 0;
  if (familyCount >= MAX_PER_FAMILY) {
    return null;
  }

  const compositionCount = diversity.compositionCounts.get(summary.compositionId) ?? 0;
  if (compositionCount >= MAX_PER_COMPOSITION) {
    return null;
  }

  if (summary.mainMotif !== null) {
    const motifCount = diversity.motifCounts.get(summary.mainMotif) ?? 0;
    if (motifCount >= MAX_PER_MOTIF) {
      return null;
    }
  } else if (diversity.noMotifCount >= MAX_NO_MOTIF_V1) {
    return null;
  }

  let minVisualDistance = Infinity;
  let minCompositionDistance = Infinity;
  for (const acceptedSig of acceptedSignatures) {
    const compDist = compositionDistance(summary.evalDesign.visualSignature, acceptedSig);
    if (
      areCompositionsSimilar(summary.evalDesign.visualSignature, acceptedSig) ||
      areV4VisualsSimilar(summary.evalDesign.visualSignature, acceptedSig)
    ) {
      return null;
    }
    if (compDist < minCompositionDistance) {
      minCompositionDistance = compDist;
    }
    const distance = compareV4Visuals(summary.evalDesign.visualSignature, acceptedSig);
    if (distance < minVisualDistance) {
      minVisualDistance = distance;
    }
  }

  const unusedFamily = familyCount === 0;
  const unusedComposition = compositionCount === 0;
  const hasMotif = summary.mainMotif !== null;

  let structuralScore: CandidateScore = 1;
  if (unusedFamily && hasMotif && unusedComposition) {
    structuralScore = 4;
  } else if (unusedFamily && unusedComposition) {
    structuralScore = 3;
  } else if (hasMotif && unusedComposition) {
    structuralScore = 2;
  }

  const freshPrimary =
    summary.primaryColor !== null &&
    colorHistory.primaryColors.every(
      (c) => oklabDistance(summary.primaryColor!, c) >= PRIMARY_COLOR_OKLAB_DIST,
    );

  let freshPaletteCount = 0;
  for (const color of summary.paletteColors) {
    if (colorHistory.allColors.every((u) => oklabDistance(color, u) >= PALETTE_COLOR_OKLAB_DIST)) {
      freshPaletteCount += 1;
    }
  }
  const allPaletteFresh =
    summary.paletteColors.length > 0 && freshPaletteCount === summary.paletteColors.length;
  const colorScore = (freshPrimary ? 2 : 0) + (allPaletteFresh ? 2 : freshPaletteCount > 0 ? 1 : 0);

  return {
    structuralScore,
    colorScore,
    minVisualDistance,
    minCompositionDistance,
  };
}

function isBetterRank(candidate: CandidateRank, best: CandidateRank | null): boolean {
  if (!best) return true;
  if (candidate.structuralScore !== best.structuralScore) {
    return candidate.structuralScore > best.structuralScore;
  }
  if (Math.abs(candidate.minCompositionDistance - best.minCompositionDistance) > 0.04) {
    return candidate.minCompositionDistance > best.minCompositionDistance;
  }
  if (candidate.colorScore !== best.colorScore) {
    return candidate.colorScore > best.colorScore;
  }
  if (candidate.minCompositionDistance !== best.minCompositionDistance) {
    return candidate.minCompositionDistance > best.minCompositionDistance;
  }
  return candidate.minVisualDistance > best.minVisualDistance;
}

/**
 * Streams a deterministic, diverse batch of `request.count` flags (1..10).
 * Item 1 matches `request.rootSeed` directly; subsequent items are derived in the
 * `v1` seed space, evaluated at 3:2 aspect ratio, deduplicated, and selected for
 * structural, motif, color, and visual diversity.
 */
export async function* generateFlagBatch(
  request: BatchRequest,
  signal?: AbortSignal,
  options?: BatchSearchOptions,
): AsyncIterable<BatchFlag> {
  if (
    !Number.isInteger(request.count) ||
    request.count < BATCH_COUNT_MIN ||
    request.count > BATCH_COUNT_MAX
  ) {
    throw new RangeError(
      `Batch count must be an integer between ${BATCH_COUNT_MIN} and ${BATCH_COUNT_MAX}, got ${request.count}`,
    );
  }
  assertValidSize(request.size);

  const maxCandidates = options?.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
  if (!Number.isInteger(maxCandidates) || maxCandidates < 0) {
    throw new RangeError(`maxCandidates must be a non-negative integer, got ${maxCandidates}`);
  }

  throwIfAborted(signal);

  const rootSeed = request.rootSeed;
  const reserveSeeds = options?.reserveSeeds ?? V1_RESERVE_SEEDS;
  const runGenerate = options?.generateFlag ?? generateFlag;
  const isCanonicalSize = sameSize(request.size, EVAL_SIZE_3_2);

  const evalRoot = await runGenerate(rootSeed, EVAL_SIZE_3_2);
  throwIfAborted(signal);
  const outputRoot = isCanonicalSize ? evalRoot : await runGenerate(rootSeed, request.size);
  throwIfAborted(signal);

  const diversity = createDiversityState();
  const acceptedSignatures: V4VisualSignature[] = [evalRoot.visualSignature];
  const colorHistory: ColorHistory = {
    primaryColors: [],
    allColors: [],
    allColorSet: new Set<string>(),
  };

  recordDiversity(
    diversity,
    normalizeGeometryKey(evalRoot.flag),
    evalRoot.compositionFamily,
    evalRoot.compositionId,
    evalRoot.motifIds[0] ?? null,
  );
  recordColors(colorHistory, evalRoot.flag);

  yield {
    seed: rootSeed,
    seedLabel: formatSeedLabel(rootSeed),
    svg: renderFlagSvg(outputRoot.flag, flagSymbols),
    visualSignature: evalRoot.visualSignature,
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
    const seed = await deriveBatchSeed(rootSeed, index);
    throwIfAborted(signal);
    const evalDesign = await runGenerate(seed, EVAL_SIZE_3_2);
    const summary = buildCandidateSummary(seed, evalDesign);
    candidateCache.set(index, summary);
    return summary;
  }

  for (let slot = 2; slot <= request.count; slot++) {
    throwIfAborted(signal);

    let chosenIndex: number | null = null;
    let chosenSummary: CandidateSummary | null = null;
    let bestRank: CandidateRank | null = null;

    let inspectedInWindow = 0;
    for (let idx = nextCandidateCursor; idx <= maxCandidates; idx++) {
      if (usedCandidateIndices.has(idx)) {
        continue;
      }
      throwIfAborted(signal);
      const summary = await getCandidate(idx);
      const rank = rankCandidate(summary, diversity, acceptedSignatures, colorHistory);
      inspectedInWindow += 1;

      if (rank && isBetterRank(rank, bestRank)) {
        bestRank = rank;
        chosenIndex = idx;
        chosenSummary = summary;
      }

      if (inspectedInWindow >= CANDIDATE_LOOKAHEAD && chosenSummary !== null) {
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
      while (reserveCursor < reserveSeeds.length) {
        throwIfAborted(signal);
        const reserveSeed = reserveSeeds[reserveCursor];
        reserveCursor += 1;

        const evalDesign = await runGenerate(reserveSeed, EVAL_SIZE_3_2);
        const summary = buildCandidateSummary(reserveSeed, evalDesign);
        if (rankCandidate(summary, diversity, acceptedSignatures, colorHistory) !== null) {
          chosenSummary = summary;
          break;
        }
      }
    }

    if (!chosenSummary) {
      throw new Error(
        `Exhausted v1 batch candidate search and reserve after ${slot - 1} of ${request.count} flags.`,
      );
    }

    throwIfAborted(signal);
    const outputDesign = isCanonicalSize
      ? chosenSummary.evalDesign.flag
      : (await runGenerate(chosenSummary.seed, request.size)).flag;
    throwIfAborted(signal);

    recordDiversity(
      diversity,
      chosenSummary.geometryKey,
      chosenSummary.compositionFamily,
      chosenSummary.compositionId,
      chosenSummary.mainMotif,
    );
    acceptedSignatures.push(chosenSummary.evalDesign.visualSignature);
    recordColors(colorHistory, chosenSummary.evalDesign.flag);

    yield {
      seed: chosenSummary.seed,
      seedLabel: formatSeedLabel(chosenSummary.seed),
      svg: renderFlagSvg(outputDesign, flagSymbols),
      visualSignature: chosenSummary.evalDesign.visualSignature,
    };
  }
}
