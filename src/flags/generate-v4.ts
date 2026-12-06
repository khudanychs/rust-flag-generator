import { contrastRatio } from './compositions/colors.ts';
import type { V3Design } from './generate-v3.ts';
import { Xoshiro128StarStar, seedState, type V4Seed } from './seed.ts';
import { motifCatalog } from './symbols.ts';
import type { Box, FlagDesign, FlagLayer, FlagSize, Point, SymbolFamily, SymbolId } from './types.ts';
import {
  V4_COMPOSITIONS,
  type V4Composition,
  type V4Layout,
  type V4LayoutRecipe,
} from './v4/compositions.ts';
import { matchesNationalPattern } from './v4/national-patterns.ts';
import {
  createV4Palette,
  isValidV4Palette,
  type V4ColorCount,
  type V4ColorRole,
  type V4Palette,
} from './v4/palette.ts';
import { createVisualSignature, type V4VisualSignature } from './v4/quality.ts';

export type V4Design = V3Design & Readonly<{
  visualSignature: V4VisualSignature;
  /** Semantic border audit available for v6/v7 candidate selection. */
  redundantBorder?: boolean;
}>;

export type V4CandidateRejectionContext = Readonly<{
  attempt: number;
  isReserve: boolean;
  design: FlagDesign;
  visualSignature: V4VisualSignature;
  compositionId: string;
  compositionFamily: string;
  colorCount: V4ColorCount;
}>;

export type GenerateV4Options = Readonly<{
  maxAttempts?: number;
  isCandidateRejected?: (context: V4CandidateRejectionContext) => boolean;
}>;

const CANONICAL_EVAL_SIZE: FlagSize = { width: 768, height: 512 };
const MAX_GENERATION_ATTEMPTS = 16;
const MAX_RESERVE_ATTEMPTS = 32;
const BOUNDS_TOLERANCE = 0.05;
const SYMBOL_EDGE_MARGIN = 1;
const MIN_CANONICAL_SYMBOL_MAJOR = 32;
const MIN_CANONICAL_SYMBOL_MINOR = 18;
const MIN_SYMBOL_CONTRAST = 3.0;
const DENSE_VISIBLE_GRID_COLS = 96;
const DENSE_VISIBLE_GRID_ROWS = 64;

// Within any family that has both motif-bearing and motif-less compositions at a given
// colorCount, steer sampling toward motif-bearing layouts so plain templates stay ~16% overall.
const MOTIF_COMPOSITION_WEIGHT = 0.82;

export const V4_COLOR_COUNT_WEIGHTS: readonly (readonly [V4ColorCount, number])[] = [
  [2, 0.42],
  [3, 0.45],
  [4, 0.11],
  [5, 0.02],
];

type EligibleFamilyGroup = Readonly<{
  family: string;
  compositions: readonly V4Composition[];
  motifCompositions: readonly V4Composition[];
  plainCompositions: readonly V4Composition[];
}>;

const COMPOSITIONS_BY_ID: ReadonlyMap<string, V4Composition> = new Map(
  V4_COMPOSITIONS.map((comp) => [comp.id, comp]),
);

const ELIGIBLE_FAMILY_GROUPS: Readonly<Record<V4ColorCount, readonly EligibleFamilyGroup[]>> = {
  2: buildFamilyGroups(2),
  3: buildFamilyGroups(3),
  4: buildFamilyGroups(4),
  5: buildFamilyGroups(5),
};

// Curated fallback compositions and non-national palettes used only if both primary
// and RNG-driven reserve searches fail to yield a compliant candidate.
const STATIC_RESERVE_COMPOSITION_IDS: Readonly<Record<V4ColorCount, readonly string[]>> = {
  2: ['bordered-plain', 'divided-quartered', 'diagonal-bend-plain'],
  3: ['divided-quartered', 'wedge-hoist-motif', 'bordered-center-motif'],
  4: ['bordered-center-motif', 'diagonal-bend-motif', 'canton-emblem-motif'],
  5: ['bordered-center-motif', 'hoist-pillar-motif', 'saltire-lozenge-motif'],
};

const STATIC_RESERVE_PALETTES: readonly Readonly<Record<V4ColorRole, string>>[] = [
  {
    field: '#0f766e',
    secondary: '#f8fafc',
    motif: '#0f172a',
    accent: '#f59e0b',
    trim: '#1e293b',
  },
  {
    field: '#312e81',
    secondary: '#fef3c7',
    motif: '#be123c',
    accent: '#0d9488',
    trim: '#0f172a',
  },
];

