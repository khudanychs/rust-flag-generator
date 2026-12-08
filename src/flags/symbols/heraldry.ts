import type { CatalogEntry, Point, SymbolGeometry, SymbolId } from '../types.ts';

export type FillProbe = Readonly<{ point: Point; expected: 'ink' | 'background' }>;

/**
 * Heraldry motif catalog (12 local monochrome SVG silhouettes).
 */
export const heraldry = {
  'crown': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 105, height: 86.5 },
      paths: [
        {
          d: 'M 12.5 66.5 L 4.5 22.5 L 26.5 44.5 L 33.5 13.5 L 45.5 42.5 L 52.5 10.5 L 59.5 42.5 L 71.5 13.5 L 78.5 44.5 L 100.5 22.5 L 92.5 66.5 Z M 12.5 71.5 L 92.5 71.5 L 92.5 86.5 L 12.5 86.5 Z M 32.7 79 A 4.2 4.2 0 1 1 24.3 79 A 4.2 4.2 0 1 1 32.7 79 Z M 52.5 73.5 L 58 79 L 52.5 84.5 L 47 79 Z M 80.7 79 A 4.2 4.2 0 1 1 72.3 79 A 4.2 4.2 0 1 1 80.7 79 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 11 19.5 A 5.5 5.5 0 1 1 0 19.5 A 5.5 5.5 0 1 1 11 19.5 Z M 39 10.5 A 5.5 5.5 0 1 1 28 10.5 A 5.5 5.5 0 1 1 39 10.5 Z M 59 6.5 A 6.5 6.5 0 1 1 46 6.5 A 6.5 6.5 0 1 1 59 6.5 Z M 77 10.5 A 5.5 5.5 0 1 1 66 10.5 A 5.5 5.5 0 1 1 77 10.5 Z M 105 19.5 A 5.5 5.5 0 1 1 94 19.5 A 5.5 5.5 0 1 1 105 19.5 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Crown',
    slots: ['small', 'wide', 'center'],
    origin: 'original',
  },
  'shield': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 88, height: 100 },
      paths: [
        {
          d: 'M 0 0 L 88 0 L 88 42 C 88 74 66 92 44 100 C 22 92 0 74 0 42 Z M 12 12 L 76 12 L 76 42 C 76 66 59 80 44 87 C 29 80 12 66 12 42 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 10 54 L 44 32 L 78 54 L 78 68 L 44 46 L 10 68 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Shield',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'sword': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 60, height: 101.5 },
      paths: [
        {
          d: 'M 30 0 L 40 14 L 39 69 L 21 69 L 20 14 Z M 27.8 17 L 32.2 17 L 32.2 63 L 27.8 63 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 0 67 L 60 67 L 56 75 L 4 75 Z M 25 75 L 35 75 L 35 90 L 25 90 Z M 37.5 94 A 7.5 7.5 0 1 1 22.5 94 A 7.5 7.5 0 1 1 37.5 94 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Sword',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'helmet': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 78, height: 90 },
      paths: [
        {
          // Upper visor slit stays strictly inside the front contour so evenodd leaves no stray outer shard.
          d: 'M 30 0 C 56 0 70 18 70 40 L 78 48 L 68 58 C 66 68 64 76 72 90 L 0 90 C 8 76 8 64 4 52 C -2 30 6 0 30 0 Z M 38 30 L 66 32 L 64.5 39 L 38 37 Z M 44 46 L 64 48 L 62 53 L 42 51 Z M 8 73 L 63 73 L 61 78 L 6 78 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'heraldry',
    label: 'Knight\'s Helmet',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'chalice': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 72, height: 98 },
      paths: [
        {
          d: 'M 0 0 L 72 0 L 72 6 L 0 6 Z M 2 4 L 70 4 C 70 36 54 54 36 56 C 18 54 2 36 2 4 Z M 31 55 L 41 55 L 43 88 L 29 88 Z M 45 70 A 9 9 0 1 1 27 70 A 9 9 0 1 1 45 70 Z M 12 88 L 60 88 L 68 98 L 4 98 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Chalice',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'hunting-horn': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 86, height: 87 },
      paths: [
        {
          // Consistent CW winding across horn body, mouthpiece, collar, and baldric prevents nonzero knockouts.
          d: 'M 4 47 L 14 45 C 16 57 24 67 38 69 C 54 71 68 61 78 39 L 86 51 C 78 69 64 83 46 85 C 24 87 4 71 4 47 Z M 0 41 L 16 41 L 16 47 L 0 47 Z M 36 65 L 42 65 L 42 87 L 36 87 Z M 16 45 C 16 17 34 3 44 3 C 56 3 68 19 68 45 L 61 47 C 61 24 51 10 44 10 C 36 10 23 21 23 47 Z M 50 6 A 6 6 0 1 1 38 6 A 6 6 0 1 1 50 6 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Hunting Horn',
    slots: ['small', 'wide', 'center'],
    origin: 'original',
  },
  'lyre': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 76, height: 94.82 },
      paths: [
        {
          // Consistent CW winding across soundbox, both arms, crossbar, and strings prevents right-arm knockouts.
          d: 'M 10 66.82 L 66 66.82 C 66 86.82 54 94.82 38 94.82 C 22 94.82 10 86.82 10 66.82 Z M 10 68.82 C -2 52.82 0 32.82 10 16.82 C 14 8.82 8 0.82 0 2.82 C 12 -5.18 24 4.82 18 20.82 C 10 36.82 12 52.82 20 68.82 Z M 66 68.82 L 56 68.82 C 64 52.82 66 36.82 58 20.82 C 52 4.82 64 -5.18 76 2.82 C 68 0.82 62 8.82 66 16.82 C 76 32.82 78 52.82 66 68.82 Z M 12 14.82 L 64 14.82 L 64 21.82 L 12 21.82 Z M 24 20.82 L 26.8 20.82 L 26.8 68.82 L 24 68.82 Z M 32 20.82 L 34.8 20.82 L 34.8 68.82 L 32 68.82 Z M 40 20.82 L 42.8 20.82 L 42.8 68.82 L 40 68.82 Z M 48 20.82 L 50.8 20.82 L 50.8 68.82 L 48 68.82 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Lyre',
    slots: ['tall', 'center'],
    origin: 'original',
  },
  'bell': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 88, height: 100 },
      paths: [
        {
          d: 'M 28 0 L 60 0 L 60 9 L 28 9 Z M 38 8 L 50 8 L 50 16 L 38 16 Z M 26 16 C 26 12 62 12 62 16 C 64 44 70 62 86 78 L 2 78 C 18 62 24 44 26 16 Z M 0 78 L 88 78 L 88 86 L 0 86 Z M 41 84 L 47 84 L 47 92 L 41 92 Z M 51 93 A 7 7 0 1 1 37 93 A 7 7 0 1 1 51 93 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Bell',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'torch': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 44.52, height: 98 },
      paths: [
        {
          d: 'M 14 48 L 28 48 L 25 98 L 17 98 Z M 3 38 L 39 38 L 31 48 L 11 48 Z M 1 34 L 41 34 L 41 39 L 1 39 Z M 6 34 C -5 22 1 10 9 6 C 7 14 11 18 15 18 C 13 8 21 0 25 0 C 23 10 31 14 31 22 C 36 18 39 12 38 6 C 47 14 47 26 36 34 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Torch',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'gonfalon': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 72, height: 100 },
      paths: [
        {
          d: 'M 34 8 L 38 8 L 38 100 L 34 100 Z M 36 0 L 40 10 L 32 10 Z M 4 16 L 68 16 L 68 21 L 4 21 Z M 8 18.5 A 4 4 0 1 1 0 18.5 A 4 4 0 1 1 8 18.5 Z M 72 18.5 A 4 4 0 1 1 64 18.5 A 4 4 0 1 1 72 18.5 Z',
          fillRule: 'nonzero',
        },
        {
          d: 'M 10 21 L 62 21 L 62 86 L 53 68 L 44 86 L 36 68 L 28 86 L 19 68 L 10 86 Z M 24 32 L 48 32 L 48 50 L 36 58 L 24 50 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'heraldry',
    label: 'Gonfalon',
    slots: ['tall', 'center'],
    origin: 'original',
  },
  'trident': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 72, height: 100 },
      paths: [
        {
          // Consistent CW winding across shaft, collar, tines, and outer U-arc eliminates junction knockouts.
          d: 'M 31.5 26 L 40.5 26 L 39.5 100 L 32.5 100 Z M 26 46 L 46 46 L 46 52.5 L 26 52.5 Z M 36 0 L 45 22 L 40 18 L 40 28 L 32 28 L 32 18 L 27 22 Z M 4 26 L 12 26 C 12 39 24 42 36 42 C 48 42 60 39 60 26 L 68 26 C 68 45 53 50 36 50 C 19 50 4 45 4 26 Z M 8 5 L 16 26 L 11.5 22 L 11.5 30 L 4.5 30 L 4.5 22 L 0 26 Z M 64 5 L 72 26 L 67.5 22 L 67.5 30 L 60.5 30 L 60.5 22 L 56 26 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Trident',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'scroll': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 49.89 },
      paths: [
        {
          d: 'M 12 7.5 C 32 -2.5 68 -2.5 88 7.5 C 96 7.5 100 13.5 100 21.5 C 100 29.5 94 35.5 86 35.5 L 86 47.5 C 68 37.5 32 37.5 14 47.5 L 14 35.5 C 6 35.5 0 29.5 0 21.5 C 0 13.5 4 7.5 12 7.5 Z M 14 10.5 L 17 10.5 L 17 37.5 L 14 37.5 Z M 83 10.5 L 86 10.5 L 86 37.5 L 83 37.5 Z M 10.7 21.5 A 3.2 3.2 0 1 1 4.3 21.5 A 3.2 3.2 0 1 1 10.7 21.5 Z M 95.7 21.5 A 3.2 3.2 0 1 1 89.3 21.5 A 3.2 3.2 0 1 1 95.7 21.5 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 14 35.5 C 4 35.5 2 47.5 12 49.5 C 20 51.5 24 45.5 22 39.5 L 14 39.5 Z M 86 35.5 C 96 35.5 98 47.5 88 49.5 C 80 51.5 76 45.5 78 39.5 L 86 39.5 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Scroll',
    slots: ['wide', 'center'],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;

/**
 * Deterministic viewBox fill probes for every repaired motif across the heraldic,
 * navigation, celestial, crosses, and tools modules. Coordinates sit strictly
 * inside repaired joins and preserved openings, away from anti-aliased edges.
 */
const REPAIRED_HERALDIC_PROBES: Readonly<Partial<Record<SymbolId, readonly FillProbe[]>>> = {
  'lyre': [
    { point: [60.5, 18.3], expected: 'ink' },
    { point: [15.5, 18.3], expected: 'ink' },
    { point: [61, 67.8], expected: 'ink' },
    { point: [15, 67.8], expected: 'ink' },
    { point: [29.4, 44], expected: 'background' },
    { point: [37.4, 44], expected: 'background' },
    { point: [45.4, 44], expected: 'background' },
  ],
  'sextant': [
    { point: [27.5, 34.5], expected: 'ink' },
    { point: [48, 39], expected: 'ink' },
    { point: [66.5, 42.5], expected: 'ink' },
    { point: [8.2, 67.5], expected: 'ink' },
    { point: [48, 78.5], expected: 'ink' },
    { point: [87.8, 67.5], expected: 'ink' },
    { point: [48, 22], expected: 'ink' },
    { point: [36, 52], expected: 'background' },
    { point: [68, 58], expected: 'background' },
    { point: [39.5, 29], expected: 'background' },
  ],
  'hunting-horn': [
    { point: [39, 76], expected: 'ink' },
    { point: [9, 46], expected: 'ink' },
    { point: [44, 38], expected: 'background' },
  ],
  'trident': [
    { point: [36, 44], expected: 'ink' },
    { point: [30, 48.5], expected: 'ink' },
    { point: [42, 48.5], expected: 'ink' },
    { point: [8, 28], expected: 'ink' },
    { point: [64, 28], expected: 'ink' },
    { point: [22, 26], expected: 'background' },
    { point: [50, 26], expected: 'background' },
  ],
  'helmet': [
    { point: [52, 34.5], expected: 'background' },
    { point: [67.8, 35.5], expected: 'ink' },
    { point: [71.5, 34.5], expected: 'background' },
    { point: [53, 49.5], expected: 'background' },
  ],
  'compass-rose': [
    { point: [49, 49], expected: 'background' },
    { point: [49, 43.5], expected: 'ink' },
    { point: [46, 36], expected: 'ink' },
    { point: [51.2, 38], expected: 'background' },
    { point: [56.5, 31], expected: 'background' },
  ],
  'sundial': [
    { point: [46, 27], expected: 'ink' },
    { point: [34, 46], expected: 'background' },
    { point: [57, 42], expected: 'background' },
  ],
  'cross-fleury': [
    { point: [50, 22.25], expected: 'ink' },
    { point: [77.75, 50], expected: 'ink' },
    { point: [50, 77.75], expected: 'ink' },
    { point: [22.25, 50], expected: 'ink' },
    { point: [25, 25], expected: 'background' },
  ],
  'scales': [
    { point: [3, 62.6], expected: 'ink' },
    { point: [31, 62.6], expected: 'ink' },
    { point: [69, 62.6], expected: 'ink' },
    { point: [97, 62.6], expected: 'ink' },
    { point: [17, 48], expected: 'background' },
    { point: [83, 48], expected: 'background' },
  ],
};

/**
 * Returns deterministic viewBox fill probes for repaired motifs in the heraldic
 * module group, filtering strictly to points inside the supplied geometry's viewBox.
 */
export function inspectHeraldicGeometry(
  id: SymbolId,
  geometry: SymbolGeometry,
): readonly FillProbe[] {
  const probes = REPAIRED_HERALDIC_PROBES[id];
  if (!probes) {
    return [];
  }
  const { x, y, width, height } = geometry.viewBox;
  return probes.filter(
    ({ point: [px, py] }) => px >= x && px <= x + width && py >= y && py <= y + height,
  );
}
