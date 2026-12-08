import { generateFlagV5 } from "../flags/generate-v5.ts";
import { generateFlagV6, V6_RESERVE_SEEDS } from "../flags/generate-v6.ts";
import { generateHistoricFlag } from "../flags/generate-v7.ts";
import { generateFlagV8, V8_RESERVE_SEEDS } from "../flags/generate-v8.ts";
import {
  COMPOSITION_SIMILARITY_THRESHOLD,
  compositionDistance,
  similarStructure,
  structureKey,
} from "../flags/structure.ts";
import { generateFlagV4, type V4Design } from "../flags/generate-v4.ts";
import {
  extractPreferenceFeatures,
  scorePreference,
  type PreferenceProfile,
} from "../flags/preferences/ranking.ts";
import {
  createRandomSeed,
  type ModernSeed,
  type V4Seed,
  type V6Seed,
  type V7Seed,
  type V8Seed,
} from "../flags/seed.ts";
import type { FlagSize } from "../flags/types.ts";
import {
  areV4VisualsSimilar,
  compareV4Visuals,
  V4_VISUAL_SIMILARITY_THRESHOLD,
  type V4VisualSignature,
} from "../flags/v4/quality.ts";

const MAX_CANDIDATES = 8;
const MAX_RECENT_SIGNATURES = 64;
const CANONICAL_SIZE_3_2: FlagSize = { width: 768, height: 512 };
const SCORE_TIE_EPSILON = 1e-12;

export const PREFERENCE_RANKING_STORAGE_KEY =
  "flag-generator:preference-ranking-enabled";

export type RandomSelectionMode = "baseline" | "candidate";

export type SelectRandomV4Options = Readonly<{
  maxCandidates?: number;
  createCandidateSeed?: () => ModernSeed;
  generateV4?: (seed: V4Seed, size: FlagSize) => Promise<V4Design>;
  generateV6?: (seed: V6Seed, size: FlagSize) => Promise<V4Design>;
  generateV7?: (seed: V7Seed, size: FlagSize) => Promise<V4Design>;
  generateV8?: (seed: V8Seed, size: FlagSize) => Promise<V4Design>;
  v8ReserveSeeds?: readonly V8Seed[];
  selectionMode?: RandomSelectionMode;
}>;

export function loadPreferenceRankingEnabled(defaultEnabled = false): boolean {
  try {
    const saved = globalThis.localStorage?.getItem(PREFERENCE_RANKING_STORAGE_KEY);
    return saved == null ? defaultEnabled : saved === "true";
  } catch {
    return false;
  }
}

export function savePreferenceRankingEnabled(enabled: boolean): void {
  try {
    globalThis.localStorage?.setItem(
      PREFERENCE_RANKING_STORAGE_KEY,
      enabled ? "true" : "false",
    );
  } catch {
    // Ignore storage errors (SSR, private browsing, or quota limits).
  }
}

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

function createCandidateSeed(): ModernSeed {
  return { version: "v8", value: createRandomSeed("v8") };
}

/**
 * Generates up to 8 random root candidates at canonical 3:2 (defaulting to `v8`)
 * and compares them against up to the last 64 recent visual signatures.
 *
 * In `candidate` mode (default for `v8`), screens candidates using palette- and
 * symbol-independent `compositionDistance` alongside `compareV4Visuals` to find
 * structurally diverse candidates within the bounded budget:
 * - Without a `profile`, selects the candidate farthest in composition distance
 *   among distinct candidates (or farthest overall if all are similar).
 * - With a `profile`, ranks ONLY eligible diverse candidates by personal preference
 *   score while preserving the diversity guard, farthest fallback, and cancellation.
 *
 * In `baseline` mode (or for legacy `v4`–`v7` seeds), preserves legacy `similarStructure`
 * + `areV4VisualsSimilar` selection for deterministic replay and fair A/B comparison.
 */