function isMotifComposition(comp: V4Composition, colorCount: V4ColorCount): boolean {
  const probeRng = new Xoshiro128StarStar([0x12345678, 0x9abcdef0, 0x0fedcba9, 0x87654321]);
  const layout = comp.sample(colorCount, probeRng)(CANONICAL_EVAL_SIZE);
  return layout.shapes.some((shape) => shape.kind === 'symbol');
}

function buildFamilyGroups(colorCount: V4ColorCount): readonly EligibleFamilyGroup[] {
  const byFamily = new Map<
    string,
    { compositions: V4Composition[]; motifCompositions: V4Composition[]; plainCompositions: V4Composition[] }
  >();
  for (const comp of V4_COMPOSITIONS) {
    if (!comp.colorCounts.includes(colorCount)) continue;
    let entry = byFamily.get(comp.family);
    if (!entry) {
      entry = { compositions: [], motifCompositions: [], plainCompositions: [] };
      byFamily.set(comp.family, entry);
    }
    entry.compositions.push(comp);
    if (isMotifComposition(comp, colorCount)) {
      entry.motifCompositions.push(comp);
    } else {
      entry.plainCompositions.push(comp);
    }
  }
  return Array.from(byFamily, ([family, entry]) => ({
    family,
    compositions: entry.compositions,
    motifCompositions: entry.motifCompositions,
    plainCompositions: entry.plainCompositions,
  }));
}

function normalizeV4SeedValue(seed: V4Seed): string {
  return seed.value.startsWith('v4:') ? seed.value : `v4:${seed.value}`;
}

function makeDomainSeed(normalizedSeedValue: string, domain: string): V4Seed {
  return {
    version: 'v4',
    value: `v4:generate-v4:${domain}|${normalizedSeedValue}`,
  };
}

function sampleColorCount(rng: Xoshiro128StarStar): V4ColorCount {
  const roll = rng.nextFloat();
  let cumulative = 0;
  for (const [count, weight] of V4_COLOR_COUNT_WEIGHTS) {
    cumulative += weight;
    if (roll < cumulative) {
      return count;
    }
  }
  return 5;
}

function pickBalancedComposition(
  colorCount: V4ColorCount,
  rng: Xoshiro128StarStar,
): V4Composition {
  const groups = ELIGIBLE_FAMILY_GROUPS[colorCount];
  const group = rng.pick(groups);
  if (group.motifCompositions.length > 0 && group.plainCompositions.length > 0) {
    const pool = rng.chance(MOTIF_COMPOSITION_WEIGHT)
      ? group.motifCompositions
      : group.plainCompositions;
    return rng.pick(pool);
  }
  return rng.pick(group.compositions);
}

function realizeLayoutLayers(layout: V4Layout, palette: V4Palette): FlagDesign {
  const layers: FlagLayer[] = layout.shapes.map((shape): FlagLayer => {
    const fill = palette[shape.role];
    if (!fill) {
      throw new Error(`Missing palette color for role "${shape.role}" in ${layout.compositionId}`);
    }
    switch (shape.kind) {
      case 'rect':
        return { kind: 'rect', box: shape.box, fill };
      case 'polygon':
        return { kind: 'polygon', points: shape.points, fill };
      case 'circle':
        return { kind: 'circle', center: shape.center, radius: shape.radius, fill };
      case 'symbol':
        return { kind: 'symbol', id: shape.id, box: shape.box, fill };
    }
  });
  return {
    size: { width: layout.size.width, height: layout.size.height },
    layers,
  };
}

