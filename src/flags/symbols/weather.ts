import type { CatalogEntry } from '../types.ts';

/**
 * Weather motif catalog (8 local monochrome SVG silhouettes).
 */
export const weather = {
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
} as const satisfies Readonly<Record<string, CatalogEntry>>;
