import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { FlagSize, LegacyLayout } from "../src/flags/types.ts";
import {
  createRandomSeed,
  parseSeed,
  seedState,
  type Seed,
  type V4Seed,
} from "../src/flags/seed.ts";
import { deriveFabricSeed } from "../src/app/useFlagWorker.ts";
import { renderFlagSvg, renderLegacyDesign } from "../src/flags/render.ts";
import { flagSymbols, historicMotifs, legacyMotifIds, motifCatalog } from "../src/flags/symbols.ts";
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
  if (seed.version === "v3") {
    const v3 = await generateFlagV3(seed, size);
    return renderFlagSvg(v3.flag, flagSymbols);
  }
  throw new Error(`Unsupported compatibility fixture seed version: ${seed.version}`);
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
    legacyMotifIds,
    fixtures.motifIds,
    "legacyMotifIds key order or IDs diverged from pre-refactor baseline",
  );
  assert.deepEqual(
    Object.keys(motifCatalog).slice(0, fixtures.motifIds.length),
    fixtures.motifIds,
    "motifCatalog legacy prefix diverged from pre-refactor baseline",
  );

  const describeLegacy = await createDescribeLegacy();
  for (const fixture of fixtures.flags) {
    await verifySingleFixture(fixture, describeLegacy);
  }
}

const baselineFixtures = loadCompatibilityFixtures();

test("compatibility fixtures preserve exact V3_COMPOSITIONS and legacyMotifIds order", () => {
  assert.deepEqual(
    V3_COMPOSITIONS.map((c) => c.id),
    baselineFixtures.compositionIds,
  );
  assert.deepEqual(legacyMotifIds, baselineFixtures.motifIds);
  assert.equal(legacyMotifIds.length, 124);
  assert.equal(Object.keys(motifCatalog).length, 124 + Object.keys(historicMotifs).length);
  assert.deepEqual(
    Object.keys(motifCatalog).slice(0, baselineFixtures.motifIds.length),
    baselineFixtures.motifIds,
  );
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

test("parseSeed supports v4: prefix with trim, NFC normalization, 1-256 UTF-8 byte bounds, and preserved v1/v2 defaults", () => {
  const basic = parseSeed("v4:aurora");
  assert.deepEqual(basic, { ok: true, seed: { version: "v4", value: "v4:aurora" } });

  const nfd = parseSeed("  v4:e\u0301clair  ");
  assert.deepEqual(nfd, { ok: true, seed: { version: "v4", value: "v4:\u00e9clair" } });

  for (const empty of ["v4:", "  v4:  "]) {
    const res = parseSeed(empty);
    assert.equal(res.ok, false, `Expected "${empty}" to be rejected`);
    if (!res.ok) {
      assert.ok(res.error.includes("v4:"));
    }
  }

  assert.equal(parseSeed(`v4:${"a".repeat(256)}`).ok, true);
  assert.equal(parseSeed(`v4:${"č".repeat(128)}`).ok, true);

  const tooLongAscii = `v4:${"z".repeat(257)}`;
  const tooLongAsciiRes = parseSeed(tooLongAscii);
  assert.equal(tooLongAsciiRes.ok, false);
  if (!tooLongAsciiRes.ok) {
    assert.ok(tooLongAsciiRes.error.includes(tooLongAscii));
  }

  const tooLongUtf8 = `v4:${"č".repeat(129)}`;
  const tooLongUtf8Res = parseSeed(tooLongUtf8);
  assert.equal(tooLongUtf8Res.ok, false);
  if (!tooLongUtf8Res.ok) {
    assert.ok(tooLongUtf8Res.error.includes(tooLongUtf8));
  }

  assert.deepEqual(parseSeed("0"), { ok: true, seed: { version: "v1", value: 0 } });
  assert.deepEqual(parseSeed("2"), { ok: true, seed: { version: "v1", value: 2 } });
  assert.deepEqual(parseSeed("1000000"), { ok: true, seed: { version: "v1", value: 1_000_000 } });
  assert.deepEqual(parseSeed("1000001"), { ok: true, seed: { version: "v2", value: "1000001" } });
  assert.deepEqual(parseSeed("aurora"), { ok: true, seed: { version: "v2", value: "aurora" } });
  assert.deepEqual(parseSeed("v4"), { ok: true, seed: { version: "v2", value: "v4" } });
  assert.deepEqual(parseSeed("v2:2"), { ok: true, seed: { version: "v2", value: "v2:2" } });
});

test("createRandomSeed generates 128-bit v4 seeds while preserving v2 default", () => {
  const defaultSeed = createRandomSeed();
  assert.match(defaultSeed, /^v2:[0-9a-f]{32}$/);

  const v3Seed = createRandomSeed("v3");
  assert.match(v3Seed, /^v3:[0-9a-f]{32}$/);

  const v4SeedA = createRandomSeed("v4");
  const v4SeedB = createRandomSeed("v4");
  assert.match(v4SeedA, /^v4:[0-9a-f]{32}$/);
  assert.match(v4SeedB, /^v4:[0-9a-f]{32}$/);
  assert.notEqual(v4SeedA, v4SeedB);

  const parsed = parseSeed(v4SeedA);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.seed.version, "v4");
    assert.equal(parsed.seed.value, v4SeedA);
  }
});

test("seedState separates hash namespaces across v2, v3, and v4", async () => {
  const v4Seed: V4Seed = { version: "v4", value: "v4:alpha" };
  const v4Bare: V4Seed = { version: "v4", value: "alpha" };
  const v3Seed = { version: "v3", value: "v3:alpha" } as const;
  const v2Prefixed = { version: "v2", value: "v2:alpha" } as const;
  const v2Bare = { version: "v2", value: "alpha" } as const;

  const s4a = await seedState(v4Seed);
  const s4b = await seedState(v4Seed);
  const s4Bare = await seedState(v4Bare);
  const s3 = await seedState(v3Seed);
  const s2p = await seedState(v2Prefixed);
  const s2b = await seedState(v2Bare);

  assert.deepEqual(s4a, s4b);
  assert.deepEqual(s4a, s4Bare);
  assert.notDeepEqual(s4a, s3);
  assert.notDeepEqual(s4a, s2p);
  assert.notDeepEqual(s4a, s2b);

  const s4Cross = await seedState({ version: "v4", value: "v3:alpha" });
  assert.notDeepEqual(s4Cross, s3);
});

test("deriveFabricSeed supports v4 seeds deterministically and separates versions", () => {
  const s1: Seed = { version: "v1", value: 42 };
  const s2: Seed = { version: "v2", value: "42" };
  const s3: Seed = { version: "v3", value: "v3:42" };
  const s4: Seed = { version: "v4", value: "v4:42" };
  const s4Bare: Seed = { version: "v4", value: "42" };

  const f1 = deriveFabricSeed(s1);
  const f2 = deriveFabricSeed(s2);
  const f3 = deriveFabricSeed(s3);
  const f4 = deriveFabricSeed(s4);
  const f4Repeat = deriveFabricSeed(s4);
  const f4Bare = deriveFabricSeed(s4Bare);

  assert.equal(Number.isInteger(f4) && f4 >= 0 && f4 <= 0xffffffff, true);
  assert.equal(f4, f4Repeat);
  assert.equal(f4, f4Bare);
  assert.equal(new Set([f1, f2, f3, f4]).size, 4);
});
