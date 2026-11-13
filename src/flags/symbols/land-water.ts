import type { CatalogEntry } from '../types.ts';

/**
 * Land and water motif catalog (10 local monochrome SVG silhouettes).
 */
export const landWater = {
  "wave": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 61.01 },
      paths: [
        {
          d: "M 0 49.01 C 18 49.01 26 37.01 34 23.01 C 44 5.01 62 -2.99 78 1.01 C 90 4.01 96 14.01 90 24.01 C 86 30.01 77 30.01 74 24.01 C 72 19.01 75 14.01 70 12.01 C 60 9.01 50 17.01 48 27.01 C 46 38.01 56 47.01 72 47.01 C 84 47.01 93 43.01 100 37.01 L 100 61.01 L 0 61.01 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-water",
    label: "Wave",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "volcano": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 86.12 },
      paths: [
        {
          d: "M 0 86.12 C 20 66.12 32 48.12 37 30.12 L 45 30.12 L 50 39.12 L 55 30.12 L 63 30.12 C 68 48.12 80 66.12 100 86.12 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 42 24.12 C 35 22.12 31 16.12 34 10.12 C 38 4.12 47 2.12 53 6.12 C 58 -1.88 70 -1.88 75 5.12 C 80 11.12 76 20.12 67 21.12 C 60 22.12 54 20.12 50 24.12 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-water",
    label: "Volcano",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "waterfall": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 84 },
      paths: [
        {
          d: "M 0 0 L 58 0 C 62 0 65 3 65 8 L 65 16 L 32 16 L 32 64 L 0 64 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 42 8 C 56 8 64 16 64 30 L 64 66 L 56 66 L 56 30 C 56 20 51 15 42 15 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 69 8 C 80 8 86 16 86 30 L 86 66 L 78 66 L 78 30 C 78 20 75 15 69 15 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 22 74 C 32 70 42 76 52 72 C 62 68 72 76 84 72 C 92 69 96 72 100 76 L 100 84 L 22 84 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-water",
    label: "Waterfall",
    slots: ["center", "wide", "tall"],
    origin: 'original',
  },
  "canyon": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 60 },
      paths: [
        {
          d: "M 0 0 L 22 0 L 24 16 L 34 18 L 36 36 L 44 40 L 42 56 L 0 56 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 100 0 L 78 0 L 76 16 L 66 18 L 64 36 L 56 40 L 58 56 L 100 56 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 48 42 C 54 46 42 52 36 60 L 64 60 C 56 54 58 46 52 42 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-water",
    label: "Canyon",
    slots: ["wide", "center"],
    origin: 'original',
  },
  "river-bend": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 66.01, height: 86 },
      paths: [
        {
          d: "M 33.7 0 L 49.7 0 C 35.7 16 69.7 26 65.7 42 C 61.7 58 15.7 58 19.7 74 C 21.7 80 33.7 84 47.7 86 L 1.7 86 C -4.3 72 5.7 58 27.7 50 C 47.7 42 45.7 32 31.7 24 C 19.7 16 23.7 6 33.7 0 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-water",
    label: "River Bend",
    slots: ["wide", "center"],
    origin: 'original',
  },
  "mesa": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 50 },
      paths: [
        {
          d: "M 24 0 L 76 0 L 80 18 L 90 36 L 100 50 L 0 50 L 10 36 L 20 18 Z M 23 16 L 77 16 L 78 21 L 22 21 Z M 14 32 L 86 32 L 89 37 L 11 37 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "land-water",
    label: "Mesa",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "glacier": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
      paths: [
        {
          d: "M 14 44 L 32 16 L 44 24 L 62 0 L 80 30 L 88 44 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 0 52 C 16 48 28 56 44 52 C 60 48 76 56 100 52 L 100 58 C 76 62 60 54 44 58 C 28 62 16 54 0 58 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 16 64 L 84 64 L 72 86 L 56 100 L 40 88 L 24 94 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-water",
    label: "Glacier",
    slots: ["small", "center", "tall"],
    origin: 'original',
  },
  "sand-dune": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 40 },
      paths: [
        {
          d: "M 0 40 C 18 22 34 8 52 0 C 66 12 82 26 100 40 Z M 52 5 C 47 16 50 28 60 36 L 88 36 C 74 26 62 15 52 5 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "land-water",
    label: "Sand Dune",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "geyser": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 68, height: 94.5 },
      paths: [
        {
          d: "M 0 94.5 C 8 78.5 18 72.5 34 72.5 C 50 72.5 60 78.5 68 94.5 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 29 68.5 L 27 20.5 C 20 10.5 8 12.5 4 24.5 C 1 10.5 13 0.5 27 4.5 C 30 -1.5 38 -1.5 41 4.5 C 55 0.5 67 10.5 64 24.5 C 60 12.5 48 10.5 41 20.5 L 39 68.5 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-water",
    label: "Geyser",
    slots: ["tall", "center"],
    origin: 'original',
  },
  "sea-cliff": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 72.75 },
      paths: [
        {
          d: "M 0 0 L 78 0 C 72 14 62 20 52 30 C 46 36 44 46 44 54 L 0 54 Z M 18 14 L 48 14 L 42 22 L 16 22 Z",
          fillRule: "evenodd",
        },
        {
          d: "M 0 62 C 14 54 28 54 42 62 C 56 70 72 66 84 56 C 90 50 98 52 100 60 C 90 72 72 76 52 70 C 36 64 18 64 0 72 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-water",
    label: "Sea Cliff",
    slots: ["wide", "center"],
    origin: 'original',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;
