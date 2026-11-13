export type {
  SlotType,
  CompositionPalette,
  CompositionRenderParams,
  CompositionDefinition,
  ResolveV3Colors,
} from './compositions/types.ts';

export {
  V3_PALETTES,
  relativeLuminance,
  contrastRatio,
  resolveCompositionColors,
} from './compositions/colors.ts';

export { roundCoord } from './compositions/geometry.ts';

import { dividedCompositions } from './compositions/divided.ts';
import { crossCompositions } from './compositions/cross.ts';
import { saltireCompositions } from './compositions/saltire.ts';
import { cantonCompositions } from './compositions/canton.ts';
import { wedgeCompositions } from './compositions/wedge.ts';
import { diagonalCompositions } from './compositions/diagonal.ts';
import { borderedCompositions } from './compositions/bordered.ts';
import { centerEmblemCompositions } from './compositions/center-emblem.ts';
import { hoistEmblemCompositions } from './compositions/hoist-emblem.ts';
import type { CompositionDefinition } from './compositions/types.ts';

export const V3_COMPOSITIONS: readonly CompositionDefinition[] = [
  ...dividedCompositions,
  ...crossCompositions,
  ...saltireCompositions,
  ...cantonCompositions,
  ...wedgeCompositions,
  ...diagonalCompositions,
  ...borderedCompositions,
  ...centerEmblemCompositions,
  ...hoistEmblemCompositions,
];
