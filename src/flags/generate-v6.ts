import { generateFlagV4, type V4Design } from './generate-v4.ts';
import { generateFlagV5 } from './generate-v5.ts';
import { generateHistoricFlag } from './generate-v7.ts';
import { generateFlagV8 } from './generate-v8.ts';
import { createRng, seedState, type ModernSeed, type V6Seed } from './seed.ts';
import { motifCatalog } from './symbols.ts';
import type { FlagSize } from './types.ts';
import { matchesNationalPattern } from './v4/national-patterns.ts';
import { createVisualSignature } from './v4/quality.ts';
import {
  auditConstructionInks,
  auditFlagDesignColors,
  chooseInks,
  hasRedundantBorder,
  type FlagInks,
} from './v6/colors.ts';
import {
  constructFlagDetailed,
  constructionToFlagDesign,
  isConstructionGeometricallyValid,
  type DetailedConstruction,
} from './v6/geometry.ts';

const CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };
const MAX_CANDIDATE_ATTEMPTS = 24;

// Deterministic reserve RNG states vetted through the exact same geometry, color,
// and national-pattern gates as primary proposals (never bypassing any rule).
const RESERVE_STATES: readonly (readonly [number, number, number, number])[] = [
  [0x1a2b3c4d, 0x5e6f7081, 0x92a3b4c5, 0xd6e7f809],
  [0x243f6a88, 0x85a308d3, 0x13198a2e, 0x03707344],
  [0xa4093822, 0x299f31d0, 0x082efa98, 0xec4e6c89],
  [0x452821e6, 0x38d01377, 0xbe5466cf, 0x34e90c6c],
  [0xc0ac29b7, 0xc97c50dd, 0x3f84d5b5, 0xb5470917],
  [0x9216d5d9, 0x8979fb1b, 0xd1310ba6, 0x98dfb5ac],
  [0x2ffd72db, 0xd01adfb7, 0xb8e1afed, 0x6a267e96],
  [0xba7c9045, 0xf12c7f99, 0x24a19947, 0xb3916cf7],
  [0x0801f2e2, 0x858efc16, 0x636920d8, 0x71574e69],
  [0xa458fea3, 0xf4933d7e, 0x0d95748f, 0x728eb658],
  [0x718bcd58, 0x82154aee, 0x7b54a41d, 0xc25a59b5],
  [0x9c30d539, 0x2af26013, 0xc5d1b023, 0x286085f0],
];

// Deterministic standalone reserve seeds for batch generation fallback across diverse families.
export const V6_RESERVE_SEEDS: readonly V6Seed[] = Array.from({ length: 24 }, (_, i) => ({
  version: 'v6' as const,
  value: `v6:reserve-${i + 1}`,
}));

export type InspectedV6Flag = Readonly<{
  design: V4Design;
  construction: DetailedConstruction;
  inks: FlagInks;
}>;

function nextQuad(rng: ReturnType<typeof createRng>): readonly [number, number, number, number] {
  return [rng.nextU32(), rng.nextU32(), rng.nextU32(), rng.nextU32()] as const;
}

function evaluateCandidate(
  geoState: readonly [number, number, number, number],
  inkState: readonly [number, number, number, number],
  size: FlagSize,
): InspectedV6Flag | null {
  const canonConstruction = constructFlagDetailed(createRng(geoState), CANONICAL_SIZE);
  if (!isConstructionGeometricallyValid(canonConstruction, CANONICAL_SIZE, canonConstruction.hostPolygon)) {
    return null;
  }

  const inks = chooseInks(canonConstruction, createRng(inkState));
  if (!inks) return null;

  const inkAudit = auditConstructionInks(canonConstruction, inks);
  if (!inkAudit.ok) return null;

  const canonFlag = constructionToFlagDesign(canonConstruction, inks, CANONICAL_SIZE);
  const designAudit = auditFlagDesignColors(canonFlag);
  if (!designAudit.ok) return null;

  const visualSignature = createVisualSignature(canonFlag);
  if (matchesNationalPattern(visualSignature)) return null;

  const isCanonical = size.width === CANONICAL_SIZE.width && size.height === CANONICAL_SIZE.height;
  const targetConstruction = isCanonical
    ? canonConstruction
    : constructFlagDetailed(createRng(geoState), size);
  if (
    !isCanonical &&
    !isConstructionGeometricallyValid(targetConstruction, size, targetConstruction.hostPolygon)
  ) {
    return null;
  }

  const targetFlag = isCanonical
    ? canonFlag
    : constructionToFlagDesign(targetConstruction, inks, size);

  return {
    construction: targetConstruction,
    inks,
    design: {
      flag: targetFlag,
      redundantBorder: hasRedundantBorder(canonConstruction, inks),
      visualSignature,
      compositionId: canonConstruction.id,
      compositionFamily: canonConstruction.family,
      motifIds: canonConstruction.emblem ? [canonConstruction.emblem.id] : [],
      motifFamily: canonConstruction.emblem
        ? motifCatalog[canonConstruction.emblem.id].family
        : null,
    },
  };
}

/**
 * Generates a v6 flag and returns its underlying Construction and resolved FlagInks
 * alongside the V4Design for deterministic pixel/symmetry auditing.
 */
export async function inspectFlagV6(
  seed: V6Seed,
  size: FlagSize,
): Promise<InspectedV6Flag> {
  if (seed.version !== 'v6' || typeof seed.value !== 'string') {
    throw new TypeError('generateFlagV6 requires a v6 seed.');
  }
  if (!Number.isFinite(size.width) || size.width <= 0 || !Number.isFinite(size.height) || size.height <= 0) {
    throw new RangeError(`Flag dimensions must be finite and positive, got ${size.width}x${size.height}`);
  }

  const masterRng = createRng(await seedState(seed));

  for (let attempt = 0; attempt < MAX_CANDIDATE_ATTEMPTS; attempt++) {
    const geoState = nextQuad(masterRng);
    const inkState = nextQuad(masterRng);
    const result = evaluateCandidate(geoState, inkState, size);
    if (result) return result;
  }

  // Deterministic reserve fallback passing every geometry, ink, and national-pattern check.
  const start = masterRng.nextInt(RESERVE_STATES.length);
  for (let offset = 0; offset < RESERVE_STATES.length; offset++) {
    const geoState = RESERVE_STATES[(start + offset) % RESERVE_STATES.length];
    const inkState = RESERVE_STATES[(start + offset + 5) % RESERVE_STATES.length];
    const result = evaluateCandidate(geoState, inkState, size);
    if (result) return result;
  }

  throw new Error(`Failed to construct a valid v6 flag for seed "${seed.value}".`);
}

/**
 * Deterministic v6 flag generator enforcing shared-axis geometry, constant-perpendicular-width
 * borders, post-sRGB neighborhood color rules, and national-pattern rejection across all sizes.
 */
export async function generateFlagV6(seed: V6Seed, size: FlagSize): Promise<V4Design> {
  return (await inspectFlagV6(seed, size)).design;
}

export function generateModernFlag(seed: ModernSeed, size: FlagSize): Promise<V4Design> {
  if (seed.version === 'v8') return generateFlagV8(seed, size);
  if (seed.version === 'v7') return generateHistoricFlag(seed, size);
  if (seed.version === 'v6') return generateFlagV6(seed, size);
  if (seed.version === 'v5') return generateFlagV5(seed, size);
  return generateFlagV4(seed, size);
}
