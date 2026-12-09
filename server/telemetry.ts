import fs from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { parseSeed } from "../src/flags/seed.ts";
import {
  DUEL_GAME_VERSION,
  DUEL_SCHEMA_VERSION,
} from "./duel.ts";

export type DuelVote = "left" | "right" | "neither";

export type DuelTelemetryPair = Readonly<{
  pairNumber: number;
  leftSeed: string;
  rightSeed: string;
  vote: DuelVote;
  winnerSeed: string | null;
  loserSeed: string | null;
}>;

export type DuelTelemetryPayload = Readonly<{
  schema: typeof DUEL_SCHEMA_VERSION;
  gameVersion: typeof DUEL_GAME_VERSION;
  generatorRevision: string;
  studySeed: string;
  completedAt: string;
  pairs: readonly DuelTelemetryPair[];
}>;

export type StoredTelemetryRecord = DuelTelemetryPayload &
  Readonly<{
    receivedAt: string;
  }>;

export type TelemetryValidationResult =
  | { ok: true; payload: DuelTelemetryPayload }
  | { ok: false; error: string };

export type TelemetryStore = Readonly<{
  filePath: string;
  record: (payload: DuelTelemetryPayload) => Promise<{ duplicate: boolean }>;
}>;

const MAX_TRACKED_SEEDS = 2048;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidSeedString(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parsed = parseSeed(value);
  return parsed.ok && parsed.seed.value === value;
}

function isDuelVote(value: unknown): value is DuelVote {
  return value === "left" || value === "right" || value === "neither";
}

/**
 * Strictly validates incoming `/api/compare/telemetry` payloads before persistence.
 */
export function validateTelemetryPayload(
  raw: unknown,
): TelemetryValidationResult {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Telemetry payload must be a JSON object." };
  }

  if (raw.schema !== DUEL_SCHEMA_VERSION) {
    return { ok: false, error: "Unsupported telemetry schema version." };
  }
  if (raw.gameVersion !== DUEL_GAME_VERSION) {
    return { ok: false, error: "Unsupported telemetry gameVersion." };
  }
  if (
    typeof raw.generatorRevision !== "string" ||
    raw.generatorRevision.trim().length === 0 ||
    raw.generatorRevision.length > 32
  ) {
    return { ok: false, error: "Invalid generatorRevision." };
  }
  if (
    typeof raw.studySeed !== "string" ||
    raw.studySeed.trim().length === 0 ||
    raw.studySeed.length > 128
  ) {
    return { ok: false, error: "Invalid studySeed." };
  }
  if (
    typeof raw.completedAt !== "string" ||
    !Number.isFinite(Date.parse(raw.completedAt))
  ) {
    return { ok: false, error: "Invalid completedAt timestamp." };
  }
  if (
    !Array.isArray(raw.pairs) ||
    raw.pairs.length === 0 ||
    raw.pairs.length > 20
  ) {
    return { ok: false, error: "pairs must contain 1 to 20 entries." };
  }

  const sanitizedPairs: DuelTelemetryPair[] = [];
  for (let i = 0; i < raw.pairs.length; i++) {
    const entry = raw.pairs[i];
    if (!isPlainObject(entry)) {
      return { ok: false, error: `pairs[${i}] must be an object.` };
    }
    if (entry.pairNumber !== i + 1) {
      return {
        ok: false,
        error: `pairs[${i}].pairNumber must equal ${i + 1}.`,
      };
    }
    if (
      !isValidSeedString(entry.leftSeed) ||
      !isValidSeedString(entry.rightSeed)
    ) {
      return {
        ok: false,
        error: `pairs[${i}] must contain valid canonical v1 leftSeed and rightSeed.`,
      };
    }
    if (entry.leftSeed === entry.rightSeed) {
      return {
        ok: false,
        error: `pairs[${i}] leftSeed and rightSeed must differ.`,
      };
    }
    if (!isDuelVote(entry.vote)) {
      return { ok: false, error: `pairs[${i}].vote is invalid.` };
    }

    const expectedWinner =
      entry.vote === "left"
        ? entry.leftSeed
        : entry.vote === "right"
          ? entry.rightSeed
          : null;
    const expectedLoser =
      entry.vote === "left"
        ? entry.rightSeed
        : entry.vote === "right"
          ? entry.leftSeed
          : null;

    if (
      entry.winnerSeed !== expectedWinner ||
      entry.loserSeed !== expectedLoser
    ) {
      return {
        ok: false,
        error: `pairs[${i}] winnerSeed/loserSeed mismatch for vote "${entry.vote}".`,
      };
    }

    sanitizedPairs.push({
      pairNumber: entry.pairNumber,
      leftSeed: entry.leftSeed,
      rightSeed: entry.rightSeed,
      vote: entry.vote,
      winnerSeed: expectedWinner,
      loserSeed: expectedLoser,
    });
  }

  return {
    ok: true,
    payload: {
      schema: DUEL_SCHEMA_VERSION,
      gameVersion: DUEL_GAME_VERSION,
      generatorRevision: raw.generatorRevision.trim(),
      studySeed: raw.studySeed.trim().normalize("NFC"),
      completedAt: new Date(Date.parse(raw.completedAt)).toISOString(),
      pairs: sanitizedPairs,
    },
  };
}

function loadExistingStudySeeds(filePath: string): Set<string> {
  const seeds = new Set<string>();
  try {
    if (!fs.existsSync(filePath)) return seeds;
    const content = fs.readFileSync(filePath, "utf8");
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as { studySeed?: unknown };
        if (typeof parsed.studySeed === "string" && parsed.studySeed.length > 0) {
          seeds.add(parsed.studySeed);
          if (seeds.size > MAX_TRACKED_SEEDS) {
            const oldest = seeds.values().next();
            if (!oldest.done) seeds.delete(oldest.value);
          }
        }
      } catch {
        // Ignore partial or corrupt lines on startup.
      }
    }
  } catch {
    // Ignore unreadable existing telemetry files; appends will still fail visibly if unwritable.
  }
  return seeds;
}

/**
 * Append-only JSONL telemetry store deduplicated by `studySeed` without storing IPs or PII.
 */
export function createTelemetryStore(customPath?: string): TelemetryStore {
  const filePath =
    customPath ??
    process.env.FLAG_TELEMETRY_PATH ??
    path.resolve(process.cwd(), "data/compare-telemetry.jsonl");
  const seenStudySeeds = loadExistingStudySeeds(filePath);
  let writeChain = Promise.resolve();

  function trackStudySeed(seed: string): void {
    seenStudySeeds.add(seed);
    while (seenStudySeeds.size > MAX_TRACKED_SEEDS) {
      const oldest = seenStudySeeds.values().next();
      if (oldest.done) break;
      seenStudySeeds.delete(oldest.value);
    }
  }

  return {
    filePath,
    record: (payload: DuelTelemetryPayload) => {
      const run = writeChain.then(async () => {
        if (seenStudySeeds.has(payload.studySeed)) {
          return { duplicate: true };
        }
        await mkdir(path.dirname(filePath), { recursive: true });
        const record: StoredTelemetryRecord = {
          ...payload,
          receivedAt: new Date().toISOString(),
        };
        await appendFile(filePath, `${JSON.stringify(record)}\n`, "utf8");
        trackStudySeed(payload.studySeed);
        return { duplicate: false };
      });
      writeChain = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
}
