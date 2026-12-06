import { contrastRatio } from './compositions/colors.ts';
import type { V4Design } from './generate-v4.ts';
import { createRng, seedState, type V7Seed } from './seed.ts';
import { motifCatalog, type HistoricMotifId } from './symbols.ts';
import type { Box, FlagSize, Point } from './types.ts';
import { matchesNationalPattern } from './v4/national-patterns.ts';
import { createVisualSignature } from './v4/quality.ts';
import {
  auditConstructionInks,
  auditFlagDesignColors,
  chooseInks,
  hasRedundantBorder,
  MIN_DETAIL_CONTRAST,
  type FlagInks,
} from './v6/colors.ts';
import {
  constructionToFlagDesign,
  fitEmblemInSlot,
  isConstructionGeometricallyValid,
  minDistanceToPolygonBoundary,
  placeEmblemInConstruction,
  pointInPolygon,
  realizeSlottedConstruction,
  sampleSlottedRecipe,
  type ConstructionArchetype,
  type ConstructionRecipe,
  type EmblemSlot,
  type EmblemSlotKind,
  type SlottedConstruction,
} from './v6/geometry.ts';

const CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };
const EXTREME_TALL_SIZE: FlagSize = { width: 192, height: 768 };
const EXTREME_WIDE_SIZE: FlagSize = { width: 768, height: 192 };
const MAX_CANDIDATE_ATTEMPTS = 48;

export const HISTORIC_MOTIF_IDS: readonly HistoricMotifId[] = [
  'millrind',
  'cinquefoil',
  'chess-rook',
  'gothic-quatrefoil',
  'plowshare',
  'bar-knot',
];

// Balanced archetype pool across all 9 v6 families so every historic motif class
// (compact hubs, vertical panels, centered focal slots, spacious panels, wide horizontal bands)
// finds high-craft layouts quickly within the bounded attempt budget.
const HISTORIC_ARCHETYPES: readonly ConstructionArchetype[] = [
  // cross (3)
  'cross-nordic', 'cross-symmetric', 'cross-quartered',
  // wedge (4)
  'wedge-hoist', 'wedge-chevron', 'wedge-pall', 'wedge-double',
  // diagonal (2)
  'diagonal-bend', 'diagonal-split',
  // saltire (3)
  'saltire-classic', 'saltire-lozenge', 'saltire-lozenge',
  // divided (7)
  'divided-horizontal', 'divided-horizontal', 'divided-horizontal',
  'divided-vertical', 'divided-vertical',
  'divided-quartered', 'divided-five-band',
  // canton (3)
  'canton-solid', 'canton-solid', 'canton-solid',
  // bordered (3)
  'bordered-panel', 'bordered-panel', 'bordered-panel',
  // center-emblem (5)
  'center-lozenge', 'center-lozenge', 'center-disc', 'center-plain', 'center-plain',
  // hoist-emblem (4)
  'hoist-pillar', 'hoist-pillar', 'hoist-pillar', 'hoist-disc',
];

const CINQUEFOIL_SLOTS: ReadonlySet<EmblemSlotKind> = new Set([
  'cross-hub',
  'cross-quarter',
  'saltire-hub',
  'saltire-lozenge',
  'canton',
  'quarter-panel',
  'diagonal-center',
  'diagonal-corner',
  'center-disc',
  'center-lozenge',
  'hoist-disc',
  'five-band-lozenge',
  'wedge-hoist',
  'wedge-center',
]);

const TALL_PANEL_SLOTS: ReadonlySet<EmblemSlotKind> = new Set([
  'hoist-pillar',
  'vertical-pale',
  'canton',
  'framed-panel',
  'wedge-fly',
  'wedge-hoist',
  'hoist-fly',
  'cross-quarter',
  'quarter-panel',
]);

const CENTERED_FOCAL_SLOTS: ReadonlySet<EmblemSlotKind> = new Set([
  'center-disc',
  'center-lozenge',
  'center-panel',
  'saltire-lozenge',
  'five-band-lozenge',
  'wedge-center',
  'framed-panel',
  'cross-hub',
  'horizontal-band',
  'vertical-pale',
]);

const SPACIOUS_PANEL_SLOTS: ReadonlySet<EmblemSlotKind> = new Set([
  'hoist-fly',
  'wedge-fly',
  'wedge-hoist',
  'framed-panel',
  'center-panel',
  'horizontal-band',
  'vertical-pale',
  'center-lozenge',
  'canton',
]);

