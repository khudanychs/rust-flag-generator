import type { CatalogEntry } from '../types.ts';

/**
 * Land animals motif catalog (10 local monochrome SVG silhouettes).
 */
export const landAnimals = {
  "lion": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 87.08, height: 80.07 },
      paths: [
        {
          d: "M 61.08 2.07 C 71.08 2.07 79.08 8.07 79.08 16.07 L 87.08 20.07 L 81.08 28.07 C 77.08 32.07 71.08 32.07 67.08 30.07 C 69.08 36.07 65.08 42.07 57.08 44.07 L 77.08 36.07 L 81.08 44.07 L 59.08 52.07 C 59.08 62.07 61.08 72.07 63.08 80.07 L 53.08 80.07 L 51.08 54.07 C 43.08 52.07 37.08 50.07 31.08 50.07 L 37.08 80.07 L 27.08 80.07 L 23.08 52.07 L 17.08 80.07 L 7.08 80.07 L 15.08 46.07 C 7.08 42.07 3.08 34.07 7.08 24.07 C -0.92 20.07 -2.92 8.07 5.08 2.07 C 9.08 -1.93 15.08 0.07 15.08 6.07 C 15.08 10.07 11.08 12.07 7.08 10.07 C 5.08 16.07 9.08 22.07 17.08 22.07 C 29.08 20.07 41.08 18.07 49.08 10.07 C 51.08 4.07 55.08 2.07 61.08 2.07 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Lion",
    slots: ["center", "wide"],
    origin: 'original',
  },
  "stag": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 78, height: 90 },
      paths: [
        {
          d: "M 46 0 L 48 10 L 56 2 L 54 14 L 66 8 L 56 22 C 62 24 66 28 66 32 L 78 34 L 66 40 C 62 44 56 44 52 42 L 46 54 L 44 90 L 38 90 L 38 62 L 22 62 L 18 90 L 12 90 L 16 62 L 6 90 L 0 90 L 8 58 C 4 54 2 48 6 42 L 0 38 L 8 38 C 16 40 28 42 38 40 L 44 24 L 34 10 L 40 12 L 38 0 L 46 10 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Stag",
    slots: ["center", "tall"],
    origin: 'original',
  },
  "wolf": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 94, height: 80 },
      paths: [
        {
          d: "M 66 12 L 74 0 L 78 10 L 94 14 L 80 22 C 78 28 72 34 66 38 L 68 80 L 62 80 L 60 52 L 48 52 L 52 80 L 46 80 L 42 52 L 28 52 L 24 80 L 18 80 L 22 50 L 12 78 L 6 76 L 16 44 C 8 52 2 56 0 48 C 4 36 14 28 26 26 C 40 24 54 22 66 12 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Wolf",
    slots: ["center", "wide"],
    origin: 'original',
  },
  "bear": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92.52, height: 57.08 },
      paths: [
        {
          d: "M 22 5.08 C 36 -2.92 52 -0.92 64 7.08 C 68 1.08 74 1.08 76 7.08 L 84 7.08 C 90 9.08 94 15.08 92 21.08 L 80 25.08 C 78 33.08 74 41.08 74 57.08 L 62 57.08 L 62 41.08 L 50 41.08 L 52 57.08 L 40 57.08 L 38 41.08 L 26 41.08 L 24 57.08 L 12 57.08 L 14 37.08 L 10 57.08 L 0 57.08 C 0 35.08 4 15.08 22 5.08 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Bear",
    slots: ["wide", "center"],
    origin: 'original',
  },
  "horse": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 86, height: 76.79 },
      paths: [
        {
          d: "M 66 2.79 L 70 10.79 L 86 20.79 L 80 26.79 C 74 24.79 68 20.79 64 18.79 C 60 24.79 60 32.79 62 38.79 L 84 34.79 L 86 40.79 L 64 46.79 L 80 54.79 L 76 60.79 L 56 50.79 C 48 52.79 40 52.79 32 50.79 L 20 76.79 L 12 74.79 L 24 46.79 L 8 68.79 L 2 62.79 L 16 38.79 C 8 44.79 2 52.79 0 42.79 C 2 30.79 12 24.79 24 26.79 C 36 28.79 46 24.79 52 14.79 C 44 16.79 38 12.79 44 4.79 C 50 -1.21 58 -1.21 66 2.79 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Horse",
    slots: ["center", "wide"],
    origin: 'original',
  },
  "bull": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96, height: 63.56 },
      paths: [
        {
          d: "M 76 1.56 C 82 -2.44 88 1.56 86 9.56 L 96 17.56 L 86 27.56 C 80 31.56 72 31.56 66 27.56 L 68 63.56 L 60 63.56 L 58 43.56 L 46 43.56 L 52 63.56 L 44 63.56 L 38 43.56 L 26 43.56 L 22 63.56 L 14 63.56 L 18 39.56 L 8 61.56 L 2 57.56 L 12 29.56 C 6 35.56 2 41.56 0 31.56 C 4 19.56 16 9.56 34 9.56 C 50 9.56 62 11.56 72 15.56 C 76 11.56 78 7.56 76 1.56 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Bull",
    slots: ["wide", "center"],
    origin: 'original',
  },
  "fox": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92.3, height: 76 },
      paths: [
        {
          d: "M 62.3 0 L 68.3 10 L 74.3 0 L 76.3 12 L 92.3 18 L 76.3 24 C 74.3 32 68.3 38 62.3 42 L 62.3 76 L 54.3 76 L 54.3 50 L 44.3 50 L 46.3 76 L 38.3 76 L 34.3 48 L 24.3 48 L 20.3 76 L 12.3 76 L 16.3 46 C 6.3 50 -1.7 44 0.3 32 C 2.3 20 12.3 14 22.3 20 C 32.3 26 44.3 24 54.3 16 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Fox",
    slots: ["center", "wide"],
    origin: 'original',
  },
  "elephant": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 95.05, height: 57.77 },
      paths: [
        {
          d: "M 14 7.77 C 28 -2.23 50 -2.23 64 5.77 C 74 5.77 82 11.77 84 21.77 C 86 29.77 90 33.77 94 25.77 C 98 33.77 90 43.77 80 37.77 C 76 33.77 74 27.77 72 23.77 L 72 57.77 L 60 57.77 L 60 37.77 L 50 37.77 L 50 57.77 L 38 57.77 L 38 37.77 L 26 37.77 L 26 57.77 L 14 57.77 L 14 35.77 L 6 55.77 L 0 53.77 L 6 27.77 C 4 17.77 8 11.77 14 7.77 Z M 56 9.77 C 48 9.77 44 17.77 46 25.77 C 50 29.77 58 27.77 60 19.77 C 62 13.77 60 9.77 56 9.77 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "land-animals",
    label: "Elephant",
    slots: ["wide", "center"],
    origin: 'original',
  },
  "ram": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 88, height: 71.63 },
      paths: [
        {
          d: "M 54 3.63 C 66 -4.37 80 1.63 82 13.63 C 84 23.63 76 31.63 66 31.63 C 60 31.63 56 25.63 58 19.63 C 60 15.63 66 15.63 68 19.63 C 68 11.63 60 9.63 56 13.63 C 62 17.63 68 23.63 74 27.63 L 88 23.63 L 84 33.63 L 68 35.63 L 62 39.63 L 62 71.63 L 54 71.63 L 52 45.63 L 38 45.63 L 42 71.63 L 34 71.63 L 30 45.63 L 18 45.63 L 16 71.63 L 8 71.63 L 10 41.63 L 0 39.63 L 2 29.63 L 10 27.63 C 12 15.63 24 11.63 40 13.63 C 48 14.63 50 7.63 54 3.63 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Ram",
    slots: ["wide", "center"],
    origin: 'original',
  },
  "hare": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 82.3, height: 68 },
      paths: [
        {
          d: "M 49.3 21.5 L 36.3 6 L 51.3 15.5 L 42.3 0 L 59.3 19.5 C 65.3 19.5 70.3 20.5 74.3 24 L 80.3 28 L 72.3 32 C 66.3 34 62.3 36 60.3 40 L 82.3 46 L 80.3 52 L 56.3 46 C 44.3 48 34.3 50 24.3 52 L 6.3 68 L 0.3 62 L 18.3 44 C 6.3 46 -1.7 40 0.3 32 C 2.3 24 12.3 22 24.3 24 C 36.3 26 44.3 24.5 49.3 21.5 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Hare",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;
