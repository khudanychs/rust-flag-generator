export type Seed = Readonly<{ version: 'v1'; value: string }>;

export type SeedResult =
  | { ok: true; seed: Seed }
  | { ok: false; error: string };

const MAX_SEED_UTF8_BYTES = 256;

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

/**
 * Parses a user seed string into a canonical `v1` Seed.
 * Trims whitespace, applies Unicode NFC normalization, accepts optional `v1:`
 * prefix or arbitrary text/integers, and enforces 1..256 UTF-8 bytes of content.
 */
export function parseSeed(input: string): SeedResult {
  if (typeof input !== 'string') {
    return { ok: false, error: 'Seed must be a string.' };
  }

  const normalized = input.trim().normalize('NFC');
  if (normalized.length === 0) {
    return { ok: false, error: 'Seed must not be empty.' };
  }

  const hasPrefix = normalized.startsWith('v1:');
  const content = hasPrefix ? normalized.slice(3) : normalized;
  const contentBytes = textEncoder.encode(content);

  if (contentBytes.length === 0) {
    return {
      ok: false,
      error: `v1 seed content must not be empty: ${normalized}`,
    };
  }
  if (contentBytes.length > MAX_SEED_UTF8_BYTES) {
    return {
      ok: false,
      error: `Seed exceeds ${MAX_SEED_UTF8_BYTES} UTF-8 bytes (${contentBytes.length} bytes): ${normalized}`,
    };
  }

  return {
    ok: true,
    seed: { version: 'v1', value: hasPrefix ? normalized : `v1:${content}` },
  };
}

/**
 * Generates a random 128-bit `v1:` seed string (32 hex chars).
 */
export function createRandomSeed(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return `v1:${hex}`;
}

/**
 * Hashes a canonical `v1` seed string with SHA-256 and extracts the first 16 bytes
 * as four little-endian unsigned 32-bit integers.
 */
export async function seedState(
  seed: Seed,
): Promise<readonly [number, number, number, number]> {
  if (seed.version !== 'v1' || typeof seed.value !== 'string') {
    throw new TypeError('seedState requires a v1 seed.');
  }

  const payload = seed.value.startsWith('v1:') ? seed.value : `v1:${seed.value}`;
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
