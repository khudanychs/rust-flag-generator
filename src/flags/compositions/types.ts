import type { FlagLayer, FlagSize, SymbolId } from '../types.ts';

export type SlotType = 'small' | 'wide' | 'tall' | 'center';

export type CompositionPalette = Readonly<{
  primary: string;
  secondary: string;
  accent: string;
  detail: string;
  motif: string;
  directBg: string;
}>;

export type CompositionRenderParams = Readonly<{
  size: FlagSize;
  variant: number;
  colors: CompositionPalette;
  motifId: SymbolId | null;
}>;

export type CompositionDefinition = Readonly<{
  id: string;
  family: string;
  slotType: SlotType | null;
  requiredColorCount: 2 | 3 | 4;
  directBgRole: 'primary' | 'secondary' | 'accent' | 'detail' | null;
  render: (params: CompositionRenderParams) => readonly FlagLayer[];
}>;

export type ResolveV3Colors = (
  paletteIndex: number,
  permOffset: number,
  comp: CompositionDefinition,
) => CompositionPalette;
