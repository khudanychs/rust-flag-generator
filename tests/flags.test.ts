import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type {
  Box,
  FlagDesign,
  FlagLayer,
  FlagSize,
  LegacyLayout,
  Point,
  SymbolCatalog,
  SymbolId,
} from "../src/flags/types.ts";
import { renderFlagSvg, renderLegacyDesign, rewriteSvgRootDimensions } from "../src/flags/render.ts";
import { flagSymbols } from "../src/flags/symbols.ts";
import { createRandomSeed, parseSeed, seedState, type Seed } from "../src/flags/seed.ts";
import { generateFlag } from "../src/flags/generate.ts";
import { generateFlagV3 } from "../src/flags/generate-v3.ts";

interface WasmModule {
  initSync?: (arg: { module: BufferSource }) => unknown;
  default: (arg?: { module_or_path: BufferSource }) => Promise<unknown>;
  describe_layout: (seed: number) => string;
  apply_flag_effects: (
    pixels: Uint8Array,
    width: number,
    height: number,
    fabric: boolean,
    filter: string,
  ) => Uint8Array;
}

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const pkgDir = path.resolve(testsDir, "../src/pkg");

let wasmPromise: Promise<WasmModule> | null = null;

async function loadWasm(): Promise<WasmModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const jsPath = path.join(pkgDir, "flag_processor.js");
      const wasmPath = path.join(pkgDir, "flag_processor_bg.wasm");
      if (!fs.existsSync(jsPath) || !fs.existsSync(wasmPath)) {
        throw new Error(
          `WASM artifacts missing at ${pkgDir}. Run wasm-pack build before running unit tests.`,
        );
      }
      const mod = (await import(jsPath)) as WasmModule;
      const wasmBytes = fs.readFileSync(wasmPath);
      if (typeof mod.initSync === "function") {
        mod.initSync({ module: wasmBytes });
      } else {
        await mod.default({ module_or_path: wasmBytes });
      }
      return mod;
    })();
  }
  return wasmPromise;
}

function assertPointInside(point: Point, size: FlagSize, label: string): void {
  const [x, y] = point;
  assert.ok(Number.isFinite(x) && Number.isFinite(y), `${label}: non-finite point (${x}, ${y})`);
  assert.ok(
    x >= 0 && x <= size.width && y >= 0 && y <= size.height,
    `${label}: point (${x}, ${y}) outside canvas ${size.width}x${size.height}`,
  );
}

function assertFivePointedStar(points: readonly Point[], size: FlagSize): void {
  // SVG <polygon> closes implicitly, so accept 10 vertices or 11 if explicitly closed.
  const vertices =
    points.length === 11 &&
    Math.hypot(points[0][0] - points[10][0], points[0][1] - points[10][1]) < 1e-6
      ? points.slice(0, 10)
      : points;

  assert.equal(vertices.length, 10, `Expected 10 star vertices, got ${points.length}`);
  for (let i = 0; i < vertices.length; i++) {
    assertPointInside(vertices[i], size, `star vertex ${i}`);
  }

  const cx = vertices.reduce((acc, p) => acc + p[0], 0) / vertices.length;
  const cy = vertices.reduce((acc, p) => acc + p[1], 0) / vertices.length;
  const radii = vertices.map((p) => Math.hypot(p[0] - cx, p[1] - cy));

  const evenRadii = radii.filter((_, i) => i % 2 === 0);
  const oddRadii = radii.filter((_, i) => i % 2 === 1);
  const outerMean = evenRadii.reduce((a, b) => a + b, 0) / evenRadii.length;
  const innerMean = oddRadii.reduce((a, b) => a + b, 0) / oddRadii.length;

  // Determine which parity is outer vs inner.
  const maxOuter = Math.max(outerMean, innerMean);
  const minInner = Math.min(outerMean, innerMean);
  assert.ok(maxOuter > minInner * 1.5, "Star must alternate between distinct outer and inner radii");

  const outerGroup = outerMean > innerMean ? evenRadii : oddRadii;
  const innerGroup = outerMean > innerMean ? oddRadii : evenRadii;
  for (const r of outerGroup) {
    assert.ok(Math.abs(r - maxOuter) < 1.0, `Outer star radius ${r} inconsistent with ${maxOuter}`);
  }
  for (const r of innerGroup) {
    assert.ok(Math.abs(r - minInner) < 1.0, `Inner star radius ${r} inconsistent with ${minInner}`);
  }
}

