import { generateFlagV5 } from "../flags/generate-v5.ts";
import { generateFlagV6, V6_RESERVE_SEEDS } from "../flags/generate-v6.ts";
import { generateHistoricFlag } from "../flags/generate-v7.ts";
import { similarStructure, structureKey } from "../flags/structure.ts";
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
} from "../flags/seed.ts";
import type { FlagSize } from "../flags/types.ts";
import {
  areV4VisualsSimilar,
  compareV4Visuals,
  type V4VisualSignature,
} from "../flags/v4/quality.ts";

const MAX_CANDIDATES = 8;
const MAX_RECENT_SIGNATURES = 64;
const CANONICAL_SIZE_3_2: FlagSize = { width: 768, height: 512 };
const SCORE_TIE_EPSILON = 1e-12;

export const PREFERENCE_RANKING_STORAGE_KEY =
  "flag-generator:preference-ranking-enabled";

export type SelectRandomV4Options = Readonly<{
  maxCandidates?: number;
  createCandidateSeed?: () => ModernSeed;
  generateV4?: (seed: V4Seed, size: FlagSize) => Promise<V4Design>;
  generateV6?: (seed: V6Seed, size: FlagSize) => Promise<V4Design>;
  generateV7?: (seed: V7Seed, size: FlagSize) => Promise<V4Design>;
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
  return { version: "v6", value: createRandomSeed("v6") };
}

/**
 * Generates up to 8 random root candidates at canonical 3:2 and compares
 * them against up to the last 64 recent visual signatures.
 *
 * Without a `profile`, returns the first candidate distinct from all recent
 * signatures, or the farthest one if all candidates are similar.
 *
 * With a `profile`, ranks all eligible distinct candidates by personal
 * preference score (deterministic tie-break by earlier candidate order) while
 * keeping the similarity guard, farthest-candidate fallback, and cancellation.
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

  const recentWindow =
    recent.length > MAX_RECENT_SIGNATURES
      ? recent.slice(-MAX_RECENT_SIGNATURES)
      : recent;

  let bestFallbackSeed: ModernSeed | null = null;
  let bestFallbackDistance = -Infinity;
  let bestFallbackScore = -Infinity;

  let bestDistinctSeed: ModernSeed | null = null;
  let bestDistinctScore = -Infinity;

  for (let i = 0; i < maxCandidates; i++) {
    throwIfAborted(signal);

    // Give motifs seen in historic review rounds a chance to win personalized Generate.
    const candidateSeed = profile && !options?.createCandidateSeed && i === 1
      ? { version: "v7" as const, value: createRandomSeed("v7") }
      : nextCandidateSeed();
    const design =
      candidateSeed.version === "v7"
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

    const structure =
      candidateSeed.version === "v5" ||
      candidateSeed.version === "v6" ||
      candidateSeed.version === "v7"
        ? structureKey(design.visualSignature)
        : null;
    let isDistinct = true;
    let minDistance = Infinity;

    for (let j = 0; j < recentWindow.length; j++) {
      const recentSig = recentWindow[j];
      if ((structure && similarStructure(structure, structureKey(recentSig))) || areV4VisualsSimilar(design.visualSignature, recentSig)) {
        isDistinct = false;
      }
      const distance = compareV4Visuals(design.visualSignature, recentSig);
      if (distance < minDistance) {
        minDistance = distance;
      }
      if (!profile && !isDistinct && minDistance <= bestFallbackDistance) {
        break;
      }
    }

    if (!profile) {
      if (isDistinct) {
        return candidateSeed;
      }

      if (minDistance > bestFallbackDistance) {
        bestFallbackDistance = minDistance;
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
      minDistance > bestFallbackDistance + SCORE_TIE_EPSILON ||
      (Math.abs(minDistance - bestFallbackDistance) <= SCORE_TIE_EPSILON &&
        score > bestFallbackScore + SCORE_TIE_EPSILON)
    ) {
      bestFallbackDistance = minDistance;
      bestFallbackScore = score;
      bestFallbackSeed = candidateSeed;
    }
  }

  if (bestDistinctSeed) return bestDistinctSeed;
  if (bestFallbackSeed) return bestFallbackSeed;

  // If every sampled root failed the border check, use a screened reserve.
  for (const seed of V6_RESERVE_SEEDS) {
    throwIfAborted(signal);
    const reserve = await generateV6(seed, CANONICAL_SIZE_3_2);
    throwIfAborted(signal);
    if (!reserve.redundantBorder) return seed;
  }
  throw new Error("Could not find a flag with distinct fields across its border.");
}