const WIDE_HORIZONTAL_SLOTS: ReadonlySet<EmblemSlotKind> = new Set([
  'horizontal-band',
  'center-panel',
  'framed-panel',
]);

// Deterministic reserve RNG states evaluated through the exact same slot, geometry,
// ink, contrast, and national-pattern gates as primary candidates.
const RESERVE_STATES: readonly (readonly [number, number, number, number])[] = [
  [0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c],
  [0x1f83d9ab, 0x5be0cd19, 0x6a09e667, 0xbb67ae85],
  [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5],
  [0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5],
  [0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3],
  [0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174],
  [0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc],
  [0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da],
  [0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7],
  [0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967],
  [0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13],
  [0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85],
];

// Vetted motif-specific reserve recipes that are STILL validated through the full
// geometry, slot, contrast, and national-pattern pipeline if RNG reserve states miss.
const VETTED_RESERVE_RECIPES: Readonly<Record<HistoricMotifId, ConstructionRecipe>> = {
  millrind: {
    archetype: 'hoist-pillar',
    hasBorder: true,
    hasEmblem: true,
    emblemId: 'millrind',
    variant: 0.6,
    ratioA: 0.65,
    ratioB: 0.5,
    borderRatio: 0.4,
    boolA: false,
    boolB: false,
  },
  cinquefoil: {
    archetype: 'canton-solid',
    hasBorder: true,
    hasEmblem: true,
    emblemId: 'cinquefoil',
    variant: 0.4,
    ratioA: 0.5,
    ratioB: 0.5,
    borderRatio: 0.45,
    boolA: true,
    boolB: false,
  },
  'chess-rook': {
    archetype: 'divided-vertical',
    hasBorder: true,
    hasEmblem: true,
    emblemId: 'chess-rook',
    variant: 0.5,
    ratioA: 0.5,
    ratioB: 0.5,
    borderRatio: 0.35,
    boolA: true,
    boolB: false,
  },
  'gothic-quatrefoil': {
    archetype: 'center-lozenge',
    hasBorder: true,
    hasEmblem: true,
    emblemId: 'gothic-quatrefoil',
    variant: 0.25,
    ratioA: 0.65,
    ratioB: 0.65,
    borderRatio: 0.45,
    boolA: false,
    boolB: false,
  },
  plowshare: {
    archetype: 'bordered-panel',
    hasBorder: true,
    hasEmblem: true,
    emblemId: 'plowshare',
    variant: 0.3,
    ratioA: 0.25,
    ratioB: 0.5,
    borderRatio: 0.4,
    boolA: false,
    boolB: false,
  },
  'bar-knot': {
    archetype: 'divided-horizontal',
    hasBorder: true,
    hasEmblem: true,
    emblemId: 'bar-knot',
    variant: 0.5,
    ratioA: 0.5,
    ratioB: 0.5,
    borderRatio: 0.4,
    boolA: true,
    boolB: false,
  },
};

// Deterministic standalone reserve seeds for v7 batch generation fallback.
export const V7_RESERVE_SEEDS: readonly V7Seed[] = Array.from({ length: 24 }, (_, i) => ({
  version: 'v7' as const,
  value: `v7:reserve-${i + 1}`,
}));

export type InspectedHistoricFlag = Readonly<{
  design: V4Design;
  construction: SlottedConstruction;
  slot: EmblemSlot;
  motifId: HistoricMotifId;
  inks: FlagInks;
}>;

export type HistoricGenerateOptions = Readonly<{
  /** Optional override for testing reserve fallback paths cleanly. */
  maxAttempts?: number;
}>;

function boxCornerClearance(box: Box, hostPolygon: readonly Point[]): number {
  const corners: Point[] = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x + box.width, box.y + box.height],
    [box.x, box.y + box.height],
  ];
  let minClearance = Infinity;
  for (const corner of corners) {
    if (!pointInPolygon(corner, hostPolygon)) {
      return -1;
    }
    const d = minDistanceToPolygonBoundary(corner, hostPolygon);
    if (d < minClearance) minClearance = d;
  }
  return minClearance;
}

/**
 * Evaluates whether `motifId` matches `slot`'s usable geometry (width, height,
 * aspect ratio, area, centering, and boundary clearance AFTER margins) at canonical 3:2.
 */
