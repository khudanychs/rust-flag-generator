import {
  selectRandomV4Seed,
  type RandomSelectionMode,
} from '../../app/random-v4.ts';
import {
  generateFlagV8,
  V8_RESERVE_SEEDS,
  type PlacementMode,
} from '../generate-v8.ts';
import type { V4Design } from '../generate-v4.ts';
import { renderFlagSvg } from '../render.ts';
import {
  createRng,
  parseSeed,
  seedState,
  type V8Seed,
  type Xoshiro128StarStar,
} from '../seed.ts';
import { flagSymbols } from '../symbols.ts';
import type { FlagSize } from '../types.ts';
import type { V4VisualSignature } from '../v4/quality.ts';
import type { PreferenceProfile } from './ranking.ts';
import { hashSvg } from './review.ts';

export const COMPARISON_SCHEMA_VERSION = 1 as const;
export const COMPARISON_STUDY_VERSION = 'v8-blind-comparison-1' as const;
export const COMPARISON_GENERATOR_REVISION = 'v8-1' as const;
export const COMPARISON_PAIR_COUNT = 10 as const;
export const COMPARISON_CANDIDATE_BUDGET = 8 as const;
export const COMPARISON_CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };
export const COMPARISON_STORAGE_KEY = 'flag-generator:blind-comparison:v1' as const;

export type PairVote = 'left' | 'right' | 'neither';

export type ComparisonSide = 'left' | 'right';

export type ComparisonEdition = 'baseline' | 'candidate';

export type ComparisonPair = Readonly<{
  left: V8Seed;
  right: V8Seed;
  baselineSide: ComparisonSide;
}>;

export type ComparisonStudy = Readonly<{
  schema: typeof COMPARISON_SCHEMA_VERSION;
  studyVersion: typeof COMPARISON_STUDY_VERSION;
  generatorRevision: typeof COMPARISON_GENERATOR_REVISION;
  studySeed: string;
  dimensions: FlagSize;
  candidateBudget: number;
  profileApplied: boolean;
  baselineMode: 'baseline';
  candidateMode: 'candidate';
  pairs: readonly ComparisonPair[];
  votes: readonly PairVote[];
  completedAt: string | null;
}>;

export type ComparisonSummary = Readonly<{
  baseline: number;
  candidate: number;
  neither: number;
  voted: number;
  total: number;
  completed: boolean;
}>;

export type RenderedComparisonPair = Readonly<{
  leftSvg: string;
  rightSvg: string;
  leftSvgHash: string;
  rightSvgHash: string;
}>;

export type ComparisonExportPair = Readonly<{
  pairNumber: number;
  leftSeed: V8Seed;
  rightSeed: V8Seed;
  baselineSide: ComparisonSide;
  baselineSeed: V8Seed;
  candidateSeed: V8Seed;
  vote: PairVote | null;
  chosenEdition: ComparisonEdition | 'neither' | null;
  leftSvgHash?: string;
  rightSvgHash?: string;
}>;

export type ComparisonExportPayload = Readonly<{
  schema: typeof COMPARISON_SCHEMA_VERSION;
  studyVersion: typeof COMPARISON_STUDY_VERSION;
  generatorRevision: typeof COMPARISON_GENERATOR_REVISION;
  studySeed: string;
  dimensions: FlagSize;
  candidateBudget: number;
  profileApplied: boolean;
  baselineMode: 'baseline';
  candidateMode: 'candidate';
  completedAt: string | null;
  summary: ComparisonSummary;
  pairs: readonly ComparisonExportPair[];
}>;

export type DrawComparisonPairsOptions = Readonly<{
  signal?: AbortSignal;
  candidateBudget?: number;
  /** Optional personal preference profile applied identically to both sides when set. Disabled by default. */
  profile?: PreferenceProfile;
  generateV8?: (seed: V8Seed, size: FlagSize, mode?: PlacementMode) => Promise<V4Design>;
  v8ReserveSeeds?: readonly V8Seed[];
}>;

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

function normalizeStudySeed(studySeed: string): string {
  if (typeof studySeed !== 'string') {
    throw new TypeError('studySeed must be a non-empty string.');
  }
  const normalized = studySeed.trim().normalize('NFC');
  if (normalized.length === 0) {
    throw new RangeError('studySeed must not be empty.');
  }
  return normalized;
}

