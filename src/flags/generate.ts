import { createRng, seedState, type Seed, type Xoshiro128StarStar } from './seed.ts';
import { motifCatalog } from './symbols.ts';
import type { FlagDesign, FlagSize, SymbolFamily, SymbolId } from './types.ts';
import {
  APPROVED_SYMBOL_IDS,
  isApprovedSymbolSuitableForSlot,
  pickApprovedSymbolForSlot,
  type ApprovedSymbolId,
} from './v1/catalog.ts';
import {
  auditConstructionInks,
  auditFlagDesignColors,
  chooseInks,
  hasRedundantBorder,
  MIN_DETAIL_CONTRAST,
  type FlagInks,
} from './v1/colors.ts';
import { contrastRatio } from './v1/contrast.ts';
import {
  constructionToFlagDesign,
  isConstructionGeometricallyValid,
  placeEmblemInConstruction,
  realizeSlottedConstruction,
  type ConstructionArchetype,
  type ConstructionRecipe,
  type EmblemSlot,
  type SlottedConstruction,
} from './v1/geometry.ts';
import { matchesNationalPattern } from './v1/national-patterns.ts';
import { createVisualSignature, type V4VisualSignature } from './v1/quality.ts';

export type { ApprovedSymbolId } from './v1/catalog.ts';
export type VisualSignature = V4VisualSignature;

export type GeneratedFlag = Readonly<{
  flag: FlagDesign;
  compositionFamily: string;
  compositionId: string;
  motifIds: readonly SymbolId[];
  motifFamily: SymbolFamily | null;
  visualSignature: VisualSignature;
  redundantBorder?: boolean;
}>;

const CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };
const EXTREME_TALL_SIZE: FlagSize = { width: 192, height: 768 };
const EXTREME_WIDE_SIZE: FlagSize = { width: 768, height: 192 };
const MAX_CANDIDATE_ATTEMPTS = 36;
const MAX_INK_RETRIES = 3;

// Weighted archetype pool across all 9 structural families, keeping both
// pure geometric (motif-free) and emblem-bearing compositions balanced.
const V1_ARCHETYPES: readonly ConstructionArchetype[] = [
  // cross (4)
  'cross-nordic', 'cross-nordic', 'cross-symmetric', 'cross-quartered',
  // wedge (5)
  'wedge-hoist', 'wedge-hoist', 'wedge-chevron', 'wedge-pall', 'wedge-double',
  // diagonal (3)
  'diagonal-bend', 'diagonal-bend', 'diagonal-split',
  // saltire (3)
  'saltire-classic', 'saltire-classic', 'saltire-lozenge',
  // divided (4)
  'divided-horizontal', 'divided-vertical', 'divided-quartered', 'divided-five-band',
  // canton (3)
  'canton-solid', 'canton-solid', 'canton-solid',
  // bordered (2)
  'bordered-panel', 'bordered-panel',
  // center-emblem (3)
  'center-lozenge', 'center-disc', 'center-plain',
  // hoist-emblem (3)
  'hoist-pillar', 'hoist-pillar', 'hoist-disc',
];

// Deterministic reserve RNG states vetted through every v1 gate (geometry at 3:2/1:4/4:1,
// slot suitability, post-sRGB ink audits, >= 3:1 contrast, no redundant borders, and
// national-pattern rejection).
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
  [0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c],
  [0x1f83d9ab, 0x5be0cd19, 0x6a09e667, 0xbb67ae85],
  [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5],
  [0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5],
];

// Vetted reserve recipes across diverse families (both emblem-bearing and pure geometric)
// evaluated through the exact same quality, contrast, and non-redundant-border gates.
const VETTED_RESERVE_RECIPES: readonly ConstructionRecipe[] = [
  {
    archetype: 'bordered-panel',
    hasBorder: false,
    hasEmblem: true,
    emblemId: 'star',
    variant: 0.3,
    ratioA: 0.35,
    ratioB: 0.5,
    borderRatio: 0.4,
    boolA: false,
    boolB: false,
  },
  {
    archetype: 'canton-solid',
    hasBorder: false,
    hasEmblem: true,
    emblemId: 'star',
    variant: 0.4,
    ratioA: 0.5,
    ratioB: 0.55,
    borderRatio: 0.4,
    boolA: true,
    boolB: false,
  },
  {
    archetype: 'center-plain',
    hasBorder: false,
    hasEmblem: true,
    emblemId: 'star',
    variant: 0.5,
    ratioA: 0.35,
    ratioB: 0.5,
    borderRatio: 0.4,
    boolA: false,
    boolB: false,
  },
  {
    archetype: 'divided-horizontal',
    hasBorder: false,
    hasEmblem: true,
    emblemId: 'star',
    variant: 0.5,
    ratioA: 0.5,
    ratioB: 0.5,
    borderRatio: 0.4,
    boolA: true,
    boolB: false,
  },
  {
    archetype: 'cross-nordic',
    hasBorder: true,
    hasEmblem: false,
    emblemId: 'star',
    variant: 0.4,
    ratioA: 0.45,
    ratioB: 0.55,
    borderRatio: 0.45,
    boolA: false,
    boolB: false,
  },
  {
    archetype: 'wedge-hoist',
    hasBorder: true,
    hasEmblem: false,
    emblemId: 'star',
    variant: 0.35,
    ratioA: 0.5,
    ratioB: 0.5,
    borderRatio: 0.45,
    boolA: false,
    boolB: false,
  },
  {
    archetype: 'hoist-pillar',
    hasBorder: false,
    hasEmblem: true,
    emblemId: 'star',
    variant: 0.25,
    ratioA: 0.65,
    ratioB: 0.5,
    borderRatio: 0.4,
    boolA: false,
    boolB: false,
  },
  {
    archetype: 'divided-quartered',
    hasBorder: false,
    hasEmblem: false,
    emblemId: 'star',
    variant: 0.5,
    ratioA: 0.5,
    ratioB: 0.5,
    borderRatio: 0.4,
    boolA: false,
    boolB: false,
  },
];