function parseSvgTransform(transformAttr: string): (p: Point) => Point {
  const ops: Array<(p: Point) => Point> = [];
  const regex = /(translate|scale)\s*\(([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(transformAttr)) !== null) {
    const fn = match[1];
    const nums = match[2]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (fn === "translate") {
      const tx = nums[0] ?? 0;
      const ty = nums[1] ?? 0;
      ops.push(([x, y]) => [x + tx, y + ty]);
    } else if (fn === "scale") {
      const sx = nums[0];
      const sy = nums.length > 1 ? nums[1] : sx;
      assert.ok(
        Math.abs(sx - sy) < 1e-4,
        `Symbol scale must preserve aspect ratio, got scale(${sx}, ${sy})`,
      );
      ops.push(([x, y]) => [x * sx, y * sy]);
    }
  }
  assert.ok(ops.length > 0, `Expected translate/scale transform ops in "${transformAttr}"`);
  // SVG transform list applies right-to-left to coordinates.
  return (pt: Point) => {
    let cur: Point = pt;
    for (let i = ops.length - 1; i >= 0; i--) {
      cur = ops[i](cur);
    }
    return cur;
  };
}

function createTestSymbolCatalog(): SymbolCatalog {
  const baseGeom = {
    viewBox: { x: 0, y: 0, width: 100, height: 50 },
    paths: [{ d: "M 0 0 L 100 0 L 50 50 Z", fillRule: "nonzero" as const }],
  };
  return {
    star: baseGeom,
    crescent: {
      viewBox: { x: 10, y: 20, width: 40, height: 80 },
      paths: [{ d: "M 10 20 L 50 20 L 50 100 L 10 100 Z", fillRule: "evenodd" }],
    },
    sun: baseGeom,
    mountain: baseGeom,
    "fleur-de-lis": baseGeom,
    rose: baseGeom,
    eagle: baseGeom,
  };
}

function assertSymbolCenteredInSvg(svg: string, viewBox: Box, targetBox: Box): void {
  const transformMatch = svg.match(/transform="([^"]+)"/);
  if (transformMatch) {
    const apply = parseSvgTransform(transformMatch[1]);
    const p0 = apply([viewBox.x, viewBox.y]);
    const p1 = apply([viewBox.x + viewBox.width, viewBox.y + viewBox.height]);
    const minX = Math.min(p0[0], p1[0]);
    const maxX = Math.max(p0[0], p1[0]);
    const minY = Math.min(p0[1], p1[1]);
    const maxY = Math.max(p0[1], p1[1]);
    const renderedW = maxX - minX;
    const renderedH = maxY - minY;
    const renderedCx = (minX + maxX) / 2;
    const renderedCy = (minY + maxY) / 2;
    const expectedCx = targetBox.x + targetBox.width / 2;
    const expectedCy = targetBox.y + targetBox.height / 2;

    assert.ok(
      Math.abs(renderedW / renderedH - viewBox.width / viewBox.height) < 1e-3,
      `Aspect ratio changed: ${renderedW}x${renderedH} vs ${viewBox.width}x${viewBox.height}`,
    );
    assert.ok(
      renderedW <= targetBox.width + 1e-2 && renderedH <= targetBox.height + 1e-2,
      `Rendered symbol ${renderedW}x${renderedH} exceeds box ${targetBox.width}x${targetBox.height}`,
    );
    assert.ok(
      Math.abs(renderedW - targetBox.width) < 0.05 ||
        Math.abs(renderedH - targetBox.height) < 0.05,
      `Symbol should fit tightly on limiting axis inside ${targetBox.width}x${targetBox.height}`,
    );
    assert.ok(
      Math.abs(renderedCx - expectedCx) < 0.05 && Math.abs(renderedCy - expectedCy) < 0.05,
      `Symbol center (${renderedCx}, ${renderedCy}) does not match box center (${expectedCx}, ${expectedCy})`,
    );
    return;
  }

  // Alternative valid SVG representation: nested <svg> with preserveAspectRatio="xMidYMid meet".
  const nestedMatch = svg.match(/<svg[^>]+x="([^"]+)"[^>]*>/g);
  assert.ok(nestedMatch && nestedMatch.length > 0, "Expected transformed element or nested <svg> for symbol");
  const nestedTag = nestedMatch[0];
  assert.ok(
    !/preserveAspectRatio="none"/i.test(nestedTag),
    "Nested SVG must preserve aspect ratio",
  );
}

function layersByKind<K extends FlagLayer["kind"]>(
  layers: readonly FlagLayer[],
  kind: K,
): Array<Extract<FlagLayer, { kind: K }>> {
  return layers.filter(
    (layer): layer is Extract<FlagLayer, { kind: K }> => layer.kind === kind,
  );
}

function assertV2Seed(
  result: ReturnType<typeof parseSeed>,
  label: string,
): Extract<Seed, { version: "v2" }> {
  assert.equal(result.ok, true, `${label}: expected valid seed`);
  assert.equal(result.seed.version, "v2", `${label}: expected v2 seed`);
  return result.seed;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * Phase A baseline verification for WASM layout descriptors, legacy rendering,
 * SVG output, and non-square effects.
 */
export async function verifyBaseline(): Promise<void> {
  const wasm = await loadWasm();
  const sizes: readonly FlagSize[] = [
    { width: 512, height: 512 },
    { width: 768, height: 512 },
  ];

  // Seed 2: closed 5-pointed star inside canvas.
  const layout2 = JSON.parse(wasm.describe_layout(2)) as LegacyLayout;
  assert.equal(layout2.type, "nordic_star");
  assert.equal(layout2.colors.length, 3);

  for (const size of sizes) {
    const design2 = renderLegacyDesign(layout2, size);
    assert.deepEqual(design2.size, size);
    const starPolygons = layersByKind(design2.layers, "polygon");
    assert.equal(starPolygons.length, 1, "Seed 2 should emit one polygon layer for the star");
    assertFivePointedStar(starPolygons[0].points, size);
    assert.equal(starPolygons[0].fill, layout2.colors[2]);

    const svg2 = renderFlagSvg(design2);
    assert.ok(svg2.includes(`<svg`) && svg2.includes(`viewBox="0 0 ${size.width} ${size.height}"`));
    assert.ok(svg2.includes(`<polygon`));
  }

  // Seed 10: rising sun preserving original colors, first sector uses colors[1].
  const layout10 = JSON.parse(wasm.describe_layout(10)) as LegacyLayout;
  assert.equal(layout10.type, "rising_sun");
  assert.deepEqual(layout10.colors, ["#ffffff", "#ce1126"]);

  for (const size of sizes) {
    const design10 = renderLegacyDesign(layout10, size);
    const rects = layersByKind(design10.layers, "rect");
    const polys = layersByKind(design10.layers, "polygon");
    assert.ok(rects.length >= 1, "Seed 10 must have a background rect");
    assert.equal(rects[0].fill, layout10.colors[0]);
    assert.ok(polys.length >= 1, "Seed 10 must have ray polygons");
    assert.equal(
      polys[0].fill,
      layout10.colors[1],
      "Seed 10 first sector must use colors[1]",
    );
    const svg10 = renderFlagSvg(design10);
    assert.ok(svg10.includes(`fill="${layout10.colors[0]}"`));
    assert.ok(svg10.includes(`fill="${layout10.colors[1]}"`));
  }

  // Rising sun edge cases: odd sector count & center on edge.
  const edgeCases: readonly Extract<LegacyLayout, { type: "rising_sun" }>[] = [
    { type: "rising_sun", rays: 7, cxFrac: 0, cyFrac: 0.5, colors: ["#002868", "#ffd700"] },
    { type: "rising_sun", rays: 9, cxFrac: 0.5, cyFrac: 1, colors: ["#ffffff", "#ce1126"] },
    { type: "rising_sun", rays: 11, cxFrac: 0, cyFrac: 1, colors: ["#0c0c0c", "#ff9933"] },
  ];
  for (const edgeLayout of edgeCases) {
    assert.equal(edgeLayout.type, "rising_sun");
    const size: FlagSize = { width: 768, height: 512 };
    const design = renderLegacyDesign(edgeLayout, size);
    const rects = layersByKind(design.layers, "rect");
    const polys = layersByKind(design.layers, "polygon");
    assert.equal(rects[0].fill, edgeLayout.colors[0]);
    assert.ok(
      polys.length >= Math.floor(edgeLayout.rays / 2) &&
        polys.length <= Math.ceil(edgeLayout.rays / 2),
      `Unexpected polygon count ${polys.length} for rays=${edgeLayout.rays}`,
    );
    assert.equal(polys[0].fill, edgeLayout.colors[1]);
    for (const poly of polys) {
      assert.ok(poly.points.length >= 3);
      for (const [x, y] of poly.points) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y));
      }
    }
    const svg = renderFlagSvg(design);
    assert.ok(svg.includes(`<polygon`));
  }

  // Non-square vignette check in WASM effects.
  const w = 12;
  const h = 6;
  const input = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    input[i * 4] = 200;
    input[i * 4 + 1] = 200;
    input[i * 4 + 2] = 200;
    input[i * 4 + 3] = 173;
  }
  const vig = wasm.apply_flag_effects(input, w, h, false, "vignette");
  assert.equal(vig.length, input.length);
  const pxAt = (x: number, y: number) => vig[(y * w + x) * 4];
  assert.ok(pxAt(6, 3) > pxAt(0, 3), "Center must be brighter than edge under vignette");
  assert.ok(pxAt(0, 3) > pxAt(0, 0), "Edge midpoint must be brighter than corner under vignette");
  assert.ok(
    Math.abs(pxAt(0, 3) - pxAt(11, 3)) <= 1,
    "Horizontal vignette must be symmetric using actual width",
  );
  assert.ok(
    Math.abs(pxAt(6, 0) - pxAt(6, 5)) <= 1,
    "Vertical vignette must be symmetric using actual height",
  );
  for (let i = 0; i < w * h; i++) {
    assert.equal(vig[i * 4 + 3], 173, "Vignette must preserve alpha channel");
  }
}

