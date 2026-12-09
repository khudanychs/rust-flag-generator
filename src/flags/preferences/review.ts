import { generateFlag, V1_RESERVE_SEEDS, type GeneratedFlag } from '../generate.ts';
import { renderFlagSvg } from '../render.ts';
import { createRandomSeed, parseSeed, type Seed } from '../seed.ts';
import {
  COMPOSITION_SIMILARITY_THRESHOLD,
  compositionDistance,
  structureKey,
} from '../structure.ts';
import { flagSymbols } from '../symbols.ts';
import type { FlagSize, SymbolId } from '../types.ts';
import { areV4VisualsSimilar, type V4VisualSignature } from '../v1/quality.ts';
import {
  extractPreferenceFeatures,
  fitPreferences,
  MIN_RELIABLE_COMPARABLE_ROUNDS,
  type PreferenceFeatures,
  type PreferenceResult,
} from './ranking.ts';

export const REVIEW_SCHEMA_VERSION = 1 as const;
export const REVIEW_TARGET_APPROVALS = 100 as const;
export const REVIEW_ROUND_SIZE = 9 as const;
export const REVIEW_GENERATOR_REVISION = 'v1-1';

const REVIEW_CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };
const GEOMETRIC_QUOTA = 3;
const SINGLE_MOTIF_QUOTA = 3;
const FREE_QUOTA = 3;
const DEFAULT_MAX_CANDIDATES = 180;
const V1_INITIAL_POOL_TARGET = 27;
const MAX_CACHED_SIGNATURES = 512;

const recentSignatureCache = new Map<string, V4VisualSignature>();

function cacheCardSignature(svgHash: string, signature: V4VisualSignature): void {
  if (recentSignatureCache.size >= MAX_CACHED_SIGNATURES) {
    const oldestKey = recentSignatureCache.keys().next().value;
    if (oldestKey !== undefined) {
      recentSignatureCache.delete(oldestKey);
    }
  }
  recentSignatureCache.set(svgHash, signature);
}

const textEncoder = new TextEncoder();

export type ReviewCard = Readonly<{
  seed: Seed;
  structure?: string;
  svgHash: string;
  compositionId: string;
  motifIds: readonly SymbolId[];
  features: PreferenceFeatures;
}>;

export type ReviewRound = Readonly<{
  id: string;
  cards: readonly ReviewCard[];
  selected: readonly string[];
  status: 'draft' | 'confirmed';
}>;

export type ReviewSession = Readonly<{
  schema: 1;
  generatorRevision: string;
  featureVersion: 1;
  target: 100;
  rounds: readonly ReviewRound[];
}>;

export type DrawReviewRoundOptions = Readonly<{
  maxCandidates?: number;
  createSeed?: () => Seed;
  generateFlag?: (seed: Seed, size: FlagSize) => Promise<GeneratedFlag>;
  reserveSeeds?: readonly Seed[];
  random?: () => number;
}>;

export type VerifyDraftRoundResult =
  | Readonly<{ ok: true; svgs: readonly string[] }>
  | Readonly<{ ok: false; svgs: readonly string[]; mismatches: readonly string[] }>;

export type ValidateReviewSessionResult =
  | Readonly<{ ok: true; session: ReviewSession }>
  | Readonly<{ ok: false; errors: readonly string[] }>;

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

function defaultRandomFloat(): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 0x1_0000_0000;
}

function createDefaultSeed(): Seed {
  return { version: 'v1', value: createRandomSeed() };
}

function createRoundId(existingIds: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < 32; attempt++) {
    let candidate: string;
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      candidate = `round-${globalThis.crypto.randomUUID()}`;
    } else {
      const bytes = new Uint8Array(12);
      globalThis.crypto.getRandomValues(bytes);
      let hex = '';
      for (const byte of bytes) {
        hex += byte.toString(16).padStart(2, '0');
      }
      candidate = `round-${Date.now().toString(36)}-${hex}`;
    }
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  throw new Error('Failed to generate a unique review round ID.');
}

function shuffleInPlace<T>(items: T[], random: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const raw = random();
    const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 1 - Number.EPSILON) : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Creates a fresh, empty v1 review session targeting 100 approved flags.
 */
