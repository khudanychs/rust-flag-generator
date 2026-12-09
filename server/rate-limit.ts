import type { IncomingMessage } from "node:http";

export type RateLimiterOptions = Readonly<{
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
}>;

export type RateLimitDecision = Readonly<{
  allowed: boolean;
  retryAfterSeconds: number;
}>;

type Bucket = {
  count: number;
  resetAt: number;
};

const LOOPBACK_IPS = new Set([
  "127.0.0.1",
  "::1",
  "::ffff:127.0.0.1",
]);

function extractClientKey(req: IncomingMessage): string {
  const cfConnectingIp = req.headers["cf-connecting-ip"];
  if (typeof cfConnectingIp === "string" && cfConnectingIp.trim().length > 0) {
    return cfConnectingIp.trim();
  }
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim().length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket.remoteAddress ?? "unknown";
}

/**
 * Lightweight fixed-window per-IP rate limiter for API routes.
 * Loopback addresses are bypassed so local dev and Playwright E2E never hit 429.
 */
export function createRateLimiter(options: RateLimiterOptions): (req: IncomingMessage) => RateLimitDecision {
  const windowMs = options.windowMs;
  const maxRequests = options.maxRequests;
  const maxBuckets = options.maxBuckets ?? 2048;
  const buckets = new Map<string, Bucket>();

  function pruneExpired(now: number): void {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
    while (buckets.size > maxBuckets) {
      const oldest = buckets.keys().next();
      if (oldest.done) break;
      buckets.delete(oldest.value);
    }
  }

  return (req: IncomingMessage): RateLimitDecision => {
    const remote = req.socket.remoteAddress ?? "";
    const clientKey = extractClientKey(req);
    if (LOOPBACK_IPS.has(remote) && LOOPBACK_IPS.has(clientKey)) {
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const now = Date.now();
    if (buckets.size >= maxBuckets) {
      pruneExpired(now);
    }

    const existing = buckets.get(clientKey);
    if (!existing || existing.resetAt <= now) {
      buckets.set(clientKey, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    }

    existing.count += 1;
    if (existing.count > maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000),
      );
      return { allowed: false, retryAfterSeconds };
    }

    return { allowed: true, retryAfterSeconds: 0 };
  };
}
