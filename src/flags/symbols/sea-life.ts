import type { CatalogEntry } from '../types.ts';

/**
 * Sea life motif catalog (9 local monochrome SVG silhouettes).
 */
export const seaLife = {
  "fish": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 64 },
      paths: [
        {
          d: "M 0 18 L 18 32 C 28 18 46 10 66 12 L 58 0 L 74 12 C 86 16 94 24 100 34 C 94 44 86 52 72 54 L 58 64 L 64 54 C 44 56 28 48 18 36 L 0 50 L 8 34 Z M 85.5 30 A 3.5 3.5 0 1 0 78.5 30 A 3.5 3.5 0 1 0 85.5 30 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "sea-life",
    label: "Fish",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "scallop-shell": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92, height: 80 },
      paths: [
        {
          d: "M 46 0 C 70 0 90 16 92 38 C 92 52 78 64 64 70 L 70 80 L 22 80 L 28 70 C 14 64 0 52 0 38 C 2 16 22 0 46 0 Z M 46 10 L 43 64 L 49 64 Z M 30 14 L 39 64 L 43 63 Z M 62 14 L 49 63 L 53 64 Z M 16 24 L 34 64 L 38 62 Z M 76 24 L 54 62 L 58 64 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "sea-life",
    label: "Scallop Shell",
    slots: ["small", "center"],
    origin: 'original',
  },
  "dolphin": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 98, height: 72 },
      paths: [
        {
          d: "M 4 56 C 16 32 36 16 58 16 L 64 0 L 72 18 C 82 22 90 30 94 38 L 98 42 L 88 44 C 80 42 72 38 62 36 C 50 34 36 40 26 54 L 42 62 L 34 68 L 20 60 L 12 72 L 0 70 L 8 58 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "sea-life",
    label: "Dolphin",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "whale-tail": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 91.06, height: 69.54 },
      paths: [
        {
          d: "M 45.53 24.39 C 39.53 12.39 27.53 2.39 11.53 0.39 C 1.53 -1.61 -2.47 4.39 1.53 12.39 C 9.53 26.39 23.53 34.39 37.53 36.39 L 37.53 56.39 L 53.53 56.39 L 53.53 36.39 C 67.53 34.39 81.53 26.39 89.53 12.39 C 93.53 4.39 89.53 -1.61 79.53 0.39 C 63.53 2.39 51.53 12.39 45.53 24.39 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 3.53 62.39 C 19.53 56.39 33.53 64.39 45.53 60.39 C 57.53 56.39 71.53 64.39 87.53 60.39 L 87.53 68.39 C 71.53 72.39 57.53 64.39 45.53 68.39 C 33.53 72.39 19.53 64.39 3.53 68.39 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "sea-life",
    label: "Whale Tail",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "seahorse": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 54, height: 98.3 },
      paths: [
        {
          d: "M 14 0 L 18 8 L 26 4 L 26 12 C 34 14 40 20 42 26 L 54 28 L 54 33 L 38 32 C 32 32 28 36 30 42 C 34 52 34 64 26 74 C 18 84 8 90 16 94 C 22 96 28 92 28 86 C 28 82 24 80 21 82 C 25 76 32 78 34 84 C 36 92 28 100 16 98 C 4 96 2 84 10 72 C 16 64 16 54 10 46 L 2 50 L 0 36 L 10 36 C 8 26 8 16 12 10 L 8 4 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "sea-life",
    label: "Seahorse",
    slots: ["tall", "center"],
    origin: 'original',
  },
  "octopus": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 83.21, height: 90.5 },
      paths: [
        {
          d: "M 41.61 0 C 57.61 0 67.61 12 65.61 30 C 64.61 38 59.61 44 55.61 48 C 65.61 48 75.61 52 81.61 62 C 85.61 68 81.61 74 75.61 70 C 69.61 66 63.61 60 55.61 58 C 61.61 66 65.61 76 63.61 86 C 61.61 92 54.61 92 53.61 86 C 51.61 76 48.61 68 44.61 62 L 41.61 90 L 35.61 90 L 38.61 62 C 34.61 68 31.61 76 29.61 86 C 28.61 92 21.61 92 19.61 86 C 17.61 76 21.61 66 27.61 58 C 19.61 60 13.61 66 7.61 70 C 1.61 74 -2.39 68 1.61 62 C 7.61 52 17.61 48 27.61 48 C 23.61 44 18.61 38 17.61 30 C 15.61 12 25.61 0 41.61 0 Z M 37.61 28 A 4 4 0 1 0 29.61 28 A 4 4 0 1 0 37.61 28 Z M 53.61 28 A 4 4 0 1 0 45.61 28 A 4 4 0 1 0 53.61 28 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "sea-life",
    label: "Octopus",
    slots: ["center", "tall"],
    origin: 'original',
  },
  "crab": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96, height: 72 },
      paths: [
        {
          d: "M 24 0 C 14 4 10 14 16 22 L 24 14 L 20 24 C 24 28 30 30 34 28 C 42 24 54 24 62 28 C 66 30 72 28 76 24 L 72 14 L 80 22 C 86 14 82 4 72 0 C 70 8 66 14 60 18 C 52 16 44 16 36 18 C 30 14 26 8 24 0 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 24 32 C 24 24 72 24 72 32 C 78 38 78 52 70 58 L 86 66 L 82 72 L 64 62 C 54 66 42 66 32 62 L 14 72 L 10 66 L 26 58 C 18 52 18 38 24 32 Z M 16 36 L 2 30 L 0 36 L 16 42 Z M 80 36 L 94 30 L 96 36 L 80 42 Z M 16 46 L 2 48 L 2 54 L 18 52 Z M 80 46 L 94 48 L 94 54 L 78 52 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "sea-life",
    label: "Crab",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "sea-turtle": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92, height: 84 },
      paths: [
        {
          d: "M 46 0 C 52 0 56 6 54 14 L 58 20 C 70 16 84 18 92 28 C 82 34 72 36 64 36 C 66 46 64 58 58 66 L 68 82 L 56 84 L 50 72 L 46 82 L 42 72 L 36 84 L 24 82 L 34 66 C 28 58 26 46 28 36 C 20 36 10 34 0 28 C 8 18 22 16 34 20 L 38 14 C 36 6 40 0 46 0 Z M 46 24 L 36 34 L 36 54 L 46 64 L 56 54 L 56 34 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "sea-life",
    label: "Sea Turtle",
    slots: ["center", "tall"],
    origin: 'original',
  },
  "nautilus": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 90, height: 80 },
      paths: [
        {
          d: "M 46 0 C 72 0 90 18 90 42 C 90 64 72 80 48 80 C 24 80 4 66 0 48 L 28 46 C 30 36 38 30 46 30 C 54 30 60 36 60 44 C 60 50 54 54 48 54 C 42 54 38 50 38 44 C 38 40 42 38 46 38 L 46 44 C 49 44 52 41 52 38 C 52 34 48 32 44 32 C 36 32 30 38 30 46 L 0 44 C 4 18 22 0 46 0 Z M 46 8 C 30 8 16 18 10 32 L 26 36 C 30 26 38 22 46 22 Z M 52 8 L 50 22 C 58 23 64 28 67 35 L 82 28 C 76 16 65 9 52 8 Z M 83 35 L 68 40 C 68 48 64 56 56 60 L 66 72 C 78 64 84 50 83 35 Z M 59 74 L 50 62 C 42 63 34 60 29 53 L 12 60 C 22 72 42 78 59 74 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "sea-life",
    label: "Nautilus",
    slots: ["center", "wide"],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;