function pointInPolygon(px: number, py: number, pts: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersects =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInBox(px: number, py: number, box: Box, tol: number): boolean {
  return (
    px >= box.x - tol &&
    px <= box.x + box.width + tol &&
    py >= box.y - tol &&
    py <= box.y + box.height + tol
  );
}

function hitsLayer(px: number, py: number, layer: FlagLayer, tol = 0): boolean {
  switch (layer.kind) {
    case 'rect':
      return pointInBox(px, py, layer.box, tol);
    case 'circle':
      return Math.hypot(px - layer.center[0], py - layer.center[1]) <= layer.radius + tol;
    case 'polygon':
      return pointInPolygon(px, py, layer.points);
    case 'symbol':
      return pointInBox(px, py, layer.box, tol);
  }
}

function findDirectBackgroundColor(layers: readonly FlagLayer[], symbolIndex: number): string | null {
  const sym = layers[symbolIndex];
  if (!sym || sym.kind !== 'symbol') return null;
  const cx = sym.box.x + sym.box.width * 0.5;
  const cy = sym.box.y + sym.box.height * 0.5;
  for (let i = symbolIndex - 1; i >= 0; i--) {
    const candidate = layers[i];
    if (candidate.kind === 'symbol') continue;
    if (hitsLayer(cx, cy, candidate, 0.01)) {
      return candidate.fill;
    }
  }
  return null;
}

function hasValidCanonicalGeometry(design: FlagDesign): boolean {
  const { width: w, height: h } = design.size;
  for (let i = 0; i < design.layers.length; i++) {
    const layer = design.layers[i];
    switch (layer.kind) {
      case 'rect':
        if (
          layer.box.width <= 0 ||
          layer.box.height <= 0 ||
          layer.box.x < -BOUNDS_TOLERANCE ||
          layer.box.y < -BOUNDS_TOLERANCE ||
          layer.box.x + layer.box.width > w + BOUNDS_TOLERANCE ||
          layer.box.y + layer.box.height > h + BOUNDS_TOLERANCE
        ) {
          return false;
        }
        break;
      case 'circle':
        if (
          layer.radius <= 0 ||
          !Number.isFinite(layer.center[0]) ||
          !Number.isFinite(layer.center[1]) ||
          layer.center[0] - layer.radius < -BOUNDS_TOLERANCE ||
          layer.center[1] - layer.radius < -BOUNDS_TOLERANCE ||
          layer.center[0] + layer.radius > w + BOUNDS_TOLERANCE ||
          layer.center[1] + layer.radius > h + BOUNDS_TOLERANCE
        ) {
          return false;
        }
        break;
      case 'polygon':
        if (layer.points.length < 3) return false;
        for (const [px, py] of layer.points) {
          if (
            !Number.isFinite(px) ||
            !Number.isFinite(py) ||
            px < -BOUNDS_TOLERANCE ||
            py < -BOUNDS_TOLERANCE ||
            px > w + BOUNDS_TOLERANCE ||
            py > h + BOUNDS_TOLERANCE
          ) {
            return false;
          }
        }
        break;
      case 'symbol': {
        if (
          layer.box.width <= 0 ||
          layer.box.height <= 0 ||
          layer.box.x < SYMBOL_EDGE_MARGIN - BOUNDS_TOLERANCE ||
          layer.box.y < SYMBOL_EDGE_MARGIN - BOUNDS_TOLERANCE ||
          layer.box.x + layer.box.width > w - SYMBOL_EDGE_MARGIN + BOUNDS_TOLERANCE ||
          layer.box.y + layer.box.height > h - SYMBOL_EDGE_MARGIN + BOUNDS_TOLERANCE
        ) {
          return false;
        }
        const major = Math.max(layer.box.width, layer.box.height);
        const minor = Math.min(layer.box.width, layer.box.height);
        if (major < MIN_CANONICAL_SYMBOL_MAJOR || minor < MIN_CANONICAL_SYMBOL_MINOR) {
          return false;
        }
        const bg = findDirectBackgroundColor(design.layers, i);
        if (!bg || contrastRatio(layer.fill, bg) < MIN_SYMBOL_CONTRAST) {
          return false;
        }
        break;
      }
    }
  }
  return true;
}

function countDenseVisibleColors(design: FlagDesign): number {
  const { width: w, height: h } = design.size;
  const visible = new Set<string>();

  for (let i = 0; i < design.layers.length; i++) {
    const layer = design.layers[i];
    if (layer.kind !== 'symbol') continue;
    const cx = layer.box.x + layer.box.width * 0.5;
    const cy = layer.box.y + layer.box.height * 0.5;
    let occluded = false;
    for (let j = i + 1; j < design.layers.length; j++) {
      if (hitsLayer(cx, cy, design.layers[j])) {
        occluded = true;
        break;
      }
    }
    if (!occluded) {
      visible.add(layer.fill.toLowerCase());
    }
  }

  for (let r = 0; r < DENSE_VISIBLE_GRID_ROWS; r++) {
    const py = ((r + 0.5) / DENSE_VISIBLE_GRID_ROWS) * h;
    for (let c = 0; c < DENSE_VISIBLE_GRID_COLS; c++) {
      const px = ((c + 0.5) / DENSE_VISIBLE_GRID_COLS) * w;
      for (let k = design.layers.length - 1; k >= 0; k--) {
        const layer = design.layers[k];
        if (layer.kind === 'symbol') continue;
        if (hitsLayer(px, py, layer)) {
          visible.add(layer.fill.toLowerCase());
          break;
        }
      }
    }
  }

  return visible.size;
}

function hasExactVisibleColorCount(
  design: FlagDesign,
  signature: V4VisualSignature,
  expectedCount: V4ColorCount,
): boolean {
  const sigColors = new Set<string>();
  for (const sample of signature.fieldSamples) {
    sigColors.add(sample.toLowerCase());
  }
  for (const motif of signature.motifs) {
    sigColors.add(motif.fill.toLowerCase());
  }
  if (sigColors.size === expectedCount) {
    return true;
  }
  if (sigColors.size > expectedCount) {
    return false;
  }
  // Thin fimbriation/trim bands can fall between 24x16 signature sample points;
  // fall back to a denser grid check only in that ~3% edge case.
  return countDenseVisibleColors(design) === expectedCount;
}

type EvaluatedCandidate = Readonly<{
  recipe: V4LayoutRecipe;
  canonicalLayout: V4Layout;
  canonicalDesign: FlagDesign;
  palette: V4Palette;
  visualSignature: V4VisualSignature;
}>;

function evaluateCandidate(
  recipe: V4LayoutRecipe,
  palette: V4Palette,
  targetColorCount: V4ColorCount,
  attempt: number,
  isReserve: boolean,
  options?: GenerateV4Options,
): EvaluatedCandidate | null {
  const canonicalLayout = recipe(CANONICAL_EVAL_SIZE);
  if (canonicalLayout.palette.roles.length !== targetColorCount) {
    return null;
  }
  if (!isValidV4Palette(palette, canonicalLayout.palette)) {
    return null;
  }

  const canonicalDesign = realizeLayoutLayers(canonicalLayout, palette);
  if (!hasValidCanonicalGeometry(canonicalDesign)) {
    return null;
  }

  const visualSignature = createVisualSignature(canonicalDesign);
  if (matchesNationalPattern(visualSignature)) {
    return null;
  }

  if (!hasExactVisibleColorCount(canonicalDesign, visualSignature, targetColorCount)) {
    return null;
  }

  if (
    options?.isCandidateRejected?.({
      attempt,
      isReserve,
      design: canonicalDesign,
      visualSignature,
      compositionId: canonicalLayout.compositionId,
      compositionFamily: canonicalLayout.family,
      colorCount: targetColorCount,
    })
  ) {
    return null;
  }

  return {
    recipe,
    canonicalLayout,
    canonicalDesign,
    palette,
    visualSignature,
  };
}

function buildV4Design(
  candidate: EvaluatedCandidate,
  targetSize: FlagSize,
): V4Design {
  const isCanonicalSize =
    targetSize.width === CANONICAL_EVAL_SIZE.width &&
    targetSize.height === CANONICAL_EVAL_SIZE.height;
  const outputLayout = isCanonicalSize
    ? candidate.canonicalLayout
    : candidate.recipe(targetSize);
  const outputFlag = isCanonicalSize
    ? candidate.canonicalDesign
    : realizeLayoutLayers(outputLayout, candidate.palette);

  const motifIds: SymbolId[] = [];
  const seenMotifs = new Set<SymbolId>();
  for (const shape of outputLayout.shapes) {
    if (shape.kind === 'symbol' && !seenMotifs.has(shape.id)) {
      seenMotifs.add(shape.id);
      motifIds.push(shape.id);
    }
  }
  const motifFamily: SymbolFamily | null =
    motifIds.length > 0 ? motifCatalog[motifIds[0]].family : null;

  return {
    flag: outputFlag,
    compositionFamily: outputLayout.family,
    compositionId: outputLayout.compositionId,
    motifIds,
    motifFamily,
    visualSignature: candidate.visualSignature,
  };
}

async function selectReserveCandidate(
  normalizedSeed: string,
  targetColorCount: V4ColorCount,
  options?: GenerateV4Options,
): Promise<EvaluatedCandidate> {
  const reserveState = await seedState(makeDomainSeed(normalizedSeed, 'reserve'));
  const reserveRng = new Xoshiro128StarStar(reserveState);
  const reservePaletteRng = new Xoshiro128StarStar([
    reserveState[0] ^ 0x517cc1b7,
    reserveState[1] ^ 0x27220a95,
    reserveState[2] ^ 0x9e3779b9,
    reserveState[3] ^ 0x85ebca6b,
  ]);

  for (let attempt = 0; attempt < MAX_RESERVE_ATTEMPTS; attempt++) {
    const comp = pickBalancedComposition(targetColorCount, reserveRng);
    const recipe = comp.sample(targetColorCount, reserveRng);
    const canonicalLayout = recipe(CANONICAL_EVAL_SIZE);
    const palette = createV4Palette(canonicalLayout.palette, reservePaletteRng);
    const evaluated = evaluateCandidate(
      recipe,
      palette,
      targetColorCount,
      attempt,
      true,
      options,
    );
    if (evaluated) {
      return evaluated;
    }
  }

  // Deterministic static reserve fallback if RNG-driven reserve attempts all fail.
  const staticCompIds = STATIC_RESERVE_COMPOSITION_IDS[targetColorCount];
  const staticRng = new Xoshiro128StarStar([0x13579bdf, 0x2468ace0, 0x369cf012, 0x48c01357]);
  for (let i = 0; i < staticCompIds.length; i++) {
    const comp = COMPOSITIONS_BY_ID.get(staticCompIds[i]);
    if (!comp || !comp.colorCounts.includes(targetColorCount)) continue;
    const recipe = comp.sample(targetColorCount, staticRng);
    for (const staticPalette of STATIC_RESERVE_PALETTES) {
      const evaluated = evaluateCandidate(
        recipe,
        staticPalette,
        targetColorCount,
        MAX_RESERVE_ATTEMPTS + i,
        true,
        options,
      );
      if (evaluated) {
        return evaluated;
      }
    }
  }

  throw new Error(`Failed to generate a valid v4 flag design for seed "${normalizedSeed}".`);
}

/**
 * Generates a deterministic, aspect-ratio-invariant v4 flag design with
 * independent seed streams, family balancing, OKLCH palette contrast,
 * national-pattern rejection, and canonical 3:2 visual signature.
 */
export async function generateFlagV4(
  seed: V4Seed,
  size: FlagSize,
  options?: GenerateV4Options,
): Promise<V4Design> {
  if (!seed || seed.version !== 'v4' || typeof seed.value !== 'string') {
    throw new TypeError('generateFlagV4 requires a v4 seed.');
  }
  if (
    !Number.isFinite(size.width) ||
    size.width <= 0 ||
    !Number.isFinite(size.height) ||
    size.height <= 0
  ) {
    throw new RangeError(
      `FlagSize dimensions must be finite positive numbers, got ${size.width}x${size.height}`,
    );
  }
  const maxAttempts = options?.maxAttempts ?? MAX_GENERATION_ATTEMPTS;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 0) {
    throw new RangeError(`maxAttempts must be a non-negative integer, got ${maxAttempts}`);
  }

  const normalizedSeed = normalizeV4SeedValue(seed);
  const [colorCountState, compositionState, paletteState] = await Promise.all([
    seedState(makeDomainSeed(normalizedSeed, 'color-count')),
    seedState(makeDomainSeed(normalizedSeed, 'composition')),
    seedState(makeDomainSeed(normalizedSeed, 'palette')),
  ]);

  const colorCountRng = new Xoshiro128StarStar(colorCountState);
  const compositionRng = new Xoshiro128StarStar(compositionState);
  const paletteRng = new Xoshiro128StarStar(paletteState);

  const targetColorCount = sampleColorCount(colorCountRng);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const comp = pickBalancedComposition(targetColorCount, compositionRng);
    const recipe = comp.sample(targetColorCount, compositionRng);
    const canonicalLayout = recipe(CANONICAL_EVAL_SIZE);
    const palette = createV4Palette(canonicalLayout.palette, paletteRng);
    const evaluated = evaluateCandidate(
      recipe,
      palette,
      targetColorCount,
      attempt,
      false,
      options,
    );
    if (evaluated) {
      return buildV4Design(evaluated, size);
    }
  }

  const reserve = await selectReserveCandidate(normalizedSeed, targetColorCount, options);
  return buildV4Design(reserve, size);
}
