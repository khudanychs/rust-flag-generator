import type { CatalogEntry } from '../types.ts';

/**
 * Tools motif catalog (11 local monochrome SVG silhouettes).
 */
export const tools = {
  'sickle': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 71.22, height: 99.35 },
      paths: [
        {
          d: 'M 27.22 68.24 C -2.78 55.24 -8.78 22.24 13.22 6.24 C 31.22 -5.76 59.22 0.24 71.22 18.24 C 57.22 9.24 35.22 9.24 22.22 21.24 C 9.22 34.24 14.22 53.24 34.22 62.24 Z M 25.22 64.24 L 37.22 59.24 L 40.22 67.24 L 28.22 72.24 Z M 30.22 71.24 L 39.22 67.24 L 48.22 89.24 C 51.22 94.24 46.22 100.24 40.22 99.24 C 34.22 98.24 32.22 93.24 34.22 88.24 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Sickle',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'wheel': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96, height: 96 },
      paths: [
        {
          d: 'M 96 48 A 48 48 0 1 1 0 48 A 48 48 0 1 1 96 48 Z M 84 48 A 36 36 0 1 0 12 48 A 36 36 0 1 0 84 48 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 62 48 A 14 14 0 1 1 34 48 A 14 14 0 1 1 62 48 Z M 54 48 A 6 6 0 1 0 42 48 A 6 6 0 1 0 54 48 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 44.5 11 L 51.5 11 L 53 35 L 43 35 Z M 71.69 19.36 L 76.64 24.31 L 60.73 42.34 L 53.66 35.27 Z M 85 44.5 L 85 51.5 L 61 53 L 61 43 Z M 76.64 71.69 L 71.69 76.64 L 53.66 60.73 L 60.73 53.66 Z M 51.5 85 L 44.5 85 L 43 61 L 53 61 Z M 24.31 76.64 L 19.36 71.69 L 35.27 53.66 L 42.34 60.73 Z M 11 51.5 L 11 44.5 L 35 43 L 35 53 Z M 19.36 24.31 L 24.31 19.36 L 42.34 35.27 L 35.27 42.34 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Wheel',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'hammer': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 72, height: 94 },
      paths: [
        {
          d: 'M 0 0 L 42 0 L 72 8 L 72 18 L 42 26 L 40 32 L 20 32 L 18 26 L 0 26 Z M 23 32 L 37 32 L 39 86 L 41 94 L 19 94 L 21 86 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Hammer',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'anvil': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 94, height: 68 },
      paths: [
        {
          d: 'M 0 6 L 34 6 L 34 0 L 94 0 L 94 14 L 78 14 C 68 18 66 36 72 48 L 86 58 L 86 68 L 16 68 L 16 58 L 30 48 C 36 36 36 24 26 22 L 0 12 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Anvil',
    slots: ['small', 'wide', 'center'],
    origin: 'original',
  },
  'axe': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 63.5, height: 100 },
      paths: [
        {
          d: 'M 41.5 0 L 52.5 0 L 53.5 94 L 56.5 100 L 38.5 100 L 41.5 94 Z M 53.5 12 L 63.5 12 L 63.5 32 L 53.5 32 Z M 40.5 10 C 27.5 12 17.5 8 7.5 2 C -2.5 18 -2.5 38 7.5 54 C 17.5 46 25.5 38 40.5 32 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Axe',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'pickaxe': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 98 },
      paths: [
        {
          d: 'M 44 24 L 56 24 L 56 98 L 44 98 Z M 50 4 C 72 4 90 14 100 32 C 84 23 68 19 56 22 L 56 26 L 44 26 L 44 22 C 32 19 16 23 0 32 C 10 14 28 4 50 4 Z M 42 0 L 58 0 L 58 12 L 42 12 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Pickaxe',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'gear': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 94.82, height: 94.82 },
      paths: [
        {
          d: 'M 80.4 39.18 L 94.82 39.9 L 94.82 54.92 L 80.4 55.64 L 76.55 64.92 L 86.24 75.62 L 75.62 86.24 L 64.92 76.55 L 55.64 80.4 L 54.92 94.82 L 39.9 94.82 L 39.18 80.4 L 29.9 76.55 L 19.2 86.24 L 8.58 75.62 L 18.27 64.92 L 14.42 55.64 L 0 54.92 L 0 39.9 L 14.42 39.18 L 18.27 29.9 L 8.58 19.2 L 19.2 8.58 L 29.9 18.27 L 39.18 14.42 L 39.9 0 L 54.92 0 L 55.64 14.42 L 64.92 18.27 L 75.62 8.58 L 86.24 19.2 L 76.55 29.9 Z M 63.41 47.41 A 16 16 0 1 0 31.41 47.41 A 16 16 0 1 0 63.41 47.41 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'tools',
    label: 'Gear',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'key': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 50, height: 100 },
      paths: [
        {
          d: 'M 44 22 A 22 22 0 1 1 0 22 A 22 22 0 1 1 44 22 Z M 33 22 A 11 11 0 1 0 11 22 A 11 11 0 1 0 33 22 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 16 41 L 28 41 L 28 100 L 16 100 Z M 10 46 L 34 46 L 34 52 L 10 52 Z M 27 74 L 50 74 L 50 82 L 38 82 L 38 88 L 50 88 L 50 96 L 27 96 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Key',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'scales': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 96 },
      paths: [
        {
          // Consistent CW winding across beam, suspension chains, and pans prevents overlap notches under nonzero.
          d: 'M 30 88 L 70 88 L 74 96 L 26 96 Z M 46 10 L 54 10 L 55 88 L 45 88 Z M 56 6 A 6 6 0 1 1 44 6 A 6 6 0 1 1 56 6 Z M 14 16 L 86 16 L 88 22 L 12 22 Z M 15.3 21.41 A 1.8 1.8 0 0 1 18.7 22.59 L 4.7 62.59 A 1.8 1.8 0 0 1 1.3 61.41 Z M 15.3 22.59 A 1.8 1.8 0 0 1 18.7 21.41 L 32.7 61.41 A 1.8 1.8 0 0 1 29.3 62.59 Z M 0 62 L 34 62 C 31 76 3 76 0 62 Z M 81.3 21.41 A 1.8 1.8 0 0 1 84.7 22.59 L 70.7 62.59 A 1.8 1.8 0 0 1 67.3 61.41 Z M 81.3 22.59 A 1.8 1.8 0 0 1 84.7 21.41 L 98.7 61.41 A 1.8 1.8 0 0 1 95.3 62.59 Z M 66 62 L 100 62 C 97 76 69 76 66 62 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Scales',
    slots: ['wide', 'center'],
    origin: 'original',
  },
  'hourglass': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 72, height: 100 },
      paths: [
        {
          d: 'M 0 0 L 72 0 L 72 12 L 0 12 Z M 0 88 L 72 88 L 72 100 L 0 100 Z M 5 12 L 14 12 L 14 88 L 5 88 Z M 58 12 L 67 12 L 67 88 L 58 88 Z M 17 12 L 55 12 C 55 32 42 44 40 50 C 42 56 55 68 55 88 L 17 88 C 17 68 30 56 32 50 C 30 44 17 32 17 12 Z M 24 18 L 48 18 C 47 29 41 37 36 42 C 31 37 25 29 24 18 Z M 24 72 C 28 63 33 58 36 56 C 39 58 44 63 48 72 L 36 63 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'tools',
    label: 'Hourglass',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'shears': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 48, height: 98.01 },
      paths: [
        {
          d: 'M 2.25 34.15 A 24 24 0 1 1 45.75 34.15 L 35.78 29.5 A 13 13 0 1 0 12.22 29.5 Z M 3 32.01 L 14 32.01 L 20 98.01 L 8 62.01 Z M 34 32.01 L 45 32.01 L 40 62.01 L 28 98.01 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'tools',
    label: 'Shears',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;
