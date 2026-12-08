import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { renderFlagSvg } from "../src/flags/render.ts";
import {
  flagSymbols,
  historicMotifs,
  inspectCatalogGeometry,
  motifCatalog,
} from "../src/flags/symbols.ts";
import { inspectHeraldicGeometry } from "../src/flags/symbols/heraldry.ts";
import type {
  Box,
  FlagDesign,
  Point,
  SymbolCatalog,
  SymbolGeometry,
  SymbolId,
} from "../src/flags/types.ts";

export type FillProbe = Readonly<{ point: Point; expected: "ink" | "background" }>;

type ProbeMap = Readonly<Partial<Record<SymbolId, readonly FillProbe[]>>>;

const PROBE_FIXTURE_PATH = new URL("./fixtures/symbol-fill-probes.json", import.meta.url);
const ALL_FILL_PROBES: ProbeMap = JSON.parse(
  fs.readFileSync(PROBE_FIXTURE_PATH, "utf8"),
) as ProbeMap;

const REPAIRED_SYMBOL_IDS = [
  "lyre",
  "sextant",
  "hunting-horn",
  "trident",
  "helmet",
  "compass-rose",
  "sundial",
  "cross-fleury",
  "scales",
  "snowflake",
  "crab",
  "hare",
] as const satisfies readonly SymbolId[];

type RepairedSymbolId = (typeof REPAIRED_SYMBOL_IDS)[number];

/**
 * Frozen pre-fix symbol geometries captured prior to repair so regression tests
 * prove `auditSymbolFills` fails on original knockouts (including `lyre` and
 * `sextant`) and can emit deterministic before/after crops in any environment.
 */