// Deterministic standalone reserve seeds interleaved across all 9 structural families
// (both emblem-bearing and pure geometric) for batch generation and review fallback.
const V1_RESERVE_IDS = [
  70, 1, 6, 13, 38, 69, 5, 106, 4,
  100, 9, 17, 2, 39, 35, 18, 8, 7,
  3, 29, 48, 45, 32, 40,
] as const;

export const V1_RESERVE_SEEDS: readonly Seed[] = V1_RESERVE_IDS.map((n) => ({
  version: 'v1' as const,
  value: `v1:reserve-${n}`,
}));

export { APPROVED_SYMBOL_IDS };

export type InspectedFlag = Readonly<{
  design: GeneratedFlag;
  construction: SlottedConstruction;
  slot: EmblemSlot | null;
  motifId: ApprovedSymbolId | null;
  inks: FlagInks;
  usedReserve: boolean;
}>;

export type GenerateFlagOptions = Readonly<{
  /** Optional override for testing reserve fallback paths cleanly. */
  maxAttempts?: number;
}>;

function nextQuad(rng: Xoshiro128StarStar): readonly [number, number, number, number] {
  return [rng.nextU32(), rng.nextU32(), rng.nextU32(), rng.nextU32()] as const;
}

function sampleRecipe(rng: Xoshiro128StarStar): ConstructionRecipe {
  const archetype = rng.pick(V1_ARCHETYPES);
  const hasBorder = rng.chance(0.42);
  const hasEmblem = archetype === 'center-plain' ? true : rng.chance(0.56);
  return {
    archetype,
    hasBorder,
    hasEmblem,
    emblemId: 'star',
    variant: rng.nextFloat(),
    ratioA: rng.nextFloat(),
    ratioB: rng.nextFloat(),
    borderRatio: rng.nextFloat(),
    boolA: rng.chance(0.5),
    boolB: rng.chance(0.5),
  };
}

function evaluateCandidate(
  recipe: ConstructionRecipe,
  symbolState: readonly [number, number, number, number],
  inkState: readonly [number, number, number, number],
  size: FlagSize,
  usedReserve: boolean,
): InspectedFlag | null {
  const baseCanon = realizeSlottedConstruction(recipe, CANONICAL_SIZE, 'star');
  const forbidCross =
    recipe.archetype.startsWith('cross') || recipe.archetype.startsWith('saltire');

  let chosenMotif: ApprovedSymbolId | null = null;
  let canonConstruction: SlottedConstruction = baseCanon;

  if (baseCanon.slot && baseCanon.emblem) {
    const symbolRng = createRng(symbolState);
    chosenMotif = pickApprovedSymbolForSlot(baseCanon.slot, symbolRng, { forbidCross });
    if (!chosenMotif) return null;
    if (!isApprovedSymbolSuitableForSlot(chosenMotif, baseCanon.slot, { forbidCross })) {
      return null;
    }
    canonConstruction = placeEmblemInConstruction(baseCanon, chosenMotif);
  }

  if (
    !isConstructionGeometricallyValid(
      canonConstruction,
      CANONICAL_SIZE,
      canonConstruction.hostPolygon,
    )
  ) {
    return null;
  }

  // Enforce 1:4 and 4:1 geometric validity at canonical evaluation time so winner selection
  // never drifts with the requested render size.
  for (const extremeSize of [EXTREME_TALL_SIZE, EXTREME_WIDE_SIZE]) {
    const extremeConstruction = realizeSlottedConstruction(
      recipe,
      extremeSize,
      chosenMotif ?? undefined,
    );
    if (
      !isConstructionGeometricallyValid(
        extremeConstruction,
        extremeSize,
        extremeConstruction.hostPolygon,
      )
    ) {
      return null;
    }
  }

  const inkRng = createRng(inkState);
  let inks: FlagInks | null = null;
  let canonFlag: FlagDesign | null = null;

  for (let inkTry = 0; inkTry < MAX_INK_RETRIES; inkTry++) {
    const candidateInks = chooseInks(canonConstruction, inkRng);
    if (!candidateInks) continue;

    if (canonConstruction.emblem) {
      const bgHex = candidateInks[canonConstruction.emblem.background];
      const chargeHex = candidateInks.charge;
      if (!bgHex || !chargeHex || contrastRatio(chargeHex, bgHex) < MIN_DETAIL_CONTRAST) {
        continue;
      }
    }

    if (!auditConstructionInks(canonConstruction, candidateInks).ok) continue;
    // Prohibit redundant / same-color borders across both primary proposals and reserves.
    if (hasRedundantBorder(canonConstruction, candidateInks)) continue;

    const candidateFlag = constructionToFlagDesign(
      canonConstruction,
      candidateInks,
      CANONICAL_SIZE,
    );
    if (!auditFlagDesignColors(candidateFlag).ok) continue;

    inks = candidateInks;
    canonFlag = candidateFlag;
    break;
  }

  if (!inks || !canonFlag) return null;

  const visualSignature = createVisualSignature(canonFlag);
  if (matchesNationalPattern(visualSignature)) return null;

  const isCanonical = size.width === CANONICAL_SIZE.width && size.height === CANONICAL_SIZE.height;
  const targetConstruction = isCanonical
    ? canonConstruction
    : realizeSlottedConstruction(recipe, size, chosenMotif ?? undefined);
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
    slot: canonConstruction.slot,
    motifId: chosenMotif,
    inks,
    usedReserve,
    design: {
      flag: targetFlag,
      redundantBorder: false,
      visualSignature,
      compositionId: canonConstruction.id,
      compositionFamily: canonConstruction.family,
      motifIds: chosenMotif ? [chosenMotif] : [],
      motifFamily: chosenMotif ? motifCatalog[chosenMotif].family : null,
    },
  };
}

