import type { FlagDesign, FlagSize, LegacyLayout, SymbolId } from './types.ts';
import type { Seed, V3Seed, V4Seed, V6Seed, V7Seed, V8Seed, ModernSeed } from './seed.ts';
import type { ResolveV3Colors } from './compositions.ts';
import { renderFlagSvg, renderLegacyDesign } from './render.ts';
import { flagSymbols } from './symbols.ts';
import { generateFlag } from './generate.ts';
import { generateFlagV3, type V3Design } from './generate-v3.ts';
import { generateFlagV5 } from './generate-v5.ts';
import { generateFlagV6, V6_RESERVE_SEEDS } from './generate-v6.ts';
import { generateHistoricFlag, V7_RESERVE_SEEDS } from './generate-v7.ts';
import { generateFlagV8, V8_RESERVE_SEEDS } from './generate-v8.ts';
import {
  areCompositionsSimilar,
  compositionDistance,
  similarStructure,
  structureKey,
} from './structure.ts';
import { generateFlagV4, type V4Design } from './generate-v4.ts';
import {
  areV4VisualsSimilar,
  compareV4Visuals,
  oklabDistance,
  type V4VisualSignature,
} from './v4/quality.ts';
import {
  MAX_NO_MOTIF,
  MAX_PER_COMPOSITION,
  MAX_PER_FAMILY,
  MAX_PER_MOTIF,
  classifyV2Family,
  createDiversityState,
  extractFirstMotif,
  normalizeGeometryKey,
  recordDiversity,
  scoreCandidate,
  type CandidateScore,
  type CandidateSummary,
  type DiversityState,
} from './batch/diversity.ts';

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
  visualSignature?: V4VisualSignature;
}>;

export type BatchSearchOptions = Readonly<{
  maxCandidates?: number;
  reserveSeeds?: readonly V3Seed[];
  v4ReserveSeeds?: readonly V4Seed[];
  v6ReserveSeeds?: readonly V6Seed[];
  v7ReserveSeeds?: readonly V7Seed[];
  v8ReserveSeeds?: readonly V8Seed[];
  generateV3?: (seed: V3Seed, size: FlagSize) => Promise<V3Design>;
  generateV4?: (seed: V4Seed, size: FlagSize) => Promise<V4Design>;
  generateV6?: (seed: V6Seed, size: FlagSize) => Promise<V4Design>;
  generateV7?: (seed: V7Seed, size: FlagSize) => Promise<V4Design>;
  generateV8?: (seed: V8Seed, size: FlagSize) => Promise<V4Design>;
  resolveColors?: ResolveV3Colors;
}>;

const BATCH_COUNT_MIN = 1;
const BATCH_COUNT_MAX = 10;
const BATCH_COUNT_RE = /^(?:[1-9]|10)$/;

// Canonical 3:2 evaluation size so candidate selection is invariant to export dimensions.
const EVAL_SIZE_3_2: FlagSize = { width: 768, height: 512 };

const DEFAULT_MAX_CANDIDATES = 160;
const CANDIDATE_LOOKAHEAD = 16;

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

// Verified diverse deterministic v4 reserve across all 9 families, 17 compositions, 16 motifs, and visual separation.
export const V4_RESERVE_SEEDS: readonly V4Seed[] = [
  { version: 'v4', value: 'v4:reserve-2' },
  { version: 'v4', value: 'v4:reserve-3' },
  { version: 'v4', value: 'v4:reserve-5' },
  { version: 'v4', value: 'v4:reserve-6' },
  { version: 'v4', value: 'v4:reserve-16' },
  { version: 'v4', value: 'v4:reserve-18' },
  { version: 'v4', value: 'v4:reserve-19' },
  { version: 'v4', value: 'v4:reserve-24' },
  { version: 'v4', value: 'v4:reserve-28' },
  { version: 'v4', value: 'v4:reserve-29' },
  { version: 'v4', value: 'v4:reserve-31' },
  { version: 'v4', value: 'v4:reserve-45' },
  { version: 'v4', value: 'v4:reserve-64' },
  { version: 'v4', value: 'v4:reserve-96' },
  { version: 'v4', value: 'v4:reserve-125' },
  { version: 'v4', value: 'v4:reserve-132' },
  { version: 'v4', value: 'v4:reserve-1' },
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
    case 'v4':
    case 'v5':
    case 'v6':
    case 'v7':
    case 'v8':
      return seed.value.startsWith(seed.version + ':') ? seed.value : `${seed.version}:${seed.value}`;
  }
}