export function createEmptyReviewSession(): ReviewSession {
  return {
    schema: REVIEW_SCHEMA_VERSION,
    generatorRevision: REVIEW_GENERATOR_REVISION,
    featureVersion: 1,
    target: REVIEW_TARGET_APPROVALS,
    rounds: [],
  };
}

/**
 * Counts unique approved flag seeds (`seed.value`) across all confirmed rounds.
 */
export function countApprovedFlags(session: ReviewSession): number {
  const approved = new Set<string>();
  for (const round of session.rounds) {
    if (round.status !== 'confirmed') continue;
    for (const seedValue of round.selected) {
      approved.add(seedValue);
    }
  }
  return approved.size;
}

/** Keep the 100-pick milestone, but unlock a preliminary profile after five mixed rounds. */
export function fitReviewProgress(session: ReviewSession): PreferenceResult | null {
  const mixedRounds = session.rounds.filter(
    (round) =>
      round.status === 'confirmed' &&
      round.selected.length > 0 &&
      round.selected.length < round.cards.length,
  ).length;
  return mixedRounds >= MIN_RELIABLE_COMPARABLE_ROUNDS ||
    countApprovedFlags(session) >= REVIEW_TARGET_APPROVALS
    ? fitPreferences(session)
    : null;
}

/**
 * Computes a lowercase SHA-256 hex digest for a rendered flat SVG string.
 */