export function isHistoricMotifSuitableForSlot(
  motifId: HistoricMotifId,
  slot: EmblemSlot,
): boolean {
  if (
    slot.usableWidth <= 0 ||
    slot.usableHeight <= 0 ||
    slot.usableArea <= 0 ||
    slot.hostPolygon.length < 3
  ) {
    return false;
  }

  const entry = motifCatalog[motifId];
  if (!entry) return false;
  const view = entry.geometry.viewBox;
  const box = fitEmblemInSlot(motifId, slot);
  if (box.width <= 0 || box.height <= 0) return false;

  // Verify upright native aspect ratio preservation.
  const expectedAspect = view.width / view.height;
  const actualAspect = box.width / box.height;
  if (Math.abs(actualAspect - expectedAspect) / expectedAspect > 1e-3) {
    return false;
  }

  const clearance = boxCornerClearance(box, slot.hostPolygon);
  if (clearance <= 0) return false;

  const minSide = Math.min(box.width, box.height);
  const boxArea = box.width * box.height;

  switch (motifId) {
    case 'cinquefoil': {
      // Compact 5-petal silhouette fits even smaller square/intersection/canton/corner/disc/lozenge slots.
      if (!CINQUEFOIL_SLOTS.has(slot.kind)) return false;
      if (slot.usableAspect < 0.55 || slot.usableAspect > 1.85) return false;
      if (minSide < 74) return false;
      if (clearance < 8) return false;
      return true;
    }

    case 'millrind':
    case 'chess-rook': {
      // Taller / vertical-friendly panels with generous height so aperture & forked head stay crisp.
      if (!TALL_PANEL_SLOTS.has(slot.kind)) return false;
      if (slot.usableAspect > 1.85) return false;
      if (slot.usableHeight < 150 || slot.usableWidth < 100) return false;
      if (box.height < 130 || box.width < 75) return false;
      if (clearance < 12) return false;
      return true;
    }

    case 'gothic-quatrefoil': {
      // Centered focal slots only (center disc/lozenge/panel, centered cross hub, centered fess/pale).
      if (!slot.centered || !CENTERED_FOCAL_SLOTS.has(slot.kind)) return false;
      if (slot.usableAspect < 0.55 || slot.usableAspect > 3.6) return false;
      const minRequiredSide = slot.kind === 'cross-hub' ? 84 : 120;
      const minRequiredClearance = slot.kind === 'cross-hub' ? 8 : 12;
      if (minSide < minRequiredSide) return false;
      if (clearance < minRequiredClearance) return false;
      return true;
    }

    case 'plowshare': {
      // Spacious panel with generous post-margin area and breathing room for tall heraldic silhouette.
      if (!SPACIOUS_PANEL_SLOTS.has(slot.kind)) return false;
      if (slot.usableArea < 42_000) return false;
      if (slot.usableWidth < 150 || slot.usableHeight < 150) return false;
      if (box.height < 150 || box.width < 85 || boxArea < 14_000) return false;
      if (clearance < 16) return false;
      return true;
    }

    case 'bar-knot': {
      // Wide horizontal band/stripe/fess/panel where horizontal proportions shine cleanly.
      if (!WIDE_HORIZONTAL_SLOTS.has(slot.kind) || slot.shape !== 'rect') return false;
      if (slot.usableAspect < 1.55) return false;
      if (slot.usableWidth < 320 || slot.usableHeight < 100) return false;
      if (box.width < 205 || box.height < 96) return false;
      if (clearance < 12) return false;
      return true;
    }
  }
}

/**
 * Returns every historic motif suitable for `slot` at canonical 3:2.
 */
export function selectHistoricMotifsForSlot(slot: EmblemSlot): readonly HistoricMotifId[] {
  return HISTORIC_MOTIF_IDS.filter((motifId) => isHistoricMotifSuitableForSlot(motifId, slot));
}

function nextQuad(rng: ReturnType<typeof createRng>): readonly [number, number, number, number] {
  return [rng.nextU32(), rng.nextU32(), rng.nextU32(), rng.nextU32()] as const;
}