function nextDeterministicV8Seed(
  rng: Xoshiro128StarStar,
  usedSeeds: ReadonlySet<string>,
): V8Seed {
  for (let attempt = 0; attempt < 64; attempt++) {
    let hex = '';
    for (let i = 0; i < 4; i++) {
      hex += rng.nextU32().toString(16).padStart(8, '0');
    }
    const value = `v8:${hex}`;
    if (!usedSeeds.has(value)) {
      return { version: 'v8', value };
    }
  }
  throw new Error('Could not generate a unique deterministic v8 comparison seed.');
}

function buildBalancedBaselineSides(
  count: number,
  rng: Xoshiro128StarStar,
): ComparisonSide[] {
  const half = Math.floor(count / 2);
  const sides: ComparisonSide[] = [];
  for (let i = 0; i < count; i++) {
    sides.push(i < half ? 'left' : 'right');
  }
  for (let i = sides.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = sides[i];
    sides[i] = sides[j];
    sides[j] = tmp;
  }
  return sides;
}

/**
 * Generates a fresh random 128-bit study seed for a new 10-pair blind comparison.
 */
export function createRandomStudySeed(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return `study-${hex}`;
}

/**
 * Deterministically draws 10 blind baseline-vs-candidate `v8` pairs from `studySeed`
 * before voting begins.
 *
 * Both arms share the identical 64-symbol `v8` catalog, palette policy, 768x512 (3:2)
 * canonical dimensions, flat SVG rendering, and candidate search budget:
 * - Control (`baseline`): `generateFlagV8(..., 'baseline')` + legacy composition selection.
 * - Candidate (`candidate`): `generateFlagV8(..., 'candidate')` + diversity-aware selection.
 * - Personal preference profile is disabled by default (or applied identically to both arms).
 * - Hidden `baselineSide` assignments are balanced 5 left / 5 right and deterministically shuffled.
 */
export async function drawComparisonPairs(
  studySeed: string,
  options?: DrawComparisonPairsOptions,
): Promise<readonly ComparisonPair[]> {
  throwIfAborted(options?.signal);

  const normalizedSeed = normalizeStudySeed(studySeed);
  const candidateBudget = options?.candidateBudget ?? COMPARISON_CANDIDATE_BUDGET;
  if (!Number.isInteger(candidateBudget) || candidateBudget < 1) {
    throw new RangeError(`candidateBudget must be a positive integer, got ${candidateBudget}`);
  }

  const generateV8 = options?.generateV8 ?? generateFlagV8;
  const reservePool = options?.v8ReserveSeeds ?? V8_RESERVE_SEEDS;
  const profile = options?.profile;
  const signal = options?.signal;

  const [baselineState, candidateState, sideState] = await Promise.all([
    seedState({ version: 'v8', value: `v8:comparison:${normalizedSeed}:baseline` }),
    seedState({ version: 'v8', value: `v8:comparison:${normalizedSeed}:candidate` }),
    seedState({ version: 'v8', value: `v8:comparison:${normalizedSeed}:sides` }),
  ]);
  throwIfAborted(signal);

  const baselineRng = createRng(baselineState);
  const candidateRng = createRng(candidateState);
  const sideRng = createRng(sideState);
  const baselineSides = buildBalancedBaselineSides(COMPARISON_PAIR_COUNT, sideRng);

  const baselineRecent: V4VisualSignature[] = [];
  const candidateRecent: V4VisualSignature[] = [];
  const usedSeeds = new Set<string>();
  const pairs: ComparisonPair[] = [];

  async function pickArmSeed(
    arm: RandomSelectionMode,
    recent: V4VisualSignature[],
    rng: Xoshiro128StarStar,
  ): Promise<V8Seed> {
    const availableReserves = reservePool.filter((seed) => !usedSeeds.has(seed.value));
    const selected = await selectRandomV4Seed(recent, signal, profile, {
      maxCandidates: candidateBudget,
      selectionMode: arm,
      createCandidateSeed: () => nextDeterministicV8Seed(rng, usedSeeds),
      generateV8: (seed, size) => generateV8(seed, size, arm),
      v8ReserveSeeds: availableReserves.length > 0 ? availableReserves : reservePool,
    });
    throwIfAborted(signal);

    if (selected.version !== 'v8') {
      throw new Error(`Expected v8 seed for ${arm} arm, got ${selected.version}`);
    }

    const design = await generateV8(selected, COMPARISON_CANONICAL_SIZE, arm);
    throwIfAborted(signal);

    recent.push(design.visualSignature);
    usedSeeds.add(selected.value);
    return selected;
  }

  for (let i = 0; i < COMPARISON_PAIR_COUNT; i++) {
    throwIfAborted(signal);

    const baselineSeed = await pickArmSeed('baseline', baselineRecent, baselineRng);
    const candidateSeed = await pickArmSeed('candidate', candidateRecent, candidateRng);
    const baselineSide = baselineSides[i];

    pairs.push(
      baselineSide === 'left'
        ? { left: baselineSeed, right: candidateSeed, baselineSide: 'left' }
        : { left: candidateSeed, right: baselineSeed, baselineSide: 'right' },
    );
  }

  return pairs;
}

