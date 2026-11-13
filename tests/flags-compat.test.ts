import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { FlagSize, LegacyLayout } from "../src/flags/types.ts";
import { parseSeed, type Seed } from "../src/flags/seed.ts";
import { renderFlagSvg, renderLegacyDesign } from "../src/flags/render.ts";
import { flagSymbols, motifCatalog } from "../src/flags/symbols.ts";
import { generateFlag } from "../src/flags/generate.ts";
import { V3_COMPOSITIONS } from "../src/flags/compositions.ts";
import { generateFlagV3 } from "../src/flags/generate-v3.ts";
import { generateFlagBatch, type BatchFlag } from "../src/flags/batch.ts";

export type FlagFixture = Readonly<{
  seed: string;
  size: FlagSize;
  count: 1 | 10;
  expectedSeedLabels: readonly string[];
  expectedSvgSha256: readonly string[];
}>;

export type FlagCompatibilityFixtures = Readonly<{
  revision: string;
  compositionIds: readonly string[];
  motifIds: readonly string[];
  flags: readonly FlagFixture[];
}>;

interface WasmModule {
  initSync?: (arg: { module: BufferSource }) => unknown;
  default: (arg?: { module_or_path: BufferSource }) => Promise<unknown>;
  describe_layout: (seed: number) => string;
}

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const pkgDir = path.resolve(testsDir, "../src/pkg");
const fixturePath = path.join(testsDir, "fixtures/flag-output.json");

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

async function createDescribeLegacy(): Promise<(seed: number) => Promise<LegacyLayout>> {
  const wasm = await loadWasm();
  return async (seed: number): Promise<LegacyLayout> =>
    JSON.parse(wasm.describe_layout(seed)) as LegacyLayout;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function loadCompatibilityFixtures(): FlagCompatibilityFixtures {
  const raw = fs.readFileSync(fixturePath, "utf8");
  return JSON.parse(raw) as FlagCompatibilityFixtures;
}

async function renderFlagDirectly(
  seed: Seed,
  size: FlagSize,
  describeLegacy: (seed: number) => Promise<LegacyLayout>,
): Promise<string> {
  if (seed.version === "v1") {
    const layout = await describeLegacy(seed.value);
    return renderFlagSvg(renderLegacyDesign(layout, size));
  }
  if (seed.version === "v2") {
    const design = await generateFlag(seed, size);
    return renderFlagSvg(design, flagSymbols);
  }
  const v3 = await generateFlagV3(seed, size);
  return renderFlagSvg(v3.flag, flagSymbols);
}

async function verifySingleFixture(
  fixture: FlagFixture,
  describeLegacy: (seed: number) => Promise<LegacyLayout>,
): Promise<void> {
  const label = `${fixture.seed} (${fixture.size.width}x${fixture.size.height}, count=${fixture.count})`;
  const parsed = parseSeed(fixture.seed);
  assert.equal(parsed.ok, true, `${label}: parseSeed failed`);
  if (!parsed.ok) {
    return;
  }

  const items: BatchFlag[] = [];
  for await (const item of generateFlagBatch(
    { rootSeed: parsed.seed, count: fixture.count, size: fixture.size },
    describeLegacy,
  )) {
    items.push(item);
  }

  assert.equal(items.length, fixture.count, `${label}: unexpected batch item count`);
  assert.deepEqual(
    items.map((item) => item.seedLabel),
    fixture.expectedSeedLabels,
    `${label}: seedLabels mismatch`,
  );
  assert.deepEqual(
    items.map((item) => sha256Hex(item.svg)),
    fixture.expectedSvgSha256,
    `${label}: SVG SHA-256 mismatch`,
  );

  if (fixture.count === 1) {
    const directSvg = await renderFlagDirectly(parsed.seed, fixture.size, describeLegacy);
    assert.equal(
      sha256Hex(directSvg),
      fixture.expectedSvgSha256[0],
      `${label}: direct single-flag render SHA-256 mismatch`,
    );
  }
}

/**
 * Verifies that V3 compositions, motif catalog order, seed normalization,
 * batch labels, and rendered SVG SHA-256 digests match the pre-refactor baseline.
 */
export async function verifyFlagCompatibility(
  fixtures: FlagCompatibilityFixtures,
): Promise<void> {
  assert.ok(fixtures.revision.length > 0, "Expected non-empty baseline revision");
  assert.deepEqual(
    V3_COMPOSITIONS.map((c) => c.id),
    fixtures.compositionIds,
    "V3_COMPOSITIONS order or IDs diverged from pre-refactor baseline",
  );
  assert.deepEqual(
    Object.keys(motifCatalog),
    fixtures.motifIds,
    "motifCatalog key order or IDs diverged from pre-refactor baseline",
  );

  const describeLegacy = await createDescribeLegacy();
  for (const fixture of fixtures.flags) {
    await verifySingleFixture(fixture, describeLegacy);
  }
}

const baselineFixtures = loadCompatibilityFixtures();

test("compatibility fixtures preserve exact V3_COMPOSITIONS and motifCatalog order", () => {
  assert.deepEqual(
    V3_COMPOSITIONS.map((c) => c.id),
    baselineFixtures.compositionIds,
  );
  assert.deepEqual(Object.keys(motifCatalog), baselineFixtures.motifIds);
});

for (const fixture of baselineFixtures.flags) {
  test(`compat fixture ${JSON.stringify(fixture.seed)} ${fixture.size.width}x${fixture.size.height} count=${fixture.count}`, async () => {
    const describeLegacy = await createDescribeLegacy();
    await verifySingleFixture(fixture, describeLegacy);
  });
}

test("verifyFlagCompatibility validates full pre-refactor fixture bundle", async () => {
  await verifyFlagCompatibility(baselineFixtures);
});
