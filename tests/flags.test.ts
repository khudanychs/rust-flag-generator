import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type {
  Box,
  FlagDesign,
  Point,
  SymbolCatalog,
} from "../src/flags/types.ts";
import { renderFlagSvg, rewriteSvgRootDimensions } from "../src/flags/render.ts";
import { createRandomSeed, parseSeed, seedState } from "../src/flags/seed.ts";

interface WasmModule {
  initSync?: (arg: { module: BufferSource }) => unknown;
  default: (arg?: { module_or_path: BufferSource }) => Promise<unknown>;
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
      const sx = nums[0] ?? 1;
      const sy = nums[1] ?? sx;
      ops.push(([x, y]) => [x * sx, y * sy]);
    }
  }
  return (p: Point) => {
    let cur = p;
    for (let i = ops.length - 1; i >= 0; i--) {
      cur = ops[i](cur);
    }
    return cur;
  };
}

function createTestSymbolCatalog(): SymbolCatalog {
  return {
    star: {
      viewBox: { x: 0, y: 0, width: 100, height: 50 },
      paths: [{ d: "M0 0 H100 V50 H0 Z", fillRule: "nonzero" }],
    },
    crescent: {
      viewBox: { x: -10, y: 20, width: 50, height: 100 },
      paths: [{ d: "M-10 20 H40 V120 H-10 Z", fillRule: "evenodd" }],
    },
  };
}

function countRectElements(svg: string): string[] {
  return svg.match(/<rect\b[^>]*\/>/g) ?? [];
}

test("parseSeed, seedState, and createRandomSeed handle canonical v1 seeds and UTF-8 bounds", async () => {
  assert.deepEqual(parseSeed("  v1:42  "), {
    ok: true,
    seed: { version: "v1", value: "v1:42" },
  });
  assert.deepEqual(parseSeed("Czechia"), {
    ok: true,
    seed: { version: "v1", value: "v1:Czechia" },
  });
  assert.deepEqual(parseSeed("2"), {
    ok: true,
    seed: { version: "v1", value: "v1:2" },
  });

  // Unicode NFC equivalence
  const nfc = parseSeed("caf\u00e9");
  const nfd = parseSeed("cafe\u0301");
  assert.equal(nfc.ok, true);
  assert.equal(nfd.ok, true);
  assert.deepEqual(nfc, nfd);

  // Rejects empty and >256-byte seeds without truncating the error
  assert.equal(parseSeed("   ").ok, false);
  assert.equal(parseSeed("v1:   ").ok, false);
  const longContent = "x".repeat(257);
  const tooLong = parseSeed(longContent);
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) {
    assert.ok(tooLong.error.includes(longContent));
  }

  // Deterministic PRNG state from SHA-256
  const s1 = await seedState({ version: "v1", value: "v1:Czechia" });
  const s2 = await seedState({ version: "v1", value: "v1:Czechia" });
  assert.deepEqual(s1, s2);
  assert.equal(s1.length, 4);

  const random1 = createRandomSeed();
  const random2 = createRandomSeed();
  assert.match(random1, /^v1:[0-9a-f]{32}$/);
  assert.match(random2, /^v1:[0-9a-f]{32}$/);
  assert.notEqual(random1, random2);
});

test("renderFlagSvg centers symbols inside box while preserving aspect ratio", () => {
  const catalog = createTestSymbolCatalog();

  const box1: Box = { x: 100, y: 50, width: 200, height: 200 };
  const svg1 = renderFlagSvg(
    {
      size: { width: 400, height: 300 },
      layers: [{ kind: "symbol", id: "star", box: box1, fill: "#ffd700" }],
    },
    catalog,
  );
  const match1 = svg1.match(/transform="([^"]+)"/);
  assert.ok(match1, "Expected transform attribute on symbol group");
  const xform1 = parseSvgTransform(match1[1]);
  const tl1 = xform1([0, 0]);
  const br1 = xform1([100, 50]);
  assert.ok(Math.abs(tl1[0] - 100) < 1e-4 && Math.abs(tl1[1] - 100) < 1e-4);
  assert.ok(Math.abs(br1[0] - 300) < 1e-4 && Math.abs(br1[1] - 200) < 1e-4);

  const box2: Box = { x: 10, y: 20, width: 200, height: 200 };
  const svg2 = renderFlagSvg(
    {
      size: { width: 400, height: 300 },
      layers: [{ kind: "symbol", id: "crescent", box: box2, fill: "#ffffff" }],
    },
    catalog,
  );
  const match2 = svg2.match(/transform="([^"]+)"/);
  assert.ok(match2, "Expected transform attribute on symbol group");
  const xform2 = parseSvgTransform(match2[1]);
  const tl2 = xform2([-10, 20]);
  const br2 = xform2([40, 120]);
  assert.ok(Math.abs(tl2[0] - 60) < 1e-4 && Math.abs(tl2[1] - 20) < 1e-4);
  assert.ok(Math.abs(br2[0] - 160) < 1e-4 && Math.abs(br2[1] - 220) < 1e-4);
});

