import { generateFlagV5 } from '../generate-v5.ts';
import { generateFlagV6, generateModernFlag } from '../generate-v6.ts';
import { generateHistoricFlag, HISTORIC_MOTIF_IDS } from '../generate-v7.ts';
import { similarStructure, structureKey } from '../structure.ts';
import { generateFlagV4 } from '../generate-v4.ts';
import { renderFlagSvg } from '../render.ts';
import { createRandomSeed, parseSeed, type ModernSeed, type V7Seed } from '../seed.ts';
import { flagSymbols, historicMotifs, type HistoricMotifId } from '../symbols.ts';
import type { FlagSize, SymbolId } from '../types.ts';
import { areV4VisualsSimilar, type V4VisualSignature } from '../v4/quality.ts';
import { extractPreferenceFeatures, fitPreferences, MIN_RELIABLE_COMPARABLE_ROUNDS, type PreferenceFeatures, type PreferenceResult } from './ranking.ts';

export const REVIEW_SCHEMA_VERSION = 1 as const;
export const REVIEW_TARGET_APPROVALS = 100 as const;
export const REVIEW_ROUND_SIZE = 9 as const;
export const REVIEW_GENERATOR_REVISION = 'v7-1';

const REVIEW_CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };
const GEOMETRIC_QUOTA = 3;
const SINGLE_MOTIF_QUOTA = 3;
const FREE_QUOTA = 3;
const HISTORIC_MIN_PER_ROUND = 1;
const HISTORIC_MAX_PER_ROUND = 2;
const HISTORIC_ATTEMPTS_PER_SLOT = 32;
const DEFAULT_MAX_CANDIDATES = 180;

const textEncoder = new TextEncoder();