const FROZEN_PRE_FIX_GEOMETRIES: Readonly<Record<RepairedSymbolId, SymbolGeometry>> = {
  lyre: {
    viewBox: { x: 0, y: 0, width: 76, height: 94.82 },
    paths: [
      {
        d: "M 10 66.82 L 66 66.82 C 66 86.82 54 94.82 38 94.82 C 22 94.82 10 86.82 10 66.82 Z M 10 68.82 C -2 52.82 0 32.82 10 16.82 C 14 8.82 8 0.82 0 2.82 C 12 -5.18 24 4.82 18 20.82 C 10 36.82 12 52.82 20 68.82 Z M 66 68.82 C 78 52.82 76 32.82 66 16.82 C 62 8.82 68 0.82 76 2.82 C 64 -5.18 52 4.82 58 20.82 C 66 36.82 64 52.82 56 68.82 Z M 12 14.82 L 64 14.82 L 64 21.82 L 12 21.82 Z M 24 20.82 L 26.8 20.82 L 26.8 68.82 L 24 68.82 Z M 32 20.82 L 34.8 20.82 L 34.8 68.82 L 32 68.82 Z M 40 20.82 L 42.8 20.82 L 42.8 68.82 L 40 68.82 Z M 48 20.82 L 50.8 20.82 L 50.8 68.82 L 48 68.82 Z",
        fillRule: "nonzero",
      },
    ],
  },
  sextant: {
    viewBox: { x: 0, y: 0, width: 96.04, height: 85.99 },
    paths: [
      {
        d: "M 96.04 69.46 A 78 78 0 0 1 0 69.46 L 6.77 60.8 A 67 67 0 0 0 89.27 60.8 Z M 45.36 6.22 L 5.36 66.22 A 3.2 3.2 0 0 0 10.68 69.78 L 50.68 9.78 A 3.2 3.2 0 0 0 45.36 6.22 Z M 45.36 9.78 L 85.36 69.78 A 3.2 3.2 0 0 0 90.68 66.22 L 50.68 6.22 A 3.2 3.2 0 0 0 45.36 9.78 Z M 45.52 8 L 45.52 80 A 2.5 2.5 0 0 0 50.52 80 L 50.52 8 A 2.5 2.5 0 0 0 45.52 8 Z M 45.02 8 L 51.02 8 L 64.02 83 L 56.02 85 Z M 16.02 28 L 70.02 40 L 68.02 48 L 14.02 36 Z M 56.02 8 A 8 8 0 1 1 40.02 8 A 8 8 0 1 1 56.02 8 Z",
        fillRule: "nonzero",
      },
    ],
  },
  "hunting-horn": {
    viewBox: { x: 0, y: 0, width: 86, height: 87 },
    paths: [
      {
        d: "M 4 47 C 4 71 24 87 46 85 C 64 83 78 69 86 51 L 78 39 C 68 61 54 71 38 69 C 24 67 16 57 14 45 Z M 0 41 L 16 41 L 16 47 L 0 47 Z M 36 65 L 42 65 L 42 87 L 36 87 Z M 16 45 C 16 17 34 3 44 3 C 56 3 68 19 68 45 L 61 47 C 61 24 51 10 44 10 C 36 10 23 21 23 47 Z M 50 6 A 6 6 0 1 1 38 6 A 6 6 0 1 1 50 6 Z",
        fillRule: "nonzero",
      },
    ],
  },
  trident: {
    viewBox: { x: 0, y: 0, width: 72, height: 100 },
    paths: [
      {
        d: "M 31.5 26 L 40.5 26 L 39.5 100 L 32.5 100 Z M 26 46 L 46 46 L 46 52.5 L 26 52.5 Z M 36 0 L 45 22 L 40 18 L 40 28 L 32 28 L 32 18 L 27 22 Z M 4 26 C 4 45 19 50 36 50 C 53 50 68 45 68 26 L 60 26 C 60 39 48 42 36 42 C 24 42 12 39 12 26 Z M 8 5 L 16 26 L 11.5 22 L 11.5 30 L 4.5 30 L 4.5 22 L 0 26 Z M 64 5 L 72 26 L 67.5 22 L 67.5 30 L 60.5 30 L 60.5 22 L 56 26 Z",
        fillRule: "nonzero",
      },
    ],
  },
  helmet: {
    viewBox: { x: 0, y: 0, width: 78, height: 90 },
    paths: [
      {
        d: "M 30 0 C 56 0 70 18 70 40 L 78 48 L 68 58 C 66 68 64 76 72 90 L 0 90 C 8 76 8 64 4 52 C -2 30 6 0 30 0 Z M 38 30 L 73 32 L 71 39 L 38 37 Z M 44 46 L 64 48 L 62 53 L 42 51 Z M 8 73 L 63 73 L 61 78 L 6 78 Z",
        fillRule: "evenodd",
      },
    ],
  },
  "compass-rose": {
    viewBox: { x: 0, y: 0, width: 98, height: 98 },
    paths: [
      {
        d: "M 49 0 L 53.97 36.99 L 72.33 25.67 L 61.01 44.03 L 98 49 L 61.01 53.97 L 72.33 72.33 L 53.97 61.01 L 49 98 L 44.03 61.01 L 25.67 72.33 L 36.99 53.97 L 0 49 L 36.99 44.03 L 25.67 25.67 L 44.03 36.99 Z M 41 47.5 L 5 47.5 L 40.5 40 Z M 44.4 42.28 L 29.55 27.43 L 49.35 36.63 Z M 50.5 41 L 50.5 5 L 58 40.5 Z M 55.72 44.4 L 70.57 29.55 L 61.37 49.35 Z M 57 50.5 L 93 50.5 L 57.5 58 Z M 53.6 55.72 L 68.45 70.57 L 48.65 61.37 Z M 47.5 57 L 47.5 93 L 40 57.5 Z M 42.28 53.6 L 27.43 68.45 L 36.63 48.65 Z",
        fillRule: "evenodd",
      },
      {
        d: "M 56.5 49 A 7.5 7.5 0 1 1 41.5 49 A 7.5 7.5 0 1 1 56.5 49 Z M 52.8 49 A 3.8 3.8 0 1 0 45.2 49 A 3.8 3.8 0 1 0 52.8 49 Z",
        fillRule: "evenodd",
      },
    ],
  },
  sundial: {
    viewBox: { x: 0, y: 0, width: 96, height: 78 },
    paths: [
      {
        d: "M 4 68 L 92 68 L 96 78 L 0 78 Z M 10 58 L 86 58 L 90 65 L 6 65 Z M 14 58 A 34 34 0 0 1 48 24 L 48 30 A 28 28 0 0 0 20 58 Z M 44 58 L 44 0 L 84 58 Z M 50 51 L 50 17 L 73 51 Z",
        fillRule: "evenodd",
      },
    ],
  },
  "cross-fleury": {
    viewBox: { x: 0, y: 0, width: 100, height: 100 },
    paths: [
      {
        d: "M 42.5 22 L 57.5 22 L 57.5 78 L 42.5 78 Z M 22 42.5 L 78 42.5 L 78 57.5 L 22 57.5 Z M 50 0 C 45 7 43.5 13 45 19 C 40 13 32.5 15 32.5 20 C 32.5 25 38 25.5 42 22.5 L 58 22.5 C 62 25.5 67.5 25 67.5 20 C 67.5 15 60 13 55 19 C 56.5 13 55 7 50 0 Z M 100 50 C 93 45 87 43.5 81 45 C 87 40 85 32.5 80 32.5 C 75 32.5 74.5 38 77.5 42 L 77.5 58 C 74.5 62 75 67.5 80 67.5 C 85 67.5 87 60 81 55 C 87 56.5 93 55 100 50 Z M 50 100 C 55 93 56.5 87 55 81 C 60 87 67.5 85 67.5 80 C 67.5 75 62 74.5 58 77.5 L 42 77.5 C 38 74.5 32.5 75 32.5 80 C 32.5 85 40 87 45 81 C 43.5 87 45 93 50 100 Z M 0 50 C 7 55 13 56.5 19 55 C 13 60 15 67.5 20 67.5 C 25 67.5 25.5 62 22.5 58 L 22.5 42 C 25.5 38 25 32.5 20 32.5 C 15 32.5 13 40 19 45 C 13 43.5 7 45 0 50 Z",
        fillRule: "nonzero",
      },
    ],
  },
  scales: {
    viewBox: { x: 0, y: 0, width: 100, height: 96 },
    paths: [
      {
        d: "M 30 88 L 70 88 L 74 96 L 26 96 Z M 46 10 L 54 10 L 55 88 L 45 88 Z M 56 6 A 6 6 0 1 1 44 6 A 6 6 0 1 1 56 6 Z M 14 16 L 86 16 L 88 22 L 12 22 Z M 15.3 21.41 L 1.3 61.41 A 1.8 1.8 0 0 0 4.7 62.59 L 18.7 22.59 A 1.8 1.8 0 0 0 15.3 21.41 Z M 15.3 22.59 L 29.3 62.59 A 1.8 1.8 0 0 0 32.7 61.41 L 18.7 21.41 A 1.8 1.8 0 0 0 15.3 22.59 Z M 0 62 L 34 62 C 31 76 3 76 0 62 Z M 81.3 21.41 L 67.3 61.41 A 1.8 1.8 0 0 0 70.7 62.59 L 84.7 22.59 A 1.8 1.8 0 0 0 81.3 21.41 Z M 81.3 22.59 L 95.3 62.59 A 1.8 1.8 0 0 0 98.7 61.41 L 84.7 21.41 A 1.8 1.8 0 0 0 81.3 22.59 Z M 66 62 L 100 62 C 97 76 69 76 66 62 Z",
        fillRule: "nonzero",
      },
    ],
  },
  snowflake: {
    viewBox: { x: 0, y: 0, width: 100, height: 86.94 },
    paths: [
      {
        d: "M 50 47.97 L 72 47.97 L 80 55.97 L 84.5 52.47 L 76.5 47.97 L 88 47.97 L 95 52.47 L 100 43.47 L 95 34.47 L 88 38.97 L 76.5 38.97 L 84.5 34.47 L 80 30.97 L 72 38.97 L 50 38.97 Z M 46.1 45.72 L 57.1 64.77 L 54.17 75.7 L 59.46 77.85 L 59.35 68.67 L 65.1 78.63 L 64.71 86.94 L 75 86.77 L 80.29 77.94 L 72.9 74.13 L 67.15 64.17 L 75.04 68.85 L 75.83 63.2 L 64.9 60.27 L 53.9 41.22 Z M 46.1 41.22 L 35.1 60.27 L 24.17 63.2 L 24.96 68.85 L 32.85 64.17 L 27.1 74.13 L 19.71 77.94 L 25 86.77 L 35.29 86.94 L 34.9 78.63 L 40.65 68.67 L 40.54 77.85 L 45.83 75.7 L 42.9 64.77 L 53.9 45.72 Z M 50 38.97 L 28 38.97 L 20 30.97 L 15.5 34.47 L 23.5 38.97 L 12 38.97 L 5 34.47 L 0 43.47 L 5 52.47 L 12 47.97 L 23.5 47.97 L 15.5 52.47 L 20 55.97 L 28 47.97 L 50 47.97 Z M 53.9 41.22 L 42.9 22.17 L 45.83 11.24 L 40.54 9.09 L 40.65 18.27 L 34.9 8.31 L 35.29 0 L 25 0.17 L 19.71 9 L 27.1 12.81 L 32.85 22.77 L 24.96 18.09 L 24.17 23.74 L 35.1 26.67 L 46.1 45.72 Z M 53.9 45.72 L 64.9 26.67 L 75.83 23.74 L 75.04 18.09 L 67.15 22.77 L 72.9 12.81 L 80.29 9 L 75 0.17 L 64.71 0 L 65.1 8.31 L 59.35 18.27 L 59.46 9.09 L 54.17 11.24 L 57.1 22.17 L 46.1 41.22 Z M 57.79 47.97 L 50 52.47 L 42.21 47.97 L 42.21 38.97 L 50 34.47 L 57.79 38.97 Z",
        fillRule: "evenodd",
      },
    ],
  },
  crab: {
    viewBox: { x: 0, y: 0, width: 96, height: 72 },
    paths: [
      {
        d: "M 24 0 C 14 4 10 14 16 22 L 24 14 L 20 24 C 24 28 30 30 34 28 C 42 24 54 24 62 28 C 66 30 72 28 76 24 L 72 14 L 80 22 C 86 14 82 4 72 0 C 70 8 66 14 60 18 C 52 16 44 16 36 18 C 30 14 26 8 24 0 Z M 24 32 C 24 24 72 24 72 32 C 78 38 78 52 70 58 L 86 66 L 82 72 L 64 62 C 54 66 42 66 32 62 L 14 72 L 10 66 L 26 58 C 18 52 18 38 24 32 Z M 16 36 L 2 30 L 0 36 L 16 42 Z M 80 36 L 94 30 L 96 36 L 80 42 Z M 16 46 L 2 48 L 2 54 L 18 52 Z M 80 46 L 94 48 L 94 54 L 78 52 Z",
        fillRule: "nonzero",
      },
    ],
  },
  hare: {
    viewBox: { x: 0, y: 0, width: 82.3, height: 68 },
    paths: [
      {
        d: "M 58.3 12 L 42.3 0 L 52.3 16 L 36.3 6 L 52.3 22 C 60.3 20 68.3 20 74.3 24 L 80.3 28 L 72.3 32 C 66.3 34 62.3 36 60.3 40 L 82.3 46 L 80.3 52 L 56.3 46 C 44.3 48 34.3 50 24.3 52 L 6.3 68 L 0.3 62 L 18.3 44 C 6.3 46 -1.7 40 0.3 32 C 2.3 24 12.3 22 24.3 24 C 38.3 26 50.3 22 58.3 12 Z",
        fillRule: "nonzero",
      },
    ],
  },
};