export async function hashSvg(svg: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', textEncoder.encode(svg));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

async function resolveRecentSignatures(
  cards: readonly ReviewCard[],
  signal: AbortSignal | undefined,
  generateFn: (seed: Seed, size: FlagSize) => Promise<GeneratedFlag>,
): Promise<V4VisualSignature[]> {
  const sigs: V4VisualSignature[] = [];
  for (const card of cards) {
    throwIfAborted(signal);
    if ((card.seed as { version?: unknown })?.version !== 'v1') {
      continue;
    }
    const cached = recentSignatureCache.get(card.svgHash);
    if (cached) {
      sigs.push(cached);
      continue;
    }
    try {
      const design = await generateFn(card.seed, REVIEW_CANONICAL_SIZE);
      throwIfAborted(signal);
      cacheCardSignature(card.svgHash, design.visualSignature);
      sigs.push(design.visualSignature);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
    }
  }
  return sigs;
}

function extractCardFamily(card: ReviewCard): string | null {
  for (const [key, value] of Object.entries(card.features)) {
    if (key.startsWith('compFamily:') && value === 1) {
      return key.slice('compFamily:'.length);
    }
  }
  return null;
}

/**
 * Draws a shuffled round of 9 structurally distinct v1 flags at 768x512:
 * 3 purely geometric (0 symbol layers), 3 single-motif (1 symbol layer), and 3 free.
 * Excludes any seed or SVG hash already present in `session`.
 */
export async function drawReviewRound(
  session: ReviewSession,
  signal?: AbortSignal,
  options?: DrawReviewRoundOptions,
): Promise<ReviewRound> {
  throwIfAborted(signal);

  const maxCandidates = options?.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
  if (!Number.isInteger(maxCandidates) || maxCandidates < 0) {
    throw new RangeError(`maxCandidates must be a non-negative integer, got ${maxCandidates}`);
  }

  const createSeed = options?.createSeed ?? createDefaultSeed;
  const runGenerate = options?.generateFlag ?? generateFlag;
  const reserves = options?.reserveSeeds ?? V1_RESERVE_SEEDS;
  const random = options?.random ?? defaultRandomFloat;

  const existingRoundIds = new Set<string>();
  const seenSeeds = new Set<string>();
  const seenSvgHashes = new Set<string>();

  for (const round of session.rounds) {
    existingRoundIds.add(round.id);
    for (const card of round.cards) {
      seenSeeds.add(card.seed.value);
      seenSvgHashes.add(card.svgHash);
    }
  }

  const recent = session.rounds.slice(-2).flatMap((round) => round.cards);
  const recentIds = new Set(recent.map((card) => card.compositionId));
  const repeatedSlots = new Set<string>();
  const roundMotifs = new Set<SymbolId>();
  const roundFamilyCounts = new Map<string, number>();
  const roundSignatures: V4VisualSignature[] = [];

  for (const round of session.rounds.slice(-6)) {
    for (const card of round.cards) {
      if (card.features['motifCount:repeated']) {
        repeatedSlots.add(card.structure?.split('/')[1] ?? card.compositionId);
      }
    }
  }

  const geometricCards: ReviewCard[] = [];
  const singleMotifCards: ReviewCard[] = [];
  const freeCards: ReviewCard[] = [];
  const triedSeeds = new Set<string>();
  let totalAttempts = 0;

  type PoolCandidate = Readonly<{
    card: ReviewCard;
    family: string;
    visualSignature: V4VisualSignature;
    structure: string;
    symbolLayerCount: number;
  }>;

  const recentSignatures = await resolveRecentSignatures(recent, signal, runGenerate);
  const prevRoundFamilyCounts = new Map<string, number>();
  const prevRoundBaseCounts = new Map<string, number>();
  const prevRound = session.rounds[session.rounds.length - 1];
  if (prevRound) {
    for (const card of prevRound.cards) {
      const fam = extractCardFamily(card);
      if (fam) {
        prevRoundFamilyCounts.set(fam, (prevRoundFamilyCounts.get(fam) ?? 0) + 1);
      }
      const baseId = card.compositionId.split('/')[0];
      prevRoundBaseCounts.set(baseId, (prevRoundBaseCounts.get(baseId) ?? 0) + 1);
    }
  }

  const reserveTail =
    maxCandidates >= REVIEW_ROUND_SIZE * 2
      ? Math.min(
          reserves.length,
          Math.max(REVIEW_ROUND_SIZE + 6, Math.floor(maxCandidates * 0.2)),
        )
      : 0;
  const primaryBudget = Math.max(0, maxCandidates - reserveTail);
  const poolTarget = Math.min(primaryBudget, V1_INITIAL_POOL_TARGET);

  const pool: PoolCandidate[] = [];
  const poolUsed = new Set<number>();
  const poolSvgHashes = new Set<string>();
  let reserveCursor = 0;
  let consecutivePrimaryDuplicates = 0;
  const MAX_CONSECUTIVE_DUPLICATES = 6;

  const trySampleSeed = async (
    seed: Seed,
    isPrimary = true,
  ): Promise<'added' | 'duplicate' | 'skipped'> => {
    if (totalAttempts >= maxCandidates) return 'skipped';
    throwIfAborted(signal);
    totalAttempts++;

    if (seenSeeds.has(seed.value) || triedSeeds.has(seed.value)) {
      if (isPrimary) consecutivePrimaryDuplicates++;
      return 'duplicate';
    }
    if (isPrimary) consecutivePrimaryDuplicates = 0;
    triedSeeds.add(seed.value);

    const design = await runGenerate(seed, REVIEW_CANONICAL_SIZE);
    throwIfAborted(signal);
    if (design.redundantBorder) return 'skipped';

    let symbolLayerCount = 0;
    for (const layer of design.flag.layers) {
      if (layer.kind === 'symbol') symbolLayerCount++;
    }

    const svg = renderFlagSvg(design.flag, flagSymbols);
    const svgHash = await hashSvg(svg);
    throwIfAborted(signal);

    if (seenSvgHashes.has(svgHash) || poolSvgHashes.has(svgHash)) {
      return 'skipped';
    }

    const structure = structureKey(design.visualSignature);
    const features = extractPreferenceFeatures(design);
    const card: ReviewCard = {
      seed,
      structure,
      svgHash,
      compositionId: design.compositionId,
      motifIds: [...design.motifIds],
      features,
    };
    poolSvgHashes.add(svgHash);
    pool.push({
      card,
      family: design.compositionFamily,
      visualSignature: design.visualSignature,
      structure,
      symbolLayerCount,
    });
    return 'added';
  };

  while (
    totalAttempts < poolTarget &&
    consecutivePrimaryDuplicates < MAX_CONSECUTIVE_DUPLICATES
  ) {
    await trySampleSeed(createSeed(), true);
  }

  const pickBestCandidate = (
    bucketPred: (cand: PoolCandidate) => boolean,
    recentThreshold: number,
    enforceRecentIds: boolean,
  ): number | null => {
    let bestIdx: number | null = null;
    let bestUnusedFamily = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < pool.length; i++) {
      if (poolUsed.has(i)) continue;
      const cand = pool[i];
      if (!bucketPred(cand)) continue;
      if (cand.card.motifIds.some((id) => roundMotifs.has(id))) continue;

      const famCount = roundFamilyCounts.get(cand.family) ?? 0;
      if (famCount >= 2) continue;

      if (enforceRecentIds && recentIds.has(cand.card.compositionId)) continue;

      let minRoundComp = Infinity;
      let roundBlocked = false;
      for (const sig of roundSignatures) {
        if (areV4VisualsSimilar(cand.visualSignature, sig)) {
          roundBlocked = true;
          break;
        }
        const d = compositionDistance(cand.visualSignature, sig);
        if (d < COMPOSITION_SIMILARITY_THRESHOLD) {
          roundBlocked = true;
          break;
        }
        if (d < minRoundComp) minRoundComp = d;
      }
      if (roundBlocked) continue;

      let minRecentComp = Infinity;
      let recentBlocked = false;
      for (const sig of recentSignatures) {
        const d = compositionDistance(cand.visualSignature, sig);
        if (d < recentThreshold) {
          recentBlocked = true;
          break;
        }
        if (d < minRecentComp) minRecentComp = d;
      }
      if (recentBlocked) continue;

      if (cand.symbolLayerCount > 1) {
        const slots = cand.structure.split('/')[1];
        if (repeatedSlots.has(slots) || repeatedSlots.has(cand.card.compositionId)) {
          continue;
        }
      }

      const unusedFamily = famCount === 0 ? 1 : 0;
      const effectiveRound = roundSignatures.length === 0 ? 1 : minRoundComp;
      const effectiveRecent = recentSignatures.length === 0 ? 1 : minRecentComp;
      const baseId = cand.card.compositionId.split('/')[0];
      const prevFamPenalty = (prevRoundFamilyCounts.get(cand.family) ?? 0) * 0.03;
      const prevBasePenalty = (prevRoundBaseCounts.get(baseId) ?? 0) * 0.04;
      const score =
        Math.min(effectiveRound, effectiveRecent) +
        0.3 * effectiveRound +
        0.25 * effectiveRecent -
        prevFamPenalty -
        prevBasePenalty;

      if (
        unusedFamily > bestUnusedFamily ||
        (unusedFamily === bestUnusedFamily && score > bestScore + 1e-12)
      ) {
        bestUnusedFamily = unusedFamily;
        bestScore = score;
        bestIdx = i;
      }
    }

    return bestIdx;
  };

  const acceptCandidate = (idx: number, targetBucket: ReviewCard[]): void => {
    poolUsed.add(idx);
    const chosen = pool[idx];
    seenSeeds.add(chosen.card.seed.value);
    seenSvgHashes.add(chosen.card.svgHash);
    cacheCardSignature(chosen.card.svgHash, chosen.visualSignature);
    for (const id of chosen.card.motifIds) roundMotifs.add(id);
    roundFamilyCounts.set(chosen.family, (roundFamilyCounts.get(chosen.family) ?? 0) + 1);
    roundSignatures.push(chosen.visualSignature);
    recentIds.add(chosen.card.compositionId);
    if (chosen.symbolLayerCount > 1) {
      repeatedSlots.add(chosen.structure.split('/')[1]);
    }
    targetBucket.push(chosen.card);
  };

  const slotSpecs: ReadonlyArray<{
    bucket: ReviewCard[];
    pred: (cand: PoolCandidate) => boolean;
  }> = [
    ...Array.from({ length: GEOMETRIC_QUOTA }, () => ({
      bucket: geometricCards,
      pred: (c: PoolCandidate) => c.symbolLayerCount === 0,
    })),
    ...Array.from({ length: SINGLE_MOTIF_QUOTA }, () => ({
      bucket: singleMotifCards,
      pred: (c: PoolCandidate) => c.symbolLayerCount === 1,
    })),
    ...Array.from({ length: FREE_QUOTA }, () => ({
      bucket: freeCards,
      pred: () => true,
    })),
  ];

  for (const spec of slotSpecs) {
    let picked = pickBestCandidate(spec.pred, COMPOSITION_SIMILARITY_THRESHOLD, true);

    while (
      picked === null &&
      totalAttempts < primaryBudget &&
      consecutivePrimaryDuplicates < MAX_CONSECUTIVE_DUPLICATES
    ) {
      const batchEnd = Math.min(primaryBudget, totalAttempts + 6);
      while (
        totalAttempts < batchEnd &&
        consecutivePrimaryDuplicates < MAX_CONSECUTIVE_DUPLICATES
      ) {
        await trySampleSeed(createSeed(), true);
      }
      picked = pickBestCandidate(spec.pred, COMPOSITION_SIMILARITY_THRESHOLD, true);
    }

    while (picked === null && reserveCursor < reserves.length && totalAttempts < maxCandidates) {
      const reserveSeed = reserves[reserveCursor++];
      await trySampleSeed(reserveSeed, false);
      picked = pickBestCandidate(spec.pred, COMPOSITION_SIMILARITY_THRESHOLD, true);
    }

    while (
      picked === null &&
      totalAttempts < maxCandidates &&
      consecutivePrimaryDuplicates < MAX_CONSECUTIVE_DUPLICATES
    ) {
      await trySampleSeed(createSeed(), true);
      picked = pickBestCandidate(spec.pred, COMPOSITION_SIMILARITY_THRESHOLD, true);
    }

    if (picked === null) {
      picked = pickBestCandidate(spec.pred, COMPOSITION_SIMILARITY_THRESHOLD * 0.65, false);
    }

    if (picked === null) {
      break;
    }
    acceptCandidate(picked, spec.bucket);
  }

  if (
    geometricCards.length < GEOMETRIC_QUOTA ||
    singleMotifCards.length < SINGLE_MOTIF_QUOTA ||
    freeCards.length < FREE_QUOTA
  ) {
    throw new Error(
      `Could not draw ${REVIEW_ROUND_SIZE} unique review flags within ${maxCandidates} candidates ` +
        `(collected ${geometricCards.length}/${GEOMETRIC_QUOTA} geometric, ` +
        `${singleMotifCards.length}/${SINGLE_MOTIF_QUOTA} single-motif, ` +
        `${freeCards.length}/${FREE_QUOTA} free). Please retry.`,
    );
  }

  const cards = [...geometricCards, ...singleMotifCards, ...freeCards];
  shuffleInPlace(cards, random);

  return {
    id: createRoundId(existingRoundIds),
    cards,
    selected: [],
    status: 'draft',
  };
}

