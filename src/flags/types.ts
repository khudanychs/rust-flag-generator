export type FlagSize = Readonly<{ width: number; height: number }>;

export type Point = readonly [x: number, y: number];

export type Box = Readonly<{ x: number; y: number; width: number; height: number }>;

export type SymbolId =
  | 'star'
  | 'crescent'
  | 'sun'
  | 'mountain'
  | 'fleur-de-lis'
  | 'rose'
  | 'eagle';

export type SymbolPath = Readonly<{ d: string; fillRule: 'nonzero' | 'evenodd' }>;

export type SymbolGeometry = Readonly<{ viewBox: Box; paths: readonly SymbolPath[] }>;

export type SymbolCatalog = Readonly<Record<SymbolId, SymbolGeometry>>;

export type FlagLayer =
  | { kind: 'rect'; box: Box; fill: string }
  | { kind: 'polygon'; points: readonly Point[]; fill: string }
  | { kind: 'circle'; center: Point; radius: number; fill: string }
  | { kind: 'symbol'; id: SymbolId; box: Box; fill: string };

export type FlagDesign = Readonly<{ size: FlagSize; layers: readonly FlagLayer[] }>;

export type LegacyLayout =
  | {
      type: 'horizontal_stripes' | 'vertical_stripes';
      bands: number;
      wideMiddle: boolean;
      colors: string[];
    }
  | { type: 'canton' | 'chevron'; colors: string[] }
  | { type: 'nordic_cross'; thicknessFrac: number; colors: string[] }
  | { type: 'nordic_star'; thicknessFrac: number; starScale: number; colors: string[] }
  | {
      type: 'rising_sun';
      rays: number;
      cxFrac: number;
      cyFrac: number;
      colors: string[];
    };
