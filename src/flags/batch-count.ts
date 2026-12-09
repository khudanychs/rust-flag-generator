export type BatchCountResult =
  | { ok: true; count: number }
  | { ok: false; error: string };

export const BATCH_COUNT_MIN = 1;
export const BATCH_COUNT_MAX = 10;
const BATCH_COUNT_RE = /^(?:[1-9]|10)$/;

/**
 * Parses a batch count input string, accepting only integer strings in 1..10.
 */
export function parseBatchCount(input: string): BatchCountResult {
  if (typeof input !== 'string') {
    return { ok: false, error: 'Batch count must be a string.' };
  }

  const trimmed = input.trim();
  if (!BATCH_COUNT_RE.test(trimmed)) {
    return {
      ok: false,
      error: `Batch count must be an integer between ${BATCH_COUNT_MIN} and ${BATCH_COUNT_MAX}.`,
    };
  }

  return { ok: true, count: Number(trimmed) };
}
