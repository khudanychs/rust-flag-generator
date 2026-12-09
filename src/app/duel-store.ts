import type {
  DuelGamePayload,
  DuelTelemetryPair,
  DuelTelemetryPayload,
  DuelVote,
} from "./flag-api.ts";

export const DUEL_STORAGE_KEY = "flag-generator:flag-duel:v1" as const;
export const DUEL_SCHEMA_VERSION = 1 as const;
export const DUEL_GAME_VERSION = "v1-flag-duel-1" as const;
export const DUEL_GENERATOR_REVISION = "v1-1" as const;
export const DUEL_PAIR_COUNT = 10 as const;

export type PersistedDuelState = Readonly<{
  schema: typeof DUEL_SCHEMA_VERSION;
  gameVersion: typeof DUEL_GAME_VERSION;
  generatorRevision: typeof DUEL_GENERATOR_REVISION;
  studySeed: string;
  votes: readonly DuelVote[];
  completedAt: string | null;
  telemetrySent: boolean;
}>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDuelVote(value: unknown): value is DuelVote {
  return value === "left" || value === "right" || value === "neither";
}

export function createInitialDuelState(studySeed: string): PersistedDuelState {
  return {
    schema: DUEL_SCHEMA_VERSION,
    gameVersion: DUEL_GAME_VERSION,
    generatorRevision: DUEL_GENERATOR_REVISION,
    studySeed,
    votes: [],
    completedAt: null,
    telemetrySent: false,
  };
}

export function parseDuelState(raw: unknown): PersistedDuelState | null {
  if (!isPlainObject(raw)) return null;
  if (
    raw.schema !== DUEL_SCHEMA_VERSION ||
    raw.gameVersion !== DUEL_GAME_VERSION ||
    raw.generatorRevision !== DUEL_GENERATOR_REVISION ||
    typeof raw.studySeed !== "string" ||
    raw.studySeed.trim().length === 0 ||
    typeof raw.telemetrySent !== "boolean"
  ) {
    return null;
  }
  if (!Array.isArray(raw.votes) || raw.votes.length > DUEL_PAIR_COUNT) {
    return null;
  }
  const votes: DuelVote[] = [];
  for (const vote of raw.votes) {
    if (!isDuelVote(vote)) return null;
    votes.push(vote);
  }
  const completedAt =
    raw.completedAt === null
      ? null
      : typeof raw.completedAt === "string" && raw.completedAt.length > 0
        ? raw.completedAt
        : null;

  return {
    schema: DUEL_SCHEMA_VERSION,
    gameVersion: DUEL_GAME_VERSION,
    generatorRevision: DUEL_GENERATOR_REVISION,
    studySeed: raw.studySeed.trim().normalize("NFC"),
    votes,
    completedAt,
    telemetrySent: raw.telemetrySent,
  };
}

export function loadDuelState(
  storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage,
): PersistedDuelState | null {
  try {
    const raw = storage?.getItem(DUEL_STORAGE_KEY);
    if (!raw) return null;
    return parseDuelState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveDuelState(
  state: PersistedDuelState,
  storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage,
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(DUEL_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearDuelState(
  storage: Pick<Storage, "removeItem"> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.removeItem(DUEL_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors when browser storage is unavailable.
  }
}

/**
 * Records a 1-click duel vote strictly at `pairIndex === state.votes.length`
 * so duplicate synchronous clicks cannot skip two rounds.
 */
export function recordDuelVote(
  state: PersistedDuelState,
  pairIndex: number,
  vote: DuelVote,
  totalPairs: number = DUEL_PAIR_COUNT,
  now: () => string = () => new Date().toISOString(),
): PersistedDuelState {
  if (
    !Number.isInteger(pairIndex) ||
    pairIndex < 0 ||
    pairIndex >= totalPairs ||
    pairIndex !== state.votes.length
  ) {
    return state;
  }
  const nextVotes = [...state.votes, vote];
  const isComplete = nextVotes.length === totalPairs;
  return {
    ...state,
    votes: nextVotes,
    completedAt: isComplete ? now() : null,
  };
}

/**
 * Reverts the most recent vote while the duel is still in progress.
 */
export function undoLastDuelVote(
  state: PersistedDuelState,
  totalPairs: number = DUEL_PAIR_COUNT,
): PersistedDuelState {
  if (state.votes.length === 0 || state.votes.length >= totalPairs) {
    return state;
  }
  return {
    ...state,
    votes: state.votes.slice(0, -1),
    completedAt: null,
  };
}

export function buildDuelTelemetryPayload(
  game: DuelGamePayload,
  state: PersistedDuelState,
): DuelTelemetryPayload {
  const pairs: DuelTelemetryPair[] = game.pairs.map((pair, index) => {
    const vote: DuelVote = state.votes[index] ?? "neither";
    const winnerSeed =
      vote === "left"
        ? pair.leftSeed
        : vote === "right"
          ? pair.rightSeed
          : null;
    const loserSeed =
      vote === "left"
        ? pair.rightSeed
        : vote === "right"
          ? pair.leftSeed
          : null;

    return {
      pairNumber: pair.pairNumber,
      leftSeed: pair.leftSeed,
      rightSeed: pair.rightSeed,
      vote,
      winnerSeed,
      loserSeed,
    };
  });

  return {
    schema: DUEL_SCHEMA_VERSION,
    gameVersion: DUEL_GAME_VERSION,
    generatorRevision: game.generatorRevision,
    studySeed: game.studySeed,
    completedAt: state.completedAt ?? new Date().toISOString(),
    pairs,
  };
}
