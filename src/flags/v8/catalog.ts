import { createRng, type Xoshiro128StarStar } from '../seed.ts';
import { motifCatalog } from '../symbols.ts';
import type {
  Box,
  Point,
  SymbolFamily,
  SymbolGeometry,
  SymbolId,
} from '../types.ts';
import {
  fitEmblemInSlot,
  minDistanceToPolygonBoundary,
  pointInPolygon,
  realizeSlottedConstruction,
  sampleSlottedRecipe,
  type ConstructionArchetype,
  type EmblemSlot,
  type EmblemSlotKind,
} from '../v6/geometry.ts';

/**
 * Single source of truth for the 64 approved active v8 symbol IDs
 * (42 regular from v6, 3 historic from v7, 19 expanded from the 130-symbol catalog).
 */
export type ApprovedSymbolId =
  | 'star'
  | 'crescent'
  | 'sun'
  | 'fleur-de-lis'
  | 'rose'
  | 'eagle'
  | 'snowflake'
  | 'cyclone'
  | 'maple-leaf'
  | 'olive-branch'
  | 'wheat-sheaf'
  | 'lotus'
  | 'acorn'
  | 'cactus'
  | 'tulip'
  | 'clover'
  | 'dove'
  | 'swan'
  | 'raven'
  | 'rooster'
  | 'nautilus'
  | 'comet'
  | 'estoile'
  | 'spiral-galaxy'
  | 'greek-cross'
  | 'maltese-cross'
  | 'cross-pattee'
  | 'cross-fleury'
  | 'cross-potent'
  | 'celtic-cross'
  | 'cross-of-lorraine'
  | 'cross-bottony'
  | 'cross-moline'
  | 'brigid-cross'
  | 'sickle'
  | 'wheel'
  | 'axe'
  | 'pickaxe'
  | 'gear'
  | 'key'
  | 'scales'
  | 'shears'
  | 'anchor'
  | 'compass-rose'
  | 'sextant'
  | 'astrolabe'
  | 'tower'
  | 'gate'
  | 'bridge'
  | 'column'
  | 'obelisk'
  | 'dome'
  | 'pyramid'
  | 'aqueduct'
  | 'crown'
  | 'shield'
  | 'sword'
  | 'chalice'
  | 'torch'
  | 'gonfalon'
  | 'trident'
  | 'cinquefoil'
  | 'gothic-quatrefoil'
  | 'bar-knot';

export const APPROVED_SYMBOL_IDS: readonly ApprovedSymbolId[] = [
  'star',
  'crescent',
  'sun',
  'fleur-de-lis',
  'rose',
  'eagle',
  'snowflake',
  'cyclone',
  'maple-leaf',
  'olive-branch',
  'wheat-sheaf',
  'lotus',
  'acorn',
  'cactus',
  'tulip',
  'clover',
  'dove',
  'swan',
  'raven',
  'rooster',
  'nautilus',
  'comet',
  'estoile',
  'spiral-galaxy',
  'greek-cross',
  'maltese-cross',
  'cross-pattee',
  'cross-fleury',
  'cross-potent',
  'celtic-cross',
  'cross-of-lorraine',
  'cross-bottony',
  'cross-moline',
  'brigid-cross',
  'sickle',
  'wheel',
  'axe',
  'pickaxe',
  'gear',
  'key',
  'scales',
  'shears',
  'anchor',
  'compass-rose',
  'sextant',
  'astrolabe',
  'tower',
  'gate',
  'bridge',
  'column',
  'obelisk',
  'dome',
  'pyramid',
  'aqueduct',
  'crown',
  'shield',
  'sword',
  'chalice',
  'torch',
  'gonfalon',
  'trident',
  'cinquefoil',
  'gothic-quatrefoil',
  'bar-knot',
] as const;

export const APPROVED_HISTORIC_SYMBOL_IDS: readonly ApprovedSymbolId[] = [
  'cinquefoil',
  'gothic-quatrefoil',
  'bar-knot',
] as const;

export const APPROVED_EXPANDED_SYMBOL_IDS: readonly ApprovedSymbolId[] = [
  'cyclone',
  'acorn',
  'cactus',
  'rooster',
  'spiral-galaxy',
  'cross-potent',
  'cross-of-lorraine',
  'cross-bottony',
  'brigid-cross',
  'sickle',
  'pickaxe',
  'key',
  'shears',
  'bridge',
  'obelisk',
  'aqueduct',
  'sword',
  'torch',
  'gonfalon',
] as const;

