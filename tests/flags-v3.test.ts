import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type {
  CatalogEntry,
  FlagDesign,
  FlagLayer,
  FlagSize,
  LegacyLayout,
  Point,
  SymbolFamily,
} from "../src/flags/types.ts";
import { renderFlagSvg, renderLegacyDesign } from "../src/flags/render.ts";
import {
  assertUniqueSymbolIds,
  flagSymbols,
  motifCatalog,
} from "../src/flags/symbols.ts";
import { createRandomSeed, parseSeed, type Seed } from "../src/flags/seed.ts";
import { generateFlag } from "../src/flags/generate.ts";
import { generateFlagV3, type V3Design } from "../src/flags/generate-v3.ts";
import {
  deriveBatchSeed,
  generateFlagBatch,
  parseBatchCount,
  type BatchFlag,
} from "../src/flags/batch.ts";

interface WasmModule {
  initSync?: (arg: { module: BufferSource }) => unknown;
  default: (arg?: { module_or_path: BufferSource }) => Promise<unknown>;
  describe_layout: (seed: number) => string;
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

const VALID_FAMILIES: ReadonlySet<SymbolFamily> = new Set([
  "celestial",
  "crosses",
  "weather",
  "land-water",
  "plants",
  "birds",
  "land-animals",
  "sea-life",
  "tools",
  "navigation",
  "architecture",
  "heraldry",
]);

const VALID_SLOTS = new Set(["small", "wide", "tall", "center"]);

const LEGACY_IDS = [
  "star",
  "crescent",
  "sun",
  "mountain",
  "fleur-de-lis",
  "rose",
  "eagle",
] as const;

const MANDATORY_HERALDRY_IDS = [
  "sickle",
  "greek-cross",
  "maltese-cross",
  "anchor",
  "compass-rose",
  "tower",
  "gate",
  "wheel",
  "crown",
] as const;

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
        cx >= bg.box.x - 0.01 &&
        cx <= bg.box.x + bg.box.width + 0.01 &&
        cy >= bg.box.y - 0.01 &&
        cy <= bg.box.y + bg.box.height + 0.01
      ) {
        return bg.fill;
      }
    } else if (bg.kind === "circle") {
      if (Math.hypot(cx - bg.center[0], cy - bg.center[1]) <= bg.radius + 0.01) {
        return bg.fill;
      }
    } else if (bg.kind === "polygon") {
      if (pointInPolygon(cx, cy, bg.points)) {
        return bg.fill;
      }
    }
  }
  throw new Error(`No background layer found beneath symbol ${layer.id} at (${cx}, ${cy})`);
}

function assertDesignWithinBounds(design: FlagDesign, label: string): void {
  const { width, height } = design.size;
  assert.ok(width > 0 && height > 0, `${label}: non-positive canvas dimensions`);
  const tol = 0.05;

  for (const layer of design.layers) {
    if (layer.kind === "rect") {
      assert.ok(
        layer.box.width > 0 && layer.box.height > 0,
        `${label}: rect must have positive size`,
      );
      assert.ok(
        layer.box.x >= -tol &&
          layer.box.y >= -tol &&
          layer.box.x + layer.box.width <= width + tol &&
          layer.box.y + layer.box.height <= height + tol,
        `${label}: rect (${layer.box.x},${layer.box.y},${layer.box.width}x${layer.box.height}) clipped outside ${width}x${height}`,
      );
    } else if (layer.kind === "circle") {
      assert.ok(layer.radius > 0, `${label}: circle radius must be positive`);
      assert.ok(
        Number.isFinite(layer.center[0]) && Number.isFinite(layer.center[1]),
        `${label}: non-finite circle center`,
      );
    } else if (layer.kind === "polygon") {
      assert.ok(layer.points.length >= 3, `${label}: polygon needs >= 3 points`);
      for (const [x, y] of layer.points) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y), `${label}: non-finite polygon point`);
        assert.ok(
          x >= -tol && x <= width + tol && y >= -tol && y <= height + tol,
          `${label}: polygon vertex (${x},${y}) outside ${width}x${height}`,
        );
      }
    } else if (layer.kind === "symbol") {
      assert.ok(
        layer.box.width > 0 && layer.box.height > 0,
        `${label}: symbol ${layer.id} box must be positive`,
      );
      assert.ok(
        layer.box.x >= -tol &&
          layer.box.y >= -tol &&
          layer.box.x + layer.box.width <= width + tol &&
          layer.box.y + layer.box.height <= height + tol,
        `${label}: symbol ${layer.id} (${layer.box.x},${layer.box.y},${layer.box.width}x${layer.box.height}) clipped outside ${width}x${height}`,
      );
    }
  }
}

