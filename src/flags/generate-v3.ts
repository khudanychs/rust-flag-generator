import {
  V3_COMPOSITIONS,
  V3_PALETTES,
  resolveCompositionColors,
  type CompositionDefinition,
  type CompositionPalette,
  type ResolveV3Colors,
} from './compositions.ts';
import { Xoshiro128StarStar, seedState, type V3Seed } from './seed.ts';
import { motifCatalog } from './symbols.ts';
import type { FlagDesign, FlagSize, SymbolFamily, SymbolId } from './types.ts';

export type { ResolveV3Colors } from './compositions.ts';

export type V3Design = Readonly<{
  flag: FlagDesign;
  compositionFamily: string;
  compositionId: string;
  motifIds: readonly SymbolId[];
  motifFamily: SymbolFamily | null;
}>;

type V3Spec = Readonly<{
  comp: CompositionDefinition;
  motifId: SymbolId | null;
  motifFamily: SymbolFamily | null;
  variant: number;
  colors: CompositionPalette;
}>;

const NO_EMBLEM_COMPOSITIONS = V3_COMPOSITIONS.filter((c) => c.slotType === null);
const EMBLEM_COMPOSITIONS = V3_COMPOSITIONS.filter((c) => c.slotType !== null);

const NO_EMBLEM_PERCENT = 16;

function getCatalogIds(): readonly SymbolId[] {
  return Object.keys(motifCatalog) as SymbolId[];
}

function getCompatibleCompositions(
  slots: readonly ('small' | 'wide' | 'tall' | 'center')[],
): readonly CompositionDefinition[] {
  return EMBLEM_COMPOSITIONS.filter(
    (c) => c.slotType !== null && slots.includes(c.slotType),
  );
}

function buildV3Spec(
  state: readonly [number, number, number, number],
  resolveColors: ResolveV3Colors,
): V3Spec {
  const rng = new Xoshiro128StarStar(state);

  const paletteIndex = rng.nextInt(V3_PALETTES.length);
  const permOffset = rng.nextInt(24);
  const variant = rng.nextInt(4);
  const emblemRoll = rng.nextInt(100);

  let comp: CompositionDefinition;
  let motifId: SymbolId | null = null;
  let motifFamily: SymbolFamily | null = null;

  if (emblemRoll < NO_EMBLEM_PERCENT && NO_EMBLEM_COMPOSITIONS.length > 0) {
    comp = rng.pick(NO_EMBLEM_COMPOSITIONS);
  } else {
    const catalogIds = getCatalogIds();
    motifId = rng.pick(catalogIds);
    const entry = motifCatalog[motifId];
    const compatible = getCompatibleCompositions(entry.slots);
    if (compatible.length === 0) {
      throw new Error(
        `Motif "${motifId}" has no compatible composition for slots [${entry.slots.join(', ')}]`,
      );
    }
    comp = rng.pick(compatible);
    motifFamily = entry.family;
  }

  const colors = resolveColors(paletteIndex, permOffset, comp);

  return {
    comp,
    motifId,
    motifFamily,
    variant,
    colors,
  };
}

function realizeV3Design(spec: V3Spec, size: FlagSize): V3Design {
  const layers = spec.comp.render({
    size,
    variant: spec.variant,
    colors: spec.colors,
    motifId: spec.motifId,
  });

  return {
    flag: {
      size: { width: size.width, height: size.height },
      layers,
    },
    compositionFamily: spec.comp.family,
    compositionId: spec.comp.id,
    motifIds: spec.motifId ? [spec.motifId] : [],
    motifFamily: spec.motifFamily,
  };
}

/**
 * Generates a deterministic, aspect-ratio-adaptive v3 flag design and structural metadata.
 * Preserves composition family, motif, and palette across aspect ratios from 1:4 to 4:1.
 */
export async function generateFlagV3(
  seed: V3Seed,
  size: FlagSize,
  resolveColors: ResolveV3Colors = resolveCompositionColors,
): Promise<V3Design> {
  if (seed.version !== 'v3' || typeof seed.value !== 'string') {
    throw new TypeError('generateFlagV3 requires a v3 seed.');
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

  const state = await seedState(seed);
  const spec = buildV3Spec(state, resolveColors);
  return realizeV3Design(spec, size);
}