const FROZEN_PRE_FIX_CATALOG: SymbolCatalog = {
  ...flagSymbols,
  ...FROZEN_PRE_FIX_GEOMETRIES,
};

const AUDIT_THEMES = {
  "dark-on-light": {
    bgHex: "#f8fafc",
    inkHex: "#0f172a",
    bgRgb: [248, 250, 252] as const,
    inkRgb: [15, 23, 42] as const,
  },
  "light-on-dark": {
    bgHex: "#0f172a",
    inkHex: "#f8fafc",
    bgRgb: [15, 23, 42] as const,
    inkRgb: [248, 250, 252] as const,
  },
} as const;

type AuditThemeKey = keyof typeof AUDIT_THEMES;

const PROBE_RENDER_SIZE = 512;
const PROBE_RENDER_PAD = 32;
const PROBE_RENDER_BOX: Box = {
  x: PROBE_RENDER_PAD,
  y: PROBE_RENDER_PAD,
  width: PROBE_RENDER_SIZE - PROBE_RENDER_PAD * 2,
  height: PROBE_RENDER_SIZE - PROBE_RENDER_PAD * 2,
};

// Pure-pixel RGB Euclidean threshold: rejects inverted colors and anti-aliased edge mid-grays.
const MAX_RGB_DISTANCE = 35;

