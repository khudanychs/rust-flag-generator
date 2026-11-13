import type { CatalogEntry } from './types.ts';

/**
 * Nature motif catalog: 58 distinct local monochrome SVG silhouettes
 * across weather, land-water, plants, birds, land-animals, and sea-life.
 */
export const natureSymbols = {
  "lightning-bolt": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 62, height: 100 },
      paths: [
        {
          d: "M 28 0 L 58 0 L 36 38 L 62 38 L 8 100 L 24 54 L 0 54 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "weather",
    label: "Lightning Bolt",
    slots: ["small", "tall", "center"],
    origin: 'original',
  },
  "cloud": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 95.1, height: 59.71 },
      paths: [
        {
          d: "M 18.1 59.61 L 76.1 59.61 A 18 18 0 0 0 78.1 23.61 A 23 23 0 0 0 34.1 13.61 A 20 20 0 0 0 14.1 27.61 A 16 16 0 0 0 18.1 59.61 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "weather",
    label: "Cloud",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "raindrop": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 68, height: 100 },
      paths: [
        {
          d: "M 34 0 C 34 0 68 42 68 66 A 34 34 0 1 1 0 66 C 0 42 34 0 34 0 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "weather",
    label: "Raindrop",
    slots: ["small", "tall", "center"],
    origin: 'original',
  },
  "snowflake": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 86.94 },
      paths: [
        {
          d: "M 50 47.97 L 72 47.97 L 80 55.97 L 84.5 52.47 L 76.5 47.97 L 88 47.97 L 95 52.47 L 100 43.47 L 95 34.47 L 88 38.97 L 76.5 38.97 L 84.5 34.47 L 80 30.97 L 72 38.97 L 50 38.97 Z M 46.1 45.72 L 57.1 64.77 L 54.17 75.7 L 59.46 77.85 L 59.35 68.67 L 65.1 78.63 L 64.71 86.94 L 75 86.77 L 80.29 77.94 L 72.9 74.13 L 67.15 64.17 L 75.04 68.85 L 75.83 63.2 L 64.9 60.27 L 53.9 41.22 Z M 46.1 41.22 L 35.1 60.27 L 24.17 63.2 L 24.96 68.85 L 32.85 64.17 L 27.1 74.13 L 19.71 77.94 L 25 86.77 L 35.29 86.94 L 34.9 78.63 L 40.65 68.67 L 40.54 77.85 L 45.83 75.7 L 42.9 64.77 L 53.9 45.72 Z M 50 38.97 L 28 38.97 L 20 30.97 L 15.5 34.47 L 23.5 38.97 L 12 38.97 L 5 34.47 L 0 43.47 L 5 52.47 L 12 47.97 L 23.5 47.97 L 15.5 52.47 L 20 55.97 L 28 47.97 L 50 47.97 Z M 53.9 41.22 L 42.9 22.17 L 45.83 11.24 L 40.54 9.09 L 40.65 18.27 L 34.9 8.31 L 35.29 0 L 25 0.17 L 19.71 9 L 27.1 12.81 L 32.85 22.77 L 24.96 18.09 L 24.17 23.74 L 35.1 26.67 L 46.1 45.72 Z M 53.9 45.72 L 64.9 26.67 L 75.83 23.74 L 75.04 18.09 L 67.15 22.77 L 72.9 12.81 L 80.29 9 L 75 0.17 L 64.71 0 L 65.1 8.31 L 59.35 18.27 L 59.46 9.09 L 54.17 11.24 L 57.1 22.17 L 46.1 41.22 Z M 57.79 47.97 L 50 52.47 L 42.21 47.97 L 42.21 38.97 L 50 34.47 L 57.79 38.97 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "weather",
    label: "Snowflake",
    slots: ["small", "center"],
    origin: 'original',
  },
  "rainbow-arch": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 100, height: 50 },
      paths: [
        {
          d: "M 0 50 A 50 50 0 0 1 100 50 L 90 50 A 40 40 0 0 0 10 50 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 15 50 A 35 35 0 0 1 85 50 L 75 50 A 25 25 0 0 0 25 50 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 30 50 A 20 20 0 0 1 70 50 L 60 50 A 10 10 0 0 0 40 50 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "weather",
    label: "Rainbow Arch",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
  "tornado": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 89.88, height: 98.5 },
      paths: [
        {
          d: "M 1 4.5 C 27 -1.5 69 -1.5 89 4.5 C 92 10.5 87 15.5 79 16.5 C 51 20.5 31 20.5 9 16.5 C 2 15.5 -2 10.5 1 4.5 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 11 23.5 C 35 26.5 61 26.5 79 22.5 C 80 28.5 75 32.5 68 33.5 C 47 36.5 33 36.5 17 33.5 C 11 32.5 8 27.5 11 23.5 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 21 40.5 C 39 43.5 57 43.5 70 39.5 C 71 45.5 66 49.5 59 50.5 C 43 52.5 33 52.5 24 50.5 C 18 48.5 17 44.5 21 40.5 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 30 57.5 C 43 59.5 54 58.5 63 56.5 C 63 61.5 58 65.5 51 66.5 C 41 68.5 35 67.5 29 65.5 C 26 63.5 26 59.5 30 57.5 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 34 72.5 C 43 73.5 51 73.5 56 71.5 C 53 81.5 45 90.5 35 98.5 C 39 88.5 40 80.5 34 72.5 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "weather",
    label: "Tornado",
    slots: ["tall", "center"],
    origin: 'original',
  },
  "wind-gust": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 94, height: 80 },
      paths: [
        {
          d: "M 0 28 L 64 28 A 14 14 0 1 0 50 14 L 50 21 A 7 7 0 1 1 64 21 L 0 21 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 8 44 L 80 44 A 14 14 0 1 0 66 30 L 66 37 A 7 7 0 1 1 80 37 L 8 37 Z",
          fillRule: "nonzero",
        },
        {
          d: "M 2 54 L 58 54 A 13 13 0 1 1 45 67 L 45 60 A 6 6 0 1 0 58 60 L 2 60 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "weather",
    label: "Wind Gust",
    slots: ["wide", "center"],
    origin: 'original',
  },
  "cyclone": {
    geometry: {
      viewBox: { x: 0, y: 0, width: 96, height: 86.17 },
      paths: [
        {
          d: "M 48 16 A 32 32 0 0 1 80 48 C 80 68 65 84 42 86 C 20 88 4 74 0 54 C 10 67 25 72 42 69 C 55 67 63 57 62 44 C 61 33 52 26 41 27 C 29 28 20 38 20 50 C 20 58 26 64 34 65 C 18 69 6 57 6 40 C 6 18 24 0 50 0 C 72 0 90 14 96 36 C 84 22 68 16 48 16 Z M 57 48 A 9 9 0 1 0 39 48 A 9 9 0 1 0 57 48 Z",
          fillRule: "evenodd",
        },
      ],
    },
    family: "weather",
    label: "Cyclone",
    slots: ["small", "center"],
    origin: 'original',
  },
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
          d: "M 58.3 12 L 42.3 0 L 52.3 16 L 36.3 6 L 52.3 22 C 60.3 20 68.3 20 74.3 24 L 80.3 28 L 72.3 32 C 66.3 34 62.3 36 60.3 40 L 82.3 46 L 80.3 52 L 56.3 46 C 44.3 48 34.3 50 24.3 52 L 6.3 68 L 0.3 62 L 18.3 44 C 6.3 46 -1.7 40 0.3 32 C 2.3 24 12.3 22 24.3 24 C 38.3 26 50.3 22 58.3 12 Z",
          fillRule: "nonzero",
        },
      ],
    },
    family: "land-animals",
    label: "Hare",
    slots: ["small", "wide", "center"],
    origin: 'original',
  },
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
          d: "M 24 0 C 14 4 10 14 16 22 L 24 14 L 20 24 C 24 28 30 30 34 28 C 42 24 54 24 62 28 C 66 30 72 28 76 24 L 72 14 L 80 22 C 86 14 82 4 72 0 C 70 8 66 14 60 18 C 52 16 44 16 36 18 C 30 14 26 8 24 0 Z M 24 32 C 24 24 72 24 72 32 C 78 38 78 52 70 58 L 86 66 L 82 72 L 64 62 C 54 66 42 66 32 62 L 14 72 L 10 66 L 26 58 C 18 52 18 38 24 32 Z M 16 36 L 2 30 L 0 36 L 16 42 Z M 80 36 L 94 30 L 96 36 L 80 42 Z M 16 46 L 2 48 L 2 54 L 18 52 Z M 80 46 L 94 48 L 94 54 L 78 52 Z",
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
