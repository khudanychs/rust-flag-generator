import type { CatalogEntry } from '../types.ts';

/**
 * Architecture motif catalog (9 local monochrome SVG silhouettes).
 */
export const architecture = {
  'tower': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 56, height: 100 },
      paths: [
        {
          d: 'M 2 0 L 14 0 L 14 12 L 22 12 L 22 0 L 34 0 L 34 12 L 42 12 L 42 0 L 54 0 L 54 22 L 48 28 L 50 86 L 56 92 L 56 100 L 0 100 L 0 92 L 6 86 L 8 28 L 2 22 Z M 17 36 L 22 36 L 22 52 L 17 52 Z M 34 36 L 39 36 L 39 52 L 34 52 Z M 19 100 L 19 75 A 9 9 0 0 1 37 75 L 37 100 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'architecture',
    label: 'Tower',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'gate': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96, height: 100 },
      paths: [
        {
          d: 'M 0 0 L 10 0 L 10 10 L 16 10 L 16 0 L 26 0 L 26 18 L 36 18 L 36 10 L 44 10 L 44 18 L 52 18 L 52 10 L 60 10 L 60 18 L 70 18 L 70 0 L 80 0 L 80 10 L 86 10 L 86 0 L 96 0 L 96 100 L 0 100 Z M 28 100 L 28 56 A 20 20 0 0 1 68 56 L 68 100 Z M 11 34 L 15 34 L 15 50 L 11 50 Z M 81 34 L 85 34 L 85 50 L 81 50 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 28 44 L 68 44 L 68 48.5 L 28 48.5 Z M 28 56 L 68 56 L 68 60.5 L 28 60.5 Z M 35 36 L 39 36 L 39 68 L 37 73 L 35 68 Z M 46 34 L 50 34 L 50 68 L 48 73 L 46 68 Z M 57 36 L 61 36 L 61 68 L 59 73 L 57 68 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'architecture',
    label: 'Fortified Gate',
    slots: ['center'],
    origin: 'original',
  },
  'bridge': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 48 },
      paths: [
        {
          d: 'M 0 10 L 100 10 L 100 48 L 88 48 L 88 34 A 8 8 0 0 0 72 34 L 72 48 L 65 48 L 65 32 A 15 15 0 0 0 35 32 L 35 48 L 28 48 L 28 34 A 8 8 0 0 0 12 34 L 12 48 L 0 48 Z M 0 0 L 100 0 L 100 7 L 0 7 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'architecture',
    label: 'Bridge',
    slots: ['wide', 'center'],
    origin: 'original',
  },
  'column': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 66, height: 100 },
      paths: [
        {
          d: 'M 17 24 L 49 24 L 47 82 L 19 82 Z M 24 30 L 28 30 L 28 76 L 24 76 Z M 31 30 L 35 30 L 35 76 L 31 76 Z M 38 30 L 42 30 L 42 76 L 38 76 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 5 90 L 61 90 L 61 100 L 5 100 Z M 11 82 L 55 82 L 55 90 L 11 90 Z M 3 0 L 63 0 L 63 8 L 3 8 Z M 18 14 A 9 9 0 1 1 0 14 A 9 9 0 1 1 18 14 Z M 66 14 A 9 9 0 1 1 48 14 A 9 9 0 1 1 66 14 Z M 9 8 L 57 8 L 57 23 L 9 23 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'architecture',
    label: 'Column',
    slots: ['tall', 'center'],
    origin: 'original',
  },
  'windmill': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 73.54, height: 100.77 },
      paths: [
        {
          d: 'M 26.77 30.77 L 46.77 30.77 L 56.77 100.77 L 16.77 100.77 Z M 30.77 100.77 L 30.77 80.77 A 6 6 0 0 1 42.77 80.77 L 42.77 100.77 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 23.77 30.77 C 24.77 18.77 48.77 18.77 49.77 30.77 Z',
          fillRule: 'nonzero',
        },
        {
          d: 'M 35.71 35.71 L 37.83 37.83 L 67.53 8.13 L 65.41 6.01 Z M 49.14 26.52 L 55.86 33.23 L 73.54 15.56 L 66.82 8.84 Z M 52.68 25.81 L 56.57 29.7 L 62.23 24.04 L 58.34 20.15 Z M 60.46 18.03 L 64.35 21.92 L 70 16.26 L 66.11 12.37 Z M 37.83 35.71 L 35.71 37.83 L 65.41 67.53 L 67.53 65.41 Z M 47.02 49.14 L 40.31 55.86 L 57.98 73.54 L 64.7 66.82 Z M 47.73 52.68 L 43.84 56.57 L 49.5 62.23 L 53.39 58.34 Z M 55.51 60.46 L 51.62 64.35 L 57.28 70 L 61.17 66.11 Z M 37.83 37.83 L 35.71 35.71 L 6.01 65.41 L 8.13 67.53 Z M 24.4 47.02 L 17.68 40.31 L 0 57.98 L 6.72 64.7 Z M 20.86 47.73 L 16.97 43.84 L 11.31 49.5 L 15.2 53.39 Z M 13.08 55.51 L 9.19 51.62 L 3.54 57.28 L 7.43 61.17 Z M 35.71 37.83 L 37.83 35.71 L 8.13 6.01 L 6.01 8.13 Z M 26.52 24.4 L 33.23 17.68 L 15.56 0 L 8.84 6.72 Z M 25.81 20.86 L 29.7 16.97 L 24.04 11.31 L 20.15 15.2 Z M 18.03 13.08 L 21.92 9.19 L 16.26 3.54 L 12.37 7.43 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'architecture',
    label: 'Windmill',
    slots: ['center'],
    origin: 'original',
  },
  'obelisk': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 52, height: 100 },
      paths: [
        {
          d: 'M 26 0 L 33 14 L 19 14 Z M 19 17 L 33 17 L 37 82 L 15 82 Z M 8 84 L 44 84 L 44 91 L 8 91 Z M 0 92 L 52 92 L 52 100 L 0 100 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'architecture',
    label: 'Obelisk',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'dome': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 84, height: 96 },
      paths: [
        {
          d: 'M 8 60 L 76 60 L 76 88 L 8 88 Z M 16 84 L 16 70 A 4 4 0 0 1 24 70 L 24 84 Z M 37 84 L 37 68 A 5 5 0 0 1 47 68 L 47 84 Z M 60 84 L 60 70 A 4 4 0 0 1 68 70 L 68 84 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 42 0 L 45 10 L 39 10 Z M 36 10 L 48 10 L 48 20 L 36 20 Z M 10 52 C 10 28 28 20 42 20 C 56 20 74 28 74 52 Z M 4 54 L 80 54 L 80 60 L 4 60 Z M 0 88 L 84 88 L 84 96 L 0 96 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'architecture',
    label: 'Dome',
    slots: ['wide', 'center'],
    origin: 'original',
  },
  'pyramid': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92, height: 76 },
      paths: [
        {
          d: 'M 32 0 L 60 0 L 60 14 L 32 14 Z M 24 15 L 68 15 L 68 29 L 24 29 Z M 16 30 L 76 30 L 76 44 L 16 44 Z M 8 45 L 84 45 L 84 59 L 8 59 Z M 0 60 L 92 60 L 92 76 L 0 76 Z M 42 5 L 50 5 L 50 14 L 42 14 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'architecture',
    label: 'Stepped Pyramid',
    slots: ['small', 'wide', 'center'],
    origin: 'original',
  },
  'aqueduct': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 78 },
      paths: [
        {
          d: 'M 0 6 L 100 6 L 100 38 L 0 38 Z M 8 38 L 8 20 A 4.5 4.5 0 0 1 17 20 L 17 38 Z M 23 38 L 23 20 A 4.5 4.5 0 0 1 32 20 L 32 38 Z M 38 38 L 38 20 A 4.5 4.5 0 0 1 47 20 L 47 38 Z M 53 38 L 53 20 A 4.5 4.5 0 0 1 62 20 L 62 38 Z M 68 38 L 68 20 A 4.5 4.5 0 0 1 77 20 L 77 38 Z M 83 38 L 83 20 A 4.5 4.5 0 0 1 92 20 L 92 38 Z M 0 40 L 100 40 L 100 78 L 0 78 Z M 10 78 L 10 56 A 9 9 0 0 1 28 56 L 28 78 Z M 41 78 L 41 56 A 9 9 0 0 1 59 56 L 59 78 Z M 72 78 L 72 56 A 9 9 0 0 1 90 56 L 90 78 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 0 0 L 100 0 L 100 5 L 0 5 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'architecture',
    label: 'Aqueduct',
    slots: ['wide', 'center'],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;