function renderSymbolCardSvg(
  id: SymbolId,
  sizePx: number,
  box: Box,
  theme: AuditThemeKey,
  catalog: SymbolCatalog,
): string {
  const design: FlagDesign = {
    size: { width: sizePx, height: sizePx },
    layers: [
      {
        kind: "rect",
        box: { x: 0, y: 0, width: sizePx, height: sizePx },
        fill: AUDIT_THEMES[theme].bgHex,
      },
      {
        kind: "symbol",
        id,
        box,
        fill: AUDIT_THEMES[theme].inkHex,
      },
    ],
  };
  return renderFlagSvg(design, catalog);
}

/**
 * Projects a symbol's viewBox coordinate into pixel coordinates using the exact
 * aspect-preserving centering transform used by `renderFlagSvg`.
 */
function projectViewBoxPoint(viewBox: Box, box: Box, [px, py]: Point): Point {
  const scale = Math.min(box.width / viewBox.width, box.height / viewBox.height);
  const scaledW = viewBox.width * scale;
  const scaledH = viewBox.height * scale;
  const tx = box.x + (box.width - scaledW) / 2 - viewBox.x * scale;
  const ty = box.y + (box.height - scaledH) / 2 - viewBox.y * scale;
  return [tx + px * scale, ty + py * scale];
}

/**
 * Renders every probed symbol via production `renderFlagSvg` in a single browser
 * batch (both dark-on-light and light-on-dark), samples the exact projected
 * viewBox coordinates on an HTML5 `<canvas>`, and returns any symbol IDs whose
 * rendered pixels fail to match their expected `'ink' | 'background'` fills.
 */