test("verifyBaseline validates Phase A seeds 2 & 10, odd/edge rays, and non-square vignette", async () => {
  await verifyBaseline();
});

test("renderLegacyDesign produces valid FlagDesign & SVG for all 7 legacy patterns", () => {
  const size: FlagSize = { width: 768, height: 512 };
  const layouts: readonly LegacyLayout[] = [
    { type: "horizontal_stripes", bands: 3, wideMiddle: true, colors: ["#002868", "#ffffff", "#bf0a30"] },
    { type: "vertical_stripes", bands: 3, wideMiddle: false, colors: ["#002395", "#ffffff", "#ce1126"] },
    { type: "nordic_cross", thicknessFrac: 0.12, colors: ["#002868", "#ffd700"] },
    { type: "canton", colors: ["#bf0a30", "#002868"] },
    { type: "rising_sun", rays: 15, cxFrac: 0, cyFrac: 0.5, colors: ["#ffffff", "#ce1126"] },
    { type: "nordic_star", thicknessFrac: 0.14, starScale: 0.15, colors: ["#002868", "#ffffff", "#ffd700"] },
    { type: "chevron", colors: ["#228b22", "#ffd700"] },
  ];

  for (const layout of layouts) {
    const design = renderLegacyDesign(layout, size);
    assert.deepEqual(design.size, size);
    assert.ok(design.layers.length > 0);
    const svg = renderFlagSvg(design);
    assert.ok(svg.includes("<svg"));
    assert.ok(svg.includes(`width="${size.width}"`));
    assert.ok(svg.includes(`height="${size.height}"`));
    assert.ok(svg.includes(`viewBox="0 0 ${size.width} ${size.height}"`));
    assert.ok(svg.includes("</svg>"));
  }
});

test("renderFlagSvg centers symbols inside box while preserving aspect ratio", () => {
  const catalog = createTestSymbolCatalog();

  // Case 1: 2:1 symbol (100x50) inside 200x200 box at (100, 50)
  const box1: Box = { x: 100, y: 50, width: 200, height: 200 };
  const design1: FlagDesign = {
    size: { width: 400, height: 300 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 400, height: 300 }, fill: "#002868" },
      { kind: "symbol", id: "star", box: box1, fill: "#ffd700" },
    ],
  };
  const svg1 = renderFlagSvg(design1, catalog);
  assert.ok(svg1.includes(catalog.star.paths[0].d));
  assert.ok(svg1.includes("#ffd700"));
  assertSymbolCenteredInSvg(svg1, catalog.star.viewBox, box1);

  // Case 2: 1:2 symbol with non-zero viewBox origin (10, 20, 40x80) inside 300x160 box at (50, 40)
  const box2: Box = { x: 50, y: 40, width: 300, height: 160 };
  const design2: FlagDesign = {
    size: { width: 400, height: 300 },
    layers: [{ kind: "symbol", id: "crescent", box: box2, fill: "#ffffff" }],
  };
  const svg2 = renderFlagSvg(design2, catalog);
  assert.ok(svg2.includes("evenodd"));
  assertSymbolCenteredInSvg(svg2, catalog.crescent.viewBox, box2);
});

