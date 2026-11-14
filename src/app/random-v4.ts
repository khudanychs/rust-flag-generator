import { generateFlagV4 } from "../flags/generate-v4.ts";
import { createRandomSeed, parseSeed, type V4Seed } from "../flags/seed.ts";
import type { FlagSize } from "../flags/types.ts";
import {
  areV4VisualsSimilar,
  compareV4Visuals,
  type V4VisualSignature,
} from "../flags/v4/quality.ts";

const MAX_CANDIDATES = 8;
const MAX_RECENT_SIGNATURES = 64;
const CANONICAL_SIZE_3_2: FlagSize = { width: 768, height: 512 };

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

function createV4CandidateSeed(): V4Seed {
  const raw = createRandomSeed("v4");
  const parsed = parseSeed(raw);
  if (!parsed.ok || parsed.seed.version !== "v4") {
    throw new Error(
      `Failed to parse generated v4 seed "${raw}": ${parsed.ok ? parsed.seed.version : parsed.error}`,
    );
  }
  return parsed.seed;
}

/**
 * Generates up to 8 random root `v4` candidates at canonical 3:2 and compares
 * them against up to the last 64 recent `v4` visual signatures. Returns the
 * first candidate distinct from all recent signatures, or the farthest one.
 */
export async function selectRandomV4Seed(
  recent: readonly V4VisualSignature[],
  signal?: AbortSignal,
): Promise<V4Seed> {
  throwIfAborted(signal);

  const recentWindow =
    recent.length > MAX_RECENT_SIGNATURES
      ? recent.slice(-MAX_RECENT_SIGNATURES)
      : recent;

  let bestSeed: V4Seed | null = null;
  let bestMinDistance = -Infinity;

  for (let i = 0; i < MAX_CANDIDATES; i++) {
    throwIfAborted(signal);

    const candidateSeed = createV4CandidateSeed();
    const design = await generateFlagV4(candidateSeed, CANONICAL_SIZE_3_2);
    throwIfAborted(signal);

    if (recentWindow.length === 0) {
      return candidateSeed;
    }

    let isDistinct = true;
    let minDistance = Infinity;

    for (let j = 0; j < recentWindow.length; j++) {
      const recentSig = recentWindow[j];
      if (areV4VisualsSimilar(design.visualSignature, recentSig)) {
        isDistinct = false;
      }
      const distance = compareV4Visuals(design.visualSignature, recentSig);
      if (distance < minDistance) {
        minDistance = distance;
      }
      if (!isDistinct && minDistance <= bestMinDistance) {
        break;
      }
    }

    if (isDistinct) {
      return candidateSeed;
    }

    if (minDistance > bestMinDistance) {
      bestMinDistance = minDistance;
      bestSeed = candidateSeed;
    }
  }

  return bestSeed ?? createV4CandidateSeed();
}
