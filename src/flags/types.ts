import type { motifCatalog } from './symbols.ts';

export type FlagSize = Readonly<{ width: number; height: number }>;

export type Point = readonly [x: number, y: number];

export type Box = Readonly<{ x: number; y: number; width: number; height: number }>;

export type SymbolPath = Readonly<{ d: string; fillRule: 'nonzero' | 'evenodd' }>;

export type SymbolGeometry = Readonly<{ viewBox: Box; paths: readonly SymbolPath[] }>;

export type SymbolFamily =
  | 'celestial'
  | 'crosses'
  | 'weather'
  | 'land-water'
  | 'plants'
  | 'birds'
  | 'land-animals'
  | 'sea-life'
  | 'tools'
  | 'navigation'
  | 'architecture'
  | 'heraldry';

export type CatalogEntry = Readonly<{
  geometry: SymbolGeometry;
  family: SymbolFamily;
  label: string;
  slots: readonly ('small' | 'wide' | 'tall' | 'center')[];
  origin:
    | 'original'
    | Readonly<{
        url: string;
        author: string;
        license: 'CC0-1.0' | 'Public Domain';
        changes: string;
      }>;
}>;

export type LegacySymbolId =
  | 'star'
  | 'crescent'
  | 'sun'
  | 'mountain'
  | 'fleur-de-lis'
  | 'rose'
  | 'eagle';

export type SymbolCatalog = Readonly<Record<string, SymbolGeometry>>;

export type SymbolId = keyof typeof motifCatalog;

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