export type ReviewCard = Readonly<{
  seed: ModernSeed;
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
  maxHistoricCandidates?: number;
  createSeed?: () => ModernSeed;
  createHistoricSeed?: () => V7Seed;
  generateV4?: typeof generateFlagV4;
  generateV6?: typeof generateFlagV6;
  generateV7?: typeof generateHistoricFlag;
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

function createDefaultSeed(): ModernSeed {
  return { version: 'v6', value: createRandomSeed('v6') };
}

function createDefaultHistoricSeed(): V7Seed {
  return { version: 'v7', value: createRandomSeed('v7') };
}

function isHistoricMotifId(id: SymbolId): id is HistoricMotifId {
  return Object.prototype.hasOwnProperty.call(historicMotifs, id);
}

/**
 * Counts prior display appearances of each historic motif across all rounds in the session.
 * Depends strictly on shown cards (`round.cards`), never on user votes (`round.selected`).
 */
function countHistoricDisplays(session: ReviewSession): Map<HistoricMotifId, number> {
  const counts = new Map<HistoricMotifId, number>();
  for (const id of HISTORIC_MOTIF_IDS) {
    counts.set(id, 0);
  }
  for (const round of session.rounds) {
    for (const card of round.cards) {
      for (const motifId of card.motifIds) {
        if (isHistoricMotifId(motifId)) {
          counts.set(motifId, (counts.get(motifId) ?? 0) + 1);
        }
      }
    }
  }
  return counts;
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
  const mixedRounds = session.rounds.filter(round =>
    round.status === 'confirmed' && round.selected.length > 0 && round.selected.length < round.cards.length
  ).length;
  return mixedRounds >= MIN_RELIABLE_COMPARABLE_ROUNDS || countApprovedFlags(session) >= REVIEW_TARGET_APPROVALS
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

/**
 * Draws a shuffled round of 9 structurally distinct flags at 768x512:
 * 3 purely geometric (0 symbol layers), 3 single-motif (1 symbol layer), and 3 free.
 * Under default sampling, targets 1-2 historic (`v7:`) flags in single-motif slots,
 * rotating toward the least-shown historic motifs independently of prior votes and
 * gracefully falling back to normal `v6` cards if historic candidates run short.
 * Excludes any seed or SVG hash already present in `session`.
 */
export async function drawReviewRound(
  session: ReviewSession,
  signal: AbortSignal,
  options?: DrawReviewRoundOptions,
): Promise<ReviewRound> {
  throwIfAborted(signal);

  const maxCandidates = options?.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
  if (!Number.isInteger(maxCandidates) || maxCandidates < 0) {
    throw new RangeError(`maxCandidates must be a non-negative integer, got ${maxCandidates}`);
  }
  if (
    options?.maxHistoricCandidates !== undefined &&
    (!Number.isInteger(options.maxHistoricCandidates) || options.maxHistoricCandidates < 0)
  ) {
    throw new RangeError(
      `maxHistoricCandidates must be a non-negative integer, got ${options.maxHistoricCandidates}`,
    );
  }
  const createSeed = options?.createSeed ?? createDefaultSeed;
  const createHistoricSeed = options?.createHistoricSeed ?? createDefaultHistoricSeed;
  const generateV4 = options?.generateV4 ?? generateFlagV4;
  const generateV6 = options?.generateV6 ?? generateFlagV6;
  const generateV7 = options?.generateV7 ?? generateHistoricFlag;
  const random = options?.random ?? defaultRandomFloat;
  const useHistoricTargeting =
    options?.createSeed === undefined ||
    options?.createHistoricSeed !== undefined ||
    options?.generateV7 !== undefined;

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

  const recent = session.rounds.slice(-2).flatMap(round => round.cards);
  const recentIds = new Set(recent.map(card => card.compositionId));
  const recentKeys = recent.flatMap(card => card.structure ? [card.structure] : []);
  const repeatedSlots = new Set<string>();
  const roundMotifs = new Set<SymbolId>();
  const roundFamilyCounts = new Map<string, number>();
  const roundSignatures: V4VisualSignature[] = [];
  for (const round of session.rounds.slice(-6)) {
    for (const card of round.cards) {
      if (card.features['motifCount:repeated']) repeatedSlots.add(card.structure?.split('/')[1] ?? card.compositionId);
    }
  }

  const geometricCards: ReviewCard[] = [];
  const singleMotifCards: ReviewCard[] = [];
  const freeCards: ReviewCard[] = [];
  const triedSeeds = new Set<string>();
  let totalAttempts = 0;

  if (useHistoricTargeting) {
    const historicShownCounts = countHistoricDisplays(session);
    const historicRoll = random();
    const clampedRoll = Number.isFinite(historicRoll) ? historicRoll : 0;
    const historicTarget = clampedRoll < 0.5 ? HISTORIC_MIN_PER_ROUND : HISTORIC_MAX_PER_ROUND;
    const maxHistoricAllowed = Math.max(0, maxCandidates - REVIEW_ROUND_SIZE);
    const historicBudget = Math.min(
      options?.maxHistoricCandidates ?? historicTarget * HISTORIC_ATTEMPTS_PER_SLOT,
      maxHistoricAllowed,
    );

    type HistoricCandidate = Readonly<{
      card: ReviewCard;
      motifId: HistoricMotifId;
      shownCount: number;
      compositionFamily: string;
      visualSignature: V4VisualSignature;
      structure: string;
    }>;

    let historicAttempts = 0;
    for (let slot = 0; slot < historicTarget; slot++) {
      if (historicAttempts >= historicBudget || totalAttempts >= maxCandidates) {
        break;
      }

      const eligibleMotifs = HISTORIC_MOTIF_IDS.filter((id) => !roundMotifs.has(id));
      if (eligibleMotifs.length === 0) {
        break;
      }

      let minShownCount = Number.POSITIVE_INFINITY;
      for (const id of eligibleMotifs) {
        const count = historicShownCounts.get(id) ?? 0;
        if (count < minShownCount) {
          minShownCount = count;
        }
      }

      const slotsLeft = historicTarget - slot;
      const remainingHistoric = historicBudget - historicAttempts;
      const slotLimit = Math.min(
        HISTORIC_ATTEMPTS_PER_SLOT,
        Math.ceil(remainingHistoric / slotsLeft),
      );

      let acceptedHistoric: HistoricCandidate | null = null;
      let bestFallback: HistoricCandidate | null = null;

      for (
        let step = 0;
        step < slotLimit && historicAttempts < historicBudget && totalAttempts < maxCandidates;
        step++
      ) {
        throwIfAborted(signal);
        historicAttempts++;
        totalAttempts++;

        const seed = createHistoricSeed();
        if (seenSeeds.has(seed.value) || triedSeeds.has(seed.value)) {
          continue;
        }
        triedSeeds.add(seed.value);

        const design = await generateV7(seed, REVIEW_CANONICAL_SIZE);
        throwIfAborted(signal);
        if (design.redundantBorder) continue;

        let symbolLayerCount = 0;
        for (const layer of design.flag.layers) {
          if (layer.kind === 'symbol') {
            symbolLayerCount++;
          }
        }
        if (symbolLayerCount !== 1) {
          continue;
        }

        const motifId =
          design.motifIds.length === 1 && isHistoricMotifId(design.motifIds[0])
            ? design.motifIds[0]
            : null;
        if (!motifId || roundMotifs.has(motifId)) {
          continue;
        }

        const shownCount = historicShownCounts.get(motifId) ?? 0;
        if (bestFallback !== null && shownCount >= bestFallback.shownCount) {
          continue;
        }

        if ((roundFamilyCounts.get(design.compositionFamily) ?? 0) >= 2) {
          continue;
        }
        if (roundSignatures.some((sig) => areV4VisualsSimilar(design.visualSignature, sig))) {
          continue;
        }

        const structure = structureKey(design.visualSignature);
        if (
          recentIds.has(design.compositionId) ||
          recentKeys.some((key) => similarStructure(key, structure))
        ) {
          continue;
        }

        const svg = renderFlagSvg(design.flag, flagSymbols);
        const svgHash = await hashSvg(svg);
        throwIfAborted(signal);

        if (seenSvgHashes.has(svgHash)) {
          continue;
        }

        const features = extractPreferenceFeatures(design);
        const candidate: HistoricCandidate = {
          card: {
            seed,
            structure,
            svgHash,
            compositionId: design.compositionId,
            motifIds: [...design.motifIds],
            features,
          },
          motifId,
          shownCount,
          compositionFamily: design.compositionFamily,
          visualSignature: design.visualSignature,
          structure,
        };

        if (shownCount <= minShownCount) {
          acceptedHistoric = candidate;
          break;
        }
        bestFallback = candidate;
      }

      const chosen = acceptedHistoric ?? bestFallback;
      if (!chosen) {
        // Gracefully fall back to normal v6 single-motif cards when historic candidates run short.
        break;
      }

      seenSeeds.add(chosen.card.seed.value);
      seenSvgHashes.add(chosen.card.svgHash);
      for (const id of chosen.card.motifIds) roundMotifs.add(id);
      roundFamilyCounts.set(
        chosen.compositionFamily,
        (roundFamilyCounts.get(chosen.compositionFamily) ?? 0) + 1,
      );
      roundSignatures.push(chosen.visualSignature);
      recentIds.add(chosen.card.compositionId);
      recentKeys.push(chosen.structure);
      historicShownCounts.set(chosen.motifId, chosen.shownCount + 1);
      singleMotifCards.push(chosen.card);
    }
  }

  for (; totalAttempts < maxCandidates; totalAttempts++) {
    throwIfAborted(signal);

    if (
      geometricCards.length === GEOMETRIC_QUOTA &&
      singleMotifCards.length === SINGLE_MOTIF_QUOTA &&
      freeCards.length === FREE_QUOTA
    ) {
      break;
    }

    const seed = createSeed();
    if (seenSeeds.has(seed.value) || triedSeeds.has(seed.value)) {
      continue;
    }
    triedSeeds.add(seed.value);

    const design =
      seed.version === 'v7'
        ? await generateV7(seed, REVIEW_CANONICAL_SIZE)
        : seed.version === 'v6'
          ? await generateV6(seed, REVIEW_CANONICAL_SIZE)
          : seed.version === 'v5'
            ? await generateFlagV5(seed, REVIEW_CANONICAL_SIZE)
            : await generateV4(seed, REVIEW_CANONICAL_SIZE);
    throwIfAborted(signal);
    if (design.redundantBorder) continue;

    let symbolLayerCount = 0;
    for (const layer of design.flag.layers) {
      if (layer.kind === 'symbol') {
        symbolLayerCount++;
      }
    }

    // Route into the matching quota bucket first so rarer geometric flags are never
    // consumed by the free bucket while the geometric quota is still open.
    let targetBucket: ReviewCard[] | null = null;
    if (symbolLayerCount === 0 && geometricCards.length < GEOMETRIC_QUOTA) {
      targetBucket = geometricCards;
    } else if (symbolLayerCount === 1 && singleMotifCards.length < SINGLE_MOTIF_QUOTA) {
      targetBucket = singleMotifCards;
    } else if (freeCards.length < FREE_QUOTA) {
      targetBucket = freeCards;
    }

    if (!targetBucket) {
      continue;
    }

    const structure = structureKey(design.visualSignature);
    const slots = structure.split('/')[1];
    if (
      (seed.version === 'v5' || seed.version === 'v6' || seed.version === 'v7') &&
      design.motifIds.some(id => roundMotifs.has(id))
    ) {
      continue;
    }
    if (seed.version === 'v6' || seed.version === 'v7') {
      if ((roundFamilyCounts.get(design.compositionFamily) ?? 0) >= 2) continue;
      if (roundSignatures.some((sig) => areV4VisualsSimilar(design.visualSignature, sig))) continue;
    }
    if (recentIds.has(design.compositionId) || recentKeys.some(key => similarStructure(key, structure))) continue;
    if (symbolLayerCount > 1 && (repeatedSlots.has(slots) || repeatedSlots.has(design.compositionId))) continue;

    const svg = renderFlagSvg(design.flag, flagSymbols);
    const svgHash = await hashSvg(svg);
    throwIfAborted(signal);

    if (seenSvgHashes.has(svgHash)) {
      continue;
    }

    const features = extractPreferenceFeatures(design);
    const card: ReviewCard = {
      seed, structure,
      svgHash,
      compositionId: design.compositionId,
      motifIds: [...design.motifIds],
      features,
    };

    seenSeeds.add(seed.value);
    seenSvgHashes.add(svgHash);
    for (const id of design.motifIds) roundMotifs.add(id);
    roundFamilyCounts.set(design.compositionFamily, (roundFamilyCounts.get(design.compositionFamily) ?? 0) + 1);
    roundSignatures.push(design.visualSignature);
    recentIds.add(card.compositionId);
    recentKeys.push(structure);
    if (symbolLayerCount > 1) repeatedSlots.add(slots);
    targetBucket.push(card);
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
    const design = await generateModernFlag(card.seed, REVIEW_CANONICAL_SIZE);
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

        let validSeed: ModernSeed | null = null;
        if (!isPlainObject(rawCard.seed)) {
          errors.push(`${cardPrefix}.seed must be an object.`);
        } else if (
          (rawCard.seed.version !== 'v4' &&
            rawCard.seed.version !== 'v5' &&
            rawCard.seed.version !== 'v6' &&
            rawCard.seed.version !== 'v7') ||
          typeof rawCard.seed.value !== 'string'
        ) {
          errors.push(
            `${cardPrefix}.seed must have version "v4", "v5", "v6", or "v7" and a string value.`,
          );
        } else {
          const parsed = parseSeed(rawCard.seed.value);
          if (!parsed.ok || parsed.seed.version !== rawCard.seed.version) {
            errors.push(`${cardPrefix}.seed.value is not a valid matching seed: "${rawCard.seed.value}".`);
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
        const validStructure = typeof structure === 'string' && /^[0-4]{96}\/(?:\d{1,2}(?:\.\d{1,2})*)?$/.test(structure);
        if (structure !== undefined && !validStructure) errors.push(`${cardPrefix}.structure is invalid.`);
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