/**
 * Initializes a complete 10-pair blind comparison study (all seeds and hidden side
 * assignments finalized before any vote is recorded).
 */
export async function createComparisonStudy(
  studySeed?: string,
  options?: DrawComparisonPairsOptions,
): Promise<ComparisonStudy> {
  const resolvedSeed = studySeed ? normalizeStudySeed(studySeed) : createRandomStudySeed();
  const pairs = await drawComparisonPairs(resolvedSeed, options);
  const candidateBudget = options?.candidateBudget ?? COMPARISON_CANDIDATE_BUDGET;

  return {
    schema: COMPARISON_SCHEMA_VERSION,
    studyVersion: COMPARISON_STUDY_VERSION,
    generatorRevision: COMPARISON_GENERATOR_REVISION,
    studySeed: resolvedSeed,
    dimensions: { ...COMPARISON_CANONICAL_SIZE },
    candidateBudget,
    profileApplied: Boolean(options?.profile),
    baselineMode: 'baseline',
    candidateMode: 'candidate',
    pairs,
    votes: [],
    completedAt: null,
  };
}

/**
 * Returns the generation mode (`'baseline'` or `'candidate'`) for a given side of a pair.
 */
export function getSideMode(pair: ComparisonPair, side: ComparisonSide): ComparisonEdition {
  return pair.baselineSide === side ? 'baseline' : 'candidate';
}

/**
 * Resolves a blind left/right/neither vote into the underlying edition choice.
 */
export function resolveChosenEdition(
  pair: ComparisonPair,
  vote: PairVote,
): ComparisonEdition | 'neither' {
  if (vote === 'neither') return 'neither';
  return getSideMode(pair, vote);
}

/**
 * Records a confirmed vote for `pairIndex` with strict idempotency:
 * only advances when `pairIndex === study.votes.length`, preventing duplicate or stale
 * confirmations from skipping pairs or overwriting previously recorded votes.
 */
export function recordPairVote(
  study: ComparisonStudy,
  pairIndex: number,
  vote: PairVote,
  now: () => string = () => new Date().toISOString(),
): ComparisonStudy {
  if (
    !Number.isInteger(pairIndex) ||
    pairIndex < 0 ||
    pairIndex >= study.pairs.length ||
    pairIndex !== study.votes.length
  ) {
    return study;
  }
  if (vote !== 'left' && vote !== 'right' && vote !== 'neither') {
    throw new RangeError(`Invalid pair vote: ${String(vote)}`);
  }

  const nextVotes: PairVote[] = [...study.votes, vote];
  const isComplete = nextVotes.length === study.pairs.length;

  return {
    ...study,
    votes: nextVotes,
    completedAt: isComplete ? now() : null,
  };
}

/**
 * Summarizes baseline, candidate, and neither counts across all recorded votes.
 */
