import type { Seed } from "../flags/seed.ts";
import type { FlagSize } from "../flags/types.ts";

export type ClientBatchFlag = Readonly<{
  seed: Seed;
  seedLabel: string;
  svg: string;
}>;

export type DuelVote = "left" | "right" | "neither";

export type DuelPairPayload = Readonly<{
  pairNumber: number;
  leftSeed: string;
  rightSeed: string;
  leftSvg: string;
  rightSvg: string;
}>;

export type DuelGamePayload = Readonly<{
  schema: 1;
  gameVersion: "v1-flag-duel-1";
  generatorRevision: string;
  studySeed: string;
  dimensions: FlagSize;
  pairs: readonly DuelPairPayload[];
}>;

export type DuelTelemetryPair = Readonly<{
  pairNumber: number;
  leftSeed: string;
  rightSeed: string;
  vote: DuelVote;
  winnerSeed: string | null;
  loserSeed: string | null;
}>;

export type DuelTelemetryPayload = Readonly<{
  schema: 1;
  gameVersion: "v1-flag-duel-1";
  generatorRevision: string;
  studySeed: string;
  completedAt: string;
  pairs: readonly DuelTelemetryPair[];
}>;

export type TelemetrySubmitResult =
  | { ok: true; duplicate?: boolean }
  | { ok: false };

type PriorityRequestInit = RequestInit & {
  priority?: "high" | "low" | "auto";
};

async function readApiError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown };
    if (typeof data.error === "string" && data.error.length > 0) {
      return data.error;
    }
  } catch {
    // Fall back to HTTP status text when response is not JSON.
  }
  return `Request failed (${response.status} ${response.statusText})`.trim();
}

export async function requestRandomFlagSeed(
  recentSeeds: readonly string[],
  signal?: AbortSignal,
): Promise<Seed> {
  const response = await fetch("/api/flags/random", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recentSeeds }),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  const data = (await response.json()) as { seed?: Seed };
  if (!data.seed || data.seed.version !== "v1" || typeof data.seed.value !== "string") {
    throw new Error("Server returned an invalid random flag seed.");
  }
  return data.seed;
}

export async function requestFlagBatch(
  params: Readonly<{
    seed: string;
    count: number;
    width: number;
    height: number;
  }>,
  signal?: AbortSignal,
): Promise<readonly ClientBatchFlag[]> {
  const response = await fetch("/api/flags/batch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  const data = (await response.json()) as { flags?: readonly ClientBatchFlag[] };
  if (!Array.isArray(data.flags)) {
    throw new Error("Server returned an invalid flag batch payload.");
  }
  return data.flags;
}

export async function requestComparisonDuel(
  studySeed?: string,
  signal?: AbortSignal,
): Promise<DuelGamePayload> {
  const response = await fetch("/api/compare/duel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(studySeed ? { studySeed } : {}),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  const data = (await response.json()) as DuelGamePayload;
  if (!data || !Array.isArray(data.pairs) || typeof data.studySeed !== "string") {
    throw new Error("Server returned an invalid Flag Duel payload.");
  }
  return data;
}

/**
 * Sends completed Flag Duel telemetry in the background with low fetch priority
 * and keepalive so user navigation or page unload never drops the report.
 */
export async function submitComparisonTelemetry(
  payload: DuelTelemetryPayload,
): Promise<TelemetrySubmitResult> {
  try {
    const init: PriorityRequestInit = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
      priority: "low",
    };
    const response = await fetch("/api/compare/telemetry", init);
    if (!response.ok) {
      return { ok: false };
    }
    const data = (await response.json().catch(() => ({}))) as {
      duplicate?: unknown;
    };
    return { ok: true, duplicate: data.duplicate === true };
  } catch {
    return { ok: false };
  }
}
