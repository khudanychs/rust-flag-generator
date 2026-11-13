import type { FlagDesign, FlagLayer, SymbolId } from '../types.ts';
import type { V3Seed } from '../seed.ts';
import type { V3Design } from '../generate-v3.ts';

// Diversity caps chosen so any 10-item batch guarantees >= 5 composition families
// and >= 6 distinct main motifs without depending on the requested count (preserving prefixes).
export const MAX_PER_FAMILY = 2;
export const MAX_PER_COMPOSITION = 2;
export const MAX_PER_MOTIF = 1;
export const MAX_NO_MOTIF = 2;

export type CandidateScore = 0 | 1 | 2 | 3 | 4;

export interface CandidateSummary {
  readonly seed: V3Seed;
  readonly evalDesign: V3Design;
  readonly geometryKey: string;
  readonly compositionFamily: string;
  readonly compositionId: string;
  readonly mainMotif: SymbolId | null;
}

export interface DiversityState {
  readonly seenGeometryKeys: Set<string>;
  readonly familyCounts: Map<string, number>;
  readonly compositionCounts: Map<string, number>;
  readonly motifCounts: Map<SymbolId, number>;
  noMotifCount: number;
}

export function createDiversityState(): DiversityState {
  return {
    seenGeometryKeys: new Set<string>(),
    familyCounts: new Map<string, number>(),
    compositionCounts: new Map<string, number>(),
    motifCounts: new Map<SymbolId, number>(),
    noMotifCount: 0,
  };
}

function roundGeom(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function serializeLayerGeometry(layer: FlagLayer): string {
  switch (layer.kind) {
    case 'rect':
      return `r:${roundGeom(layer.box.x)},${roundGeom(layer.box.y)},${roundGeom(layer.box.width)},${roundGeom(layer.box.height)}`;
    case 'polygon':
      return `p:${layer.points.map(([x, y]) => `${roundGeom(x)},${roundGeom(y)}`).join(';')}`;
    case 'circle':
      return `c:${roundGeom(layer.center[0])},${roundGeom(layer.center[1])},${roundGeom(layer.radius)}`;
    case 'symbol':
      return `s:${layer.id}:${roundGeom(layer.box.x)},${roundGeom(layer.box.y)},${roundGeom(layer.box.width)},${roundGeom(layer.box.height)}`;
  }
}

/**
 * Normalizes a FlagDesign by stripping all fill colors so recolored versions
 * of an identical drawing are detected as duplicates.
 */
export function normalizeGeometryKey(design: FlagDesign): string {
  return design.layers.map(serializeLayerGeometry).join('|');
}

export function extractFirstMotif(design: FlagDesign): SymbolId | null {
  for (const layer of design.layers) {
    if (layer.kind === 'symbol') {
      return layer.id;
    }
  }
  return null;
}

export function classifyV2Family(design: FlagDesign): string {
  const baseLayers = design.layers.filter((layer) => layer.kind !== 'symbol');
  const hasCircle = baseLayers.some((layer) => layer.kind === 'circle');
  const rects = baseLayers.filter((layer) => layer.kind === 'rect');
  const polys = baseLayers.filter((layer) => layer.kind === 'polygon');

  if (hasCircle && rects.length >= 3) return 'v2:nordic_cross';
  if (hasCircle) return 'v2:center_disc';
  if (polys.length >= 1 && rects.length === 0) return 'v2:diagonal_split';
  if (polys.some((layer) => layer.kind === 'polygon' && layer.points.length === 4)) {
    return 'v2:diamond_center';
  }
  if (polys.some((layer) => layer.kind === 'polygon' && layer.points.length === 3)) {
    return 'v2:chevron';
  }
  const hasCanton = rects.some(
    (layer) =>
      layer.kind === 'rect' &&
      layer.box.x === 0 &&
      layer.box.y === 0 &&
      layer.box.width < design.size.width * 0.6 &&
      layer.box.height < design.size.height * 0.7,
  );
  if (hasCanton) return 'v2:canton';
  const hasHoistPillar = rects.some(
    (layer) =>
      layer.kind === 'rect' &&
      layer.box.x === 0 &&
      layer.box.y === 0 &&
      Math.abs(layer.box.height - design.size.height) < 1 &&
      layer.box.width < design.size.width * 0.4,
  );
  if (hasHoistPillar) return 'v2:hoist_pillar';
  return 'v2:triband';
}

export function recordDiversity(
  state: DiversityState,
  geometryKey: string,
  compositionFamily: string,
  compositionId: string,
  mainMotif: SymbolId | null,
): void {
  state.seenGeometryKeys.add(geometryKey);
  state.familyCounts.set(compositionFamily, (state.familyCounts.get(compositionFamily) ?? 0) + 1);
  state.compositionCounts.set(compositionId, (state.compositionCounts.get(compositionId) ?? 0) + 1);
  if (mainMotif !== null) {
    state.motifCounts.set(mainMotif, (state.motifCounts.get(mainMotif) ?? 0) + 1);
  } else {
    state.noMotifCount += 1;
  }
}

/**
 * Ranks a candidate against current batch diversity state:
 * - `0`: ineligible (duplicate geometry or exceeds repetition caps)
 * - `4`: best (unused family + unused non-null motif + unused composition)
 * - `3`: unused family + (unused motif or allowed motif-less) + unused composition
 * - `2`: allowed family (< MAX_PER_FAMILY) + unused non-null motif + unused composition
 * - `1`: eligible within all hard diversity caps
 */
export function scoreCandidate(
  candidate: CandidateSummary,
  state: DiversityState,
): CandidateScore {
  if (state.seenGeometryKeys.has(candidate.geometryKey)) {
    return 0;
  }

  const familyCount = state.familyCounts.get(candidate.compositionFamily) ?? 0;
  if (familyCount >= MAX_PER_FAMILY) {
    return 0;
  }

  const compositionCount = state.compositionCounts.get(candidate.compositionId) ?? 0;
  if (compositionCount >= MAX_PER_COMPOSITION) {
    return 0;
  }

  if (candidate.mainMotif !== null) {
    const motifCount = state.motifCounts.get(candidate.mainMotif) ?? 0;
    if (motifCount >= MAX_PER_MOTIF) {
      return 0;
    }
  } else if (state.noMotifCount >= MAX_NO_MOTIF) {
    return 0;
  }

  const unusedFamily = familyCount === 0;
  const unusedComposition = compositionCount === 0;
  const unusedMotif = candidate.mainMotif !== null;

  if (unusedFamily && unusedMotif && unusedComposition) {
    return 4;
  }
  if (unusedFamily && unusedComposition) {
    return 3;
  }
  if (unusedMotif && unusedComposition) {
    return 2;
  }
  return 1;
}
