import type { IncomingMessage, ServerResponse } from "node:http";
import { generateFlagBatch } from "../src/flags/batch.ts";
import { parseBatchCount } from "../src/flags/batch-count.ts";
import { generateFlag } from "../src/flags/generate.ts";
import { selectRandomSeed } from "../src/flags/random.ts";
import { parseSeed, type Seed } from "../src/flags/seed.ts";
import type { V4VisualSignature } from "../src/flags/v1/quality.ts";
import {
  DUEL_GENERATOR_REVISION,
  generateDuelGame,
  type DuelGamePayload,
} from "./duel.ts";
import { LruCache } from "./lru-cache.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createTelemetryStore, validateTelemetryPayload } from "./telemetry.ts";

export type ClientBatchFlag = Readonly<{
  seed: Seed;
  seedLabel: string;
  svg: string;
}>;

export type FlagApiOptions = Readonly<{
  telemetryPath?: string;
  disableRateLimit?: boolean;
}>;

const MAX_BODY_BYTES = 64 * 1024;
const MAX_RECENT_SEEDS = 32;
const MAX_MISS_SIGNATURES_PER_REQUEST = 4;
const MIN_DIMENSION = 16;
const MAX_DIMENSION = 2048;
const CANONICAL_SIZE = { width: 768, height: 512 };

class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): void {
  if (res.writableEnded) return;
  const json = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(json);
}

async function readJsonBody(
  req: IncomingMessage,
  maxBytes = MAX_BODY_BYTES,
): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new HttpError(413, `Request body exceeds ${maxBytes} bytes.`);
    }
    chunks.push(buf);
  }

  const rawText = Buffer.concat(chunks).toString("utf8").trim();
  if (rawText.length === 0) {
    return {};
  }
  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

function isPositiveDimInt(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_DIMENSION &&
    value <= MAX_DIMENSION
  );
}

function wireRequestAbort(
  req: IncomingMessage,
  res: ServerResponse,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  const onResClose = () => {
    if (!res.writableFinished) {
      controller.abort();
    }
  };
  req.on("aborted", onAbort);
  res.on("close", onResClose);
  return {
    controller,
    cleanup: () => {
      req.off("aborted", onAbort);
      res.off("close", onResClose);
    },
  };
}

/**
 * Creates the shared HTTP handler for `/api/*` endpoints used by both the
 * production Node server and Vite dev/preview middleware.
 */
