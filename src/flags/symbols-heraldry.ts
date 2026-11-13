import type { CatalogEntry } from './types.ts';

/**
 * Typed catalog wrapper preserving literal heraldry symbol IDs.
 */
export type HeraldryCatalog<Id extends string> = Readonly<Record<Id, CatalogEntry>>;

/**
 * 59 original monochrome heraldic and geometric SVG symbol geometries
 * across celestial, crosses, tools, navigation, architecture, and heraldry.
 */
export const heraldrySymbols = {
  'comet': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 97.02, height: 94 },
      paths: [
        {
          d: 'M 78 0 L 83 13.12 L 97.02 13.82 L 86.08 22.63 L 89.76 36.18 L 78 28.5 L 66.24 36.18 L 69.92 22.63 L 58.98 13.82 L 73 13.12 Z M 61 14 C 39 18 18 33 0 58 C 19 43 40 32 59 28 Z M 64 28 C 42 38 20 57 2 84 C 24 67 46 52 68 40 Z M 75 37 C 61 54 43 73 22 94 C 45 80 66 63 81 41 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'celestial',
    label: 'Comet',
    slots: ['small', 'wide', 'center'],
    origin: 'original',
  },
  'ringed-planet': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 88.55, height: 48.19 },
      paths: [
        {
          d: 'M 23.94 34.91 L 23.13 33.21 L 22.45 31.45 L 21.92 29.64 L 21.55 27.79 L 21.32 25.91 L 21.25 24.03 L 21.33 22.15 L 21.57 20.27 L 21.96 18.43 L 22.5 16.62 L 23.19 14.87 L 24.02 13.17 L 24.98 11.55 L 26.08 10.01 L 27.29 8.57 L 28.62 7.23 L 30.06 6.01 L 31.59 4.91 L 33.2 3.94 L 34.9 3.1 L 36.65 2.4 L 38.45 1.85 L 40.3 1.45 L 42.17 1.2 L 44.05 1.11 L 45.93 1.17 L 47.81 1.39 L 49.66 1.75 L 51.47 2.27 L 53.24 2.94 L 54.94 3.75 L 56.57 4.69 L 58.12 5.77 L 59.58 6.96 L 60.93 8.28 L 62.17 9.7 L 63.3 11.22 L 64.29 12.82 L 65.15 14.5 L 65.86 16.24 L 66.71 18.16 L 65.19 19.19 L 63.52 20.26 L 61.71 21.36 L 59.79 22.48 L 57.76 23.6 L 55.63 24.73 L 53.42 25.86 L 51.15 26.97 L 48.84 28.07 L 46.49 29.13 L 44.12 30.17 L 41.76 31.16 L 39.41 32.1 L 37.1 32.98 L 34.84 33.81 L 32.64 34.56 L 30.52 35.25 L 28.5 35.86 L 26.58 36.38 L 24.79 36.82 Z M 64.85 34.33 L 64.23 35.5 L 63.54 36.63 L 62.79 37.72 L 61.97 38.77 L 61.1 39.76 L 60.17 40.71 L 59.19 41.6 L 58.16 42.43 L 57.08 43.2 L 55.96 43.91 L 54.8 44.55 L 53.6 45.12 L 52.38 45.63 L 51.13 46.06 L 49.85 46.42 L 48.56 46.7 L 47.25 46.91 L 45.93 47.05 L 44.61 47.11 L 43.28 47.09 L 41.96 47 L 40.65 46.83 L 39.35 46.58 L 38.06 46.26 L 38.06 46.26 L 39.2 45.89 L 40.34 45.51 L 41.49 45.11 L 42.63 44.7 L 43.78 44.28 L 44.92 43.85 L 46.07 43.4 L 47.22 42.94 L 48.36 42.48 L 49.5 42 L 50.64 41.51 L 51.77 41.01 L 52.9 40.5 L 54.03 39.98 L 55.15 39.45 L 56.26 38.92 L 57.37 38.37 L 58.46 37.82 L 59.55 37.25 L 60.63 36.68 L 61.71 36.11 L 62.77 35.52 L 63.82 34.93 L 64.85 34.33 Z M 58.8 2.56 L 63.35 1.49 L 67.66 0.71 L 71.68 0.2 L 75.36 0 L 78.67 0.09 L 81.54 0.47 L 83.96 1.15 L 85.89 2.11 L 87.31 3.34 L 88.2 4.83 L 88.55 6.55 L 88.35 8.49 L 87.61 10.62 L 86.33 12.92 L 84.54 15.35 L 82.25 17.9 L 79.49 20.52 L 76.3 23.18 L 72.72 25.86 L 68.78 28.51 L 64.54 31.11 L 60.06 33.62 L 55.37 36.02 L 50.55 38.27 L 45.66 40.35 L 40.74 42.22 L 35.87 43.87 L 31.11 45.28 L 26.5 46.43 L 22.11 47.31 L 18 47.9 L 14.21 48.19 L 10.78 48.19 L 7.78 47.89 L 5.21 47.3 L 3.13 46.43 L 1.56 45.28 L 0.51 43.87 L 0 42.21 L 0.04 40.34 L 0.61 38.26 L 1.73 36.01 L 3.37 33.61 L 5.51 31.1 L 8.13 28.5 L 11.2 25.84 L 14.67 23.17 L 18.5 20.5 L 18.77 29.26 L 17.15 30.67 L 15.79 32.03 L 14.68 33.3 L 13.85 34.5 L 13.3 35.6 L 13.03 36.59 L 13.04 37.47 L 13.34 38.23 L 13.93 38.85 L 14.79 39.34 L 15.93 39.7 L 17.32 39.91 L 18.96 39.97 L 20.83 39.89 L 22.92 39.66 L 25.2 39.29 L 27.66 38.79 L 30.27 38.15 L 33 37.37 L 35.84 36.48 L 38.76 35.48 L 41.73 34.37 L 44.72 33.16 L 47.71 31.88 L 50.66 30.52 L 53.56 29.1 L 56.37 27.64 L 59.07 26.14 L 61.63 24.63 L 64.04 23.11 L 66.26 21.6 L 68.28 20.11 L 70.08 18.66 L 71.65 17.26 L 72.96 15.93 L 74.01 14.67 L 74.79 13.49 L 75.28 12.41 L 75.49 11.44 L 75.42 10.59 L 75.06 9.86 L 74.42 9.26 L 73.5 8.79 L 72.31 8.47 L 70.87 8.29 L 69.18 8.25 L 67.26 8.37 L 65.13 8.62 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'celestial',
    label: 'Ringed Planet',
    slots: ['small', 'wide', 'center'],
    origin: 'original',
  },
  'armillary-sphere': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 72, height: 92.27 },
      paths: [
        {
          d: 'M 70 38.27 A 34 34 0 1 1 2 38.27 A 34 34 0 1 1 70 38.27 Z M 64 38.27 A 28 28 0 1 0 8 38.27 A 28 28 0 1 0 64 38.27 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 0 35.27 L 72 35.27 L 72 41.27 L 0 41.27 Z M 4.99 54.7 L 64.36 17.6 L 67.01 21.84 L 7.64 58.94 Z M 47.8 0 L 51.56 1.37 L 24.88 74.66 L 21.12 73.29 Z M 45 38.27 A 9 9 0 1 1 27 38.27 A 9 9 0 1 1 45 38.27 Z M 32 71.27 L 40 71.27 L 40 84.27 L 54 84.27 L 58 92.27 L 14 92.27 L 18 84.27 L 32 84.27 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'celestial',
    label: 'Armillary Sphere',
    slots: ['tall', 'center'],
    origin: 'original',
  },
  'estoile': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 83.14, height: 96 },
      paths: [
        {
          d: 'M 57.57 48 A 16 16 0 1 1 25.57 48 A 16 16 0 1 1 57.57 48 Z M 34.57 36 C 28.57 24 47.57 15 41.57 0 C 53.57 15 35.57 24 48.57 36 Z M 48.46 35.94 C 55.85 24.74 73.15 36.7 83.14 24 C 76.15 41.89 59.35 30.8 55.46 48.06 Z M 55.46 47.94 C 68.85 48.74 67.15 69.7 83.14 72 C 64.15 74.89 65.35 54.8 48.46 60.06 Z M 48.57 60 C 54.57 72 35.57 81 41.57 96 C 29.57 81 47.57 72 34.57 60 Z M 34.68 60.06 C 27.29 71.26 9.99 59.3 0 72 C 6.99 54.11 23.79 65.2 27.68 47.94 Z M 27.68 48.06 C 14.29 47.26 15.99 26.3 0 24 C 18.99 21.11 17.79 41.2 34.68 35.94 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'celestial',
    label: 'Estoile',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'spiral-galaxy': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 78.56, height: 98.6 },
      paths: [
        {
          d: 'M 50.16 44.23 A 12 8.5 -25 1 1 28.4 54.37 A 12 8.5 -25 1 1 50.16 44.23 Z M 47.8 49.3 L 49.63 50.62 L 50.92 52.31 L 51.82 54.3 L 52.34 56.54 L 52.43 58.94 L 52.07 61.44 L 51.26 63.97 L 49.99 66.45 L 48.27 68.8 L 46.11 70.95 L 43.53 72.82 L 40.59 74.35 L 37.33 75.48 L 33.82 76.15 L 30.11 76.31 L 26.29 75.93 L 22.44 74.99 L 18.63 73.48 L 14.97 71.38 L 11.53 68.73 L 8.4 65.55 L 5.66 61.87 L 3.38 57.75 L 1.65 53.26 L 0.5 48.45 L 0 43.43 L 0.18 38.27 L 1.06 33.08 L 2.66 27.94 L 4.96 22.97 L 7.96 18.26 L 11.62 13.9 L 15.9 10 L 20.73 6.64 L 26.04 3.89 L 31.76 1.84 L 37.79 0.52 L 44.03 0 L 50.37 0.3 L 55.01 6.07 L 55.01 6.07 L 48.14 10.15 L 43.04 10.25 L 38.11 10.99 L 33.42 12.33 L 29.05 14.21 L 25.06 16.59 L 21.48 19.39 L 18.38 22.55 L 15.77 26 L 13.69 29.66 L 12.13 33.47 L 11.11 37.34 L 10.61 41.21 L 10.62 45.02 L 11.1 48.69 L 12.04 52.16 L 13.38 55.4 L 15.09 58.34 L 17.11 60.96 L 19.39 63.23 L 21.87 65.11 L 24.5 66.61 L 27.22 67.7 L 29.97 68.4 L 32.69 68.7 L 35.34 68.64 L 37.87 68.23 L 40.23 67.5 L 42.39 66.48 L 44.3 65.22 L 45.94 63.76 L 47.3 62.13 L 48.35 60.4 L 49.08 58.6 L 49.5 56.8 L 49.61 55.02 L 49.4 53.34 L 48.9 51.79 L 48.08 50.42 L 46.76 49.3 Z M 30.76 49.3 L 28.93 47.98 L 27.64 46.29 L 26.74 44.3 L 26.22 42.06 L 26.13 39.66 L 26.49 37.16 L 27.3 34.63 L 28.57 32.15 L 30.29 29.8 L 32.45 27.65 L 35.03 25.78 L 37.97 24.25 L 41.23 23.12 L 44.74 22.45 L 48.45 22.29 L 52.27 22.67 L 56.12 23.61 L 59.93 25.12 L 63.59 27.22 L 67.03 29.87 L 70.16 33.05 L 72.9 36.73 L 75.18 40.85 L 76.91 45.34 L 78.06 50.15 L 78.56 55.17 L 78.38 60.33 L 77.5 65.52 L 75.9 70.66 L 73.6 75.63 L 70.6 80.34 L 66.94 84.7 L 62.66 88.6 L 57.83 91.96 L 52.52 94.71 L 46.8 96.76 L 40.77 98.08 L 34.53 98.6 L 28.19 98.3 L 23.55 92.53 L 23.55 92.53 L 30.42 88.45 L 35.52 88.35 L 40.45 87.61 L 45.14 86.27 L 49.51 84.39 L 53.5 82.01 L 57.08 79.21 L 60.18 76.05 L 62.79 72.6 L 64.87 68.94 L 66.43 65.13 L 67.45 61.26 L 67.95 57.39 L 67.94 53.58 L 67.46 49.91 L 66.52 46.44 L 65.18 43.2 L 63.47 40.26 L 61.45 37.64 L 59.17 35.37 L 56.69 33.49 L 54.06 31.99 L 51.34 30.9 L 48.59 30.2 L 45.87 29.9 L 43.22 29.96 L 40.69 30.37 L 38.33 31.1 L 36.17 32.12 L 34.26 33.38 L 32.62 34.84 L 31.26 36.47 L 30.21 38.2 L 29.48 40 L 29.06 41.8 L 28.95 43.58 L 29.16 45.26 L 29.66 46.81 L 30.48 48.18 L 31.8 49.3 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'celestial',
    label: 'Spiral Galaxy',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'sundial': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96, height: 78 },
      paths: [
        {
          d: 'M 4 68 L 92 68 L 96 78 L 0 78 Z M 10 58 L 86 58 L 90 65 L 6 65 Z M 14 58 A 34 34 0 0 1 48 24 L 48 30 A 28 28 0 0 0 20 58 Z M 44 58 L 44 0 L 84 58 Z M 50 51 L 50 17 L 73 51 Z',
          fillRule: 'evenodd',
        },
      ],
    },
    family: 'celestial',
    label: 'Sundial',
    slots: ['wide', 'center'],
    origin: 'original',
  },
  'eclipse': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 90.28, height: 91.28 },
      paths: [
        {
          d: 'M 72.28 54 L 73.7 56.39 L 74.56 58.91 L 74.55 61.41 L 73.6 63.73 L 71.84 65.73 L 69.62 67.39 L 67.33 68.82 L 65.34 70.2 L 63.89 71.78 L 62.99 73.73 L 62.47 76.09 L 62.03 78.75 L 61.35 81.44 L 60.17 83.83 L 58.39 85.6 L 56.08 86.56 L 53.42 86.74 L 50.67 86.34 L 48.05 85.72 L 45.67 85.3 L 43.52 85.39 L 41.51 86.12 L 39.47 87.43 L 37.28 89 L 34.89 90.42 L 32.37 91.28 L 29.87 91.27 L 27.55 90.32 L 25.55 88.56 L 23.89 86.34 L 22.46 84.05 L 21.08 82.06 L 19.5 80.61 L 17.55 79.71 L 15.19 79.19 L 12.53 78.75 L 9.84 78.07 L 7.45 76.89 L 5.68 75.11 L 4.72 72.8 L 4.54 70.14 L 4.94 67.39 L 5.56 64.77 L 5.98 62.39 L 5.89 60.24 L 5.16 58.23 L 3.85 56.19 L 2.28 54 L 0.86 51.61 L 0 49.09 L 0.01 46.59 L 0.96 44.27 L 2.72 42.27 L 4.94 40.61 L 7.23 39.18 L 9.22 37.8 L 10.67 36.22 L 11.57 34.27 L 12.09 31.91 L 12.53 29.25 L 13.21 26.56 L 14.39 24.17 L 16.17 22.4 L 18.48 21.44 L 21.14 21.26 L 23.89 21.66 L 26.51 22.28 L 28.89 22.7 L 31.04 22.61 L 33.05 21.88 L 35.09 20.57 L 37.28 19 L 39.67 17.58 L 42.19 16.72 L 44.69 16.73 L 47.01 17.68 L 49.01 19.44 L 50.67 21.66 L 52.1 23.95 L 53.48 25.94 L 55.06 27.39 L 57.01 28.29 L 59.37 28.81 L 62.03 29.25 L 64.72 29.93 L 67.11 31.11 L 68.88 32.89 L 69.84 35.2 L 70.02 37.86 L 69.62 40.61 L 69 43.23 L 68.58 45.61 L 68.67 47.76 L 69.4 49.77 L 70.71 51.81 Z M 57.28 56 A 22 22 0 1 0 13.28 56 A 22 22 0 1 0 57.28 56 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 64.28 0 L 69.28 21 L 90.28 26 L 69.28 31 L 64.28 52 L 59.28 31 L 38.28 26 L 59.28 21 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'celestial',
    label: 'Eclipse',
    slots: ['small', 'center'],
    origin: 'original',
  },
  'constellation': {
    geometry: {
      viewBox: { x: 0, y: 0, width: 81, height: 95 },
      paths: [
        {
          d: 'M 10 11 L 12.55 18.45 L 20 21 L 12.55 23.55 L 10 31 L 7.45 23.55 L 0 21 L 7.45 18.45 Z M 42 0 L 44.8 8.2 L 53 11 L 44.8 13.8 L 42 22 L 39.2 13.8 L 31 11 L 39.2 8.2 Z M 72 24 L 74.29 30.71 L 81 33 L 74.29 35.29 L 72 42 L 69.71 35.29 L 63 33 L 69.71 30.71 Z M 46 43 L 49.05 51.95 L 58 55 L 49.05 58.05 L 46 67 L 42.95 58.05 L 34 55 L 42.95 51.95 Z M 16 75 L 18.55 82.45 L 26 85 L 18.55 87.55 L 16 95 L 13.45 87.55 L 6 85 L 13.45 82.45 Z M 24.02 18.92 L 28.34 17.57 A 2.2 2.2 0 0 0 27.03 13.37 L 22.71 14.72 A 2.2 2.2 0 0 0 24.02 18.92 Z M 52.8 21.64 L 60.22 27.09 A 2.2 2.2 0 0 0 62.82 23.54 L 55.4 18.1 A 2.2 2.2 0 0 0 52.8 21.64 Z M 60.65 39.72 L 56.79 42.99 A 2.2 2.2 0 0 0 59.64 46.34 L 63.5 43.08 A 2.2 2.2 0 0 0 60.65 39.72 Z M 35.88 42.41 L 21.69 29.01 A 2.2 2.2 0 0 0 18.67 32.21 L 32.86 45.61 A 2.2 2.2 0 0 0 35.88 42.41 Z M 33.13 64.76 L 24.34 73.54 A 2.2 2.2 0 0 0 27.46 76.66 L 36.24 67.87 A 2.2 2.2 0 0 0 33.13 64.76 Z',
          fillRule: 'nonzero',
        },
      ],
    },
    family: 'celestial',
    label: 'Constellation',
    slots: ['tall', 'center'],
    origin: 'original',
  },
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
          d: 'M 42.5 22 L 57.5 22 L 57.5 78 L 42.5 78 Z M 22 42.5 L 78 42.5 L 78 57.5 L 22 57.5 Z M 50 0 C 45 7 43.5 13 45 19 C 40 13 32.5 15 32.5 20 C 32.5 25 38 25.5 42 22.5 L 58 22.5 C 62 25.5 67.5 25 67.5 20 C 67.5 15 60 13 55 19 C 56.5 13 55 7 50 0 Z M 100 50 C 93 45 87 43.5 81 45 C 87 40 85 32.5 80 32.5 C 75 32.5 74.5 38 77.5 42 L 77.5 58 C 74.5 62 75 67.5 80 67.5 C 85 67.5 87 60 81 55 C 87 56.5 93 55 100 50 Z M 50 100 C 55 93 56.5 87 55 81 C 60 87 67.5 85 67.5 80 C 67.5 75 62 74.5 58 77.5 L 42 77.5 C 38 74.5 32.5 75 32.5 80 C 32.5 85 40 87 45 81 C 43.5 87 45 93 50 100 Z M 0 50 C 7 55 13 56.5 19 55 C 13 60 15 67.5 20 67.5 C 25 67.5 25.5 62 22.5 58 L 22.5 42 C 25.5 38 25 32.5 20 32.5 C 15 32.5 13 40 19 45 C 13 43.5 7 45 0 50 Z',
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
          d: 'M 30 88 L 70 88 L 74 96 L 26 96 Z M 46 10 L 54 10 L 55 88 L 45 88 Z M 56 6 A 6 6 0 1 1 44 6 A 6 6 0 1 1 56 6 Z M 14 16 L 86 16 L 88 22 L 12 22 Z M 15.3 21.41 L 1.3 61.41 A 1.8 1.8 0 0 0 4.7 62.59 L 18.7 22.59 A 1.8 1.8 0 0 0 15.3 21.41 Z M 15.3 22.59 L 29.3 62.59 A 1.8 1.8 0 0 0 32.7 61.41 L 18.7 21.41 A 1.8 1.8 0 0 0 15.3 22.59 Z M 0 62 L 34 62 C 31 76 3 76 0 62 Z M 81.3 21.41 L 67.3 61.41 A 1.8 1.8 0 0 0 70.7 62.59 L 84.7 22.59 A 1.8 1.8 0 0 0 81.3 21.41 Z M 81.3 22.59 L 95.3 62.59 A 1.8 1.8 0 0 0 98.7 61.41 L 84.7 21.41 A 1.8 1.8 0 0 0 81.3 22.59 Z M 66 62 L 100 62 C 97 76 69 76 66 62 Z',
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
          d: 'M 49 0 L 53.97 36.99 L 72.33 25.67 L 61.01 44.03 L 98 49 L 61.01 53.97 L 72.33 72.33 L 53.97 61.01 L 49 98 L 44.03 61.01 L 25.67 72.33 L 36.99 53.97 L 0 49 L 36.99 44.03 L 25.67 25.67 L 44.03 36.99 Z M 41 47.5 L 5 47.5 L 40.5 40 Z M 44.4 42.28 L 29.55 27.43 L 49.35 36.63 Z M 50.5 41 L 50.5 5 L 58 40.5 Z M 55.72 44.4 L 70.57 29.55 L 61.37 49.35 Z M 57 50.5 L 93 50.5 L 57.5 58 Z M 53.6 55.72 L 68.45 70.57 L 48.65 61.37 Z M 47.5 57 L 47.5 93 L 40 57.5 Z M 42.28 53.6 L 27.43 68.45 L 36.63 48.65 Z',
          fillRule: 'evenodd',
        },
        {
          d: 'M 56.5 49 A 7.5 7.5 0 1 1 41.5 49 A 7.5 7.5 0 1 1 56.5 49 Z M 52.8 49 A 3.8 3.8 0 1 0 45.2 49 A 3.8 3.8 0 1 0 52.8 49 Z',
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
          d: 'M 96.04 69.46 A 78 78 0 0 1 0 69.46 L 6.77 60.8 A 67 67 0 0 0 89.27 60.8 Z M 45.36 6.22 L 5.36 66.22 A 3.2 3.2 0 0 0 10.68 69.78 L 50.68 9.78 A 3.2 3.2 0 0 0 45.36 6.22 Z M 45.36 9.78 L 85.36 69.78 A 3.2 3.2 0 0 0 90.68 66.22 L 50.68 6.22 A 3.2 3.2 0 0 0 45.36 9.78 Z M 45.52 8 L 45.52 80 A 2.5 2.5 0 0 0 50.52 80 L 50.52 8 A 2.5 2.5 0 0 0 45.52 8 Z M 45.02 8 L 51.02 8 L 64.02 83 L 56.02 85 Z M 16.02 28 L 70.02 40 L 68.02 48 L 14.02 36 Z M 56.02 8 A 8 8 0 1 1 40.02 8 A 8 8 0 1 1 56.02 8 Z',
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
          d: 'M 30 0 C 56 0 70 18 70 40 L 78 48 L 68 58 C 66 68 64 76 72 90 L 0 90 C 8 76 8 64 4 52 C -2 30 6 0 30 0 Z M 38 30 L 73 32 L 71 39 L 38 37 Z M 44 46 L 64 48 L 62 53 L 42 51 Z M 8 73 L 63 73 L 61 78 L 6 78 Z',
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
          d: 'M 4 47 C 4 71 24 87 46 85 C 64 83 78 69 86 51 L 78 39 C 68 61 54 71 38 69 C 24 67 16 57 14 45 Z M 0 41 L 16 41 L 16 47 L 0 47 Z M 36 65 L 42 65 L 42 87 L 36 87 Z M 16 45 C 16 17 34 3 44 3 C 56 3 68 19 68 45 L 61 47 C 61 24 51 10 44 10 C 36 10 23 21 23 47 Z M 50 6 A 6 6 0 1 1 38 6 A 6 6 0 1 1 50 6 Z',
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
          d: 'M 10 66.82 L 66 66.82 C 66 86.82 54 94.82 38 94.82 C 22 94.82 10 86.82 10 66.82 Z M 10 68.82 C -2 52.82 0 32.82 10 16.82 C 14 8.82 8 0.82 0 2.82 C 12 -5.18 24 4.82 18 20.82 C 10 36.82 12 52.82 20 68.82 Z M 66 68.82 C 78 52.82 76 32.82 66 16.82 C 62 8.82 68 0.82 76 2.82 C 64 -5.18 52 4.82 58 20.82 C 66 36.82 64 52.82 56 68.82 Z M 12 14.82 L 64 14.82 L 64 21.82 L 12 21.82 Z M 24 20.82 L 26.8 20.82 L 26.8 68.82 L 24 68.82 Z M 32 20.82 L 34.8 20.82 L 34.8 68.82 L 32 68.82 Z M 40 20.82 L 42.8 20.82 L 42.8 68.82 L 40 68.82 Z M 48 20.82 L 50.8 20.82 L 50.8 68.82 L 48 68.82 Z',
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
          d: 'M 31.5 26 L 40.5 26 L 39.5 100 L 32.5 100 Z M 26 46 L 46 46 L 46 52.5 L 26 52.5 Z M 36 0 L 45 22 L 40 18 L 40 28 L 32 28 L 32 18 L 27 22 Z M 4 26 C 4 45 19 50 36 50 C 53 50 68 45 68 26 L 60 26 C 60 39 48 42 36 42 C 24 42 12 39 12 26 Z M 8 5 L 16 26 L 11.5 22 L 11.5 30 L 4.5 30 L 4.5 22 L 0 26 Z M 64 5 L 72 26 L 67.5 22 L 67.5 30 L 60.5 30 L 60.5 22 L 56 26 Z',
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
} as const satisfies HeraldryCatalog<string>;
