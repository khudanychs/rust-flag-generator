export type V3Seed = Readonly<{ version: 'v3'; value: string }>;
export type V4Seed = Readonly<{ version: 'v4'; value: string }>;

export type V5Seed = Readonly<{ version: 'v5'; value: string }>;
export type V6Seed = Readonly<{ version: 'v6'; value: string }>;
export type V7Seed = Readonly<{ version: 'v7'; value: string }>;
export type V8Seed = Readonly<{ version: 'v8'; value: string }>;
export type ModernSeed = V4Seed | V5Seed | V6Seed | V7Seed | V8Seed;

export type Seed =
  | { version: 'v1'; value: number }
  | { version: 'v2'; value: string }
  | V3Seed
  | ModernSeed;

export type SeedResult =
  | { ok: true; seed: Seed }
  | { ok: false; error: string };

const V1_MAX_SEED = 1_000_000;
const MAX_SEED_UTF8_BYTES = 256;
const BARE_DECIMAL_INT_RE = /^(?:0|[1-9]\d*)$/;

// Fixed non-zero fallback state used when xoshiro128** receives an all-zero seed state.
const XOSHIRO_FALLBACK_STATE: readonly [number, number, number, number] = [
  0x9e3779b9,
  0x243f6a88,
  0xb7e15162,
  0x8aed2a6b,
];

const textEncoder = new TextEncoder();

function rotl32(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

/**
 * Deterministic 32-bit PRNG (xoshiro128** by Blackman & Vigna) with
 * fixed non-zero fallback when given an all-zero 128-bit state.
 */
export class Xoshiro128StarStar {
  private s0: number;
  private s1: number;
  private s2: number;
  private s3: number;

  constructor(state: readonly [number, number, number, number]) {
    const a = state[0] >>> 0;
    const b = state[1] >>> 0;
    const c = state[2] >>> 0;
    const d = state[3] >>> 0;

    if ((a | b | c | d) === 0) {
      [this.s0, this.s1, this.s2, this.s3] = XOSHIRO_FALLBACK_STATE;
    } else {
      this.s0 = a;
      this.s1 = b;
      this.s2 = c;
      this.s3 = d;
    }
  }

  nextU32(): number {
    const result = Math.imul(rotl32(Math.imul(this.s1, 5) >>> 0, 7), 9) >>> 0;
    const t = (this.s1 << 9) >>> 0;

    this.s2 = (this.s2 ^ this.s0) >>> 0;
    this.s3 = (this.s3 ^ this.s1) >>> 0;
    this.s1 = (this.s1 ^ this.s2) >>> 0;
    this.s0 = (this.s0 ^ this.s3) >>> 0;

    this.s2 = (this.s2 ^ t) >>> 0;
    this.s3 = rotl32(this.s3, 11);

    return result;
  }

  nextFloat(): number {
    return this.nextU32() / 0x1_0000_0000;
  }

  nextInt(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      throw new RangeError(`maxExclusive must be a positive integer, got ${maxExclusive}`);
    }
    // Rejection sampling avoids modulo bias across the 2^32 range.
    const limit = 0x1_0000_0000 - (0x1_0000_0000 % maxExclusive);
    let value = this.nextU32();
    while (value >= limit) {
      value = this.nextU32();
    }
    return value % maxExclusive;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new RangeError('Cannot pick from an empty array.');
    }
    return items[this.nextInt(items.length)];
  }

  chance(probability: number): boolean {
    return this.nextFloat() < probability;
  }
}

export function createRng(
  state: readonly [number, number, number, number],
): Xoshiro128StarStar {
  return new Xoshiro128StarStar(state);
}

function parsePrefixedSeed(
  normalized: string,
  version: 'v3' | 'v4' | 'v5' | 'v6' | 'v7' | 'v8',
): SeedResult {
  const content = normalized.slice(version.length + 1);
  const contentBytes = textEncoder.encode(content);
  if (contentBytes.length === 0) {
    return {
      ok: false,
      error: `${version} seed content must not be empty: ${normalized}`,
    };
  }
  if (contentBytes.length > MAX_SEED_UTF8_BYTES) {
    return {
      ok: false,
      error: `Seed exceeds ${MAX_SEED_UTF8_BYTES} UTF-8 bytes (${contentBytes.length} bytes): ${normalized}`,
    };
  }
  return { ok: true, seed: { version, value: normalized } };
}

