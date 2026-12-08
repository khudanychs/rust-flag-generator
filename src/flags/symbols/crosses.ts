import type { CatalogEntry } from '../types.ts';

/**
 * Crosses motif catalog (10 local monochrome SVG silhouettes).
 */
export const crosses = {
  'greek-cross': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
      paths: [
        {
          d: 'M 33 0 L 67 0 L 67 33 L 100 33 L 100 67 L 67 67 L 67 100 L 33 100 L 33 67 L 0 67 L 0 33 L 33 33 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'crosses',
    label: 'Greek Cross',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'maltese-cross': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
      paths: [
        {
          d: 'M 18 0 L 50 15 L 82 0 L 57 43 L 100 18 L 85 50 L 100 82 L 57 57 L 82 100 L 50 85 L 18 100 L 43 57 L 0 82 L 15 50 L 0 18 L 43 43 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'crosses',
    label: 'Maltese Cross',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'cross-pattee': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96, height: 96 },
      paths: [
        {
          d: 'M 24 0 Q 48 4 72 0 C 64 24 64 32 64 32 C 64 32 72 32 96 24 Q 92 48 96 72 C 72 64 64 64 64 64 C 64 64 64 72 72 96 Q 48 92 24 96 C 32 72 32 64 32 64 C 32 64 24 64 0 72 Q 4 48 0 24 C 24 32 32 32 32 32 C 32 32 32 24 24 0 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'crosses',
    label: 'Cross Pattee',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'cross-fleury': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
      paths: [
        {
          // Consistent CW winding across cross arms and all four fleur-de-lis terminals prevents hairline join knockouts.
          d: 'M 42.5 22 L 57.5 22 L 57.5 78 L 42.5 78 Z M 22 42.5 L 78 42.5 L 78 57.5 L 22 57.5 Z M 50 0 C 55 7 56.5 13 55 19 C 60 13 67.5 15 67.5 20 C 67.5 25 62 25.5 58 22.5 L 42 22.5 C 38 25.5 32.5 25 32.5 20 C 32.5 15 40 13 45 19 C 43.5 13 45 7 50 0 Z M 100 50 C 93 55 87 56.5 81 55 C 87 60 85 67.5 80 67.5 C 75 67.5 74.5 62 77.5 58 L 77.5 42 C 74.5 38 75 32.5 80 32.5 C 85 32.5 87 40 81 45 C 87 43.5 93 45 100 50 Z M 50 100 C 45 93 43.5 87 45 81 C 40 87 32.5 85 32.5 80 C 32.5 75 38 74.5 42 77.5 L 58 77.5 C 62 74.5 67.5 75 67.5 80 C 67.5 85 60 87 55 81 C 56.5 87 55 93 50 100 Z M 0 50 C 7 45 13 43.5 19 45 C 13 40 15 32.5 20 32.5 C 25 32.5 25.5 38 22.5 42 L 22.5 58 C 25.5 62 25 67.5 20 67.5 C 15 67.5 13 60 19 55 C 13 56.5 7 55 0 50 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'crosses',
    label: 'Cross Fleury',
    slots: ['center'],
    origin: 'original',
  },
  'cross-potent': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
      paths: [
        {
          d: 'M 40 16 L 60 16 L 60 84 L 40 84 Z M 16 40 L 84 40 L 84 60 L 16 60 Z M 24 0 L 76 0 L 76 18 L 24 18 Z M 24 82 L 76 82 L 76 100 L 24 100 Z M 0 24 L 18 24 L 18 76 L 0 76 Z M 82 24 L 100 24 L 100 76 L 82 76 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'crosses',
    label: 'Cross Potent',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'celtic-cross': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 72, height: 100 },
      paths: [
        {
          d: 'M 27 0 L 45 0 L 45 100 L 27 100 Z M 0 25 L 72 25 L 72 43 L 0 43 Z',
          fillRule: 'nonzero',
        },
        {
          d: 'M 63 34 A 27 27 0 1 1 9 34 A 27 27 0 1 1 63 34 Z M 55 34 A 19 19 0 1 0 17 34 A 19 19 0 1 0 55 34 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'crosses',
    label: 'Celtic Cross',
    slots: ['tall', 'center'],
    origin: 'original',
  },
  'cross-of-lorraine': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 80, height: 100 },
      paths: [
        {
          d: 'M 31 0 L 49 0 L 49 100 L 31 100 Z M 12 16 L 68 16 L 68 31 L 12 31 Z M 0 44 L 80 44 L 80 60 L 0 60 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'crosses',
    label: 'Cross of Lorraine',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'cross-bottony': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
      paths: [
        {
          d: 'M 41 14 L 59 14 L 59 86 L 41 86 Z M 14 41 L 86 41 L 86 59 L 14 59 Z M 58 8 A 8 8 0 1 1 42 8 A 8 8 0 1 1 58 8 Z M 46.5 17 A 7.5 7.5 0 1 1 31.5 17 A 7.5 7.5 0 1 1 46.5 17 Z M 68.5 17 A 7.5 7.5 0 1 1 53.5 17 A 7.5 7.5 0 1 1 68.5 17 Z M 100 50 A 8 8 0 1 1 84 50 A 8 8 0 1 1 100 50 Z M 90.5 39 A 7.5 7.5 0 1 1 75.5 39 A 7.5 7.5 0 1 1 90.5 39 Z M 90.5 61 A 7.5 7.5 0 1 1 75.5 61 A 7.5 7.5 0 1 1 90.5 61 Z M 58 92 A 8 8 0 1 1 42 92 A 8 8 0 1 1 58 92 Z M 68.5 83 A 7.5 7.5 0 1 1 53.5 83 A 7.5 7.5 0 1 1 68.5 83 Z M 46.5 83 A 7.5 7.5 0 1 1 31.5 83 A 7.5 7.5 0 1 1 46.5 83 Z M 16 50 A 8 8 0 1 1 0 50 A 8 8 0 1 1 16 50 Z M 24.5 61 A 7.5 7.5 0 1 1 9.5 61 A 7.5 7.5 0 1 1 24.5 61 Z M 24.5 39 A 7.5 7.5 0 1 1 9.5 39 A 7.5 7.5 0 1 1 24.5 39 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'crosses',
    label: 'Cross Bottony',
    slots: ['center'],
    origin: 'original',
  },
  'cross-moline': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 94, height: 94 },
      paths: [
        {
          d: 'M 39.5 13 L 54.5 13 L 54.5 47 L 39.5 47 Z M 31.5 26 A 13 13 0 1 1 44.3 10.74 L 36.92 12.04 A 5.5 5.5 0 1 0 31.5 18.5 Z M 49.7 10.74 A 13 13 0 1 1 62.5 26 L 62.5 18.5 A 5.5 5.5 0 1 0 57.08 12.04 Z M 81 39.5 L 81 54.5 L 47 54.5 L 47 39.5 Z M 68 31.5 A 13 13 0 1 1 83.26 44.3 L 81.96 36.92 A 5.5 5.5 0 1 0 75.5 31.5 Z M 83.26 49.7 A 13 13 0 1 1 68 62.5 L 75.5 62.5 A 5.5 5.5 0 1 0 81.96 57.08 Z M 54.5 81 L 39.5 81 L 39.5 47 L 54.5 47 Z M 62.5 68 A 13 13 0 1 1 49.7 83.26 L 57.08 81.96 A 5.5 5.5 0 1 0 62.5 75.5 Z M 44.3 83.26 A 13 13 0 1 1 31.5 68 L 31.5 75.5 A 5.5 5.5 0 1 0 36.92 81.96 Z M 13 54.5 L 13 39.5 L 47 39.5 L 47 54.5 Z M 26 62.5 A 13 13 0 1 1 10.74 49.7 L 12.04 57.08 A 5.5 5.5 0 1 0 18.5 62.5 Z M 10.74 44.3 A 13 13 0 1 1 26 31.5 L 18.5 31.5 A 5.5 5.5 0 1 0 12.04 36.92 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'crosses',
    label: 'Cross Moline',
    slots: ['center'],
    origin: 'original',
  },
  'brigid-cross': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
      paths: [
        {
          d: 'M 30 0 L 45 0 L 45 70 L 30 70 Z M 30 30 L 100 30 L 100 45 L 30 45 Z M 55 30 L 70 30 L 70 100 L 55 100 Z M 0 55 L 70 55 L 70 70 L 0 70 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'crosses',
    label: 'St. Brigid\'s Cross',
    slots: ['small', 'center'],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;