const HISTORIC_SET: ReadonlySet<string> = new Set(APPROVED_HISTORIC_SYMBOL_IDS);
const EXPANDED_SET: ReadonlySet<string> = new Set(APPROVED_EXPANDED_SYMBOL_IDS);

export const APPROVED_REGULAR_SYMBOL_IDS: readonly ApprovedSymbolId[] =
  APPROVED_SYMBOL_IDS.filter((id) => !HISTORIC_SET.has(id) && !EXPANDED_SET.has(id));

export const APPROVED_SYMBOL_ID_SET: ReadonlySet<SymbolId> = new Set<SymbolId>(APPROVED_SYMBOL_IDS);

export function isApprovedSymbolId(id: string): id is ApprovedSymbolId {
  return APPROVED_SYMBOL_ID_SET.has(id as SymbolId);
}

export type ApprovedSymbolSource = 'regular' | 'historic' | 'expanded';
export type SilhouetteProportion = 'very-tall' | 'tall' | 'balanced' | 'wide' | 'very-wide';
export type LegibilityTier = 'bold' | 'medium' | 'intricate';

export type ApprovedSymbolSpec = Readonly<{
  id: ApprovedSymbolId;
  source: ApprovedSymbolSource;
  family: SymbolFamily;
  label: string;
  /** Shared reference to the canonical local SymbolGeometry in motifCatalog (no path duplication). */
  geometry: SymbolGeometry;
  /** Native upright aspect ratio (viewBox.width / viewBox.height). */
  aspectRatio: number;
  /** Silhouette proportion class derived from the symbol's native viewBox aspect ratio. */
  proportion: SilhouetteProportion;
  /** Catalog-audited 32px slot tags from motifCatalog. */
  catalogSlots: readonly ('small' | 'wide' | 'tall' | 'center')[];
  /** 32px legibility tier combining catalog slot audit and silhouette path complexity. */
  legibilityTier: LegibilityTier;
  /** True when the silhouette remains bold inside compact cross/saltire/diagonal hubs. */
  allowCompactHub: boolean;
  /** Minimum canonical (768x512) major dimension (px) to stay legible at 32px flag height. */
  minCanonicalMajorPx: number;
  /** Minimum canonical (768x512) minor dimension (px) to stay legible at 32px flag height. */
  minCanonicalMinorPx: number;
  /** Minimum perpendicular clearance (px at 768x512) from host polygon boundary. */
  minCanonicalClearancePx: number;
  /** Minimum post-margin usable panel width (px at 768x512). */
  minUsableWidthPx: number;
  /** Minimum post-margin usable panel height (px at 768x512). */
  minUsableHeightPx: number;
  /** Allowed slot usableAspect range [min, max] so the silhouette fits panel proportions cleanly. */
  slotAspectRange: readonly [min: number, max: number];
  /** True when the silhouette requires a rectangular horizontal panel rather than a circular/diamond slot. */
  requireRectSlot: boolean;
  /** Geometric path command count measured directly from motifCatalog geometry. */
  pathCommandCount: number;
}>;

const HUB_SLOT_KINDS: ReadonlySet<EmblemSlotKind> = new Set([
  'cross-hub',
  'saltire-hub',
  'diagonal-center',
]);

// High-detail silhouettes whose fine internal negative space requires roomy focal panels at 32px.
const INTRICATE_SYMBOL_IDS: ReadonlySet<ApprovedSymbolId> = new Set(['eagle', 'rose']);

// Symbols tagged 'small' in motifCatalog that still carry dense internal detail (>85 path commands)
// and therefore benefit from panel-scale placement rather than tiny intersection hubs.
const HIGH_DETAIL_SMALL_IDS: ReadonlySet<ApprovedSymbolId> = new Set([
  'snowflake',
  'spiral-galaxy',
]);

function countPathCommands(geometry: SymbolGeometry): number {
  let count = 0;
  for (const path of geometry.paths) {
    const matches = path.d.match(/[a-zA-Z]/g);
    if (matches) count += matches.length;
  }
  return count;
}

function classifyProportion(aspectRatio: number): SilhouetteProportion {
  if (aspectRatio < 0.62) return 'very-tall';
  if (aspectRatio < 0.85) return 'tall';
  if (aspectRatio <= 1.18) return 'balanced';
  if (aspectRatio <= 1.50) return 'wide';
  return 'very-wide';
}