/**
 * Parses a user seed string into a versioned Seed.
 * - Explicit `v8:` selects the approved-catalog + silhouette-aware placement pipeline.
 * - Explicit `v7:` selects the historic-motif slot-aware vexillological pipeline.
 * - Explicit `v6:` selects the constructed vexillological geometry + neighborhood ink pipeline.
 * - Explicit `v5:` selects the procedural field grammar.
 * - Explicit `v4:` prefix maps to v4 (1..256 UTF-8 bytes of content after trim + NFC).
 * - Explicit `v3:` prefix maps to v3 (1..256 UTF-8 bytes of content after trim + NFC).
 * - Bare decimal integers in 0..1000000 map to v1.
 * - `v2:` prefix and all other non-empty inputs (1..256 UTF-8 bytes after trim + NFC) map to v2.
 */
export function parseSeed(input: string): SeedResult {
  if (typeof input !== 'string') {
    return { ok: false, error: 'Seed must be a string.' };
  }

  const normalized = input.trim().normalize('NFC');
  const utf8Bytes = textEncoder.encode(normalized);

  if (utf8Bytes.length === 0) {
    return { ok: false, error: 'Seed must not be empty.' };
  }

  if (normalized.startsWith('v8:')) {
    return parsePrefixedSeed(normalized, 'v8');
  }

  if (normalized.startsWith('v7:')) {
    return parsePrefixedSeed(normalized, 'v7');
  }

  if (normalized.startsWith('v6:')) {
    return parsePrefixedSeed(normalized, 'v6');
  }

  if (normalized.startsWith('v5:')) {
    return parsePrefixedSeed(normalized, 'v5');
  }

  if (normalized.startsWith('v4:')) {
    return parsePrefixedSeed(normalized, 'v4');
  }

  if (normalized.startsWith('v3:')) {
    return parsePrefixedSeed(normalized, 'v3');
  }

  if (utf8Bytes.length > MAX_SEED_UTF8_BYTES) {
    return {
      ok: false,
      error: `Seed exceeds ${MAX_SEED_UTF8_BYTES} UTF-8 bytes (${utf8Bytes.length} bytes): ${normalized}`,
    };
  }

  if (!normalized.startsWith('v2:') && BARE_DECIMAL_INT_RE.test(normalized)) {
    const numericValue = Number(normalized);
    if (Number.isSafeInteger(numericValue) && numericValue >= 0 && numericValue <= V1_MAX_SEED) {
      return { ok: true, seed: { version: 'v1', value: numericValue } };
    }
  }

  return { ok: true, seed: { version: 'v2', value: normalized } };
}

/**
 * Generates a random seed string prefixed by its version
 * and 32 hex chars (16 random bytes).
 */
export function createRandomSeed(
  version: 'v2' | 'v3' | 'v4' | 'v5' | 'v6' | 'v7' | 'v8' = 'v2',
): string {
  if (
    version !== 'v2' &&
    version !== 'v3' &&
    version !== 'v4' &&
    version !== 'v5' &&
    version !== 'v6' &&
    version !== 'v7' &&
    version !== 'v8'
  ) {
    throw new RangeError(`Unsupported seed version: ${String(version)}`);
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return `${version}:${hex}`;
}

/**
 * Hashes a versioned string seed string with SHA-256 and extracts the first 16 bytes
 * as four little-endian unsigned 32-bit integers.
 * Historical v2 seeds hash `seed.value` unchanged; later seeds normalize with their `<version>:` namespace.
 */
export async function seedState(
  seed: Extract<Seed, { version: 'v2' | 'v3' | 'v4' | 'v5' | 'v6' | 'v7' | 'v8' }>,
): Promise<readonly [number, number, number, number]> {
  if (
    (seed.version !== 'v2' &&
      seed.version !== 'v3' &&
      seed.version !== 'v4' &&
      seed.version !== 'v5' &&
      seed.version !== 'v6' &&
      seed.version !== 'v7' &&
      seed.version !== 'v8') ||
    typeof seed.value !== 'string'
  ) {
    throw new TypeError('seedState requires a v2, v3, v4, v5, v6, v7, or v8 seed.');
  }

  const prefix = `${seed.version}:`;
  const payload =
    seed.version === 'v2' || seed.value.startsWith(prefix)
      ? seed.value
      : `${prefix}${seed.value}`;

  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(payload),
  );
  const view = new DataView(digest);

  return [
    view.getUint32(0, true),
    view.getUint32(4, true),
    view.getUint32(8, true),
    view.getUint32(12, true),
  ] as const;
}
