import type { CatalogEntry } from '../types.ts';

/**
 * Navigation motif catalog (9 local monochrome SVG silhouettes).
 */
export const navigation = {
  'anchor': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 76, height: 98 },
      paths: [
        {
          d: 'M 50 12 A 12 12 0 1 1 26 12 A 12 12 0 1 1 50 12 Z M 43.5 12 A 5.5 5.5 0 1 0 32.5 12 A 5.5 5.5 0 1 0 43.5 12 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 12 27 L 64 27 L 64 35 L 12 35 Z M 33 22 L 43 22 L 44 86 L 38 98 L 32 86 Z M 6 54 L 18 62 L 12 66 C 19 80 30 84 38 84 C 46 84 57 80 64 66 L 58 62 L 70 54 L 76 76 L 69 71 C 60 89 48 95 38 95 C 28 95 16 89 7 71 L 0 76 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'navigation',
    label: 'Anchor',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'compass-rose': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 98, height: 98 },
      paths: [
        {
          // Outer 8-point star with 8 inset half-ray facet cutouts and open central hub aperture.
          d: 'M 49 0 L 53.97 36.99 L 72.33 25.67 L 61.01 44.03 L 98 49 L 61.01 53.97 L 72.33 72.33 L 53.97 61.01 L 49 98 L 44.03 61.01 L 25.67 72.33 L 36.99 53.97 L 0 49 L 36.99 44.03 L 25.67 25.67 L 44.03 36.99 Z M 49.8 41.41 L 49.8 15.7 L 53.35 42.12 Z M 54.93 44.2 L 66.53 32.6 L 57.24 47.66 Z M 56.59 49.8 L 82.3 49.8 L 55.88 53.35 Z M 53.8 54.93 L 65.4 66.53 L 50.34 57.24 Z M 48.2 56.59 L 48.2 82.3 L 44.65 55.88 Z M 43.07 53.8 L 31.47 65.4 L 40.76 50.34 Z M 41.41 48.2 L 15.7 48.2 L 42.12 44.65 Z M 44.2 43.07 L 32.6 31.47 L 47.66 40.76 Z M 52.8 49 A 3.8 3.8 0 1 0 45.2 49 A 3.8 3.8 0 1 0 52.8 49 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'navigation',
    label: 'Compass Rose',
    slots: ['center'],
    origin: 'original',
  },
  'caravel': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 94, height: 76 },
      paths: [
        {
          d: 'M 4 58 L 86 58 L 94 50 L 84 76 L 16 76 C 8 70 4 64 4 58 Z M 68 48 L 90 46 L 88 58 L 68 58 Z M 4 58 L 20 58 L 2 44 L 0 47 Z M 25 12 L 29 12 L 29 58 L 25 58 Z M 46 0 L 50 0 L 50 58 L 46 58 Z M 72 16 L 76 16 L 76 50 L 72 50 Z M 14 18 C 26 16 36 16 39 18 C 34 29 34 39 39 48 C 26 46 17 46 12 48 C 17 38 17 28 14 18 Z M 33 6 C 48 3 61 3 65 6 C 59 21 59 35 65 48 C 48 45 36 45 31 48 C 37 34 37 20 33 6 Z M 64 20 L 86 38 L 66 42 Z M 50 0 L 62 3 L 50 6 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'navigation',
    label: 'Caravel',
    slots: ['wide', 'center'],
    origin: 'original',
  },
  'sextant': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96.04, height: 85.99 },
      paths: [
        {
          // Consistent CW winding across arc, three struts, index arm, crossbar, and pivot so joins fill solidly under nonzero.
          d: 'M 96.04 69.46 A 78 78 0 0 1 0 69.46 L 6.77 60.8 A 67 67 0 0 0 89.27 60.8 Z M 45.36 6.22 A 3.2 3.2 0 0 1 50.68 9.78 L 10.68 69.78 A 3.2 3.2 0 0 1 5.36 66.22 Z M 45.36 9.78 A 3.2 3.2 0 0 1 50.68 6.22 L 90.68 66.22 A 3.2 3.2 0 0 1 85.36 69.78 Z M 45.52 8 A 2.5 2.5 0 0 1 50.52 8 L 50.52 80 A 2.5 2.5 0 0 1 45.52 80 Z M 45.02 8 L 51.02 8 L 64.02 83 L 56.02 85 Z M 16.02 28 L 70.02 40 L 68.02 48 L 14.02 36 Z M 56.02 8 A 8 8 0 1 1 40.02 8 A 8 8 0 1 1 56.02 8 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'navigation',
    label: 'Sextant',
    slots: ['center'],
    origin: 'original',
  },
  'astrolabe': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 76, height: 94 },
      paths: [
        {
          d: 'M 76 56 A 38 38 0 1 1 0 56 A 38 38 0 1 1 76 56 Z M 67 56 A 29 29 0 1 0 9 56 A 29 29 0 1 0 67 56 Z M 45 7 A 7 7 0 1 1 31 7 A 7 7 0 1 1 45 7 Z M 41.5 7 A 3.5 3.5 0 1 0 34.5 7 A 3.5 3.5 0 1 0 41.5 7 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 28 20 L 32 12 L 44 12 L 48 20 Z M 36 25 L 40 25 L 40 87 L 36 87 Z M 7 54 L 69 54 L 69 58 L 7 58 Z M 7.96 74.4 L 63.12 31.3 L 68.04 37.6 L 12.88 80.7 Z M 45.5 56 A 7.5 7.5 0 1 1 30.5 56 A 7.5 7.5 0 1 1 45.5 56 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'navigation',
    label: 'Astrolabe',
    slots: ['tall', 'center'],
    origin: 'original',
  },
  'rudder': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 74, height: 92.49 },
      paths: [
        {
          d: 'M 20 14 L 38 14 L 46 92 C 26 94 8 90 0 78 L 16 38 Z M 30.5 31.5 A 2.5 2.5 0 1 1 25.5 31.5 A 2.5 2.5 0 1 1 30.5 31.5 Z M 28.5 55.5 A 2.5 2.5 0 1 1 23.5 55.5 A 2.5 2.5 0 1 1 28.5 55.5 Z M 26.5 79.5 A 2.5 2.5 0 1 1 21.5 79.5 A 2.5 2.5 0 1 1 26.5 79.5 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 28 14 L 70 0 L 74 9 L 32 24 Z M 39 28 L 50 28 L 50 35 L 39 35 Z M 41 52 L 52 52 L 52 59 L 41 59 Z M 43 76 L 54 76 L 54 83 L 43 83 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'navigation',
    label: 'Rudder',
    slots: ['small', 'tall', 'center'],
    origin: 'original',
  },
  'spyglass': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 93.9, height: 51.9 },
      paths: [
        {
          d: 'M 0 38.92 L 3.71 37.42 L 8.96 50.4 L 5.25 51.9 Z M 5.39 38.9 L 29.49 29.16 L 33.24 38.43 L 9.13 48.17 Z M 30.6 26.56 L 53.78 17.19 L 59.02 30.17 L 35.84 39.54 Z M 54.88 14.59 L 78.06 5.22 L 84.81 21.91 L 61.63 31.28 Z M 79.17 2.62 L 85.66 0 L 93.9 20.4 L 87.41 23.02 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'navigation',
    label: 'Spyglass',
    slots: ['wide', 'center'],
    origin: 'original',
  },
  'oar': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 21.71, height: 99 },
      paths: [
        {
          d: 'M 15.86 5 A 5 5 0 1 1 5.86 5 A 5 5 0 1 1 15.86 5 Z M 7.86 7 L 13.86 7 L 13.86 51 L 7.86 51 Z M 4.86 24 L 16.86 24 L 16.86 29 L 4.86 29 Z M 6.86 50 L 14.86 50 C 22.86 62 23.86 82 17.86 96 C 14.86 100 6.86 100 3.86 96 C -2.14 82 -1.14 62 6.86 50 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'navigation',
    label: 'Galley Oar',
    slots: ['tall', 'center'],
    origin: 'original',
  },
  'lighthouse': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 94.25 },
      paths: [
        {
          d: 'M 28 86.25 L 72 86.25 L 76 94.25 L 24 94.25 Z M 38 28.25 L 62 28.25 L 68 86.25 L 32 86.25 Z M 36 50.25 L 64 50.25 L 65 62.25 L 35 62.25 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 33 22.25 L 67 22.25 L 67 28.25 L 33 28.25 Z M 40 8.25 L 60 8.25 L 60 22.25 L 40 22.25 Z M 38 8.25 C 40 -2.75 60 -2.75 62 8.25 Z M 35 12.25 L 0 0.25 L 0 26.25 L 35 18.25 Z M 65 12.25 L 100 0.25 L 100 26.25 L 65 18.25 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'navigation',
    label: 'Lighthouse',
    slots: ['wide', 'center'],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;