function assertV3DesignValid(design: V3Design, label: string): void {
  assert.ok(design.compositionFamily.length > 0, `${label}: missing compositionFamily`);
  assert.ok(design.compositionId.length > 0, `${label}: missing compositionId`);
  assertDesignWithinBounds(design.flag, label);

  const symbolLayers: Array<{ layer: Extract<FlagLayer, { kind: "symbol" }>; index: number }> = [];
  for (let i = 0; i < design.flag.layers.length; i++) {
    const layer = design.flag.layers[i];
    if (layer.kind === "symbol") {
      symbolLayers.push({ layer, index: i });
    }
  }

  for (const { layer, index } of symbolLayers) {
    const bg = findDirectBackgroundColor(design.flag, index);
    const ratio = contrastRatio(layer.fill, bg);
    assert.ok(
      ratio >= 3.0,
      `${label}: motif ${layer.id} (${layer.fill}) vs background (${bg}) contrast ${ratio.toFixed(2)} < 3.0`,
    );
  }
}

function normalizeSilhouetteSignature(entry: CatalogEntry): string {
  const { viewBox, paths } = entry.geometry;
  const pathStr = paths
    .map((p) => `${p.fillRule}:${p.d.replace(/\s+/g, " ").trim()}`)
    .join("|");
  return `${viewBox.x},${viewBox.y},${viewBox.width},${viewBox.height}#${pathStr}`;
}

/**
 * Strips fill/stroke colors and element/seed IDs from SVG so recoloring alone
 * does not count as a distinct flag drawing.
 */
function stripSvgColorsAndIds(svg: string): string {
  return svg
    .replace(/<\?xml[^>]*\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+(?:id|data-seed)="[^"]*"/g, "")
    .replace(/\s+(?:fill|stroke)="[^"]*"/g, ' fill="COLOR"')
    .replace(/\s+/g, " ")
    .trim();
}

function extractPaletteColors(design: FlagDesign): readonly string[] {
  const seen = new Set<string>();
  for (const layer of design.layers) {
    seen.add(layer.fill.toLowerCase());
  }
  return [...seen].sort();
}

