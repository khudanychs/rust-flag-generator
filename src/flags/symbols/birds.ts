import type { CatalogEntry } from '../types.ts';

/**
 * Birds motif catalog (9 local monochrome SVG silhouettes).
 */
export const birds = {
  "falcon": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92, height: 90 },
      paths: [
        {
          d: "M 42 0 C 48 0 54 4 57 10 L 64 12 L 56 16 C 58 22 55 29 51 34 C 64 22 80 8 92 0 C 88 20 76 38 58 50 C 56 60 52 70 50 78 L 58 90 L 50 90 L 45 80 L 40 90 L 34 90 L 40 76 C 34 68 30 56 32 46 C 14 34 4 18 0 0 C 14 8 30 20 40 32 C 36 24 35 12 38 4 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "birds",
    label: "Falcon",
    slots: ["center", "wide", "tall"],
    origin: 'original',
  },
  "dove": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96, height: 74 },
      paths: [
        {
          d: "M 0 54 C 14 48 24 44 34 38 C 22 26 14 12 14 0 C 30 8 42 20 48 34 C 52 22 60 12 72 6 C 70 18 66 28 60 38 C 66 34 72 30 78 30 C 84 30 88 33 90 37 L 96 38 L 89 41 C 86 50 78 58 66 62 C 52 66 38 66 24 64 L 6 74 L 12 60 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "birds",
    label: "Dove",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "swan": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92, height: 72.38 },
      paths: [
        {
          d: "M 82 14.38 L 92 17.38 L 82 20.38 C 78 24.38 74 20.38 72 16.38 C 68 10.38 62 10.38 62 18.38 C 62 28.38 74 38.38 72 52.38 C 70 64.38 58 72.38 40 72.38 L 12 72.38 C 6 64.38 2 56.38 0 46.38 C 10 48.38 18 42.38 24 32.38 C 32 20.38 44 18.38 54 28.38 C 59 33.38 61 40.38 60 48.38 C 64 40.38 60 30.38 56 22.38 C 52 12.38 56 2.38 66 0.38 C 74 -1.62 81 4.38 82 14.38 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "birds",
    label: "Swan",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "owl": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 61.04, height: 94 },
      paths: [
        {
          d: "M 8.52 0 L 18.52 10 C 26.52 7 34.52 7 42.52 10 L 52.52 0 L 52.52 18 C 58.52 28 62.52 42 60.52 58 C 58.52 72 50.52 82 40.52 86 L 44.52 94 L 36.52 94 L 33.52 87 L 30.52 94 L 27.52 87 L 24.52 94 L 16.52 94 L 20.52 86 C 10.52 82 2.52 72 0.52 58 C -1.48 42 2.52 28 8.52 18 Z M 28.02 26 A 7.5 7.5 0 1 0 13.02 26 A 7.5 7.5 0 1 0 28.02 26 Z M 48.02 26 A 7.5 7.5 0 1 0 33.02 26 A 7.5 7.5 0 1 0 48.02 26 Z M 30.52 30 L 34.52 38 L 30.52 42 L 26.52 38 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "birds",
    label: "Owl",
    slots: ["tall", "center"],
    origin: 'original',
  },
  "raven": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92, height: 82 },
      paths: [
        {
          d: "M 60 0 C 67 0 73 4 76 10 L 92 14 L 76 19 C 74 27 68 34 62 40 C 60 50 54 58 44 62 L 48 78 L 56 82 L 38 82 L 42 78 L 38 64 L 32 78 L 38 82 L 22 82 L 28 78 L 32 62 L 0 74 L 12 56 C 20 42 32 26 46 14 C 49 6 54 0 60 0 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "birds",
    label: "Raven",
    slots: ["wide", "center"],
    origin: 'original',
  },
  "heron": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 84, height: 92 },
      paths: [
        {
          d: "M 46 0 C 52 0 56 4 58 8 L 84 8 L 58 14 C 54 20 48 24 46 30 C 44 36 52 40 52 50 C 52 60 42 68 32 70 L 32 92 L 26 92 L 26 70 L 18 92 L 12 92 L 20 68 L 0 60 L 12 46 C 20 36 30 32 38 34 C 36 26 38 16 42 10 L 30 6 L 42 4 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "birds",
    label: "Heron",
    slots: ["tall", "center"],
    origin: 'original',
  },
  "pelican": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 86, height: 88 },
      paths: [
        {
          d: "M 46 0 C 54 0 60 6 62 14 L 86 22 C 80 34 68 42 56 38 C 52 36 50 30 50 24 C 44 24 42 30 46 38 C 52 48 50 62 38 68 L 42 86 L 50 88 L 30 88 L 34 84 L 30 70 L 22 86 L 14 88 L 22 68 C 10 64 2 54 0 42 C 8 40 18 36 26 28 C 32 22 34 10 38 4 C 40 1 43 0 46 0 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "birds",
    label: "Pelican",
    slots: ["center", "tall"],
    origin: 'original',
  },
  "swallow": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96, height: 82 },
      paths: [
        {
          d: "M 48 28 C 64 18 82 8 96 4 C 86 22 72 34 56 40 C 54 52 52 60 50 66 L 64 82 L 48 70 L 32 82 L 46 66 C 44 60 42 52 40 40 C 24 34 10 22 0 4 C 14 8 32 18 48 28 C 44 20 44 12 48 6 L 52 0 L 51 8 C 53 14 52 22 48 28 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "birds",
    label: "Swallow",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "rooster": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 84, height: 92 },
      paths: [
        {
          d: "M 60 0 L 64 8 L 70 2 L 70 10 L 76 8 L 73 16 L 84 20 L 74 24 C 75 29 72 33 68 34 C 66 42 62 54 54 62 L 56 84 L 64 92 L 48 92 L 50 84 L 46 66 L 38 84 L 44 92 L 28 92 L 34 84 L 38 66 C 28 64 20 56 18 44 C 10 32 2 20 0 10 C 12 10 24 20 28 34 C 26 20 18 10 10 4 C 24 4 36 14 38 32 C 44 28 50 24 54 18 C 54 10 56 4 60 0 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "birds",
    label: "Rooster",
    slots: ["center", "tall", "wide"],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;