export async function selectRandomV4Seed(
  recent: readonly V4VisualSignature[],
  signal?: AbortSignal,
  profile?: PreferenceProfile,
  options?: SelectRandomV4Options,
): Promise<ModernSeed> {
  throwIfAborted(signal);

  const maxCandidates = options?.maxCandidates ?? MAX_CANDIDATES;
  const nextCandidateSeed = options?.createCandidateSeed ?? createCandidateSeed;
  const generateV4 = options?.generateV4 ?? generateFlagV4;
  const generateV6 = options?.generateV6 ?? generateFlagV6;
  const generateV7 = options?.generateV7 ?? generateHistoricFlag;
  const generateV8 = options?.generateV8 ?? generateFlagV8;
  const v8Reserves = options?.v8ReserveSeeds ?? V8_RESERVE_SEEDS;

  const recentWindow =
    recent.length > MAX_RECENT_SIGNATURES
      ? recent.slice(-MAX_RECENT_SIGNATURES)
      : recent;

  let seenV8Candidate = !options?.createCandidateSeed;

  let bestFallbackSeed: ModernSeed | null = null;
  let bestFallbackPrimaryDist = -Infinity;
  let bestFallbackSecondaryDist = -Infinity;
  let bestFallbackScore = -Infinity;

  let bestDistinctSeed: ModernSeed | null = null;
  let bestDistinctScore = -Infinity;
  let bestDistinctCompDist = -Infinity;
  let bestDistinctVisDist = -Infinity;

  for (let i = 0; i < maxCandidates; i++) {
    throwIfAborted(signal);

    const candidateSeed = nextCandidateSeed();
    if (candidateSeed.version === "v8") {
      seenV8Candidate = true;
    }

    const design =
      candidateSeed.version === "v8"
        ? await generateV8(candidateSeed, CANONICAL_SIZE_3_2)
        : candidateSeed.version === "v7"
          ? await generateV7(candidateSeed, CANONICAL_SIZE_3_2)
          : candidateSeed.version === "v6"
            ? await generateV6(candidateSeed, CANONICAL_SIZE_3_2)
            : candidateSeed.version === "v5"
              ? await generateFlagV5(candidateSeed, CANONICAL_SIZE_3_2)
              : await generateV4(candidateSeed, CANONICAL_SIZE_3_2);
    throwIfAborted(signal);

    if (design.redundantBorder) continue;

    if (!profile && recentWindow.length === 0) {
      return candidateSeed;
    }

    const useCompositionMode =
      options?.selectionMode === "candidate" ||
      (options?.selectionMode === undefined && candidateSeed.version === "v8");

    if (useCompositionMode) {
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

      if (!profile) {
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
          minCompDist > bestFallbackPrimaryDist + SCORE_TIE_EPSILON ||
          (Math.abs(minCompDist - bestFallbackPrimaryDist) <= SCORE_TIE_EPSILON &&
            minVisDist > bestFallbackSecondaryDist + SCORE_TIE_EPSILON)
        ) {
          bestFallbackSeed = candidateSeed;
          bestFallbackPrimaryDist = minCompDist;
          bestFallbackSecondaryDist = minVisDist;
        }
        continue;
      }

      const score = scorePreference(profile, extractPreferenceFeatures(design));

      if (isDistinct) {
        if (
          bestDistinctSeed === null ||
          score > bestDistinctScore + SCORE_TIE_EPSILON ||
          (Math.abs(score - bestDistinctScore) <= SCORE_TIE_EPSILON &&
            minCompDist > bestDistinctCompDist + SCORE_TIE_EPSILON)
        ) {
          bestDistinctScore = score;
          bestDistinctCompDist = minCompDist;
          bestDistinctVisDist = minVisDist;
          bestDistinctSeed = candidateSeed;
        }
      } else if (
        bestFallbackSeed === null ||
        minCompDist > bestFallbackPrimaryDist + SCORE_TIE_EPSILON ||
        (Math.abs(minCompDist - bestFallbackPrimaryDist) <= SCORE_TIE_EPSILON &&
          (minVisDist > bestFallbackSecondaryDist + SCORE_TIE_EPSILON ||
            (Math.abs(minVisDist - bestFallbackSecondaryDist) <= SCORE_TIE_EPSILON &&
              score > bestFallbackScore + SCORE_TIE_EPSILON)))
      ) {
        bestFallbackPrimaryDist = minCompDist;
        bestFallbackSecondaryDist = minVisDist;
        bestFallbackScore = score;
        bestFallbackSeed = candidateSeed;
      }
      continue;
    }

    // Legacy / baseline screening path (v4–v7 or explicit baseline mode).
    const structure =
      candidateSeed.version === "v5" ||
      candidateSeed.version === "v6" ||
      candidateSeed.version === "v7" ||
      candidateSeed.version === "v8"
        ? structureKey(design.visualSignature)
        : null;
    let isDistinct = true;
    let minDistance = Infinity;

    for (let j = 0; j < recentWindow.length; j++) {
      const recentSig = recentWindow[j];
      if (
        (structure && similarStructure(structure, structureKey(recentSig))) ||
        areV4VisualsSimilar(design.visualSignature, recentSig)
      ) {
        isDistinct = false;
      }
      const distance = compareV4Visuals(design.visualSignature, recentSig);
      if (distance < minDistance) {
        minDistance = distance;
      }
      if (!profile && !isDistinct && minDistance <= bestFallbackPrimaryDist) {
        break;
      }
    }

    if (!profile) {
      if (isDistinct) {
        return candidateSeed;
      }

      if (minDistance > bestFallbackPrimaryDist) {
        bestFallbackPrimaryDist = minDistance;
        bestFallbackSeed = candidateSeed;
      }
      continue;
    }

    const score = scorePreference(profile, extractPreferenceFeatures(design));

    if (isDistinct) {
      if (
        bestDistinctSeed === null ||
        score > bestDistinctScore + SCORE_TIE_EPSILON
      ) {
        bestDistinctScore = score;
        bestDistinctSeed = candidateSeed;
      }
    } else if (
      bestFallbackSeed === null ||
      minDistance > bestFallbackPrimaryDist + SCORE_TIE_EPSILON ||
      (Math.abs(minDistance - bestFallbackPrimaryDist) <= SCORE_TIE_EPSILON &&
        score > bestFallbackScore + SCORE_TIE_EPSILON)
    ) {
      bestFallbackPrimaryDist = minDistance;
      bestFallbackScore = score;
      bestFallbackSeed = candidateSeed;
    }
  }

  if (bestDistinctSeed) return bestDistinctSeed;
  if (bestFallbackSeed) return bestFallbackSeed;

  // If every sampled root failed the border check, use a screened reserve in the active edition.
  if (seenV8Candidate) {
    let fallbackReserve: V8Seed | null = null;
    let bestReserveDist = -Infinity;
    for (const seed of v8Reserves) {
      throwIfAborted(signal);
      const reserve = await generateV8(seed, CANONICAL_SIZE_3_2);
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
  } else {
    for (const seed of V6_RESERVE_SEEDS) {
      throwIfAborted(signal);
      const reserve = await generateV6(seed, CANONICAL_SIZE_3_2);
      throwIfAborted(signal);
      if (!reserve.redundantBorder) return seed;
    }
  }
  throw new Error("Could not find a flag with distinct fields across its border.");
}
