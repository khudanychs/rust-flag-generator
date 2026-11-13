import type { CatalogEntry } from '../types.ts';

/**
 * Plants motif catalog (12 local monochrome SVG silhouettes).
 */
export const plants = {
  "oak-leaf": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 53.26, height: 98 },
      paths: [
        {
          d: "M 26.63 0 C 33.63 0 37.63 6 35.63 13 C 42.63 11 49.63 16 47.63 24 C 45.63 29 40.63 31 38.63 33 C 47.63 31 55.63 38 52.63 47 C 50.63 53 43.63 55 38.63 56 C 47.63 57 52.63 66 47.63 74 C 42.63 80 34.63 79 29.63 77 L 29.63 98 L 23.63 98 L 23.63 77 C 18.63 79 10.63 80 5.63 74 C 0.63 66 5.63 57 14.63 56 C 9.63 55 2.63 53 0.63 47 C -2.37 38 5.63 31 14.63 33 C 12.63 31 7.63 29 5.63 24 C 3.63 16 10.63 11 17.63 13 C 15.63 6 19.63 0 26.63 0 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Oak Leaf",
    slots: ["small", "tall", "center"],
    origin: 'original',
  },
  "maple-leaf": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92, height: 100 },
      paths: [
        {
          d: "M 46 0 L 54 18 L 64 15 L 60 36 L 78 28 L 75 38 L 92 42 L 80 55 L 84 64 L 60 68 L 63 77 L 49 74 L 49 100 L 43 100 L 43 74 L 29 77 L 32 68 L 8 64 L 12 55 L 0 42 L 17 38 L 14 28 L 32 36 L 28 15 L 38 18 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Maple Leaf",
    slots: ["small", "center"],
    origin: 'original',
  },
  "palm-tree": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 92, height: 96.29 },
      paths: [
        {
          d: "M 46 30.29 C 32 14.29 14 14.29 0 24.29 C 12 22.29 26 24.29 37 33.29 C 22 30.29 8 36.29 0 50.29 C 14 42.29 28 41.29 41 41.29 C 35 60.29 34 78.29 36 96.29 L 50 96.29 C 46 78.29 46 59.29 50 41.29 C 64 41.29 78 42.29 92 50.29 C 84 36.29 70 30.29 55 33.29 C 66 24.29 80 22.29 92 24.29 C 78 14.29 60 14.29 49 29.29 C 52 14.29 62 4.29 74 0.29 C 59 -1.71 48 6.29 46 22.29 C 44 6.29 33 -1.71 18 0.29 C 30 4.29 40 14.29 46 30.29 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Palm Tree",
    slots: ["small", "tall", "center"],
    origin: 'original',
  },
  "pine-tree": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 72, height: 100 },
      paths: [
        {
          d: "M 36 0 L 56 28 L 44 28 L 64 54 L 48 54 L 72 82 L 42 82 L 42 100 L 30 100 L 30 82 L 0 82 L 24 54 L 8 54 L 28 28 L 16 28 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Pine Tree",
    slots: ["small", "tall", "center"],
    origin: 'original',
  },
  "olive-branch": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 84, height: 88 },
      paths: [
        {
          d: "M 0 84 C 18 68 42 44 70 12 L 74 16 C 46 48 22 72 4 88 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 68 14 C 70 4 78 0 84 0 C 84 8 78 16 68 14 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 52 30 C 44 18 48 6 56 2 C 60 12 60 24 52 30 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 54 34 C 66 28 78 32 82 40 C 72 44 60 42 54 34 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 34 48 C 24 36 28 22 36 16 C 42 28 42 40 34 48 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 38 52 C 52 46 64 50 70 60 C 58 64 44 62 38 52 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 16 66 C 6 54 8 40 18 34 C 24 46 24 58 16 66 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 20 70 C 34 64 46 68 52 78 C 40 82 26 80 20 70 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 53 22 A 5 6 0 1 0 43 22 A 5 6 0 1 0 53 22 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 35 60 A 5 6 0 1 0 25 60 A 5 6 0 1 0 35 60 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Olive Branch",
    slots: ["wide", "tall", "center"],
    origin: 'original',
  },
  "wheat-sheaf": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 55.02, height: 96 },
      paths: [
        {
          d: "M 15.51 60 L 39.51 60 L 41.51 66 L 13.51 66 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 18.51 69 L 36.51 69 L 45.51 96 L 34.51 96 L 30.51 74 L 27.51 96 L 24.51 74 L 20.51 96 L 9.51 96 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 27.51 0 C 32.51 8 33.51 18 27.51 26 C 21.51 18 22.51 8 27.51 0 Z M 21.51 18 C 26.51 26 26.51 36 22.51 44 C 16.51 36 16.51 26 21.51 18 Z M 33.51 18 C 38.51 26 38.51 36 32.51 44 C 28.51 36 28.51 26 33.51 18 Z M 24.51 42 L 30.51 42 L 29.51 57 L 25.51 57 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 5.51 12 C 12.51 18 15.51 28 12.51 37 C 5.51 31 2.51 21 5.51 12 Z M 0.51 30 C 7.51 35 11.51 44 10.51 52 C 2.51 48 -1.49 38 0.51 30 Z M 12.51 36 L 17.51 34 L 22.51 57 L 17.51 57 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 49.51 12 C 52.51 21 49.51 31 42.51 37 C 39.51 28 42.51 18 49.51 12 Z M 54.51 30 C 56.51 38 52.51 48 44.51 52 C 43.51 44 47.51 35 54.51 30 Z M 37.51 34 L 42.51 36 L 37.51 57 L 32.51 57 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Wheat Sheaf",
    slots: ["tall", "center"],
    origin: 'original',
  },
  "lotus": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 88, height: 76 },
      paths: [
        {
          d: "M 44 0 C 54 16 58 36 44 60 C 30 36 34 16 44 0 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 20 14 C 32 22 39 40 37 60 C 24 50 15 32 20 14 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 68 14 C 73 32 64 50 51 60 C 49 40 56 22 68 14 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 0 36 C 16 38 28 48 33 62 C 16 62 4 52 0 36 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 88 36 C 84 52 72 62 55 62 C 60 48 72 38 88 36 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 20 66 C 36 68 52 68 68 66 C 60 74 50 76 44 76 C 38 76 28 74 20 66 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Lotus",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "acorn": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 60, height: 98 },
      paths: [
        {
          d: "M 26 0 L 34 0 L 34 12 C 48 13 58 21 60 34 L 0 34 C 2 21 12 13 26 12 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 4 40 L 56 40 C 56 68 44 88 30 98 C 16 88 4 68 4 40 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Acorn",
    slots: ["small", "tall", "center"],
    origin: 'original',
  },
  "fern-frond": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 64, height: 94 },
      paths: [
        {
          d: "M 28 94 L 28 78 C 14 78 4 74 0 68 C 10 66 20 68 28 70 L 28 61 C 14 60 6 54 2 48 C 12 47 21 50 28 53 L 28 44 C 16 42 10 36 8 30 C 16 30 23 34 28 37 L 28 28 C 20 24 18 14 24 6 C 30 -2 44 -2 50 6 C 56 14 52 24 44 26 C 38 27 33 23 34 17 C 35 13 39 12 42 14 C 40 9 34 8 31 12 C 28 17 30 23 34 28 L 34 36 C 41 32 48 30 56 30 C 54 36 48 42 34 44 L 34 53 C 42 50 52 47 62 48 C 58 54 50 60 34 61 L 34 70 C 44 68 54 66 64 68 C 60 74 50 78 34 78 L 34 94 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Fern Frond",
    slots: ["tall", "center"],
    origin: 'original',
  },
  "cactus": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 76, height: 94 },
      paths: [
        {
          d: "M 38 0 C 44 0 48 5 48 12 L 48 42 L 56 42 C 60 42 62 39 62 34 L 62 24 A 7 7 0 0 1 76 24 L 76 38 C 76 49 68 55 57 55 L 48 55 L 48 94 L 28 94 L 28 66 L 19 66 C 8 66 0 60 0 49 L 0 32 A 7 7 0 0 1 14 32 L 14 45 C 14 50 16 53 20 53 L 28 53 L 28 12 C 28 5 32 0 38 0 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Cactus",
    slots: ["small", "tall", "center"],
    origin: 'original',
  },
  "tulip": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 61.7, height: 94 },
      paths: [
        {
          d: "M 6.85 4 C 12.85 8 18.85 16 21.85 22 L 30.85 0 L 39.85 22 C 42.85 16 48.85 8 54.85 4 C 58.85 22 53.85 42 34.85 46 L 34.85 78 C 46.85 68 58.85 54 60.85 42 C 64.85 60 54.85 80 34.85 90 L 34.85 94 L 26.85 94 L 26.85 90 C 6.85 80 -3.15 60 0.85 42 C 2.85 54 14.85 68 26.85 78 L 26.85 46 C 7.85 42 2.85 22 6.85 4 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Tulip",
    slots: ["small", "tall", "center"],
    origin: 'original',
  },
  "clover": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 94.39, height: 95.19 },
      paths: [
        {
          d: "M 47.19 39.19 C 33.19 27.19 29.19 9.19 39.19 1.19 C 43.19 -1.81 47.19 1.19 47.19 6.19 C 47.19 1.19 51.19 -1.81 55.19 1.19 C 65.19 9.19 61.19 27.19 47.19 39.19 Z M 43.19 44.19 C 29.19 31.19 9.19 29.19 1.19 39.19 C -1.81 43.19 1.19 48.19 6.19 49.19 C 0.19 51.19 -1.81 56.19 2.19 61.19 C 11.19 69.19 31.19 63.19 43.19 44.19 Z M 51.19 44.19 C 63.19 63.19 83.19 69.19 92.19 61.19 C 96.19 56.19 94.19 51.19 88.19 49.19 C 93.19 48.19 96.19 43.19 93.19 39.19 C 85.19 29.19 65.19 31.19 51.19 44.19 Z M 44.19 45.19 L 50.19 45.19 C 50.19 65.19 55.19 81.19 63.19 93.19 L 54.19 95.19 C 46.19 82.19 43.19 65.19 44.19 45.19 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "plants",
    label: "Clover",
    slots: ["small", "center"],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;