/**
 * Replays every card in a draft round at 768x512 and verifies that the rendered flat SVG
 * still matches the stored `svgHash`.
 */
export async function verifyDraftRound(
  round: ReviewRound,
  signal?: AbortSignal,
): Promise<VerifyDraftRoundResult> {
  throwIfAborted(signal);

  const svgs: string[] = [];
  const mismatches: string[] = [];

  for (const card of round.cards) {
    throwIfAborted(signal);
    const design = await generateFlag(card.seed, REVIEW_CANONICAL_SIZE);
    throwIfAborted(signal);
    const svg = renderFlagSvg(design.flag, flagSymbols);
    const actualHash = await hashSvg(svg);
    throwIfAborted(signal);

    svgs.push(svg);
    if (actualHash !== card.svgHash) {
      mismatches.push(card.seed.value);
    }
  }

  if (mismatches.length > 0) {
    return { ok: false, svgs, mismatches };
  }
  return { ok: true, svgs };
}

/**
 * Strictly validates an unknown JSON value against the v1 `ReviewSession` schema,
 * returning all detected violations if invalid.
 */
export function validateReviewSessionJson(data: unknown): ValidateReviewSessionResult {
  const errors: string[] = [];

  if (!isPlainObject(data)) {
    return { ok: false, errors: ['Review session must be a JSON object.'] };
  }

  if (data.schema !== REVIEW_SCHEMA_VERSION) {
    errors.push(`Expected schema === ${REVIEW_SCHEMA_VERSION}, got ${String(data.schema)}.`);
  }

  if (data.featureVersion !== 1) {
    errors.push(`Expected featureVersion === 1, got ${String(data.featureVersion)}.`);
  }

  if (data.target !== REVIEW_TARGET_APPROVALS) {
    errors.push(`Expected target === ${REVIEW_TARGET_APPROVALS}, got ${String(data.target)}.`);
  }

  const generatorRevision =
    typeof data.generatorRevision === 'string' && data.generatorRevision.trim().length > 0
      ? data.generatorRevision
      : null;
  if (!generatorRevision) {
    errors.push('generatorRevision must be a non-empty string.');
  }

  if (!Array.isArray(data.rounds)) {
    errors.push('rounds must be an array.');
    return { ok: false, errors };
  }

  const seenRoundIds = new Set<string>();
  const seenSessionSeeds = new Set<string>();
  const seenSessionSvgHashes = new Set<string>();
  const validatedRounds: ReviewRound[] = [];

  for (let roundIdx = 0; roundIdx < data.rounds.length; roundIdx++) {
    const rawRound = data.rounds[roundIdx];
    const roundPrefix = `rounds[${roundIdx}]`;

    if (!isPlainObject(rawRound)) {
      errors.push(`${roundPrefix} must be an object.`);
      continue;
    }

    const roundId =
      typeof rawRound.id === 'string' && rawRound.id.trim().length > 0 ? rawRound.id : null;
    if (!roundId) {
      errors.push(`${roundPrefix}.id must be a non-empty string.`);
    } else if (seenRoundIds.has(roundId)) {
      errors.push(`Duplicate round id "${roundId}" at ${roundPrefix}.`);
    } else {
      seenRoundIds.add(roundId);
    }

    const status =
      rawRound.status === 'draft' || rawRound.status === 'confirmed' ? rawRound.status : null;
    if (!status) {
      errors.push(
        `${roundPrefix}.status must be "draft" or "confirmed", got ${String(rawRound.status)}.`,
      );
    }

    const roundCardSeeds = new Set<string>();
    const roundCardHashes = new Set<string>();
    const validatedCards: ReviewCard[] = [];

    if (!Array.isArray(rawRound.cards)) {
      errors.push(`${roundPrefix}.cards must be an array.`);
    } else {
      if (rawRound.cards.length !== REVIEW_ROUND_SIZE) {
        errors.push(
          `${roundPrefix}.cards must contain exactly ${REVIEW_ROUND_SIZE} cards, got ${rawRound.cards.length}.`,
        );
      }

      for (let cardIdx = 0; cardIdx < rawRound.cards.length; cardIdx++) {
        const rawCard = rawRound.cards[cardIdx];
        const cardPrefix = `${roundPrefix}.cards[${cardIdx}]`;

        if (!isPlainObject(rawCard)) {
          errors.push(`${cardPrefix} must be an object.`);
          continue;
        }

        let validSeed: Seed | null = null;
        if (!isPlainObject(rawCard.seed)) {
          errors.push(`${cardPrefix}.seed must be an object.`);
        } else if (
          rawCard.seed.version !== 'v1' ||
          typeof rawCard.seed.value !== 'string'
        ) {
          errors.push(`${cardPrefix}.seed must have version "v1" and a string value.`);
        } else {
          const parsed = parseSeed(rawCard.seed.value);
          if (!parsed.ok || parsed.seed.value !== rawCard.seed.value) {
            errors.push(
              `${cardPrefix}.seed.value is not a valid canonical v1 seed: "${rawCard.seed.value}".`,
            );
          } else {
            validSeed = parsed.seed;
            if (roundCardSeeds.has(validSeed.value)) {
              errors.push(`Duplicate seed "${validSeed.value}" within ${roundPrefix}.`);
            } else if (seenSessionSeeds.has(validSeed.value)) {
              errors.push(`Duplicate seed "${validSeed.value}" across rounds at ${cardPrefix}.`);
            } else {
              roundCardSeeds.add(validSeed.value);
              seenSessionSeeds.add(validSeed.value);
            }
          }
        }

        const svgHash =
          typeof rawCard.svgHash === 'string' && rawCard.svgHash.trim().length > 0
            ? rawCard.svgHash
            : null;
        if (!svgHash) {
          errors.push(`${cardPrefix}.svgHash must be a non-empty string.`);
        } else if (roundCardHashes.has(svgHash)) {
          errors.push(`Duplicate svgHash "${svgHash}" within ${roundPrefix}.`);
        } else if (seenSessionSvgHashes.has(svgHash)) {
          errors.push(`Duplicate svgHash "${svgHash}" across rounds at ${cardPrefix}.`);
        } else {
          roundCardHashes.add(svgHash);
          seenSessionSvgHashes.add(svgHash);
        }

        const compositionId =
          typeof rawCard.compositionId === 'string' && rawCard.compositionId.trim().length > 0
            ? rawCard.compositionId
            : null;
        if (!compositionId) {
          errors.push(`${cardPrefix}.compositionId must be a non-empty string.`);
        }

        const validatedMotifIds: SymbolId[] = [];
        if (!Array.isArray(rawCard.motifIds)) {
          errors.push(`${cardPrefix}.motifIds must be an array.`);
        } else {
          for (let mIdx = 0; mIdx < rawCard.motifIds.length; mIdx++) {
            const motif = rawCard.motifIds[mIdx];
            if (typeof motif !== 'string' || motif.trim().length === 0) {
              errors.push(`${cardPrefix}.motifIds[${mIdx}] must be a non-empty string.`);
            } else {
              validatedMotifIds.push(motif as SymbolId);
            }
          }
        }

        const validatedFeatures: Record<string, number> = {};
        if (!isPlainObject(rawCard.features)) {
          errors.push(`${cardPrefix}.features must be an object.`);
        } else {
          const keys = Object.keys(rawCard.features);
          if (keys.length === 0) {
            errors.push(`${cardPrefix}.features must not be empty.`);
          }
          for (const key of keys) {
            const val = rawCard.features[key];
            if (typeof val !== 'number' || !Number.isFinite(val)) {
              errors.push(`${cardPrefix}.features["${key}"] must be a finite number.`);
            } else {
              validatedFeatures[key] = val;
            }
          }
        }

        const structure = rawCard.structure;
        const validStructure =
          typeof structure === 'string' &&
          /^[0-4]{96}\/(?:\d{1,2}(?:\.\d{1,2})*)?$/.test(structure);
        if (structure !== undefined && !validStructure) {
          errors.push(`${cardPrefix}.structure is invalid.`);
        }
        if (validSeed && svgHash && compositionId) {
          validatedCards.push({
            seed: validSeed,
            ...(validStructure ? { structure } : {}),
            svgHash,
            compositionId,
            motifIds: validatedMotifIds,
            features: validatedFeatures,
          });
        }
      }
    }

    const validatedSelected: string[] = [];
    if (!Array.isArray(rawRound.selected)) {
      errors.push(`${roundPrefix}.selected must be an array.`);
    } else {
      const seenSelected = new Set<string>();
      for (let sIdx = 0; sIdx < rawRound.selected.length; sIdx++) {
        const entry = rawRound.selected[sIdx];
        if (typeof entry !== 'string' || entry.trim().length === 0) {
          errors.push(`${roundPrefix}.selected[${sIdx}] must be a non-empty string.`);
          continue;
        }
        if (seenSelected.has(entry)) {
          errors.push(`Duplicate selected seed "${entry}" in ${roundPrefix}.selected.`);
          continue;
        }
        seenSelected.add(entry);
        if (!roundCardSeeds.has(entry)) {
          errors.push(
            `Selected seed "${entry}" in ${roundPrefix}.selected does not belong to ${roundPrefix}.cards.`,
          );
          continue;
        }
        validatedSelected.push(entry);
      }
    }

    if (roundId && status) {
      validatedRounds.push({
        id: roundId,
        cards: validatedCards,
        selected: validatedSelected,
        status,
      });
    }
  }

  if (errors.length > 0 || !generatorRevision) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    session: {
      schema: REVIEW_SCHEMA_VERSION,
      generatorRevision,
      featureVersion: 1,
      target: REVIEW_TARGET_APPROVALS,
      rounds: validatedRounds,
    },
  };
}