export function createFlagApiHandler(
  options: FlagApiOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<boolean> {
  const batchCache = new LruCache<string, readonly ClientBatchFlag[]>(512);
  const signatureCache = new LruCache<string, V4VisualSignature>(2048);
  const duelCache = new LruCache<string, DuelGamePayload>(128);
  const telemetryStore = createTelemetryStore(options.telemetryPath);
  const checkRateLimit = options.disableRateLimit
    ? null
    : createRateLimiter({ windowMs: 60_000, maxRequests: 120 });

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const rawUrl = req.url ?? "/";
    const pathname = rawUrl.split("?")[0];
    if (!pathname.startsWith("/api/")) {
      return false;
    }

    if (checkRateLimit) {
      const decision = checkRateLimit(req);
      if (!decision.allowed) {
        sendJson(
          res,
          429,
          { error: "Too many requests. Please slow down and try again." },
          { "Retry-After": String(decision.retryAfterSeconds) },
        );
        return true;
      }
    }

    const method = (req.method ?? "GET").toUpperCase();

    if (pathname === "/api/health" && method === "GET") {
      sendJson(res, 200, {
        ok: true,
        edition: "v1",
        revision: DUEL_GENERATOR_REVISION,
      });
      return true;
    }

    const { controller, cleanup } = wireRequestAbort(req, res);

    try {
      if (pathname === "/api/flags/random" && method === "POST") {
        const body = await readJsonBody(req);
        if (!isPlainObject(body)) {
          throw new HttpError(400, "Request body must be a JSON object.");
        }

        const rawRecent = body.recentSeeds;
        if (rawRecent !== undefined && !Array.isArray(rawRecent)) {
          throw new HttpError(400, "recentSeeds must be an array of strings.");
        }

        const recentSignatures: V4VisualSignature[] = [];
        let missesResolved = 0;

        if (Array.isArray(rawRecent)) {
          const slice = rawRecent.slice(-MAX_RECENT_SEEDS);
          for (const item of slice) {
            if (typeof item !== "string") continue;
            const parsed = parseSeed(item);
            if (!parsed.ok) continue;

            const cachedSig = signatureCache.get(parsed.seed.value);
            if (cachedSig) {
              recentSignatures.push(cachedSig);
              continue;
            }
            if (missesResolved < MAX_MISS_SIGNATURES_PER_REQUEST) {
              missesResolved++;
              const design = await generateFlag(parsed.seed, CANONICAL_SIZE);
              if (controller.signal.aborted) return true;
              signatureCache.set(parsed.seed.value, design.visualSignature);
              recentSignatures.push(design.visualSignature);
            }
          }
        }

        const selectedSeed = await selectRandomSeed(
          recentSignatures,
          controller.signal,
        );
        if (controller.signal.aborted) return true;

        if (!signatureCache.has(selectedSeed.value)) {
          const design = await generateFlag(selectedSeed, CANONICAL_SIZE);
          if (controller.signal.aborted) return true;
          signatureCache.set(selectedSeed.value, design.visualSignature);
        }

        sendJson(res, 200, { seed: selectedSeed });
        return true;
      }

      if (pathname === "/api/flags/batch" && method === "POST") {
        const body = await readJsonBody(req);
        if (!isPlainObject(body)) {
          throw new HttpError(400, "Request body must be a JSON object.");
        }
        if (typeof body.seed !== "string") {
          throw new HttpError(400, "Seed must be a string.");
        }

        const parsedSeed = parseSeed(body.seed);
        if (!parsedSeed.ok) {
          throw new HttpError(400, parsedSeed.error);
        }

        const rawCount =
          typeof body.count === "number"
            ? String(body.count)
            : typeof body.count === "string"
              ? body.count
              : "";
        const parsedCount = parseBatchCount(rawCount);
        if (!parsedCount.ok) {
          throw new HttpError(400, parsedCount.error);
        }

        if (!isPositiveDimInt(body.width) || !isPositiveDimInt(body.height)) {
          throw new HttpError(
            400,
            `Width and height must be integers between ${MIN_DIMENSION} and ${MAX_DIMENSION}.`,
          );
        }

        const width = body.width;
        const height = body.height;
        const cacheKey = `${parsedSeed.seed.value}|${parsedCount.count}|${width}x${height}`;
        const cached = batchCache.get(cacheKey);
        if (cached) {
          sendJson(res, 200, { flags: cached });
          return true;
        }

        const clientFlags: ClientBatchFlag[] = [];
        for await (const flag of generateFlagBatch(
          {
            rootSeed: parsedSeed.seed,
            count: parsedCount.count,
            size: { width, height },
          },
          controller.signal,
        )) {
          if (controller.signal.aborted) return true;
          if (flag.visualSignature) {
            signatureCache.set(flag.seed.value, flag.visualSignature);
          }
          clientFlags.push({
            seed: flag.seed,
            seedLabel: flag.seedLabel,
            svg: flag.svg,
          });
        }

        if (controller.signal.aborted) return true;
        batchCache.set(cacheKey, clientFlags);
        sendJson(res, 200, { flags: clientFlags });
        return true;
      }

      if (pathname === "/api/compare/duel" && method === "POST") {
        const body = await readJsonBody(req);
        if (!isPlainObject(body)) {
          throw new HttpError(400, "Request body must be a JSON object.");
        }
        if (body.studySeed !== undefined && typeof body.studySeed !== "string") {
          throw new HttpError(400, "studySeed must be a string.");
        }

        const requestedSeed = body.studySeed;
        if (requestedSeed !== undefined) {
          const cached = duelCache.get(requestedSeed.trim().normalize("NFC"));
          if (cached) {
            sendJson(res, 200, cached);
            return true;
          }
        }

        let duel: DuelGamePayload;
        try {
          duel = await generateDuelGame(requestedSeed, controller.signal);
        } catch (err: unknown) {
          if (isAbortError(err)) return true;
          if (err instanceof RangeError || err instanceof TypeError) {
            throw new HttpError(400, err.message);
          }
          throw err;
        }

        if (controller.signal.aborted) return true;
        duelCache.set(duel.studySeed, duel);
        sendJson(res, 200, duel);
        return true;
      }

      if (pathname === "/api/compare/telemetry" && method === "POST") {
        const body = await readJsonBody(req);
        const validation = validateTelemetryPayload(body);
        if (!validation.ok) {
          throw new HttpError(400, validation.error);
        }

        const { duplicate } = await telemetryStore.record(validation.payload);
        if (duplicate) {
          sendJson(res, 200, { ok: true, duplicate: true });
        } else {
          sendJson(res, 201, { ok: true, id: validation.payload.studySeed });
        }
        return true;
      }

      sendJson(res, 404, { error: "API endpoint not found." });
      return true;
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return true;
      }
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { error: err.message });
        return true;
      }
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, 500, { error: message });
      return true;
    } finally {
      cleanup();
    }
  };
}
