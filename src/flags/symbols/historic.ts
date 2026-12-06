import type { CatalogEntry } from '../types.ts';

export type HistoricMotifId =
  | 'millrind'
  | 'cinquefoil'
  | 'chess-rook'
  | 'gothic-quatrefoil'
  | 'plowshare'
  | 'bar-knot';

/**
 * Historic heraldic and architectural motif catalog (6 local monochrome SVG silhouettes
 * adapted from verified CC0-1.0 and Public Domain sources documented in ASSET_CREDITS.md).
 */
export const historicMotifs = {
  'millrind': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 160 },
      paths: [
        {
          d: 'M 12 0 L 0 12 C 16.31 23.86 26.57 41.22 30.79 60 L 45.48 60 C 41.34 37.98 30.28 16.92 12 0 Z M 88 0 L 100 12 C 83.69 23.86 73.43 41.22 69.21 60 L 54.52 60 C 58.66 37.98 69.72 16.92 88 0 Z M 12 160 L 0 148 C 16.31 136.14 26.57 118.78 30.79 100 L 45.48 100 C 41.34 122.02 30.28 143.08 12 160 Z M 88 160 L 100 148 C 83.69 136.14 73.43 118.78 69.21 100 L 54.52 100 C 58.66 122.02 69.72 143.08 88 160 Z',
          fillRule: 'nonzero',
        },
        {
          d: 'M 24 56 H 76 V 104 H 24 Z M 34.5 66.5 H 65.5 V 93.5 H 34.5 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'heraldry',
    label: 'Millrind',
    slots: ['small', 'tall', 'center'],
    origin: {
      url: 'https://freesvg.org/mill-rind2',
      author: 'paxed',
      license: 'CC0-1.0',
      changes:
        'Removed XML/Inkscape/RDF metadata, group transforms, and 1px strokes; symmetrized curved arms around center, widened central aperture slightly and preserved arm gap for 32px legibility; normalized to tight 0 0 100 160 viewBox with nonzero arms and evenodd pierced hub.',
    },
  },
  'cinquefoil': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 96.52 },
      paths: [
        {
          d: 'M 44.09 44.34 C 46.35 42.7 35.74 31.05 35.74 19.68 C 35.74 8.57 39.33 3.32 45.8 3.32 C 48.08 3.32 47.9 0 50 0 C 52.1 0 51.92 3.32 54.2 3.32 C 60.67 3.32 64.26 8.57 64.26 19.68 C 64.26 31.05 53.65 42.7 55.91 44.34 C 58.18 45.99 65.98 32.3 76.79 28.79 C 87.36 25.35 93.45 27.14 95.45 33.3 C 96.16 35.46 99.26 34.27 99.91 36.26 C 100.56 38.26 97.35 39.12 98.05 41.28 C 100.05 47.44 96.17 52.47 85.6 55.91 C 74.79 59.42 60.43 52.93 59.57 55.59 C 58.7 58.25 74.13 61.44 80.81 70.64 C 87.34 79.63 87.53 85.98 82.29 89.78 C 80.45 91.12 82.55 93.71 80.85 94.94 C 79.15 96.18 77.34 93.38 75.5 94.72 C 70.26 98.52 64.28 96.39 57.75 87.4 C 51.06 78.2 52.8 62.54 50 62.54 C 47.2 62.54 48.94 78.2 42.25 87.4 C 35.72 96.39 29.74 98.52 24.5 94.72 C 22.66 93.38 20.85 96.18 19.15 94.94 C 17.45 93.71 19.55 91.12 17.71 89.78 C 12.47 85.98 12.66 79.63 19.19 70.64 C 25.87 61.44 41.3 58.25 40.43 55.59 C 39.57 52.93 25.21 59.42 14.4 55.91 C 3.83 52.47 -0.05 47.44 1.95 41.28 C 2.65 39.12 -0.56 38.26 0.09 36.26 C 0.74 34.27 3.84 35.46 4.55 33.3 C 6.55 27.14 12.64 25.35 23.21 28.79 C 34.02 32.3 41.82 45.99 44.09 44.34 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'plants',
    label: 'Cinquefoil',
    slots: ['small', 'wide', 'tall', 'center'],
    origin: {
      url: 'https://freesvg.org/floral-shape',
      author: 'paxed',
      license: 'CC0-1.0',
      changes:
        'Removed XML/Inkscape/RDF metadata, yellow fill, and 1px stroke; regularized 5-fold barbed petal symmetry and slightly narrowed petal swell to widen inter-petal sinuses for crisp 32px legibility; normalized to a single monochrome path (nonzero) with tight 0 0 100 96.52 viewBox.',
    },
  },
  'chess-rook': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 69.42, height: 100 },
      paths: [
        {
          d: 'M 34.71 19.21 C 27.31 5.08 21.18 -0.19 15.84 0 C 9.79 0.22 4.75 7.46 0 16.74 C 7.6 16.85 16.03 12.59 18.96 37.81 L 14.31 37.81 L 14.31 48.41 L 18.97 48.41 C 18.72 59.76 13.88 66.35 7.47 71.29 L 5.9 71.29 L 5.9 100 L 63.52 100 L 63.52 71.29 L 61.95 71.29 C 55.54 66.35 50.7 59.76 50.46 48.41 L 55.11 48.41 L 55.11 37.81 L 50.46 37.81 C 53.39 12.59 61.82 16.85 69.42 16.74 C 64.67 7.46 59.63 0.22 53.58 0 C 48.24 -0.19 42.11 5.08 34.71 19.21 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Heraldic Chess Rook',
    slots: ['small', 'tall', 'center'],
    origin: {
      url: 'https://commons.wikimedia.org/wiki/File:Heraldic_chess_rook.svg',
      author: 'Marnanel',
      license: 'Public Domain',
      changes:
        'Removed yellow fill, strokes, and interior dividing lines; symmetrized the two-pronged forked head and slightly accentuated collar projections into a single bold monochrome silhouette (nonzero); normalized to tight 0 0 69.42 100 viewBox.',
    },
  },
  'gothic-quatrefoil': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
      paths: [
        {
          d: 'M 73.28 26.72 A 23.5 23.5 0 1 1 73.28 73.28 A 23.5 23.5 0 1 1 26.72 73.28 A 23.5 23.5 0 1 1 26.72 26.72 A 23.5 23.5 0 1 1 73.28 26.72 Z M 67.37 32.63 A 18.2 18.2 0 1 1 67.37 67.37 A 18.2 18.2 0 1 1 32.63 67.37 A 18.2 18.2 0 1 1 32.63 32.63 A 18.2 18.2 0 1 1 67.37 32.63 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'architecture',
    label: 'Gothic Quatrefoil',
    slots: ['small', 'wide', 'tall', 'center'],
    origin: {
      url: 'https://commons.wikimedia.org/wiki/File:Quatrefoil-Architectural-alternate.svg',
      author: 'AnonMoos',
      license: 'Public Domain',
      changes:
        'Unified the thin double-ring white-masked circle construction into a single bold architectural quatrefoil band with four inward gothic cusps and true open inner void (evenodd compound arc path, no white fills); normalized to tight 0 0 100 100 viewBox.',
    },
  },
  'plowshare': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 56.97, height: 100 },
      paths: [
        {
          d: 'M 25.07 0.94 C 22.88 2.52 21.13 6.09 19.09 10.84 C 14.68 21.28 4.78 47.06 1.98 55.47 C -0.15 61.79 -0.36 63.47 0.41 67.61 C 1.29 72.34 2.17 73.35 7.3 75.46 C 10.83 76.92 11 77.03 10.99 78.07 C 10.99 79.54 10.29 81.82 9.25 83.67 C 7.25 87.17 6.82 91.76 8.2 94.28 C 9.28 96.14 11.74 98.13 13.57 98.53 C 17.03 99.25 24.22 99.99 27.87 100 C 32.95 100.01 39.66 99.03 41.72 98.02 C 43.74 96.99 45.24 94.8 45.44 92.51 C 45.57 90.8 45.44 90.33 43.27 83.02 C 41.72 77.96 42.19 75.98 44.88 75.85 C 47.07 75.71 50.69 74.25 52.9 72.57 C 56.24 70.1 57.55 66.52 56.73 62.28 C 56.52 61.21 55.3 58.05 53.9 55.11 C 52.55 52.19 50.88 48.4 50.16 46.68 C 49.46 44.95 47.96 41.46 46.86 38.92 C 45.72 36.38 43.79 31.75 42.51 28.68 C 41.26 25.56 38.27 18.45 35.88 12.8 C 31.28 2 30.37 0.46 28.27 0.12 C 27.15 -0.09 26.58 -0.13 25.07 0.94 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Plowshare',
    slots: ['tall', 'center'],
    origin: {
      url: 'https://commons.wikimedia.org/wiki/File:Coa_Illustration_Elements_Tool_Plowshare.svg',
      author: 'Vigil Raber',
      license: 'Public Domain',
      changes:
        'Removed clip-path, group wrappers, and light-gray interior shading layers; converted the Scheibler Armorial outer contour into a single solid bold monochrome silhouette (nonzero) normalized to tight 0 0 56.97 100 viewBox.',
    },
  },
  'bar-knot': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 213.92, height: 100 },
      paths: [
        {
          d: 'M 116.74 29.52 A 22.69 22.69 0 0 0 90.92 33.96 L 78.39 46.49 L 72.5 40.6 L 85.03 28.07 A 31.01 31.01 0 0 1 120.32 22.01 Z M 65.47 59.4 L 52.94 71.93 A 31.01 31.01 0 0 1 17.85 78.08 L 21.38 70.54 A 22.69 22.69 0 0 0 47.06 66.04 L 59.59 53.51 Z M 3.12 63.56 A 31.01 31.01 0 0 1 44.37 22.01 L 40.79 29.52 A 22.69 22.69 0 0 0 10.61 59.92 Z M 59.4 34.53 L 84.46 59.59 L 78.58 65.47 L 53.51 40.41 Z M 97.19 70.48 A 22.69 22.69 0 0 0 123 66.04 L 135.54 53.51 L 141.42 59.4 L 128.89 71.93 A 31.01 31.01 0 0 1 93.6 77.99 Z M 148.45 40.6 L 160.98 28.07 A 31.01 31.01 0 0 1 196.07 21.92 L 192.54 29.46 A 22.69 22.69 0 0 0 166.86 33.96 L 154.33 46.49 Z M 210.8 36.44 A 31.01 31.01 0 0 1 169.55 77.99 L 173.13 70.48 A 22.69 22.69 0 0 0 203.31 40.08 Z M 154.52 65.47 L 129.46 40.41 L 135.35 34.53 L 160.41 59.59 Z M 154.71 29.52 A 22.69 22.69 0 0 0 128.89 33.96 L 116.36 46.49 L 110.47 40.6 L 123 28.07 A 31.01 31.01 0 0 1 158.29 22.01 Z M 103.45 59.4 L 90.92 71.93 A 31.01 31.01 0 0 1 55.63 77.99 L 59.21 70.48 A 22.69 22.69 0 0 0 85.03 66.04 L 97.56 53.51 Z M 40.61 65.44 L 15.64 40.29 L 21.55 34.43 L 46.52 59.58 Z M 3.12 25.32 A 31.01 31.01 0 0 1 0 11.76 L 0 0 L 213.92 0 L 213.92 11.76 A 31.01 31.01 0 0 1 204.84 33.69 L 192.16 46.45 L 186.25 40.59 L 198.94 27.81 A 22.69 22.69 0 0 0 205.6 11.76 L 205.6 8.32 L 8.32 8.32 L 8.32 11.76 A 22.69 22.69 0 0 0 10.61 21.68 Z M 179.29 59.41 L 166.87 71.92 A 31.01 31.01 0 0 1 131.57 77.99 L 135.16 70.48 A 22.69 22.69 0 0 0 160.98 66.04 L 173.39 53.55 Z M 116.55 65.47 L 91.49 40.41 L 97.37 34.53 L 122.43 59.59 Z M 78.76 29.52 A 22.69 22.69 0 0 0 52.94 33.96 L 40.53 46.45 L 34.63 40.59 L 47.05 28.08 A 31.01 31.01 0 0 1 82.35 22.01 Z M 27.67 59.41 L 14.98 72.19 A 22.69 22.69 0 0 0 8.32 88.24 L 8.32 91.68 L 205.6 91.68 L 205.6 88.24 A 22.69 22.69 0 0 0 203.31 78.32 L 210.8 74.68 A 31.01 31.01 0 0 1 213.92 88.24 L 213.92 100 L 0 100 L 0 88.24 A 31.01 31.01 0 0 1 9.08 66.31 L 21.76 53.55 Z M 192.37 65.57 L 167.4 40.42 L 173.31 34.56 L 198.28 59.71 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'heraldry',
    label: 'Bar Knot',
    slots: ['wide', 'center'],
    origin: {
      url: 'https://commons.wikimedia.org/wiki/File:Bar-knot-basic-decorative.svg',
      author: 'Tintazul',
      license: 'Public Domain',
      changes:
        'Expanded <use> loop references and inverted stroked white-with-black-outline ribbons into filled monochrome bands (nonzero) with widened open crossing passages at all 17 alternating over/under crossings for 32px legibility; mitered outer frame corners and normalized to tight 0 0 213.92 100 viewBox.',
    },
  },
} as const satisfies Readonly<Record<HistoricMotifId, CatalogEntry>>;