test("renderFlagSvg throws on missing symbol or invalid geometry", () => {
  const partialCatalog = {
    crescent: createTestSymbolCatalog().crescent,
  } as unknown as SymbolCatalog;

  assert.throws(() =>
    renderFlagSvg(
      {
        size: { width: 100, height: 100 },
        layers: [{ kind: "symbol", id: "star", box: { x: 10, y: 10, width: 50, height: 50 }, fill: "#fff" }],
      },
      partialCatalog,
    ),
  );
});

test("apply_flag_effects validates inputs, preserves alpha, and keeps vignette symmetric", async () => {
  const wasm = await loadWasm();

  assert.throws(() => wasm.apply_flag_effects(new Uint8Array(0), 0, 10, false, "none"));
  assert.throws(() => wasm.apply_flag_effects(new Uint8Array(0), 10, 0, false, "none"));
  assert.throws(() => wasm.apply_flag_effects(new Uint8Array(12), 4, 4, false, "none"));
  assert.throws(() => wasm.apply_flag_effects(new Uint8Array(4 * 4 * 4), 4, 4, false, "sepia"));

  const px = new Uint8Array([100, 150, 200, 99, 50, 80, 120, 210]);
  const out = wasm.apply_flag_effects(px, 2, 1, true, "invert");
  assert.equal(out[3], 99);
  assert.equal(out[7], 210);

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
  const pxAt = (x: number, y: number) => vig[(y * w + x) * 4];
  assert.ok(pxAt(6, 3) > pxAt(0, 3));
  assert.ok(pxAt(0, 3) > pxAt(0, 0));
  assert.ok(Math.abs(pxAt(0, 3) - pxAt(11, 3)) <= 1);
  assert.ok(Math.abs(pxAt(6, 0) - pxAt(6, 5)) <= 1);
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
  );
});

test("renderFlagSvg merges consecutive abutting opaque rects on both axes without mutating FlagDesign", () => {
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
  assert.deepEqual(verticalDesign, verticalSnapshot);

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
});

test("renderFlagSvg preserves gaps, partial edges, different fills, transparency, and drawing order", () => {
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

  const diffFillsSvg = renderFlagSvg({
    size: { width: 200, height: 200 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 200, height: 100 }, fill: "#14532d" },
      { kind: "rect", box: { x: 0, y: 100, width: 200, height: 100 }, fill: "#b91c1c" },
    ],
  });
  assert.equal(countRectElements(diffFillsSvg).length, 2);

  const transparentSvg = renderFlagSvg({
    size: { width: 200, height: 200 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 200, height: 100 }, fill: "#14532d80" },
      { kind: "rect", box: { x: 0, y: 100, width: 200, height: 100 }, fill: "#14532d80" },
    ],
  });
  assert.equal(countRectElements(transparentSvg).length, 2);

  const interleavedSvg = renderFlagSvg({
    size: { width: 200, height: 200 },
    layers: [
      { kind: "rect", box: { x: 0, y: 0, width: 200, height: 100 }, fill: "#14532d" },
      { kind: "polygon", points: [[0, 0], [100, 100], [0, 200]], fill: "#ffffff" },
      { kind: "rect", box: { x: 0, y: 100, width: 200, height: 100 }, fill: "#14532d" },
    ],
  });
  assert.equal(countRectElements(interleavedSvg).length, 2);
});