/**
 * Generates a deterministic v1 flag and exposes its underlying SlottedConstruction,
 * canonical EmblemSlot, chosen ApprovedSymbolId (or null for pure geometric flags),
 * resolved FlagInks, and reserve status for auditing and tests.
 */
export async function inspectFlag(
  seed: Seed,
  size: FlagSize,
  options: GenerateFlagOptions = {},
): Promise<InspectedFlag> {
  if (seed.version !== 'v1' || typeof seed.value !== 'string') {
    throw new TypeError('generateFlag requires a v1 seed.');
  }
  if (
    !Number.isFinite(size.width) ||
    size.width <= 0 ||
    !Number.isFinite(size.height) ||
    size.height <= 0
  ) {
    throw new RangeError(
      `Flag dimensions must be finite and positive, got ${size.width}x${size.height}`,
    );
  }

  const maxAttempts = options.maxAttempts ?? MAX_CANDIDATE_ATTEMPTS;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 0) {
    throw new RangeError(`maxAttempts must be a non-negative integer, got ${maxAttempts}`);
  }

  const masterRng = createRng(await seedState(seed));

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const geoState = nextQuad(masterRng);
    const symbolState = nextQuad(masterRng);
    const inkState = nextQuad(masterRng);
    const recipe = sampleRecipe(createRng(geoState));
    const result = evaluateCandidate(recipe, symbolState, inkState, size, false);
    if (result) return result;
  }

  // Reserve fallback pass 1: deterministic RNG reserve states through every v1 gate.
  const start = masterRng.nextInt(RESERVE_STATES.length);
  for (let offset = 0; offset < RESERVE_STATES.length; offset++) {
    const geoState = RESERVE_STATES[(start + offset) % RESERVE_STATES.length];
    const symbolState = RESERVE_STATES[(start + offset + 3) % RESERVE_STATES.length];
    const inkState = RESERVE_STATES[(start + offset + 7) % RESERVE_STATES.length];
    const recipe = sampleRecipe(createRng(geoState));
    const result = evaluateCandidate(recipe, symbolState, inkState, size, true);
    if (result) return result;
  }

  // Reserve fallback pass 2: vetted recipes still passing every geometry, slot, contrast,
  // non-redundant-border, and national-pattern gate.
  for (let offset = 0; offset < VETTED_RESERVE_RECIPES.length; offset++) {
    const recipe = VETTED_RESERVE_RECIPES[(start + offset) % VETTED_RESERVE_RECIPES.length];
    for (let inkOffset = 0; inkOffset < RESERVE_STATES.length; inkOffset++) {
      const symbolState = RESERVE_STATES[(start + offset + 5) % RESERVE_STATES.length];
      const inkState = RESERVE_STATES[(start + offset + inkOffset) % RESERVE_STATES.length];
      const result = evaluateCandidate(recipe, symbolState, inkState, size, true);
      if (result) return result;
    }
  }

  throw new Error(`Failed to construct a valid v1 flag for seed "${seed.value}".`);
}

/**
 * Deterministic v1 flag generator over the 64 approved symbols (plus pure geometric flags),
 * using silhouette-proportion, post-margin panel space, and 32px-legibility aware placement.
 */
export async function generateFlag(
  seed: Seed,
  size: FlagSize,
): Promise<GeneratedFlag> {
  return (await inspectFlag(seed, size)).design;
}