export function summarizeComparisonStudy(study: ComparisonStudy): ComparisonSummary {
  let baseline = 0;
  let candidate = 0;
  let neither = 0;

  const voted = Math.min(study.votes.length, study.pairs.length);
  for (let i = 0; i < voted; i++) {
    const edition = resolveChosenEdition(study.pairs[i], study.votes[i]);
    if (edition === 'baseline') baseline++;
    else if (edition === 'candidate') candidate++;
    else neither++;
  }

  return {
    baseline,
    candidate,
    neither,
    voted,
    total: study.pairs.length,
    completed: study.pairs.length > 0 && voted === study.pairs.length,
  };
}

/**
 * Renders both flags in a comparison pair at canonical 768x512 flat SVG using each
 * side's exact recorded mode (`'baseline'` vs `'candidate'`).
 */
export async function renderComparisonPairSvgs(
  pair: ComparisonPair,
  options?: Readonly<{
    size?: FlagSize;
    signal?: AbortSignal;
    generateV8?: (seed: V8Seed, size: FlagSize, mode?: PlacementMode) => Promise<V4Design>;
  }>,
): Promise<RenderedComparisonPair> {
  throwIfAborted(options?.signal);
  const size = options?.size ?? COMPARISON_CANONICAL_SIZE;
  const generateV8 = options?.generateV8 ?? generateFlagV8;

  const leftMode = getSideMode(pair, 'left');
  const rightMode = getSideMode(pair, 'right');

  const [leftDesign, rightDesign] = await Promise.all([
    generateV8(pair.left, size, leftMode),
    generateV8(pair.right, size, rightMode),
  ]);
  throwIfAborted(options?.signal);

  const leftSvg = renderFlagSvg(leftDesign.flag, flagSymbols);
  const rightSvg = renderFlagSvg(rightDesign.flag, flagSymbols);
  const [leftSvgHash, rightSvgHash] = await Promise.all([
    hashSvg(leftSvg),
    hashSvg(rightSvg),
  ]);
  throwIfAborted(options?.signal);

  return { leftSvg, rightSvg, leftSvgHash, rightSvgHash };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStoredV8Seed(raw: unknown): V8Seed | null {
  if (!isPlainObject(raw) || raw.version !== 'v8' || typeof raw.value !== 'string') {
    return null;
  }
  const parsed = parseSeed(raw.value);
  if (!parsed.ok || parsed.seed.version !== 'v8') {
    return null;
  }
  return parsed.seed;
}

function parseStoredPair(raw: unknown): ComparisonPair | null {
  if (!isPlainObject(raw)) return null;
  const left = parseStoredV8Seed(raw.left);
  const right = parseStoredV8Seed(raw.right);
  const baselineSide = raw.baselineSide;
  if (!left || !right || (baselineSide !== 'left' && baselineSide !== 'right')) {
    return null;
  }
  return { left, right, baselineSide };
}

function isPairVote(value: unknown): value is PairVote {
  return value === 'left' || value === 'right' || value === 'neither';
}

/**
 * Validates and normalizes an untrusted persisted comparison study payload.
 */
export function parseComparisonStudy(raw: unknown): ComparisonStudy | null {
  if (!isPlainObject(raw)) return null;
  if (
    raw.schema !== COMPARISON_SCHEMA_VERSION ||
    raw.studyVersion !== COMPARISON_STUDY_VERSION ||
    raw.generatorRevision !== COMPARISON_GENERATOR_REVISION ||
    typeof raw.studySeed !== 'string' ||
    raw.studySeed.trim().length === 0 ||
    raw.baselineMode !== 'baseline' ||
    raw.candidateMode !== 'candidate' ||
    typeof raw.profileApplied !== 'boolean' ||
    typeof raw.candidateBudget !== 'number' ||
    !Number.isInteger(raw.candidateBudget) ||
    raw.candidateBudget < 1
  ) {
    return null;
  }

  if (
    !isPlainObject(raw.dimensions) ||
    typeof raw.dimensions.width !== 'number' ||
    typeof raw.dimensions.height !== 'number' ||
    raw.dimensions.width <= 0 ||
    raw.dimensions.height <= 0
  ) {
    return null;
  }

  if (!Array.isArray(raw.pairs) || raw.pairs.length !== COMPARISON_PAIR_COUNT) {
    return null;
  }

  const pairs: ComparisonPair[] = [];
  for (const item of raw.pairs) {
    const parsedPair = parseStoredPair(item);
    if (!parsedPair) return null;
    pairs.push(parsedPair);
  }

  if (!Array.isArray(raw.votes) || raw.votes.length > pairs.length) {
    return null;
  }

  const votes: PairVote[] = [];
  for (const vote of raw.votes) {
    if (!isPairVote(vote)) return null;
    votes.push(vote);
  }

  const completedAt =
    raw.completedAt === null
      ? null
      : typeof raw.completedAt === 'string' && raw.completedAt.length > 0
        ? raw.completedAt
        : null;

  return {
    schema: COMPARISON_SCHEMA_VERSION,
    studyVersion: COMPARISON_STUDY_VERSION,
    generatorRevision: COMPARISON_GENERATOR_REVISION,
    studySeed: raw.studySeed.trim().normalize('NFC'),
    dimensions: {
      width: raw.dimensions.width,
      height: raw.dimensions.height,
    },
    candidateBudget: raw.candidateBudget,
    profileApplied: raw.profileApplied,
    baselineMode: 'baseline',
    candidateMode: 'candidate',
    pairs,
    votes,
    completedAt,
  };
}

/**
 * Loads the persisted blind comparison study from dedicated localStorage storage,
 * strictly isolated from `Rate Flags` IndexedDB storage.
 */
export function loadComparisonStudy(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): ComparisonStudy | null {
  try {
    const raw = storage?.getItem(COMPARISON_STORAGE_KEY);
    if (!raw) return null;
    return parseComparisonStudy(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * Persists the blind comparison study to dedicated localStorage storage.
 * Returns `false` when browser storage is unavailable or blocked.
 */
export function saveComparisonStudy(
  study: ComparisonStudy,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(COMPARISON_STORAGE_KEY, JSON.stringify(study));
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears the persisted blind comparison study without touching `Rate Flags` storage.
 */
export function clearComparisonStudy(
  storage: Pick<Storage, 'removeItem'> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.removeItem(COMPARISON_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors when browser storage is unavailable.
  }
}

/**
 * Builds the full replayable export payload including mode metadata, studySeed,
 * baseline/candidate seeds, hidden side assignments, votes, and summary counts.
 */
export function buildComparisonExport(
  study: ComparisonStudy,
  hashes?: readonly Readonly<{ leftSvgHash: string; rightSvgHash: string }>[],
): ComparisonExportPayload {
  const summary = summarizeComparisonStudy(study);
  const pairs: ComparisonExportPair[] = study.pairs.map((pair, index) => {
    const vote = index < study.votes.length ? study.votes[index] : null;
    const baselineSeed = pair.baselineSide === 'left' ? pair.left : pair.right;
    const candidateSeed = pair.baselineSide === 'left' ? pair.right : pair.left;
    const hashPair = hashes?.[index];

    return {
      pairNumber: index + 1,
      leftSeed: pair.left,
      rightSeed: pair.right,
      baselineSide: pair.baselineSide,
      baselineSeed,
      candidateSeed,
      vote,
      chosenEdition: vote ? resolveChosenEdition(pair, vote) : null,
      ...(hashPair
        ? { leftSvgHash: hashPair.leftSvgHash, rightSvgHash: hashPair.rightSvgHash }
        : {}),
    };
  });

  return {
    schema: study.schema,
    studyVersion: study.studyVersion,
    generatorRevision: study.generatorRevision,
    studySeed: study.studySeed,
    dimensions: { ...study.dimensions },
    candidateBudget: study.candidateBudget,
    profileApplied: study.profileApplied,
    baselineMode: study.baselineMode,
    candidateMode: study.candidateMode,
    completedAt: study.completedAt,
    summary,
    pairs,
  };
}

/**
 * Serializes a blind comparison study into a formatted `application/json` Blob
 * suitable for download and independent replay of both baseline and candidate flags.
 */
export function exportComparisonStudy(
  study: ComparisonStudy,
  hashes?: readonly Readonly<{ leftSvgHash: string; rightSvgHash: string }>[],
): Blob {
  const payload = buildComparisonExport(study, hashes);
  return new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
    type: 'application/json',
  });
}