export async function auditSymbolFills(
  page: Page,
  probes: Readonly<Partial<Record<SymbolId, readonly FillProbe[]>>>,
  catalogOverride?: SymbolCatalog,
): Promise<readonly SymbolId[]> {
  const catalog = catalogOverride ?? flagSymbols;
  const entries = (Object.entries(probes) as [SymbolId, readonly FillProbe[] | undefined][]).filter(
    (entry): entry is [SymbolId, readonly FillProbe[]] =>
      Array.isArray(entry[1]) && entry[1].length > 0,
  );
  if (entries.length === 0) {
    return [];
  }

  const jobs = entries.map(([id, symbolProbes]) => {
    const geom = catalog[id];
    if (!geom) {
      throw new Error(`Missing symbol geometry for "${id}" during fill audit`);
    }
    return {
      id,
      svgDarkOnLight: renderSymbolCardSvg(
        id,
        PROBE_RENDER_SIZE,
        PROBE_RENDER_BOX,
        "dark-on-light",
        catalog,
      ),
      svgLightOnDark: renderSymbolCardSvg(
        id,
        PROBE_RENDER_SIZE,
        PROBE_RENDER_BOX,
        "light-on-dark",
        catalog,
      ),
      projectedProbes: symbolProbes.map((probe) => {
        const [cx, cy] = projectViewBoxPoint(geom.viewBox, PROBE_RENDER_BOX, probe.point);
        return {
          x: Math.round(cx),
          y: Math.round(cy),
          expected: probe.expected,
        };
      }),
    };
  });

  await page.setContent("<!doctype html><html><body style='margin:0'></body></html>");

  const failingIds = await page.evaluate(
    async ({ evalJobs, size, themes, maxDist }) => {
      async function loadSvg(svg: string): Promise<HTMLImageElement> {
        const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        return await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.width = size;
          img.height = size;
          img.decoding = "sync";
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error("Failed to load SVG into Image for fill audit"));
          img.src = dataUrl;
        });
      }

      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        throw new Error("Failed to acquire 2D canvas context");
      }

      function rgbDistance(
        r: number,
        g: number,
        b: number,
        target: readonly [number, number, number],
      ): number {
        return Math.hypot(r - target[0], g - target[1], b - target[2]);
      }

      const loaded = await Promise.all(
        evalJobs.map(async (job) => {
          const [imgDark, imgLight] = await Promise.all([
            loadSvg(job.svgDarkOnLight),
            loadSvg(job.svgLightOnDark),
          ]);
          return { job, imgDark, imgLight };
        }),
      );

      const failed: string[] = [];
      for (const { job, imgDark, imgLight } of loaded) {
        let symbolFailed = false;
        const themeRuns = [
          { img: imgDark, theme: themes["dark-on-light"] },
          { img: imgLight, theme: themes["light-on-dark"] },
        ];

        for (const { img, theme } of themeRuns) {
          ctx.clearRect(0, 0, size, size);
          ctx.drawImage(img, 0, 0, size, size);
          const { data } = ctx.getImageData(0, 0, size, size);

          for (const probe of job.projectedProbes) {
            if (probe.x < 0 || probe.x >= size || probe.y < 0 || probe.y >= size) {
              symbolFailed = true;
              break;
            }
            const idx = (probe.y * size + probe.x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            const targetRgb = probe.expected === "ink" ? theme.inkRgb : theme.bgRgb;
            if (a < 250 || rgbDistance(r, g, b, targetRgb) > maxDist) {
              symbolFailed = true;
              break;
            }
          }
          if (symbolFailed) {
            break;
          }
        }

        if (symbolFailed) {
          failed.push(job.id);
        }
      }

      return failed;
    },
    {
      evalJobs: jobs,
      size: PROBE_RENDER_SIZE,
      themes: AUDIT_THEMES,
      maxDist: MAX_RGB_DISTANCE,
    },
  );

  return failingIds as readonly SymbolId[];
}

function decodeDataUrlPng(dataUrl: string): Buffer {
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  return Buffer.from(base64, "base64");
}