function normalizeV4SeedValue(seed: V4Seed): string {
  return seed.value.startsWith('v4:') ? seed.value : `v4:${seed.value}`;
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
  const hex = await sha256HexPrefix16(payload);

  return { version: 'v3', value: `v3:${hex}` };
}

/**
 * Deterministically derives a standalone V4Seed for candidate `candidate` from a `v4` root
 * using a domain-separated SHA-256 hash in the `v4` namespace.
 */
export async function deriveV4BatchSeed(root: V4Seed, candidate: number): Promise<V4Seed> {
  if (root.version !== 'v4' || typeof root.value !== 'string') {
    throw new TypeError('deriveV4BatchSeed requires a v4 root seed.');
  }
  if (!Number.isSafeInteger(candidate) || candidate < 0) {
    throw new RangeError(`Candidate index must be a non-negative safe integer, got ${candidate}`);
  }

  const normalizedRoot = normalizeV4SeedValue(root);
  const payload = `flag-generator:batch:v4|${normalizedRoot}|candidate:${candidate}`;
  const hex = await sha256HexPrefix16(payload);

  return { version: 'v4', value: `v4:${hex}` };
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

type V4CandidateSummary = Readonly<{
  seed: ModernSeed;
  evalDesign: V4Design;
  geometryKey: string;
  compositionFamily: string;
  compositionId: string;
  mainMotif: SymbolId | null;
  primaryColor: string | null;
  paletteColors: readonly string[];
}>;

type V4CandidateRank = Readonly<{
  structuralScore: CandidateScore;
  colorScore: number;
  minVisualDistance: number;
  minCompositionDistance: number;
  useCompositionRank: boolean;
}>;

type V4ColorHistory = {
  readonly primaryColors: string[];
  readonly allColors: string[];
  readonly allColorSet: Set<string>;
};

const PRIMARY_COLOR_OKLAB_DIST = 0.16;
const PALETTE_COLOR_OKLAB_DIST = 0.12;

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

function recordV4Colors(history: V4ColorHistory, design: FlagDesign): void {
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

function buildV4CandidateSummary(seed: ModernSeed, evalDesign: V4Design): V4CandidateSummary {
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

function rankV4Candidate(
  summary: V4CandidateSummary,
  diversity: DiversityState,
  acceptedSignatures: readonly V4VisualSignature[],
  colorHistory: V4ColorHistory,
): V4CandidateRank | null {
  if (summary.evalDesign.redundantBorder || diversity.seenGeometryKeys.has(summary.geometryKey)) {
    return null;
  }

  const familyCount = diversity.familyCounts.get(summary.compositionFamily) ?? 0;
  if (familyCount >= (summary.seed.version === 'v5' ? 4 : MAX_PER_FAMILY)) {
    return null;
  }

  const compositionCount = diversity.compositionCounts.get(summary.compositionId) ?? 0;
  if (compositionCount >= MAX_PER_COMPOSITION) {
    return null;
  }

  if (summary.mainMotif !== null) {
    const motifCount = diversity.motifCounts.get(summary.mainMotif) ?? 0;
    // v7 draws from 6 historic motifs, so a 10-flag batch allows up to 2 flags per motif
    // while prioritizing unused motifs first via structuralScore below.
    const maxPerMotif = summary.seed.version === 'v7' ? 2 : MAX_PER_MOTIF;
    if (motifCount >= maxPerMotif) {
      return null;
    }
  } else if (
    diversity.noMotifCount >=
    (summary.seed.version === 'v5'
      ? 6
      : summary.seed.version === 'v6' || summary.seed.version === 'v8'
        ? 4
        : MAX_NO_MOTIF)
  ) {
    return null;
  }

  const isV8 = summary.seed.version === 'v8';
  const skeleton =
    summary.seed.version === 'v5' || summary.seed.version === 'v6' || summary.seed.version === 'v7'
      ? structureKey(summary.evalDesign.visualSignature)
      : null;
  let minVisualDistance = Infinity;
  let minCompositionDistance = Infinity;
  for (const acceptedSig of acceptedSignatures) {
    if (isV8) {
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
    } else if (
      (skeleton && similarStructure(skeleton, structureKey(acceptedSig))) ||
      areV4VisualsSimilar(summary.evalDesign.visualSignature, acceptedSig)
    ) {
      return null;
    }
    const distance = compareV4Visuals(summary.evalDesign.visualSignature, acceptedSig);
    if (distance < minVisualDistance) {
      minVisualDistance = distance;
    }
  }

  const unusedFamily = familyCount === 0;
  const unusedComposition = compositionCount === 0;
  const hasMotif =
    summary.mainMotif !== null &&
    (summary.seed.version !== 'v7' || (diversity.motifCounts.get(summary.mainMotif) ?? 0) === 0);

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
    useCompositionRank: isV8,
  };
}

function isBetterV4Rank(candidate: V4CandidateRank, best: V4CandidateRank | null): boolean {
  if (!best) return true;
  if (candidate.structuralScore !== best.structuralScore) {
    return candidate.structuralScore > best.structuralScore;
  }
  if (candidate.useCompositionRank && best.useCompositionRank) {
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
  if (candidate.colorScore !== best.colorScore) {
    return candidate.colorScore > best.colorScore;
  }
  return candidate.minVisualDistance > best.minVisualDistance;
}

async function* generateV4FlagBatch(
  request: BatchRequest & { readonly rootSeed: ModernSeed },
  signal: AbortSignal | undefined,
  options: BatchSearchOptions | undefined,
  maxCandidates: number,
): AsyncGenerator<BatchFlag, void, undefined> {
  const rootSeed = request.rootSeed;
  const reserveSeeds: readonly ModernSeed[] =
    rootSeed.version === 'v8'
      ? options?.v8ReserveSeeds ?? V8_RESERVE_SEEDS
      : rootSeed.version === 'v7'
        ? options?.v7ReserveSeeds ?? V7_RESERVE_SEEDS
        : rootSeed.version === 'v6'
          ? options?.v6ReserveSeeds ?? V6_RESERVE_SEEDS
          : rootSeed.version === 'v5'
            ? V4_RESERVE_SEEDS.map(({ value }) => ({ version: 'v5' as const, value: 'v5:' + value.slice(3) }))
            : options?.v4ReserveSeeds ?? V4_RESERVE_SEEDS;
  const legacyGenerator = options?.generateV4 ?? generateFlagV4;
  const v6Generator = options?.generateV6 ?? generateFlagV6;
  const v7Generator = options?.generateV7 ?? generateHistoricFlag;
  const v8Generator = options?.generateV8 ?? generateFlagV8;
  const runGenerateV4 = (seed: ModernSeed, size: FlagSize) =>
    seed.version === 'v8'
      ? v8Generator(seed, size)
      : seed.version === 'v7'
        ? v7Generator(seed, size)
        : seed.version === 'v6'
          ? v6Generator(seed, size)
          : seed.version === 'v5'
            ? generateFlagV5(seed, size)
            : legacyGenerator(seed, size);
  const isCanonicalSize = sameSize(request.size, EVAL_SIZE_3_2);

  throwIfAborted(signal);

  const evalV4 = await runGenerateV4(rootSeed, EVAL_SIZE_3_2);
  throwIfAborted(signal);
  const outputV4 = isCanonicalSize ? evalV4 : await runGenerateV4(rootSeed, request.size);
  throwIfAborted(signal);

  const diversity = createDiversityState();
  const acceptedSignatures: V4VisualSignature[] = [evalV4.visualSignature];
  const colorHistory: V4ColorHistory = {
    primaryColors: [],
    allColors: [],
    allColorSet: new Set<string>(),
  };

  recordDiversity(
    diversity,
    normalizeGeometryKey(evalV4.flag),
    evalV4.compositionFamily,
    evalV4.compositionId,
    evalV4.motifIds[0] ?? null,
  );
  recordV4Colors(colorHistory, evalV4.flag);

  yield {
    seed: rootSeed,
    seedLabel: formatSeedLabel(rootSeed),
    svg: renderFlagSvg(outputV4.flag, flagSymbols),
    visualSignature: evalV4.visualSignature,
  };

  if (request.count === 1) {
    return;
  }

  const candidateCache = new Map<number, V4CandidateSummary>();
  const usedCandidateIndices = new Set<number>();
  let nextCandidateCursor = 1;
  let reserveCursor = 0;

  async function getV4Candidate(index: number): Promise<V4CandidateSummary> {
    const cached = candidateCache.get(index);
    if (cached) {
      return cached;
    }
    throwIfAborted(signal);
    const seed: ModernSeed =
      rootSeed.version === 'v8'
        ? { version: 'v8', value: 'v8:' + await sha256HexPrefix16('batch:v8|' + formatSeedLabel(rootSeed) + '|' + index) }
        : rootSeed.version === 'v7'
          ? { version: 'v7', value: 'v7:' + await sha256HexPrefix16('batch:v7|' + formatSeedLabel(rootSeed) + '|' + index) }
          : rootSeed.version === 'v6'
            ? { version: 'v6', value: 'v6:' + await sha256HexPrefix16('batch:v6|' + formatSeedLabel(rootSeed) + '|' + index) }
            : rootSeed.version === 'v5'
              ? { version: 'v5', value: 'v5:' + await sha256HexPrefix16('batch|' + formatSeedLabel(rootSeed) + '|' + index) }
              : await deriveV4BatchSeed(rootSeed, index);
    throwIfAborted(signal);
    const evalDesign = await runGenerateV4(seed, EVAL_SIZE_3_2);
    const summary = buildV4CandidateSummary(seed, evalDesign);
    candidateCache.set(index, summary);
    return summary;
  }

  for (let slot = 2; slot <= request.count; slot++) {
    throwIfAborted(signal);

    let chosenIndex: number | null = null;
    let chosenSummary: V4CandidateSummary | null = null;
    let bestRank: V4CandidateRank | null = null;

    // Inspect a bounded lookahead window first to optimize family, motif, and color diversity
    // while advancing monotonically so smaller batch counts stay exact prefixes of larger ones.
    let inspectedInWindow = 0;
    for (let idx = nextCandidateCursor; idx <= maxCandidates; idx++) {
      if (usedCandidateIndices.has(idx)) {
        continue;
      }
      throwIfAborted(signal);
      const summary = await getV4Candidate(idx);
      const rank = rankV4Candidate(summary, diversity, acceptedSignatures, colorHistory);
      inspectedInWindow += 1;

      if (rank && isBetterV4Rank(rank, bestRank)) {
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
      // Candidate search reached maxCandidates without a match; try deterministic v4 reserve seeds.
      while (reserveCursor < reserveSeeds.length) {
        throwIfAborted(signal);
        const reserveSeed = reserveSeeds[reserveCursor];
        reserveCursor += 1;

        const evalDesign = await runGenerateV4(reserveSeed, EVAL_SIZE_3_2);
        const summary = buildV4CandidateSummary(reserveSeed, evalDesign);
        if (rankV4Candidate(summary, diversity, acceptedSignatures, colorHistory) !== null) {
          chosenSummary = summary;
          break;
        }
      }
    }

    if (!chosenSummary) {
      throw new Error(
        `Exhausted ${rootSeed.version} batch candidate search and reserve after ${slot - 1} of ${request.count} flags.`,
      );
    }

    throwIfAborted(signal);
    const outputDesign = isCanonicalSize
      ? chosenSummary.evalDesign.flag
      : (await runGenerateV4(chosenSummary.seed, request.size)).flag;
    throwIfAborted(signal);

    recordDiversity(
      diversity,
      chosenSummary.geometryKey,
      chosenSummary.compositionFamily,
      chosenSummary.compositionId,
      chosenSummary.mainMotif,
    );
    acceptedSignatures.push(chosenSummary.evalDesign.visualSignature);
    recordV4Colors(colorHistory, chosenSummary.evalDesign.flag);

    yield {
      seed: chosenSummary.seed,
      seedLabel: formatSeedLabel(chosenSummary.seed),
      svg: renderFlagSvg(outputDesign, flagSymbols),
      visualSignature: chosenSummary.evalDesign.visualSignature,
    };
  }
}

/**
 * Streams a deterministic, diverse batch of `request.count` flags (1..10).
 * Item 1 matches `request.rootSeed` directly; subsequent items are derived in the
 * corresponding seed space, evaluated at 3:2 aspect ratio, deduplicated, and selected
 * for structural, motif, color, and visual diversity.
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

  throwIfAborted(signal);

  if (
    request.rootSeed.version === 'v4' ||
    request.rootSeed.version === 'v5' ||
    request.rootSeed.version === 'v6' ||
    request.rootSeed.version === 'v7' ||
    request.rootSeed.version === 'v8'
  ) {
    yield* generateV4FlagBatch(
      { rootSeed: request.rootSeed, count: request.count, size: request.size },
      signal,
      options,
      maxCandidates,
    );
    return;
  }

  const reserveSeeds = options?.reserveSeeds ?? DEFAULT_RESERVE_SEEDS;
  const resolveColors = options?.resolveColors;
  const runGenerateV3 =
    options?.generateV3 ??
    (resolveColors
      ? (seed: V3Seed, size: FlagSize) => generateFlagV3(seed, size, resolveColors)
      : generateFlagV3);

  const diversity = createDiversityState();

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
    let bestScore: CandidateScore = 0;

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