function writeAllMotifsGridHtml(entries: ReadonlyArray<[string, CatalogEntry]>): string {
  const outDir = path.resolve(testsDir, "../test-output");
  fs.mkdirSync(outDir, { recursive: true });

  const cards = entries
    .map(([id, entry]) => {
      const { viewBox, paths } = entry.geometry;
      const pathTags = paths
        .map((p) => `<path d="${p.d}" fill-rule="${p.fillRule}" fill="#0f172a" />`)
        .join("");
      const makeSvg = (px: number) =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}">${pathTags}</svg>`;
      return `
      <div class="motif-card" data-motif-id="${id}">
        <div class="previews">
          <div class="preview preview-32" title="32px">${makeSvg(32)}</div>
          <div class="preview preview-96" title="96px">${makeSvg(96)}</div>
        </div>
        <div class="meta"><strong>${id}</strong><span>${entry.family}</span></div>
      </div>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>All Flag Motifs Grid (32px &amp; 96px)</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, sans-serif; margin: 20px; background: #f8fafc; color: #0f172a; }
    h1 { font-size: 20px; margin: 0 0 14px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 12px; }
    .motif-card { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; }
    .previews { display: flex; align-items: center; justify-content: space-around; gap: 8px; min-height: 104px; background: #f1f5f9; border-radius: 6px; padding: 4px; }
    .preview { display: flex; align-items: center; justify-content: center; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 4px; }
    .preview-32 { width: 36px; height: 36px; }
    .preview-96 { width: 100px; height: 100px; }
    .meta { margin-top: 8px; display: flex; flex-direction: column; gap: 2px; font-size: 12px; }
    .meta span { color: #475569; }
  </style>
</head>
<body>
  <h1>Motif Catalog (${entries.length} motifs at 32px &amp; 96px)</h1>
  <div class="grid">${cards}
  </div>
</body>
</html>
`;

  const htmlPath = path.join(outDir, "v3-motifs-grid.html");
  fs.writeFileSync(htmlPath, html, "utf8");
  return htmlPath;
}

async function renderBatchFlagDirectly(
  seed: Seed,
  size: FlagSize,
  describeLegacy: (n: number) => Promise<LegacyLayout>,
): Promise<string> {
  if (seed.version === "v1") {
    const layout = await describeLegacy(seed.value);
    return renderFlagSvg(renderLegacyDesign(layout, size));
  }
  if (seed.version === "v2") {
    const design = await generateFlag(seed, size);
    return renderFlagSvg(design, flagSymbols);
  }
  if (seed.version === "v3") {
    const v3 = await generateFlagV3(seed, size);
    return renderFlagSvg(v3.flag, flagSymbols);
  }
  throw new Error(`Unsupported seed version in v3 batch test: ${seed.version}`);
}

/**
 * Verifies the expanded motif catalog (>= 100 distinct silhouettes + verified origins),
 * v3 seed reachability (`v3:1`..`v3:4096`), contrast, 1:4 / 4:1 aspect ratio bounds,
 * batch validation/prefix preservation/10-card diversity, exhaustion, and AbortSignal.
 */
export async function verifyV3CatalogAndBatches(): Promise<void> {
  const wasm = await loadWasm();
  const describeLegacy = async (n: number): Promise<LegacyLayout> =>
    JSON.parse(wasm.describe_layout(n)) as LegacyLayout;

  // 1. Catalog verification: >= 100 distinct silhouettes, verified origin/license, unique IDs.
  const catalogEntries = Object.entries(motifCatalog) as Array<[string, CatalogEntry]>;
  assert.ok(
    catalogEntries.length >= 107,
    `Expected >= 107 total motifs (7 legacy + >= 100 new), got ${catalogEntries.length}`,
  );

  for (const legacyId of LEGACY_IDS) {
    assert.ok(legacyId in motifCatalog, `Missing legacy motif "${legacyId}"`);
  }
  for (const requiredId of MANDATORY_HERALDRY_IDS) {
    assert.ok(requiredId in motifCatalog, `Missing mandatory heraldry motif "${requiredId}"`);
  }

  const silhouetteSignatures = new Set<string>();
  for (const [id, entry] of catalogEntries) {
    assert.ok(VALID_FAMILIES.has(entry.family), `${id}: invalid family "${entry.family}"`);
    assert.ok(entry.label.trim().length > 0, `${id}: empty label`);
    assert.ok(entry.slots.length > 0, `${id}: slots must not be empty`);
    for (const slot of entry.slots) {
      assert.ok(VALID_SLOTS.has(slot), `${id}: invalid slot "${slot}"`);
    }

    const { viewBox, paths } = entry.geometry;
    assert.equal(viewBox.x, 0, `${id}: viewBox.x should be 0`);
    assert.equal(viewBox.y, 0, `${id}: viewBox.y should be 0`);
    assert.ok(viewBox.width > 0 && viewBox.height > 0, `${id}: viewBox must have positive size`);
    assert.ok(paths.length > 0, `${id}: must have at least one SVG path`);
    for (const p of paths) {
      assert.ok(p.d.trim().length > 0, `${id}: empty SVG path data`);
      assert.ok(p.fillRule === "nonzero" || p.fillRule === "evenodd", `${id}: invalid fillRule`);
    }

    if (entry.origin !== "original") {
      assert.match(entry.origin.url, /^https?:\/\//i, `${id}: invalid origin URL`);
      assert.ok(entry.origin.author.trim().length > 0, `${id}: empty origin author`);
      assert.ok(
        entry.origin.license === "CC0-1.0" || entry.origin.license === "Public Domain",
        `${id}: unsupported license "${entry.origin.license}"`,
      );
      assert.ok(entry.origin.changes.trim().length > 0, `${id}: empty origin changes note`);
    }

    assert.ok(id in flagSymbols, `${id}: missing from flagSymbols`);
    assert.deepEqual(flagSymbols[id], entry.geometry, `${id}: flagSymbols geometry mismatch`);
    silhouetteSignatures.add(normalizeSilhouetteSignature(entry));
  }

  assert.ok(
    silhouetteSignatures.size >= 100,
    `Expected >= 100 distinct silhouettes, got ${silhouetteSignatures.size}`,
  );

  // assertUniqueSymbolIds must reject duplicate keys across collections.
  const firstEntry = catalogEntries[0];
  assert.throws(() =>
    assertUniqueSymbolIds(
      { [firstEntry[0]]: firstEntry[1] },
      { [firstEntry[0]]: firstEntry[1] },
    ),
  );

  // Write full motif grid HTML (32px & 96px) for Playwright screenshot and manual inspection.
  const motifGridPath = writeAllMotifsGridHtml(catalogEntries);
  assert.ok(fs.existsSync(motifGridPath), "Expected v3-motifs-grid.html to be written");

  // 2. Seed parsing & v3 random seed checks.
  const rndV2 = createRandomSeed();
  assert.match(rndV2, /^v2:[0-9a-f]{32}$/);
  const rndV3 = createRandomSeed("v3");
  assert.match(rndV3, /^v3:[0-9a-f]{32}$/);

  const parsedV1 = parseSeed("2");
  assert.deepEqual(parsedV1, { ok: true, seed: { version: "v1", value: 2 } });
  const parsedV2 = parseSeed("v2:2");
  assert.deepEqual(parsedV2, { ok: true, seed: { version: "v2", value: "v2:2" } });
  const parsedV3 = parseSeed("v3:2");
  assert.deepEqual(parsedV3, { ok: true, seed: { version: "v3", value: "v3:2" } });

  const exact256V3 = `v3:${"q".repeat(256)}`;
  assert.equal(parseSeed(exact256V3).ok, true, "v3 seed with 256 content bytes should be accepted");
  assert.equal(parseSeed("v3:").ok, false, "Empty v3: content should be rejected");

  const tooLongV3 = `v3:${"q".repeat(257)}`;
  const tooLongV3Res = parseSeed(tooLongV3);
  assert.equal(tooLongV3Res.ok, false);
  if (!tooLongV3Res.ok) {
    assert.ok(
      tooLongV3Res.error.includes(tooLongV3),
      "Error message for >256-byte v3 seed must preserve untruncated input",
    );
  }

  // 3. v3:1 .. v3:4096 sweep: >= 100 symbols, >= 18 compositions, contrast >= 3:1, bounds, stability, color-stripped diversity.
  const sweepSize: FlagSize = { width: 768, height: 512 };
  const symbolsReached = new Set<string>();
  const compositionsReached = new Set<string>();
  const familiesReached = new Set<string>();
  const colorStrippedDrawings = new Set<string>();
  const extremeCheckSeeds: Array<{ seed: Extract<Seed, { version: "v3" }>; compId: string }> = [];

  for (let i = 1; i <= 4096; i++) {
    const label = `v3:${i}`;
    const parsed = parseSeed(label);
    assert.equal(parsed.ok, true, `${label}: parseSeed failed`);
    if (!parsed.ok || parsed.seed.version !== "v3") {
      assert.fail(`${label}: expected v3 seed`);
    }

    const v3Design = await generateFlagV3(parsed.seed, sweepSize);
    assertV3DesignValid(v3Design, label);

    for (const motifId of v3Design.motifIds) {
      symbolsReached.add(motifId);
    }
    if (!compositionsReached.has(v3Design.compositionId)) {
      extremeCheckSeeds.push({ seed: parsed.seed, compId: v3Design.compositionId });
    }
    compositionsReached.add(v3Design.compositionId);
    familiesReached.add(v3Design.compositionFamily);

    const svg = renderFlagSvg(v3Design.flag, flagSymbols);
    colorStrippedDrawings.add(stripSvgColorsAndIds(svg));
  }

  assert.ok(
    symbolsReached.size >= 100,
    `Expected >= 100 reachable symbols across v3:1..v3:4096, got ${symbolsReached.size}`,
  );
  assert.ok(
    compositionsReached.size >= 18,
    `Expected >= 18 reachable compositions across v3:1..v3:4096, got ${compositionsReached.size}`,
  );
  assert.ok(
    familiesReached.size >= 8,
    `Expected >= 8 reachable composition families across v3:1..v3:4096, got ${familiesReached.size}`,
  );
  assert.ok(
    colorStrippedDrawings.size >= 250,
    `Expected >= 250 distinct color-stripped drawings across v3:1..v3:4096, got ${colorStrippedDrawings.size}`,
  );

  // 4. Stability & 1:4 / 4:1 extreme aspect ratio bounds across all reached compositions.
  const aspectRatios: readonly FlagSize[] = [
    { width: 768, height: 512 }, // 3:2
    { width: 160, height: 640 }, // 1:4
    { width: 640, height: 160 }, // 4:1
  ];
  for (const { seed, compId } of extremeCheckSeeds) {
    const baseDesign = await generateFlagV3(seed, aspectRatios[0]);
    const repeatDesign = await generateFlagV3(seed, aspectRatios[0]);
    assert.equal(
      renderFlagSvg(baseDesign.flag, flagSymbols),
      renderFlagSvg(repeatDesign.flag, flagSymbols),
      `${seed.value}: non-deterministic output`,
    );

    const basePalette = extractPaletteColors(baseDesign.flag);
    for (const size of aspectRatios) {
      const resized = await generateFlagV3(seed, size);
      assertV3DesignValid(resized, `${seed.value}@${size.width}x${size.height}`);
      assert.equal(resized.compositionFamily, baseDesign.compositionFamily);
      assert.equal(resized.compositionId, compId);
      assert.deepEqual(resized.motifIds, baseDesign.motifIds);
      assert.equal(resized.motifFamily, baseDesign.motifFamily);
      assert.deepEqual(extractPaletteColors(resized.flag), basePalette);
    }
  }

  // 5. Batch count validation.
  for (const valid of ["1", "2", "5", "10"]) {
    const res = parseBatchCount(valid);
    assert.equal(res.ok, true, `Expected "${valid}" to be accepted`);
    if (res.ok) assert.equal(res.count, Number(valid));
  }
  for (const invalid of ["", "   ", "0", "-1", "11", "1.5", "2.0", "1e1", "abc"]) {
    const res = parseBatchCount(invalid);
    assert.equal(res.ok, false, `Expected "${invalid}" to be rejected`);
  }

  // 6. Batch generation: count 1 & 10, prefix preservation, individual seed reproduction, 10-card diversity.
  const batchSize: FlagSize = { width: 768, height: 512 };
  const rootSeedsToTest = ["2", "v2:15", "v3:7", "aurora-batch"] as const;

  for (const rootRaw of rootSeedsToTest) {
    const parsedRoot = parseSeed(rootRaw);
    assert.equal(parsedRoot.ok, true);
    if (!parsedRoot.ok) continue;
    const rootSeed = parsedRoot.seed;

    const oneItem: BatchFlag[] = [];
    for await (const item of generateFlagBatch(
      { rootSeed, count: 1, size: batchSize },
      describeLegacy,
    )) {
      oneItem.push(item);
    }
    assert.equal(oneItem.length, 1);
    const expectedFirstSvg = await renderBatchFlagDirectly(rootSeed, batchSize, describeLegacy);
    assert.equal(oneItem[0].svg, expectedFirstSvg, `${rootRaw}: count=1 must match direct seed`);

    const fourItems: BatchFlag[] = [];
    for await (const item of generateFlagBatch(
      { rootSeed, count: 4, size: batchSize },
      describeLegacy,
    )) {
      fourItems.push(item);
    }
    assert.equal(fourItems.length, 4);

    const tenItems: BatchFlag[] = [];
    for await (const item of generateFlagBatch(
      { rootSeed, count: 10, size: batchSize },
      describeLegacy,
    )) {
      tenItems.push(item);
    }
    assert.equal(tenItems.length, 10);

    // Prefix preservation: count 1 and 4 must match prefix of count 10.
    assert.deepEqual(tenItems.slice(0, 1), oneItem, `${rootRaw}: count=1 prefix mismatch`);
    assert.deepEqual(tenItems.slice(0, 4), fourItems, `${rootRaw}: count=4 prefix mismatch`);

    // Size independence of chosen seeds (3:2 evaluation means 400x400 picks same seedLabels).
    const squareItems: BatchFlag[] = [];
    for await (const item of generateFlagBatch(
      { rootSeed, count: 10, size: { width: 400, height: 400 } },
      describeLegacy,
    )) {
      squareItems.push(item);
    }
    assert.deepEqual(
      squareItems.map((x) => x.seedLabel),
      tenItems.map((x) => x.seedLabel),
      `${rootRaw}: batch seed selection must not depend on export aspect ratio`,
    );

    // Individual seed reproduction & 10-card diversity.
    const batchFamilies = new Set<string>();
    const batchMainMotifs = new Set<string>();
    const batchStrippedSvgs = new Set<string>();

    for (let idx = 0; idx < tenItems.length; idx++) {
      const card = tenItems[idx];
      const reparsed = parseSeed(card.seedLabel);
      assert.equal(reparsed.ok, true, `${rootRaw}[${idx}]: invalid emitted seedLabel "${card.seedLabel}"`);
      if (!reparsed.ok) continue;

      const reproducedSvg = await renderBatchFlagDirectly(
        reparsed.seed,
        batchSize,
        describeLegacy,
      );
      assert.equal(
        reproducedSvg,
        card.svg,
        `${rootRaw}[${idx}]: seedLabel "${card.seedLabel}" did not reproduce card SVG`,
      );

      batchStrippedSvgs.add(stripSvgColorsAndIds(card.svg));

      if (reparsed.seed.version === "v3") {
        const v3 = await generateFlagV3(reparsed.seed, batchSize);
        batchFamilies.add(v3.compositionFamily);
        if (v3.motifIds.length > 0) {
          batchMainMotifs.add(v3.motifIds[0]);
        }
      }
    }

    assert.equal(
      batchStrippedSvgs.size,
      10,
      `${rootRaw}: 10-card batch must not contain duplicate color-stripped drawings`,
    );
    assert.ok(
      batchFamilies.size >= 5,
      `${rootRaw}: 10-card batch needs >= 5 composition families, got ${batchFamilies.size}`,
    );
    assert.ok(
      batchMainMotifs.size >= 6,
      `${rootRaw}: 10-card batch needs >= 6 distinct main motifs, got ${batchMainMotifs.size}`,
    );

    // deriveBatchSeed determinism check.
    const d0a = await deriveBatchSeed(rootSeed, 0);
    const d0b = await deriveBatchSeed(rootSeed, 0);
    const d1 = await deriveBatchSeed(rootSeed, 1);
    assert.deepEqual(d0a, d0b);
    assert.notEqual(d0a.value, d1.value);
  }

  // 7. Candidate exhaustion error preserving completed items.
  const exhaustRoot = parseSeed("v3:exhaust-test");
  assert.equal(exhaustRoot.ok, true);
  if (exhaustRoot.ok) {
    const completedBeforeExhaust: BatchFlag[] = [];
    await assert.rejects(
      async () => {
        for await (const item of generateFlagBatch(
          { rootSeed: exhaustRoot.seed, count: 5, size: batchSize },
          describeLegacy,
          undefined,
          {
            maxCandidates: 2,
            reserveSeeds: [],
            // Return identical drawing geometry for every derived candidate so candidate 2+ duplicates item 1 or 2.
            generateV3: async (seed, size) => {
              if (seed.value === "v3:exhaust-test") {
                return generateFlagV3(seed, size);
              }
              return generateFlagV3({ version: "v3", value: "v3:1" }, size);
            },
          },
        )) {
          completedBeforeExhaust.push(item);
        }
      },
      /exhausted/i,
    );
    assert.equal(
      completedBeforeExhaust.length,
      2,
      "Exhausted batch must preserve all previously yielded items before rejecting",
    );
  }

  // 8. AbortSignal cancellation.
  const v3Root = parseSeed("v3:abort-test");
  assert.equal(v3Root.ok, true);
  if (v3Root.ok) {
    const preAborted = new AbortController();
    preAborted.abort();
    const collectedPre: BatchFlag[] = [];
    await assert.rejects(async () => {
      for await (const item of generateFlagBatch(
        { rootSeed: v3Root.seed, count: 10, size: batchSize },
        describeLegacy,
        preAborted.signal,
      )) {
        collectedPre.push(item);
      }
    });
    assert.equal(collectedPre.length, 0);

    const midController = new AbortController();
    const collectedMid: BatchFlag[] = [];
    await assert.rejects(async () => {
      for await (const item of generateFlagBatch(
        { rootSeed: v3Root.seed, count: 10, size: batchSize },
        describeLegacy,
        midController.signal,
      )) {
        collectedMid.push(item);
        if (collectedMid.length === 2) {
          midController.abort();
        }
      }
    });
    assert.equal(collectedMid.length, 2, "Mid-stream abort must preserve completed items");
  }
}

test("verifyV3CatalogAndBatches validates 100+ motifs, v3:1..4096 sweep, and 1..10 batches", async () => {
  await verifyV3CatalogAndBatches();
});