function buildApprovedSymbolSpec(id: ApprovedSymbolId): ApprovedSymbolSpec {
  const entry = motifCatalog[id];
  if (!entry) {
    throw new Error(`Approved symbol "${id}" is missing from motifCatalog.`);
  }
  const { geometry, family, label, slots } = entry;
  const { width, height } = geometry.viewBox;
  const aspectRatio = width / height;
  const proportion = classifyProportion(aspectRatio);
  const pathCommandCount = countPathCommands(geometry);
  const hasSmall = (slots as readonly string[]).includes('small');
  const hasWide = (slots as readonly string[]).includes('wide');
  const hasTall = (slots as readonly string[]).includes('tall');

  const source: ApprovedSymbolSource = HISTORIC_SET.has(id)
    ? 'historic'
    : EXPANDED_SET.has(id)
      ? 'expanded'
      : 'regular';

  const legibilityTier: LegibilityTier = INTRICATE_SYMBOL_IDS.has(id)
    ? 'intricate'
    : hasSmall && !HIGH_DETAIL_SMALL_IDS.has(id)
      ? 'bold'
      : 'medium';

  // Very wide silhouettes (bridge, bar-knot; aspect > 2:1) belong strictly in wide rectangular panels.
  if (proportion === 'very-wide') {
    return {
      id,
      source,
      family,
      label,
      geometry,
      aspectRatio,
      proportion,
      catalogSlots: slots,
      legibilityTier,
      allowCompactHub: false,
      minCanonicalMajorPx: 180,
      minCanonicalMinorPx: 84,
      minCanonicalClearancePx: 10,
      minUsableWidthPx: 180,
      minUsableHeightPx: 84,
      slotAspectRange: [1.45, 6.0],
      requireRectSlot: true,
      pathCommandCount,
    };
  }

  // Intricate silhouettes (eagle, rose) need roomy panels for 32px crispness.
  if (legibilityTier === 'intricate') {
    return {
      id,
      source,
      family,
      label,
      geometry,
      aspectRatio,
      proportion,
      catalogSlots: slots,
      legibilityTier,
      allowCompactHub: false,
      minCanonicalMajorPx: 132,
      minCanonicalMinorPx: 122,
      minCanonicalClearancePx: 12,
      minUsableWidthPx: 132,
      minUsableHeightPx: 128,
      slotAspectRange: [0.65, 3.6],
      requireRectSlot: false,
      pathCommandCount,
    };
  }

  // Very tall narrow silhouettes (torch, shears, key, obelisk, tower, wheat-sheaf, sword, acorn)
  // shine in tall/balanced panels and avoid cramped hubs or skinny horizontal stripes.
  if (proportion === 'very-tall') {
    const isMedium = legibilityTier === 'medium';
    return {
      id,
      source,
      family,
      label,
      geometry,
      aspectRatio,
      proportion,
      catalogSlots: slots,
      legibilityTier,
      allowCompactHub: false,
      minCanonicalMajorPx: isMedium ? 124 : 108,
      minCanonicalMinorPx: isMedium ? 68 : 52,
      minCanonicalClearancePx: isMedium ? 12 : 10,
      minUsableWidthPx: isMedium ? 110 : 96,
      minUsableHeightPx: isMedium ? 128 : 112,
      slotAspectRange: [0.25, 2.1],
      requireRectSlot: false,
      pathCommandCount,
    };
  }

  // Olive branch is a wide-sprawling diagonal spray without 'small' legibility:
  // keep it out of hubs and skinny vertical pillars so leaves read cleanly in spacious panels.
  if (id === 'olive-branch') {
    return {
      id,
      source,
      family,
      label,
      geometry,
      aspectRatio,
      proportion,
      catalogSlots: slots,
      legibilityTier,
      allowCompactHub: false,
      minCanonicalMajorPx: 118,
      minCanonicalMinorPx: 112,
      minCanonicalClearancePx: 12,
      minUsableWidthPx: 145,
      minUsableHeightPx: 115,
      slotAspectRange: [0.80, 4.2],
      requireRectSlot: false,
      pathCommandCount,
    };
  }

  // Moderately tall silhouettes (0.62 <= ar < 0.85), including anchor (0.776).
  if (proportion === 'tall') {
    const isBold = legibilityTier === 'bold';
    // Bold tall silhouettes with ar >= 0.70 (anchor, trident, chalice, sickle, cactus,
    // cross-of-lorraine) stay legible inside roomy cross/saltire intersections.
    const allowCompactHub = isBold && aspectRatio >= 0.70;
    return {
      id,
      source,
      family,
      label,
      geometry,
      aspectRatio,
      proportion,
      catalogSlots: slots,
      legibilityTier,
      allowCompactHub,
      minCanonicalMajorPx: allowCompactHub ? 70 : isBold ? 94 : 118,
      minCanonicalMinorPx: allowCompactHub ? 52 : isBold ? 60 : 76,
      minCanonicalClearancePx: isBold ? 8 : 12,
      minUsableWidthPx: allowCompactHub ? 64 : isBold ? 90 : 108,
      minUsableHeightPx: allowCompactHub ? 64 : isBold ? 96 : 120,
      slotAspectRange: [0.30, isBold ? 2.85 : 2.55],
      requireRectSlot: false,
      pathCommandCount,
    };
  }

  // Moderately wide silhouettes (1.18 < ar <= 1.50): pyramid, crown, swan, aqueduct, dove.
  if (proportion === 'wide') {
    const isBold = legibilityTier === 'bold';
    return {
      id,
      source,
      family,
      label,
      geometry,
      aspectRatio,
      proportion,
      catalogSlots: slots,
      legibilityTier,
      allowCompactHub: isBold,
      minCanonicalMajorPx: isBold ? 70 : 124,
      minCanonicalMinorPx: isBold ? 54 : 94,
      minCanonicalClearancePx: isBold ? 8 : 12,
      minUsableWidthPx: isBold ? 64 : 132,
      minUsableHeightPx: isBold ? 64 : 100,
      slotAspectRange: [0.75, 5.8],
      requireRectSlot: false,
      pathCommandCount,
    };
  }

  // Balanced silhouettes (0.85 <= ar <= 1.18).
  if (legibilityTier === 'bold') {
    const maxAspect = hasWide ? 5.8 : 3.8;
    const minAspect = hasTall ? 0.38 : 0.48;
    return {
      id,
      source,
      family,
      label,
      geometry,
      aspectRatio,
      proportion,
      catalogSlots: slots,
      legibilityTier,
      allowCompactHub: true,
      minCanonicalMajorPx: 68,
      minCanonicalMinorPx: 58,
      minCanonicalClearancePx: 8,
      minUsableWidthPx: 64,
      minUsableHeightPx: 64,
      slotAspectRange: [minAspect, maxAspect],
      requireRectSlot: false,
      pathCommandCount,
    };
  }

  // Medium-tier balanced silhouettes (non-small crosses, compass-rose, sextant, gate, scales,
  // dome, rooster, raven, nautilus, plus high-detail snowflake / spiral-galaxy).
  const isDenseSmall = HIGH_DETAIL_SMALL_IDS.has(id);
  const minAspect = hasTall ? 0.55 : hasWide ? 0.72 : 0.65;
  const maxAspect = hasWide ? 4.4 : 3.8;
  return {
    id,
    source,
    family,
    label,
    geometry,
    aspectRatio,
    proportion,
    catalogSlots: slots,
    legibilityTier,
    allowCompactHub: false,
    minCanonicalMajorPx: isDenseSmall ? 104 : 114,
    minCanonicalMinorPx: isDenseSmall ? 88 : 100,
    minCanonicalClearancePx: 12,
    minUsableWidthPx: isDenseSmall ? 104 : 118,
    minUsableHeightPx: isDenseSmall ? 100 : 110,
    slotAspectRange: [minAspect, maxAspect],
    requireRectSlot: false,
    pathCommandCount,
  };
}

