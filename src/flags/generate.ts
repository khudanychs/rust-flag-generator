import type { FlagDesign, FlagSize, SymbolId } from './types.ts';
import { Xoshiro128StarStar, seedState, type Seed } from './seed.ts';
import {
  V2_PALETTES,
  resolveV2Colors,
  type V2CompositionKind,
} from './v2/colors.ts';
import { realizeV2Design, type V2DesignSpec } from './v2/geometry.ts';

const MOTIFS: readonly SymbolId[] = [
  'star',
  'crescent',
  'sun',
  'mountain',
  'fleur-de-lis',
  'rose',
  'eagle',
];

const COMPOSITIONS: readonly V2CompositionKind[] = [
  'center_disc',
  'canton',
  'chevron',
  'nordic_cross',
  'diagonal_split',
  'triband',
  'hoist_pillar',
  'diamond_center',
];

function buildDesignSpec(state: readonly [number, number, number, number]): V2DesignSpec {
  const rng = new Xoshiro128StarStar(state);

  const composition = rng.pick(COMPOSITIONS);
  const motif = rng.pick(MOTIFS);
  const paletteIndex = rng.nextInt(V2_PALETTES.length);
  const permOffset = rng.nextInt(6);
  const variant = rng.nextInt(4);

  let starGroupCount: 1 | 3 | 5 = 1;
  if (motif === 'star') {
    const roll = rng.nextInt(5);
    if (roll === 0 || roll === 1) {
      starGroupCount = 3;
    } else if (roll === 2) {
      starGroupCount = 5;
    }
  }

  const colors = resolveV2Colors(paletteIndex, permOffset, composition, variant);

  return {
    composition,
    motif,
    starGroupCount,
    variant,
    colors,
  };
}

/**
 * Generates a deterministic, aspect-ratio-adaptive v2 FlagDesign from a v2 seed.
 * Same seed preserves motif, composition, and palette across sessions and sizes.
 */
export async function generateFlag(
  seed: Extract<Seed, { version: 'v2' }>,
  size: FlagSize,
): Promise<FlagDesign> {
  if (!Number.isFinite(size.width) || size.width <= 0 || !Number.isFinite(size.height) || size.height <= 0) {
    throw new RangeError(`FlagSize dimensions must be finite positive numbers, got ${size.width}x${size.height}`);
  }

  const state = await seedState(seed);
  const spec = buildDesignSpec(state);
  return realizeV2Design(spec, size);
}