test("renderFlagSvg throws on missing symbol or invalid geometry", () => {
  const catalog = createTestSymbolCatalog();

  // Missing catalog when symbol layer is present
  assert.throws(() =>
    renderFlagSvg({
      size: { width: 300, height: 200 },
      layers: [{ kind: "symbol", id: "star", box: { x: 10, y: 10, width: 50, height: 50 }, fill: "#fff" }],
    }),
  );

  // Missing symbol id in partial catalog
  const partialCatalog = { ...catalog } as Record<string, unknown>;
  delete partialCatalog.eagle;
  assert.throws(() =>
    renderFlagSvg(
      {
        size: { width: 300, height: 200 },
        layers: [{ kind: "symbol", id: "eagle", box: { x: 10, y: 10, width: 50, height: 50 }, fill: "#fff" }],
      },
      partialCatalog as unknown as SymbolCatalog,
    ),
  );

  // Invalid canvas size
  assert.throws(() =>
    renderFlagSvg({ size: { width: 0, height: 200 }, layers: [] }),
  );
  assert.throws(() =>
    renderFlagSvg({ size: { width: 300, height: -10 }, layers: [] }),
  );

  // Invalid rect box
  assert.throws(() =>
    renderFlagSvg({
      size: { width: 300, height: 200 },
      layers: [{ kind: "rect", box: { x: 0, y: 0, width: 0, height: 100 }, fill: "#fff" }],
    }),
  );

  // Invalid circle radius
  assert.throws(() =>
    renderFlagSvg({
      size: { width: 300, height: 200 },
      layers: [{ kind: "circle", center: [150, 100], radius: 0, fill: "#fff" }],
    }),
  );

  // Invalid polygon (< 3 points / NaN)
  assert.throws(() =>
    renderFlagSvg({
      size: { width: 300, height: 200 },
      layers: [{ kind: "polygon", points: [[0, 0], [10, 10]], fill: "#fff" }],
    }),
  );
  assert.throws(() =>
    renderFlagSvg({
      size: { width: 300, height: 200 },
      layers: [{ kind: "polygon", points: [[0, 0], [10, Number.NaN], [20, 0]], fill: "#fff" }],
    }),
  );

  // Invalid symbol geometry (zero viewBox or empty paths)
  const badCatalog: SymbolCatalog = {
    ...catalog,
    star: { viewBox: { x: 0, y: 0, width: 0, height: 50 }, paths: catalog.star.paths },
  };
  assert.throws(() =>
    renderFlagSvg(
      {
        size: { width: 300, height: 200 },
        layers: [{ kind: "symbol", id: "star", box: { x: 10, y: 10, width: 50, height: 50 }, fill: "#fff" }],
      },
      badCatalog,
    ),
  );
});

test("apply_flag_effects validates inputs and preserves alpha with fabric + filter", async () => {
  const wasm = await loadWasm();

  // Zero dimensions rejected
  assert.throws(() => wasm.apply_flag_effects(new Uint8Array(0), 0, 10, false, "none"));
  assert.throws(() => wasm.apply_flag_effects(new Uint8Array(0), 10, 0, false, "none"));

  // Mismatched buffer length rejected
  assert.throws(() => wasm.apply_flag_effects(new Uint8Array(12), 4, 4, false, "none"));

  // Unknown filter rejected
  assert.throws(() => wasm.apply_flag_effects(new Uint8Array(4 * 4 * 4), 4, 4, false, "sepia"));

  // Fabric + invert preserves alpha
  const px = new Uint8Array([100, 150, 200, 99, 50, 80, 120, 210]);
  const out = wasm.apply_flag_effects(px, 2, 1, true, "invert");
  assert.equal(out[3], 99);
  assert.equal(out[7], 210);
});

// ============================================================================
// Phase B: v2 Seed Parsing, Procedural Flag Generation, Symbol Catalog & Grid
// ============================================================================

const ALL_MOTIFS: readonly SymbolId[] = [
  "star",
  "crescent",
  "sun",
  "mountain",
  "fleur-de-lis",
  "rose",
  "eagle",
];