test.describe("symbol fill audit", () => {
  test("renders all 130 catalog symbols (incl. 6 historic) cleanly via production renderFlagSvg", async ({
    page,
  }) => {
    const allIds = Object.keys(motifCatalog) as SymbolId[];
    expect(allIds).toHaveLength(130);

    const historicIds = Object.keys(historicMotifs) as SymbolId[];
    expect(historicIds).toHaveLength(6);
    for (const id of historicIds) {
      expect(allIds).toContain(id);
    }

    // Verify symbol-fill-probes.json matches the exported geometry inspectors across all 14 probed motifs.
    for (const [id, fixtureProbes] of Object.entries(ALL_FILL_PROBES) as [
      SymbolId,
      readonly FillProbe[],
    ][]) {
      const geom = motifCatalog[id].geometry;
      const inspectorProbes = [
        ...inspectHeraldicGeometry(id, geom),
        ...inspectCatalogGeometry(id, geom),
      ];
      expect(inspectorProbes, `inspector probes for "${id}"`).toEqual(fixtureProbes);
    }

    const box32: Box = { x: 2, y: 2, width: 28, height: 28 };
    const box256: Box = { x: 20, y: 20, width: 216, height: 216 };
    const batchJobs = allIds.map((id) => ({
      id,
      svg32Dark: renderSymbolCardSvg(id, 32, box32, "dark-on-light", flagSymbols),
      svg32Light: renderSymbolCardSvg(id, 32, box32, "light-on-dark", flagSymbols),
      svg256Dark: renderSymbolCardSvg(id, 256, box256, "dark-on-light", flagSymbols),
      svg256Light: renderSymbolCardSvg(id, 256, box256, "light-on-dark", flagSymbols),
    }));

    await page.setContent("<!doctype html><html><body style='margin:0'></body></html>");

    const invalidSymbols = await page.evaluate(
      async ({ jobs, themes }) => {
        async function loadSvg(svg: string, size: number): Promise<HTMLImageElement> {
          const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
          return await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.width = size;
            img.height = size;
            img.decoding = "sync";
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("SVG image decode failed"));
            img.src = dataUrl;
          });
        }

        const c32 = document.createElement("canvas");
        c32.width = 32;
        c32.height = 32;
        const ctx32 = c32.getContext("2d", { willReadFrequently: true })!;

        const c256 = document.createElement("canvas");
        c256.width = 256;
        c256.height = 256;
        const ctx256 = c256.getContext("2d", { willReadFrequently: true })!;

        function countInkAndBg(
          ctx: CanvasRenderingContext2D,
          img: HTMLImageElement,
          size: number,
          inkRgb: readonly [number, number, number],
          bgRgb: readonly [number, number, number],
        ): { ink: number; bg: number } {
          ctx.clearRect(0, 0, size, size);
          ctx.drawImage(img, 0, 0, size, size);
          const { data } = ctx.getImageData(0, 0, size, size);
          let ink = 0;
          let bg = 0;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            if (Math.hypot(r - inkRgb[0], g - inkRgb[1], b - inkRgb[2]) <= 40) {
              ink++;
            } else if (Math.hypot(r - bgRgb[0], g - bgRgb[1], b - bgRgb[2]) <= 40) {
              bg++;
            }
          }
          return { ink, bg };
        }

        const bad: string[] = [];
        for (const job of jobs) {
          const [i32d, i32l, i256d, i256l] = await Promise.all([
            loadSvg(job.svg32Dark, 32),
            loadSvg(job.svg32Light, 32),
            loadSvg(job.svg256Dark, 256),
            loadSvg(job.svg256Light, 256),
          ]);
          const checks = [
            countInkAndBg(ctx32, i32d, 32, themes["dark-on-light"].inkRgb, themes["dark-on-light"].bgRgb),
            countInkAndBg(ctx32, i32l, 32, themes["light-on-dark"].inkRgb, themes["light-on-dark"].bgRgb),
            countInkAndBg(ctx256, i256d, 256, themes["dark-on-light"].inkRgb, themes["dark-on-light"].bgRgb),
            countInkAndBg(ctx256, i256l, 256, themes["light-on-dark"].inkRgb, themes["light-on-dark"].bgRgb),
          ];
          if (checks.some((c) => c.ink === 0 || c.bg === 0)) {
            bad.push(job.id);
          }
        }
        return bad;
      },
      { jobs: batchJobs, themes: AUDIT_THEMES },
    );

    expect(invalidSymbols).toEqual([]);
  });

  test("proves auditSymbolFills fails on frozen pre-fix lyre, sextant, and all repaired motifs", async ({
    page,
  }) => {
    const repairedProbes: Partial<Record<SymbolId, readonly FillProbe[]>> = {};
    for (const id of REPAIRED_SYMBOL_IDS) {
      repairedProbes[id] = ALL_FILL_PROBES[id];
    }

    const failingOnBaseline = await auditSymbolFills(page, repairedProbes, FROZEN_PRE_FIX_CATALOG);

    expect(failingOnBaseline.length).toBeGreaterThan(0);
    expect(failingOnBaseline).toContain("lyre");
    expect(failingOnBaseline).toContain("sextant");
    expect([...failingOnBaseline].sort()).toEqual([...REPAIRED_SYMBOL_IDS].sort());
  });

  test("passes all fill probes on live catalog and attaches before-vs-after comparison PNGs", async ({
    page,
  }, testInfo) => {
    const failing = await auditSymbolFills(page, ALL_FILL_PROBES);
    expect(failing).toEqual([]);

    // Render crisp 256px before-vs-after comparison PNGs for every fixed motif + historic checks.
    const box256: Box = { x: 20, y: 20, width: 216, height: 216 };
    const comparisonJobs = REPAIRED_SYMBOL_IDS.map((id) => ({
      id,
      beforeDark: renderSymbolCardSvg(id, 256, box256, "dark-on-light", FROZEN_PRE_FIX_CATALOG),
      afterDark: renderSymbolCardSvg(id, 256, box256, "dark-on-light", flagSymbols),
      beforeLight: renderSymbolCardSvg(id, 256, box256, "light-on-dark", FROZEN_PRE_FIX_CATALOG),
      afterLight: renderSymbolCardSvg(id, 256, box256, "light-on-dark", flagSymbols),
    }));

    const historicJobs = (["millrind", "bar-knot"] as const).map((id) => ({
      id,
      dark: renderSymbolCardSvg(id, 256, box256, "dark-on-light", flagSymbols),
      light: renderSymbolCardSvg(id, 256, box256, "light-on-dark", flagSymbols),
    }));

    await page.setContent("<!doctype html><html><body style='margin:0'></body></html>");

    const rendered = await page.evaluate(
      async ({ compJobs, histJobs }) => {
        async function loadSvg(svg: string, size: number): Promise<HTMLImageElement> {
          const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
          return await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.width = size;
            img.height = size;
            img.decoding = "sync";
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("Comparison SVG decode failed"));
            img.src = dataUrl;
          });
        }

        const loadedComps = await Promise.all(
          compJobs.map(async (job) => ({
            id: job.id,
            beforeDark: await loadSvg(job.beforeDark, 256),
            afterDark: await loadSvg(job.afterDark, 256),
            beforeLight: await loadSvg(job.beforeLight, 256),
            afterLight: await loadSvg(job.afterLight, 256),
          })),
        );

        const loadedHist = await Promise.all(
          histJobs.map(async (job) => ({
            id: job.id,
            dark: await loadSvg(job.dark, 256),
            light: await loadSvg(job.light, 256),
          })),
        );

        // Per-motif 2x2 comparison tile: [Before Dark, After Dark] / [Before Light, After Light]
        const perMotifPngs: Record<string, string> = {};
        for (const item of loadedComps) {
          const pad = 12;
          const gap = 10;
          const headerH = 28;
          const labelH = 22;
          const w = pad * 2 + 256 * 2 + gap;
          const h = pad * 2 + headerH + (256 + labelH) * 2 + gap;
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d")!;

          ctx.fillStyle = "#e2e8f0";
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = "#0f172a";
          ctx.font = "bold 16px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.textBaseline = "middle";
          ctx.fillText(`${item.id}: before (left) vs after (right)`, pad, pad + 12);

          const tiles = [
            { img: item.beforeDark, label: "BEFORE dark-on-light", col: 0, row: 0 },
            { img: item.afterDark, label: "AFTER dark-on-light", col: 1, row: 0 },
            { img: item.beforeLight, label: "BEFORE light-on-dark", col: 0, row: 1 },
            { img: item.afterLight, label: "AFTER light-on-dark", col: 1, row: 1 },
          ];
          for (const tile of tiles) {
            const x = pad + tile.col * (256 + gap);
            const y = pad + headerH + tile.row * (256 + labelH + gap);
            ctx.drawImage(tile.img, x, y, 256, 256);
            ctx.strokeStyle = "#94a3b8";
            ctx.strokeRect(x + 0.5, y + 0.5, 255, 255);
            ctx.fillStyle = "#0f172a";
            ctx.font = "bold 12px ui-monospace, SFMono-Regular, Menlo, monospace";
            ctx.fillText(tile.label, x + 4, y + 256 + labelH / 2);
          }

          perMotifPngs[item.id] = c.toDataURL("image/png");
        }

        // Combined summary sheets (all 12 repaired motifs: before vs after)
        function buildSummarySheet(theme: "dark-on-light" | "light-on-dark"): string {
          const isDarkBg = theme === "light-on-dark";
          const pad = 16;
          const headerH = 38;
          const pairGap = 8;
          const colGap = 20;
          const rowGap = 16;
          const labelH = 26;
          const tile = 160;
          const pairW = tile * 2 + pairGap;
          const cols = 3;
          const rows = Math.ceil(loadedComps.length / cols);
          const w = pad * 2 + cols * pairW + (cols - 1) * colGap;
          const h = pad * 2 + headerH + rows * (tile + labelH) + (rows - 1) * rowGap;

          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d")!;

          ctx.fillStyle = isDarkBg ? "#1e293b" : "#e2e8f0";
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = isDarkBg ? "#f8fafc" : "#0f172a";
          ctx.font = "bold 18px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.textBaseline = "middle";
          ctx.fillText(`All 12 Repaired Symbols: Before vs After (${theme})`, pad, pad + 16);

          loadedComps.forEach((item, idx) => {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const x = pad + col * (pairW + colGap);
            const y = pad + headerH + row * (tile + labelH + rowGap);
            const beforeImg = isDarkBg ? item.beforeLight : item.beforeDark;
            const afterImg = isDarkBg ? item.afterLight : item.afterDark;

            ctx.drawImage(beforeImg, x, y, tile, tile);
            ctx.drawImage(afterImg, x + tile + pairGap, y, tile, tile);

            ctx.strokeStyle = isDarkBg ? "#475569" : "#94a3b8";
            ctx.strokeRect(x + 0.5, y + 0.5, tile - 1, tile - 1);
            ctx.strokeRect(x + tile + pairGap + 0.5, y + 0.5, tile - 1, tile - 1);

            ctx.fillStyle = isDarkBg ? "#f8fafc" : "#0f172a";
            ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
            ctx.fillText(`${item.id} (BEFORE -> AFTER)`, x + 4, y + tile + labelH / 2);
          });

          return c.toDataURL("image/png");
        }

        // Spotlight before/after sheet for lyre + sextant + verified millrind + bar-knot
        function buildSpotlightSheet(): string {
          const pad = 16;
          const headerH = 38;
          const gap = 14;
          const labelH = 26;
          const tile = 220;
          const lyre = loadedComps.find((i) => i.id === "lyre")!;
          const sextant = loadedComps.find((i) => i.id === "sextant")!;
          const millrind = loadedHist.find((i) => i.id === "millrind")!;
          const barKnot = loadedHist.find((i) => i.id === "bar-knot")!;

          const rows = [
            [
              { img: lyre.beforeDark, label: "lyre BEFORE" },
              { img: lyre.afterDark, label: "lyre AFTER" },
              { img: sextant.beforeDark, label: "sextant BEFORE" },
              { img: sextant.afterDark, label: "sextant AFTER" },
            ],
            [
              { img: lyre.beforeLight, label: "lyre BEFORE (dark)" },
              { img: lyre.afterLight, label: "lyre AFTER (dark)" },
              { img: millrind.dark, label: "millrind (aperture ok)" },
              { img: barKnot.dark, label: "bar-knot (gaps ok)" },
            ],
          ];

          const w = pad * 2 + 4 * tile + 3 * gap;
          const h = pad * 2 + headerH + 2 * (tile + labelH) + gap;
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d")!;

          ctx.fillStyle = "#e2e8f0";
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = "#0f172a";
          ctx.font = "bold 18px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.textBaseline = "middle";
          ctx.fillText("Before/After Spotlight: lyre, sextant & historic aperture guards", pad, pad + 16);

          rows.forEach((rowItems, rIdx) => {
            rowItems.forEach((item, cIdx) => {
              const x = pad + cIdx * (tile + gap);
              const y = pad + headerH + rIdx * (tile + labelH + gap);
              ctx.drawImage(item.img, x, y, tile, tile);
              ctx.strokeStyle = "#94a3b8";
              ctx.strokeRect(x + 0.5, y + 0.5, tile - 1, tile - 1);
              ctx.fillStyle = "#0f172a";
              ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
              ctx.fillText(item.label, x + 4, y + tile + labelH / 2);
            });
          });

          return c.toDataURL("image/png");
        }

        return {
          perMotifPngs,
          summaryDark: buildSummarySheet("dark-on-light"),
          summaryLight: buildSummarySheet("light-on-dark"),
          spotlight: buildSpotlightSheet(),
        };
      },
      { compJobs: comparisonJobs, histJobs: historicJobs },
    );

    const outDir = path.resolve("test-output", "symbol-fill-audit", "after", testInfo.project.name);
    fs.mkdirSync(outDir, { recursive: true });

    for (const id of REPAIRED_SYMBOL_IDS) {
      const pngBuffer = decodeDataUrlPng(rendered.perMotifPngs[id]);
      fs.writeFileSync(path.join(outDir, `before-after-${id}.png`), pngBuffer);
      await testInfo.attach(`before-after-${id}.png`, {
        body: pngBuffer,
        contentType: "image/png",
      });
    }

    const summaryDarkBuf = decodeDataUrlPng(rendered.summaryDark);
    const summaryLightBuf = decodeDataUrlPng(rendered.summaryLight);
    const spotlightBuf = decodeDataUrlPng(rendered.spotlight);

    fs.writeFileSync(path.join(outDir, "before-after-all-12-dark-on-light.png"), summaryDarkBuf);
    fs.writeFileSync(path.join(outDir, "before-after-all-12-light-on-dark.png"), summaryLightBuf);
    fs.writeFileSync(path.join(outDir, "before-after-spotlight.png"), spotlightBuf);

    await testInfo.attach("before-after-all-12-dark-on-light.png", {
      body: summaryDarkBuf,
      contentType: "image/png",
    });
    await testInfo.attach("before-after-all-12-light-on-dark.png", {
      body: summaryLightBuf,
      contentType: "image/png",
    });
    await testInfo.attach("before-after-spotlight.png", {
      body: spotlightBuf,
      contentType: "image/png",
    });
  });
});