export const APPROVED_SYMBOL_SPECS: Readonly<Record<ApprovedSymbolId, ApprovedSymbolSpec>> =
  Object.freeze(
    Object.fromEntries(
      APPROVED_SYMBOL_IDS.map((id) => [id, buildApprovedSymbolSpec(id)]),
    ) as Record<ApprovedSymbolId, ApprovedSymbolSpec>,
  );

export const APPROVED_SYMBOL_LIST: readonly ApprovedSymbolSpec[] = APPROVED_SYMBOL_IDS.map(
  (id) => APPROVED_SYMBOL_SPECS[id],
);

export const CROSS_APPROVED_SYMBOL_IDS: ReadonlySet<ApprovedSymbolId> = new Set(
  APPROVED_SYMBOL_IDS.filter((id) => APPROVED_SYMBOL_SPECS[id].family === 'crosses'),
);

export const NON_CROSS_APPROVED_SYMBOL_IDS: readonly ApprovedSymbolId[] =
  APPROVED_SYMBOL_IDS.filter((id) => !CROSS_APPROVED_SYMBOL_IDS.has(id));

export function getApprovedSymbolSpec(id: ApprovedSymbolId): ApprovedSymbolSpec {
  return APPROVED_SYMBOL_SPECS[id];
}

/**
 * Measures the minimum distance from any corner of `box` to the boundary of `hostPolygon`,
 * returning -1 if any corner falls outside the polygon.
 */
