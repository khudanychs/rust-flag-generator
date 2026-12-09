import { generateFlag, V1_RESERVE_SEEDS, type GeneratedFlag } from "./generate.ts";
import { createRandomSeed, type Seed } from "./seed.ts";
import {
  COMPOSITION_SIMILARITY_THRESHOLD,
  compositionDistance,
} from "./structure.ts";
import type { FlagSize } from "./types.ts";
import {
  compareV4Visuals,
  V4_VISUAL_SIMILARITY_THRESHOLD,
  type V4VisualSignature,
} from "./v1/quality.ts";

const MAX_CANDIDATES = 8;
const MAX_RECENT_SIGNATURES = 64;
const CANONICAL_SIZE_3_2: FlagSize = { width: 768, height: 512 };
const SCORE_TIE_EPSILON = 1e-12;

export type SelectRandomSeedOptions = Readonly<{
  maxCandidates?: number;
  createCandidateSeed?: () => Seed;
  generateFlag?: (seed: Seed, size: FlagSize) => Promise<GeneratedFlag>;
  reserveSeeds?: readonly Seed[];
}>;

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return;
  }
  if (signal.reason instanceof Error) {
    throw signal.reason;
  }
  const message =
    typeof signal.reason === "string" && signal.reason.length > 0
      ? signal.reason
      : "Aborted";
  throw new DOMException(message, "AbortError");
}

function createCandidateSeed(): Seed {
  return { version: "v1", value: createRandomSeed() };
}

/**
 * Generates up to 8 random v1 candidates at canonical 3:2 and compares them
 * against up to the last 64 recent visual signatures using palette- and
 * symbol-independent `compositionDistance` alongside `compareV4Visuals`,
 * returning the most structurally distinct candidate (with reserve fallback).
 */
export async function selectRandomSeed(
  recent: readonly V4VisualSignature[],
  signal?: AbortSignal,
  options?: SelectRandomSeedOptions,
): Promise<Seed> {
  throwIfAborted(signal);

  const maxCandidates = options?.maxCandidates ?? MAX_CANDIDATES;
  const nextCandidateSeed = options?.createCandidateSeed ?? createCandidateSeed;
  const runGenerate = options?.generateFlag ?? generateFlag;
  const reserves = options?.reserveSeeds ?? V1_RESERVE_SEEDS;

  const recentWindow =
    recent.length > MAX_RECENT_SIGNATURES
      ? recent.slice(-MAX_RECENT_SIGNATURES)
      : recent;

  let bestFallbackSeed: Seed | null = null;
  let bestFallbackCompDist = -Infinity;
  let bestFallbackVisDist = -Infinity;

  let bestDistinctSeed: Seed | null = null;
  let bestDistinctCompDist = -Infinity;
  let bestDistinctVisDist = -Infinity;

  for (let i = 0; i < maxCandidates; i++) {
    throwIfAborted(signal);

    const candidateSeed = nextCandidateSeed();
    const design = await runGenerate(candidateSeed, CANONICAL_SIZE_3_2);
    throwIfAborted(signal);

    if (design.redundantBorder) continue;
    if (recentWindow.length === 0) return candidateSeed;

    let isDistinct = true;
    let minCompDist = Infinity;
    let minVisDist = Infinity;

    for (let j = 0; j < recentWindow.length; j++) {
      const recentSig = recentWindow[j];
      const compDist = compositionDistance(design.visualSignature, recentSig);
      const visDist = compareV4Visuals(design.visualSignature, recentSig);
      if (
        compDist < COMPOSITION_SIMILARITY_THRESHOLD ||
        visDist < V4_VISUAL_SIMILARITY_THRESHOLD
      ) {
        isDistinct = false;
      }
      if (compDist < minCompDist) minCompDist = compDist;
      if (visDist < minVisDist) minVisDist = visDist;
    }

    if (isDistinct) {
      if (
        bestDistinctSeed === null ||
        minCompDist > bestDistinctCompDist + SCORE_TIE_EPSILON ||
        (Math.abs(minCompDist - bestDistinctCompDist) <= SCORE_TIE_EPSILON &&
          minVisDist > bestDistinctVisDist + SCORE_TIE_EPSILON)
      ) {
        bestDistinctSeed = candidateSeed;
        bestDistinctCompDist = minCompDist;
        bestDistinctVisDist = minVisDist;
      }
    } else if (
      bestFallbackSeed === null ||
      minCompDist > bestFallbackCompDist + SCORE_TIE_EPSILON ||
      (Math.abs(minCompDist - bestFallbackCompDist) <= SCORE_TIE_EPSILON &&
        minVisDist > bestFallbackVisDist + SCORE_TIE_EPSILON)
    ) {
      bestFallbackSeed = candidateSeed;
      bestFallbackCompDist = minCompDist;
      bestFallbackVisDist = minVisDist;
    }
  }

  if (bestDistinctSeed) return bestDistinctSeed;
  if (bestFallbackSeed) return bestFallbackSeed;

  let fallbackReserve: Seed | null = null;
  let bestReserveDist = -Infinity;
  for (const seed of reserves) {
    throwIfAborted(signal);
    const reserve = await runGenerate(seed, CANONICAL_SIZE_3_2);
    throwIfAborted(signal);
    if (reserve.redundantBorder) continue;
    if (recentWindow.length === 0) return seed;

    let minDist = Infinity;
    for (const recentSig of recentWindow) {
      const d = compositionDistance(reserve.visualSignature, recentSig);
      if (d < minDist) minDist = d;
    }
    if (minDist >= COMPOSITION_SIMILARITY_THRESHOLD) return seed;
    if (minDist > bestReserveDist) {
      bestReserveDist = minDist;
      fallbackReserve = seed;
    }
  }
  if (fallbackReserve) return fallbackReserve;

  throw new Error("Could not find a flag with distinct fields across its border.");
}