function evaluateRecipeCandidate(
  recipe: ConstructionRecipe,
  motifId: HistoricMotifId,
  inkState: readonly [number, number, number, number],
  size: FlagSize,
): InspectedHistoricFlag | null {
  const baseCanon = realizeSlottedConstruction(recipe, CANONICAL_SIZE, motifId);
  if (!baseCanon.slot || !baseCanon.emblem) return null;

  if (!isHistoricMotifSuitableForSlot(motifId, baseCanon.slot)) {
    return null;
  }

  const canonConstruction = placeEmblemInConstruction(baseCanon, motifId);
  if (
    !isConstructionGeometricallyValid(
      canonConstruction,
      CANONICAL_SIZE,
      canonConstruction.hostPolygon,
    )
  ) {
    return null;
  }

  // Verify extreme-aspect (1:4 and 4:1) geometric validity during canonical selection so
  // winning candidate selection never depends on the caller's requested output size.
  for (const extremeSize of [EXTREME_TALL_SIZE, EXTREME_WIDE_SIZE]) {
    const extremeConstruction = realizeSlottedConstruction(recipe, extremeSize, motifId);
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

  const inks = chooseInks(canonConstruction, createRng(inkState));
  if (!inks) return null;

  const bgHex = inks[canonConstruction.emblem!.background];
  const chargeHex = inks.charge;
  if (!bgHex || !chargeHex || contrastRatio(chargeHex, bgHex) < MIN_DETAIL_CONTRAST) {
    return null;
  }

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
    : realizeSlottedConstruction(recipe, size, motifId);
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
    slot: canonConstruction.slot!,
    motifId,
    inks,
    design: {
      flag: targetFlag,
      redundantBorder: hasRedundantBorder(canonConstruction, inks),
      visualSignature,
      compositionId: canonConstruction.id,
      compositionFamily: canonConstruction.family,
      motifIds: [motifId],
      motifFamily: motifCatalog[motifId].family,
    },
  };
}

/**
 * Generates a deterministic v7 historic-motif flag and returns its underlying
 * SlottedConstruction, canonical EmblemSlot, chosen HistoricMotifId, and resolved
 * FlagInks alongside the V4Design for testing and visual auditing.
 */
export async function inspectHistoricFlag(
  seed: V7Seed,
  size: FlagSize,
  options?: HistoricGenerateOptions,
): Promise<InspectedHistoricFlag> {
  if (seed.version !== 'v7' || typeof seed.value !== 'string') {
    throw new TypeError('generateHistoricFlag requires a v7 seed.');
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

  const maxAttempts = options?.maxAttempts ?? MAX_CANDIDATE_ATTEMPTS;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 0) {
    throw new RangeError(`maxAttempts must be a non-negative integer, got ${maxAttempts}`);
  }

  const masterRng = createRng(await seedState(seed));
  // Deterministic target historic motif driven solely by V7Seed -> uniform reachability
  // across all 6 historic motifs and size-invariant motif identity across 3:2, 1:4, and 4:1.
  const targetMotif = masterRng.pick(HISTORIC_MOTIF_IDS);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const geoState = nextQuad(masterRng);
    const inkState = nextQuad(masterRng);
    const recipe = sampleSlottedRecipe(createRng(geoState), HISTORIC_ARCHETYPES);
    const result = evaluateRecipeCandidate(recipe, targetMotif, inkState, size);
    if (result) return result;
  }

  // Deterministic reserve fallback pass 1: seeded RNG reserve states targeting the same motif.
  const start = masterRng.nextInt(RESERVE_STATES.length);
  for (let offset = 0; offset < RESERVE_STATES.length; offset++) {
    const geoState = RESERVE_STATES[(start + offset) % RESERVE_STATES.length];
    const inkState = RESERVE_STATES[(start + offset + 5) % RESERVE_STATES.length];
    const recipe = sampleSlottedRecipe(createRng(geoState), HISTORIC_ARCHETYPES);
    const result = evaluateRecipeCandidate(recipe, targetMotif, inkState, size);
    if (result) return result;
  }

  // Deterministic reserve fallback pass 2: vetted motif-specific recipe through every gate.
  const vettedRecipe = VETTED_RESERVE_RECIPES[targetMotif];
  for (let offset = 0; offset < RESERVE_STATES.length; offset++) {
    const inkState = RESERVE_STATES[(start + offset) % RESERVE_STATES.length];
    const result = evaluateRecipeCandidate(vettedRecipe, targetMotif, inkState, size);
    if (result) return result;
  }

  throw new Error(`Failed to construct a valid v7 historic flag for seed "${seed.value}".`);
}

/**
 * Deterministic v7 historic-motif flag generator reusing v6's shared-axis geometry,
 * post-sRGB neighborhood ink selection, and national-pattern rejection with
 * slot-aware placement across the 6 historic motifs.
 */
export async function generateHistoricFlag(seed: V7Seed, size: FlagSize): Promise<V4Design> {
  return (await inspectHistoricFlag(seed, size)).design;
}