export function boxCornerClearance(box: Box, hostPolygon: readonly Point[]): number {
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

export type SlotSuitabilityOptions = Readonly<{
  forbidCross?: boolean;
}>;

/**
 * Evaluates whether an approved symbol matches a canonical (768x512) EmblemSlot's
 * usable post-margin space, silhouette proportions, host clearance, and 32px legibility.
 */
export function isApprovedSymbolSuitableForSlot(
  symbolId: ApprovedSymbolId,
  slot: EmblemSlot,
  options?: SlotSuitabilityOptions,
): boolean {
  if (
    slot.usableWidth <= 0 ||
    slot.usableHeight <= 0 ||
    slot.usableArea <= 0 ||
    slot.hostPolygon.length < 3
  ) {
    return false;
  }

  const spec = APPROVED_SYMBOL_SPECS[symbolId];
  if (!spec) return false;
  if (options?.forbidCross && CROSS_APPROVED_SYMBOL_IDS.has(symbolId)) {
    return false;
  }

  const isHub = HUB_SLOT_KINDS.has(slot.kind);
  if (isHub && !spec.allowCompactHub) {
    return false;
  }
  if (spec.requireRectSlot && slot.shape !== 'rect') {
    return false;
  }

  const [minSlotAspect, maxSlotAspect] = spec.slotAspectRange;
  if (slot.usableAspect < minSlotAspect || slot.usableAspect > maxSlotAspect) {
    return false;
  }
  if (slot.usableWidth < spec.minUsableWidthPx || slot.usableHeight < spec.minUsableHeightPx) {
    return false;
  }

  const box = fitEmblemInSlot(symbolId, slot);
  if (box.width <= 0 || box.height <= 0) return false;

  // Verify upright native aspect ratio preservation.
  const actualAspect = box.width / box.height;
  if (Math.abs(actualAspect - spec.aspectRatio) / spec.aspectRatio > 1e-3) {
    return false;
  }

  const majorSide = Math.max(box.width, box.height);
  const minorSide = Math.min(box.width, box.height);
  if (majorSide < spec.minCanonicalMajorPx || minorSide < spec.minCanonicalMinorPx) {
    return false;
  }

  // Guard against a narrow silhouette sitting lost inside an overly wide band (or vice versa).
  const widthFill = box.width / slot.usableWidth;
  const heightFill = box.height / slot.usableHeight;
  if (slot.shape === 'rect') {
    if (widthFill < 0.24 && heightFill < 0.85) return false;
    if (heightFill < 0.34 && widthFill < 0.85) return false;
  }

  const clearance = boxCornerClearance(box, slot.hostPolygon);
  if (clearance < spec.minCanonicalClearancePx) {
    return false;
  }

  return true;
}

/**
 * Returns every approved symbol suitable for `slot` at canonical 3:2.
 */
export function selectSuitableApprovedSymbols(
  slot: EmblemSlot,
  options?: SlotSuitabilityOptions,
): readonly ApprovedSymbolId[] {
  return APPROVED_SYMBOL_IDS.filter((id) =>
    isApprovedSymbolSuitableForSlot(id, slot, options),
  );
}

/**
 * Scores how naturally an already-suitable symbol's proportions fit `slot`.
 * Higher scores favor closer aspect-ratio alignment and fuller post-margin coverage.
 */
export function scoreSymbolSlotAffinity(
  symbolId: ApprovedSymbolId,
  slot: EmblemSlot,
): number {
  const spec = APPROVED_SYMBOL_SPECS[symbolId];
  const box = fitEmblemInSlot(symbolId, slot);
  const aspectRatioDiff = Math.max(
    spec.aspectRatio / slot.usableAspect,
    slot.usableAspect / spec.aspectRatio,
  );
  const aspectScore = 1 / (0.65 + 0.35 * aspectRatioDiff);
  const areaFill = Math.min(1, (box.width * box.height) / Math.max(1, slot.usableArea));
  return aspectScore * (0.72 + 0.48 * areaFill);
}

const SCARCITY_PROBE_ARCHETYPES: readonly ConstructionArchetype[] = [
  'cross-nordic', 'cross-nordic', 'cross-symmetric', 'cross-quartered',
  'wedge-hoist', 'wedge-hoist', 'wedge-chevron', 'wedge-pall', 'wedge-double',
  'diagonal-bend', 'diagonal-bend', 'diagonal-split',
  'saltire-classic', 'saltire-classic', 'saltire-lozenge',
  'divided-horizontal', 'divided-vertical', 'divided-quartered', 'divided-five-band',
  'canton-solid', 'canton-solid', 'canton-solid',
  'bordered-panel', 'bordered-panel',
  'center-lozenge', 'center-disc', 'center-plain',
  'hoist-pillar', 'hoist-pillar', 'hoist-disc',
];

let cachedScarcityWeights: Readonly<Record<ApprovedSymbolId, number>> | null = null;

/**
 * Deterministically derives inverse-opportunity balancing weights across a fixed canonical
 * slot sample so narrow-slot silhouettes (e.g. wide `bar-knot`/`bridge`, intricate `eagle`/`rose`,
 * tall `torch`/`wheat-sheaf`) achieve balanced reachability alongside versatile silhouettes.
 */
function getScarcityWeights(): Readonly<Record<ApprovedSymbolId, number>> {
  if (cachedScarcityWeights) return cachedScarcityWeights;

  const probeRng = createRng([0x7a1c9e31, 0x4f2b8d57, 0x9c6e1a43, 0x2d8f5b69]);
  const canonSize = { width: 768, height: 512 };
  const opportunitySum = new Map<ApprovedSymbolId, number>(
    APPROVED_SYMBOL_IDS.map((id) => [id, 0]),
  );

  for (let i = 0; i < 240; i++) {
    const recipe = sampleSlottedRecipe(probeRng, SCARCITY_PROBE_ARCHETYPES);
    const construction = realizeSlottedConstruction(recipe, canonSize, 'star');
    if (!construction.slot) continue;
    const forbidCross =
      recipe.archetype.startsWith('cross') || recipe.archetype.startsWith('saltire');
    const suitable = selectSuitableApprovedSymbols(construction.slot, { forbidCross });
    if (suitable.length === 0) continue;

    let totalAffinity = 0;
    const affinities = suitable.map((id) => {
      const a = scoreSymbolSlotAffinity(id, construction.slot!);
      totalAffinity += a;
      return [id, a] as const;
    });
    for (const [id, a] of affinities) {
      opportunitySum.set(id, (opportunitySum.get(id) ?? 0) + a / totalAffinity);
    }
  }

  const values = Array.from(opportunitySum.values()).sort((a, b) => a - b);
  const median = values[Math.floor(values.length / 2)] || 1;
  const weights = {} as Record<ApprovedSymbolId, number>;
  for (const id of APPROVED_SYMBOL_IDS) {
    const opp = opportunitySum.get(id) ?? median;
    // Clamp balancing factor so rare-slot silhouettes get fair exposure without dominating any slot.
    weights[id] = Math.max(0.55, Math.min(4.5, median / Math.max(opp, 0.2)));
  }
  cachedScarcityWeights = Object.freeze(weights);
  return cachedScarcityWeights;
}

/**
 * Deterministically picks an approved symbol suited to `slot`'s silhouette proportions,
 * usable post-margin space, and 32px legibility, balancing slot affinity with catalog coverage.
 */
export function pickApprovedSymbolForSlot(
  slot: EmblemSlot,
  rng: Xoshiro128StarStar,
  options?: SlotSuitabilityOptions,
): ApprovedSymbolId | null {
  const suitable = selectSuitableApprovedSymbols(slot, options);
  if (suitable.length === 0) return null;

  const scarcity = getScarcityWeights();

  let totalWeight = 0;
  const weighted: { id: ApprovedSymbolId; weight: number }[] = [];
  for (const id of suitable) {
    const weight = scoreSymbolSlotAffinity(id, slot) * scarcity[id];
    totalWeight += weight;
    weighted.push({ id, weight });
  }

  let threshold = rng.nextFloat() * totalWeight;
  for (const entry of weighted) {
    threshold -= entry.weight;
    if (threshold <= 0) {
      return entry.id;
    }
  }
  return weighted[weighted.length - 1].id;
}