function parseHexRgb(hex: string): readonly [number, number, number] {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  assert.equal(clean.length, 6, `Expected 6-digit hex color, got "${hex}"`);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function srgbToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const [r, g, b] = parseHexRgb(hex);
    return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
  };
  const a = lum(hexA);
  const b = lum(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function pointInPolygon(px: number, py: number, pts: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersects =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function findDirectBackgroundColor(design: FlagDesign, symbolIndex: number): string {
  const layer = design.layers[symbolIndex];
  assert.equal(layer.kind, "symbol");
  const cx = layer.box.x + layer.box.width / 2;
  const cy = layer.box.y + layer.box.height / 2;

  for (let i = symbolIndex - 1; i >= 0; i--) {
    const bg = design.layers[i];
    if (bg.kind === "rect") {
      if (
        cx >= bg.box.x &&
        cx <= bg.box.x + bg.box.width &&
        cy >= bg.box.y &&
        cy <= bg.box.y + bg.box.height
      ) {
        return bg.fill;
      }
    } else if (bg.kind === "circle") {
      if (Math.hypot(cx - bg.center[0], cy - bg.center[1]) <= bg.radius) {
        return bg.fill;
      }
    } else if (bg.kind === "polygon") {
      if (pointInPolygon(cx, cy, bg.points)) {
        return bg.fill;
      }
    }
  }
  throw new Error(`No background layer found beneath symbol at (${cx}, ${cy})`);
}

function normalizeSvgWithoutSeedIds(svg: string): string {
  return svg
    .replace(/<\?xml[^>]*\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+(?:id|data-seed)="[^"]*"/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyStructuralComposition(design: FlagDesign): string {
  const baseLayers = design.layers.filter(
    (l): l is Exclude<FlagLayer, { kind: "symbol" }> => l.kind !== "symbol",
  );
  const hasCircle = baseLayers.some((l) => l.kind === "circle");
  const rects = layersByKind(baseLayers, "rect");
  const polys = layersByKind(baseLayers, "polygon");

  if (hasCircle && rects.length >= 3) return "nordic_cross";
  if (hasCircle) return "center_disc";
  if (polys.length >= 1 && rects.length === 0) return "diagonal_split";
  if (polys.some((p) => p.points.length === 4)) return "diamond_center";
  if (polys.some((p) => p.points.length === 3)) return "chevron";

  // Distinguish canton, hoist_pillar, and triband among rect-only designs.
  const hasCanton = rects.some(
    (r) =>
      r.box.x === 0 &&
      r.box.y === 0 &&
      r.box.width < design.size.width * 0.6 &&
      r.box.height < design.size.height * 0.7,
  );
  if (hasCanton) return "canton";

  const hasHoistPillar = rects.some(
    (r) =>
      r.box.x === 0 &&
      r.box.y === 0 &&
      Math.abs(r.box.height - design.size.height) < 1 &&
      r.box.width < design.size.width * 0.4 &&
      rects.some((other) => other.box.x >= r.box.width - 1 && other.box.height < design.size.height) ||
      (r.box.x === 0 &&
        r.box.y === 0 &&
        Math.abs(r.box.height - design.size.height) < 1 &&
        r.box.width < design.size.width * 0.4 &&
        rects.length === 2),
  );
  if (hasHoistPillar) return "hoist_pillar";

  return "triband";
}

function assertDesignValid(design: FlagDesign, seedLabel: string): void {
  const { width, height } = design.size;
  assert.ok(width > 0 && height > 0, `${seedLabel}: non-positive dimensions`);

  const symbolLayers = design.layers
    .map((layer, index) => ({ layer, index }))
    .filter(
      (entry): entry is { layer: Extract<FlagDesign["layers"][number], { kind: "symbol" }>; index: number } =>
        entry.layer.kind === "symbol",
    );
  assert.ok(symbolLayers.length >= 1, `${seedLabel}: must contain at least one symbol layer`);

  for (const { layer, index } of symbolLayers) {
    const { box } = layer;
    assert.ok(box.width > 0 && box.height > 0, `${seedLabel}: symbol box must be positive`);
    assert.ok(
      box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= width + 0.01 &&
        box.y + box.height <= height + 0.01,
      `${seedLabel}: symbol box (${box.x},${box.y},${box.width}x${box.height}) outside ${width}x${height}`,
    );

    const directBg = findDirectBackgroundColor(design, index);
    const ratio = contrastRatio(layer.fill, directBg);
    assert.ok(
      ratio >= 3.0,
      `${seedLabel}: motif ${layer.id} (${layer.fill}) vs background (${directBg}) contrast ${ratio.toFixed(2)} < 3.0`,
    );
  }
}

function writeSeedGridArtifact(
  entries: ReadonlyArray<{ seed: string; svg: string; motif: string; composition: string }>,
): string {
  const outDir = path.resolve(testsDir, "../test-output");
  fs.mkdirSync(outDir, { recursive: true });

  const cols = 6;
  const cardW = 300;
  const cardH = 200;
  const htmlCards = entries
    .map(
      ({ seed, svg, motif, composition }) => `
      <figure class="card">
        <div class="flag">${svg}</div>
        <figcaption><strong>${seed}</strong> · ${motif} · ${composition}</figcaption>
      </figure>`,
    )
    .join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>v2 Flag Seed Grid (v2:1 .. v2:48)</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 24px; background: #0f172a; color: #e2e8f0; }
    h1 { font-size: 20px; margin-bottom: 16px; }
    .grid { display: grid; grid-template-columns: repeat(${cols}, minmax(160px, 1fr)); gap: 14px; }
    .card { margin: 0; background: #1e293b; border-radius: 8px; padding: 8px; border: 1px solid #334155; }
    .flag svg { display: block; width: 100%; height: auto; border-radius: 4px; }
    figcaption { margin-top: 6px; font-size: 12px; color: #cbd5e1; }
  </style>
</head>
<body>
  <h1>Generated v2 Flags: v2:1 – v2:48 (${cardW}x${cardH})</h1>
  <div class="grid">${htmlCards}
  </div>
</body>
</html>
`;

  const htmlPath = path.join(outDir, "v2-grid-1-48.html");
  fs.writeFileSync(htmlPath, html, "utf8");
  return htmlPath;
}

/**
 * Phase B verification: v2 seed parsing, SHA-256/xoshiro128** determinism,
 * >= 3:1 motif contrast, aspect-ratio invariance, and 48-seed coverage + grid artifact.
 */
export async function verifyGeneratedFlags(): Promise<void> {
  // 1. Symbol catalog validation (tight viewBox, all 7 motifs, offline).
  for (const motif of ALL_MOTIFS) {
    const geom = flagSymbols[motif];
    assert.ok(geom, `Missing symbol "${motif}" in flagSymbols`);
    assert.equal(geom.viewBox.x, 0);
    assert.equal(geom.viewBox.y, 0);
    assert.ok(geom.viewBox.width > 0 && geom.viewBox.height > 0);
    assert.ok(geom.paths.length > 0);
  }

  // 2. Random seed format & reproducibility across independent evaluations.
  const rnd = createRandomSeed();
  assert.match(rnd, /^v2:[0-9a-f]{32}$/);
  const rndSeed = assertV2Seed(parseSeed(rnd), "random seed");
  const d1 = await generateFlag(rndSeed, { width: 768, height: 512 });
  const d2 = await generateFlag(rndSeed, { width: 768, height: 512 });
  assert.equal(renderFlagSvg(d1, flagSymbols), renderFlagSvg(d2, flagSymbols));

  // 3. Long inputs: 256 UTF-8 bytes accepted; > 256 UTF-8 bytes rejected without truncation.
  const exact256Ascii = "a".repeat(256);
  const exact256Utf8 = "č".repeat(128);
  assert.equal(parseSeed(exact256Ascii).ok, true);
  assert.equal(parseSeed(exact256Utf8).ok, true);

  const tooLongSeed = `PREFIX_${"z".repeat(250)}_END`;
  const tooLongResult = parseSeed(tooLongSeed);
  assert.equal(tooLongResult.ok, false);
  if (!tooLongResult.ok) {
    assert.ok(
      tooLongResult.error.includes(tooLongSeed),
      "Error message for >256 byte seed must include full untruncated input",
    );
  }

  // 4. Two large decimal seeds differing only in the last digit.
  const seedA = assertV2Seed(parseSeed("999999999999999999999999999991"), "largeA");
  const seedB = assertV2Seed(parseSeed("999999999999999999999999999992"), "largeB");
  assert.notEqual(seedA.value, seedB.value);
  const sA = await seedState(seedA);
  const sB = await seedState(seedB);
  assert.notDeepEqual(sA, sB);
  const svgA = renderFlagSvg(
    await generateFlag(seedA, { width: 768, height: 512 }),
    flagSymbols,
  );
  const svgB = renderFlagSvg(
    await generateFlag(seedB, { width: 768, height: 512 }),
    flagSymbols,
  );
  assert.notEqual(svgA, svgB);

  // 5. Compatibility of `2` (v1) vs explicit `v2:2`.
  const v1Two = parseSeed("2");
  const v2Two = parseSeed("v2:2");
  assert.deepEqual(v1Two, { ok: true, seed: { version: "v1", value: 2 } });
  assert.deepEqual(v2Two, { ok: true, seed: { version: "v2", value: "v2:2" } });
  const v2TwoSeed = assertV2Seed(v2Two, "v2:2");
  const wasm = await loadWasm();
  const v1Svg = renderFlagSvg(
    renderLegacyDesign(JSON.parse(wasm.describe_layout(2)) as LegacyLayout, {
      width: 768,
      height: 512,
    }),
  );
  const v2Svg = renderFlagSvg(
    await generateFlag(v2TwoSeed, { width: 768, height: 512 }),
    flagSymbols,
  );
  assert.notEqual(v1Svg, v2Svg);

  // 6. Invalid size rejection & aspect ratio invariance (motif, composition, palette preserved).
  await assert.rejects(() => generateFlag(v2TwoSeed, { width: 0, height: 512 }));
  await assert.rejects(() => generateFlag(v2TwoSeed, { width: 768, height: -1 }));

  const wide = await generateFlag(v2TwoSeed, { width: 768, height: 512 });
  const square = await generateFlag(v2TwoSeed, { width: 512, height: 512 });
  const tall = await generateFlag(v2TwoSeed, { width: 320, height: 640 });
  for (const d of [wide, square, tall]) {
    assertDesignValid(d, "v2:2-aspect");
    assert.equal(classifyStructuralComposition(d), classifyStructuralComposition(wide));
    assert.deepEqual(
      d.layers.map((l) => (l.kind === "symbol" ? `${l.kind}:${l.id}:${l.fill}` : `${l.kind}:${l.fill}`)),
      wide.layers.map((l) => (l.kind === "symbol" ? `${l.kind}:${l.id}:${l.fill}` : `${l.kind}:${l.fill}`)),
    );
  }

  // 7. 48-seed sweep (v2:1 .. v2:48): coverage, distinct normalized SVGs, small-preview legibility, grid export.
  const motifsSeen = new Set<SymbolId>();
  const compositionsSeen = new Set<string>();
  const distinctNormalizedSvgs = new Set<string>();
  const gridEntries: Array<{ seed: string; svg: string; motif: string; composition: string }> = [];

  for (let i = 1; i <= 48; i++) {
    const label = `v2:${i}`;
    const v2Seed = assertV2Seed(parseSeed(label), label);

    const design300 = await generateFlag(v2Seed, { width: 300, height: 200 });
    assertDesignValid(design300, label);

    const svg300 = renderFlagSvg(design300, flagSymbols);
    const withoutXmlns = svg300.replaceAll("http://www.w3.org/2000/svg", "");
    assert.ok(!/https?:\/\//i.test(withoutXmlns), `${label}: SVG must not reference external URLs`);

    const symbols = layersByKind(design300.layers, "symbol");
    for (const sym of symbols) {
      motifsSeen.add(sym.id);
      if (symbols.length === 1) {
        assert.ok(
          sym.box.width >= 32 && sym.box.height >= 32,
          `${label}: single motif ${sym.id} too small at 300x200 (${sym.box.width}x${sym.box.height})`,
        );
      } else {
        assert.ok(
          sym.box.width >= 14 && sym.box.height >= 14,
          `${label}: star-group item too small at 300x200 (${sym.box.width}x${sym.box.height})`,
        );
      }
    }

    // Also verify small thumbnail preview readability (120x80) stays in bounds with positive motif size.
    const smallDesign = await generateFlag(v2Seed, { width: 120, height: 80 });
    assertDesignValid(smallDesign, `${label}-small`);

    const comp = classifyStructuralComposition(design300);
    compositionsSeen.add(comp);
    distinctNormalizedSvgs.add(normalizeSvgWithoutSeedIds(svg300));
    gridEntries.push({ seed: label, svg: svg300, motif: symbols[0].id, composition: comp });
  }

  for (const motif of ALL_MOTIFS) {
    assert.ok(motifsSeen.has(motif), `Missing motif "${motif}" across v2:1..v2:48`);
  }
  assert.ok(
    compositionsSeen.size >= 6,
    `Expected >= 6 compositions across v2:1..v2:48, got ${compositionsSeen.size}: ${[...compositionsSeen].join(", ")}`,
  );
  assert.ok(
    distinctNormalizedSvgs.size >= 36,
    `Expected >= 36 distinct normalized SVGs across v2:1..v2:48, got ${distinctNormalizedSvgs.size}`,
  );

  const gridPath = writeSeedGridArtifact(gridEntries);
  assert.ok(fs.existsSync(gridPath), "Expected v2-grid-1-48.html artifact to be written");
}

test("verifyGeneratedFlags validates Phase B v2 seeds, contrast, 48-seed coverage, and grid output", async () => {
  await verifyGeneratedFlags();
});

const FINGERPRINT_SIZE: FlagSize = { width: 768, height: 512 };

const BASELINE_LEGACY_SVG_FINGERPRINTS: Readonly<Record<number, string>> = {
  2: "89f1e782ef4551a627f575663ed7b9e0d7cb434573adebe3c216b94948dd3ddd",
  10: "cd01a4aef4225e6e3c7207c005b3de3a0b01437ff6574a555b3a359a4ef41fbc",
};

const BASELINE_V2_SVG_FINGERPRINTS: Readonly<Record<string, string>> = {
  "v2:2": "7158cc6359959885c08a623484127a5fddc6fa463aa082f165849b851999f68b",
  "v2:3": "6d6a6c86b4cbe0a5a74934f4fb581c800b69214eb5cd965b2837ed5a24e19113",
  "v2:5": "ec2f245b36d56bc5a0bb653d742b75c59e9eaefd173550dfd95a0c22221b980a",
  "v2:12": "8dcb541668ea489518aed8b86ba300456dea8c0bdaf73c11840b3070c3102aa4",
  "v2:15": "1b4bad69d3bbe7c5f937b37b41acb4e451d8d35f7d34abf0f8f2166736d05aa2",
  "v2:27": "0b9a0e24f0b78af2a5b2a6a2c7ab0f72252f4f241b6e5771a82a130038afe1a2",
  "v2:40": "222067ab7957cfdfa761ff711631814d7db18dd266d5cabd5b27343273ea2587",
  "v2:46": "74bca3b124f51cdbe5fc6609c3dfc819d0778933114bbff8c469a0a8c02f9fbd",
};

test("preserves stable SVG fingerprints for legacy seeds 2 & 10 and existing v2 seeds", async () => {
  const wasm = await loadWasm();

  for (const [seedStr, expectedSha] of Object.entries(BASELINE_LEGACY_SVG_FINGERPRINTS)) {
    const seedNum = Number(seedStr);
    const layout = JSON.parse(wasm.describe_layout(seedNum)) as LegacyLayout;
    const svg = renderFlagSvg(renderLegacyDesign(layout, FINGERPRINT_SIZE));
    assert.equal(
      sha256Hex(svg),
      expectedSha,
      `Legacy seed ${seedNum} SVG fingerprint changed`,
    );
  }

  for (const [seedLabel, expectedSha] of Object.entries(BASELINE_V2_SVG_FINGERPRINTS)) {
    const v2Seed = assertV2Seed(parseSeed(seedLabel), seedLabel);
    const design = await generateFlag(v2Seed, FINGERPRINT_SIZE);
    const svg = renderFlagSvg(design, flagSymbols);
    assert.equal(
      sha256Hex(svg),
      expectedSha,
      `v2 seed ${seedLabel} SVG fingerprint changed`,
    );
  }
});

test("rewriteSvgRootDimensions updates root width/height while keeping viewBox and inner attributes intact", () => {
  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 768 512" width="768" height="512">',
    '  <rect x="0" y="0" width="768" height="512" stroke-width="4" fill="#ff0000"/>',
    '</svg>',
  ].join('\n');

  const rewritten = rewriteSvgRootDimensions(svg, { width: 3840, height: 2560 });
  assert.match(rewritten, /<svg[^>]*viewBox="0 0 768 512"/);
  assert.match(rewritten, /<svg[^>]*width="3840"/);
  assert.match(rewritten, /<svg[^>]*height="2560"/);
  assert.ok(
    rewritten.includes('<rect x="0" y="0" width="768" height="512" stroke-width="4" fill="#ff0000"/>'),
    'Inner rect attributes must remain unchanged',
  );

  const withoutDims = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 768 512"><rect width="10" height="10" fill="#000"/></svg>';
  const addedDims = rewriteSvgRootDimensions(withoutDims, { width: 1920, height: 1280 });
  assert.match(addedDims, /<svg[^>]*viewBox="0 0 768 512"/);
  assert.match(addedDims, /<svg[^>]*width="1920"/);
  assert.match(addedDims, /<svg[^>]*height="1280"/);
});

function countRectElements(svg: string): string[] {
  return svg.match(/<rect\b[^>]*\/>/g) ?? [];
}

test("renderFlagSvg merges consecutive abutting opaque rects on both axes without mutating FlagDesign", async () => {
  // 1. Vertical adjacency (top-to-bottom and bottom-to-top) and chained 3-rect merge.
  const verticalDesign: FlagDesign = {
    size: { width: 768, height: 512 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 768, height: 128 }, fill: "#14532d" },
      { kind: "rect", box: { x: 0, y: 128, width: 768, height: 256 }, fill: "#14532d" },
      { kind: "rect", box: { x: 0, y: 384, width: 768, height: 128 }, fill: "#14532d" },
    ],
  };
  const verticalSnapshot = structuredClone(verticalDesign);
  const verticalSvg = renderFlagSvg(verticalDesign);
  assert.deepEqual(
    countRectElements(verticalSvg),
    ['<rect x="0" y="0" width="768" height="512" fill="#14532d"/>'],
  );
  assert.deepEqual(verticalDesign, verticalSnapshot, "FlagDesign must not be mutated");

  const reverseVerticalSvg = renderFlagSvg({
    size: { width: 200, height: 100 },
    layers: [
      { kind: "rect", box: { x: 0, y: 40, width: 200, height: 60 }, fill: "#1d4ed8" },
      { kind: "rect", box: { x: 0, y: 0, width: 200, height: 40 }, fill: "#1d4ed8" },
    ],
  });
  assert.deepEqual(
    countRectElements(reverseVerticalSvg),
    ['<rect x="0" y="0" width="200" height="100" fill="#1d4ed8"/>'],
  );

  // 2. Horizontal adjacency (left-to-right and right-to-left) and chained 3-rect merge.
  const horizontalSvg = renderFlagSvg({
    size: { width: 300, height: 200 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 100, height: 200 }, fill: "#b91c1c" },
      { kind: "rect", box: { x: 100, y: 0, width: 120, height: 200 }, fill: "#b91c1c" },
      { kind: "rect", box: { x: 220, y: 0, width: 80, height: 200 }, fill: "#b91c1c" },
    ],
  });
  assert.deepEqual(
    countRectElements(horizontalSvg),
    ['<rect x="0" y="0" width="300" height="200" fill="#b91c1c"/>'],
  );

  const reverseHorizontalSvg = renderFlagSvg({
    size: { width: 300, height: 200 },
    layers: [
      { kind: "rect", box: { x: 180, y: 0, width: 120, height: 200 }, fill: "#0f766e" },
      { kind: "rect", box: { x: 0, y: 0, width: 180, height: 200 }, fill: "#0f766e" },
    ],
  });
  assert.deepEqual(
    countRectElements(reverseHorizontalSvg),
    ['<rect x="0" y="0" width="300" height="200" fill="#0f766e"/>'],
  );

  // 3. 2x2 grid folding across horizontal then vertical axes + floating-point precision tolerance.
  const gridSvg = renderFlagSvg({
    size: { width: 100, height: 100 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 0.1 + 0.2, height: 50 }, fill: "#111827" },
      { kind: "rect", box: { x: 0.3, y: 0, width: 99.7, height: 50 }, fill: "#111827" },
      { kind: "rect", box: { x: 0, y: 50, width: 40, height: 50 }, fill: "#111827" },
      { kind: "rect", box: { x: 40, y: 50, width: 60, height: 50 }, fill: "#111827" },
    ],
  });
  assert.deepEqual(
    countRectElements(gridSvg),
    ['<rect x="0" y="0" width="100" height="100" fill="#111827"/>'],
  );

  // 4. Repro seed v3:53ceb200cb61c1aef8995be9710c7771 merges its 3 background bands while keeping design.layers intact.
  const reproParsed = parseSeed("v3:53ceb200cb61c1aef8995be9710c7771");
  assert.equal(reproParsed.ok, true);
  if (reproParsed.ok && reproParsed.seed.version === "v3") {
    const repro = await generateFlagV3(reproParsed.seed, { width: 768, height: 512 });
    assert.equal(repro.compositionId, "wedge-hoist-center");
    assert.equal(layersByKind(repro.flag.layers, "rect").length, 3);
    const reproSvg = renderFlagSvg(repro.flag, flagSymbols);
    assert.deepEqual(
      countRectElements(reproSvg),
      ['<rect x="0" y="0" width="768" height="512" fill="#14532d"/>'],
    );
    assert.equal(layersByKind(repro.flag.layers, "rect").length, 3);
  }
});

test("renderFlagSvg preserves gaps, partial edges, different fills, transparency, and drawing order", () => {
  // Real gaps (even small 0.001px) must NOT be bridged.
  const gappedSvg = renderFlagSvg({
    size: { width: 200, height: 200 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 200, height: 50 }, fill: "#14532d" },
      { kind: "rect", box: { x: 0, y: 50.001, width: 200, height: 50 }, fill: "#14532d" },
      { kind: "rect", box: { x: 0, y: 120, width: 99.999, height: 40 }, fill: "#14532d" },
      { kind: "rect", box: { x: 100, y: 120, width: 100, height: 40 }, fill: "#14532d" },
    ],
  });
  assert.equal(countRectElements(gappedSvg).length, 4);

  // Partial edge abutment (union is not a single rectangle) must NOT merge.
  const partialEdgeSvg = renderFlagSvg({
    size: { width: 200, height: 200 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 100, height: 50 }, fill: "#14532d" },
      { kind: "rect", box: { x: 0, y: 50, width: 150, height: 50 }, fill: "#14532d" },
      { kind: "rect", box: { x: 0, y: 100, width: 80, height: 50 }, fill: "#14532d" },
      { kind: "rect", box: { x: 80, y: 100, width: 80, height: 40 }, fill: "#14532d" },
    ],
  });
  assert.equal(countRectElements(partialEdgeSvg).length, 4);

  // Different fills must NOT merge.
  const diffFillsSvg = renderFlagSvg({
    size: { width: 200, height: 200 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 200, height: 100 }, fill: "#14532d" },
      { kind: "rect", box: { x: 0, y: 100, width: 200, height: 100 }, fill: "#b91c1c" },
    ],
  });
  assert.equal(countRectElements(diffFillsSvg).length, 2);

  // Non-opaque fills / transparencies must NOT merge, while explicit opaque rgba merges.
  const transparentCases = [
    "#14532d80",
    "#1458",
    "rgba(20, 83, 45, 0.5)",
    "rgb(20 83 45 / 0.5)",
    "hsla(144, 61%, 20%, 0.5)",
    "transparent",
    "currentColor",
  ];
  for (const fill of transparentCases) {
    const svg = renderFlagSvg({
      size: { width: 200, height: 200 },
      layers: [
        { kind: "rect", box: { x: 0, y: 0, width: 200, height: 100 }, fill },
        { kind: "rect", box: { x: 0, y: 100, width: 200, height: 100 }, fill },
      ],
    });
    assert.equal(countRectElements(svg).length, 2, `Expected non-opaque fill "${fill}" not to merge`);
  }

  const opaqueRgbaSvg = renderFlagSvg({
    size: { width: 200, height: 200 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 200, height: 100 }, fill: "rgba(20, 83, 45, 1)" },
      { kind: "rect", box: { x: 0, y: 100, width: 200, height: 100 }, fill: "rgba(20, 83, 45, 1)" },
    ],
  });
  assert.deepEqual(
    countRectElements(opaqueRgbaSvg),
    ['<rect x="0" y="0" width="200" height="200" fill="rgba(20, 83, 45, 1)"/>'],
  );

  // Intervening non-rect layer preserves exact drawing order and prevents merging across it.
  const interleavedSvg = renderFlagSvg({
    size: { width: 200, height: 200 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 200, height: 100 }, fill: "#14532d" },
      { kind: "polygon", points: [[0, 0], [100, 100], [0, 200]], fill: "#ffffff" },
      { kind: "rect", box: { x: 0, y: 100, width: 200, height: 100 }, fill: "#14532d" },
    ],
  });
  assert.equal(countRectElements(interleavedSvg).length, 2);
  const rect1Idx = interleavedSvg.indexOf('<rect x="0" y="0"');
  const polyIdx = interleavedSvg.indexOf('<polygon');
  const rect2Idx = interleavedSvg.indexOf('<rect x="0" y="100"');
  assert.ok(rect1Idx < polyIdx && polyIdx < rect2Idx, "Drawing order must be preserved");
});
