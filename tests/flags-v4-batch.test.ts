import test from "node:test";
import assert from "node:assert/strict";

import type { FlagDesign, FlagSize, LegacyLayout, SymbolId } from "../src/flags/types.ts";
import { createRandomSeed, parseSeed, type V4Seed } from "../src/flags/seed.ts";
import { renderFlagSvg } from "../src/flags/render.ts";
import { flagSymbols } from "../src/flags/symbols.ts";
import { generateFlagV4, type V4Design } from "../src/flags/generate-v4.ts";
import {
  areV4VisualsSimilar,
  compareV4Visuals,
  createVisualSignature,
  V4_VISUAL_SIMILARITY_THRESHOLD,
} from "../src/flags/v4/quality.ts";
import {
  deriveBatchSeed,
  deriveV4BatchSeed,
  generateFlagBatch,
  V4_RESERVE_SEEDS,
  type BatchFlag,
} from "../src/flags/batch.ts";

const CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };

const describeLegacyUnused = async (seed: number): Promise<LegacyLayout> => {
  throw new Error(`Unexpected describeLegacy call for v4 test (seed=${seed})`);
};

function stripSvgColorsAndIds(svg: string): string {
  return svg
    .replace(/<\?xml[^>]*\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+(?:id|data-seed)="[^"]*"/g, "")
    .replace(/\s+(?:fill|stroke)="[^"]*"/g, ' fill="COLOR"')
    .replace(/\s+/g, " ")
    .trim();
}

function makeSimpleFlagDesign(
  size: FlagSize,
  fieldFill: string,
  bandFill: string,
  motif: { id: SymbolId; fill: string; offsetX?: number } | null,
): FlagDesign {
  const layers: FlagDesign["layers"][number][] = [
    {
      kind: "rect",
      box: { x: 0, y: 0, width: size.width, height: size.height },
      fill: fieldFill,
    },
    {
      kind: "rect",
      box: { x: 0, y: size.height * 0.5, width: size.width, height: size.height * 0.5 },
      fill: bandFill,
    },
  ];
  if (motif) {
    const side = Math.min(size.width, size.height) * 0.4;
    const dx = (motif.offsetX ?? 0) * size.width;
    layers.push({
      kind: "symbol",
      id: motif.id,
      box: {
        x: (size.width - side) * 0.5 + dx,
        y: (size.height - side) * 0.5,
        width: side,
        height: side,
      },
      fill: motif.fill,
    });
  }
  return { size, layers };
}

async function collectBatch(
  rootSeed: V4Seed,
  count: number,
  size: FlagSize,
  options?: Parameters<typeof generateFlagBatch>[3],
): Promise<BatchFlag[]> {
  const items: BatchFlag[] = [];
  for await (const item of generateFlagBatch(
    { rootSeed, count, size },
    describeLegacyUnused,
    undefined,
    options,
  )) {
    items.push(item);
  }
  return items;
}

test("deriveV4BatchSeed is deterministic, namespace-separated from v3, and validates candidate indices", async () => {
  const root: V4Seed = { version: "v4", value: "v4:aurora" };
  const rootUnprefixed: V4Seed = { version: "v4", value: "aurora" };

  const d0a = await deriveV4BatchSeed(root, 0);
  const d0b = await deriveV4BatchSeed(root, 0);
  const d0Unprefixed = await deriveV4BatchSeed(rootUnprefixed, 0);
  const d1 = await deriveV4BatchSeed(root, 1);
  const v3Derived = await deriveBatchSeed(root, 0);

  assert.deepEqual(d0a, d0b);
  assert.deepEqual(d0a, d0Unprefixed);
  assert.equal(d0a.version, "v4");
  assert.match(d0a.value, /^v4:[0-9a-f]{32}$/);
  assert.notEqual(d0a.value, d1.value);
  assert.notEqual(d0a.value.slice(3), v3Derived.value.slice(3));

  const reparsed = parseSeed(d1.value);
  assert.deepEqual(reparsed, { ok: true, seed: d1 });

  await assert.rejects(() => deriveV4BatchSeed(root, -1), RangeError);
  await assert.rejects(() => deriveV4BatchSeed(root, 1.5), RangeError);
  await assert.rejects(() => deriveV4BatchSeed(root, Number.NaN), RangeError);
});

test("v4 batch card 1 matches root directly and preserves prefixes for counts 1..10", async () => {
  const parsed = parseSeed("v4:prefix-check");
  assert.equal(parsed.ok, true);
  if (!parsed.ok || parsed.seed.version !== "v4") return;
  const root = parsed.seed;

  const tenItems = await collectBatch(root, 10, CANONICAL_SIZE);
  assert.equal(tenItems.length, 10);

  const directRoot = await generateFlagV4(root, CANONICAL_SIZE);
  assert.deepEqual(tenItems[0].seed, root);
  assert.equal(tenItems[0].seedLabel, "v4:prefix-check");
  assert.equal(tenItems[0].svg, renderFlagSvg(directRoot.flag, flagSymbols));
  assert.deepEqual(tenItems[0].visualSignature, directRoot.visualSignature);

  for (let count = 1; count <= 10; count++) {
    const partial = await collectBatch(root, count, CANONICAL_SIZE);
    assert.equal(partial.length, count);
    assert.deepEqual(
      tenItems.slice(0, count),
      partial,
      `count=${count} must be an exact prefix of count=10`,
    );
  }
});

test("re-applying any displayed v4 card seed reproduces it as card 1 regardless of batch history", async () => {
  const randomSeedStr = createRandomSeed("v4");
  const parsed = parseSeed(randomSeedStr);
  assert.equal(parsed.ok, true);
  if (!parsed.ok || parsed.seed.version !== "v4") return;

  const batch = await collectBatch(parsed.seed, 10, CANONICAL_SIZE);
  assert.equal(batch.length, 10);

  // Run unrelated intervening batches to verify history never alters explicit seed results.
  const distractor = parseSeed("v4:history-distractor");
  assert.equal(distractor.ok, true);
  if (distractor.ok && distractor.seed.version === "v4") {
    await collectBatch(distractor.seed, 5, { width: 400, height: 400 });
  }

  for (let idx = 0; idx < batch.length; idx++) {
    const card = batch[idx];
    assert.ok(card.visualSignature, `card[${idx}] missing visualSignature`);
    const reparsed = parseSeed(card.seedLabel);
    assert.equal(reparsed.ok, true, `invalid seedLabel "${card.seedLabel}"`);
    if (!reparsed.ok || reparsed.seed.version !== "v4") continue;

    const reapplied = await collectBatch(reparsed.seed, 1, CANONICAL_SIZE);
    assert.equal(reapplied.length, 1);
    assert.deepEqual(reapplied[0], card, `re-applying card[${idx}] (${card.seedLabel}) drifted`);

    const direct = await generateFlagV4(reparsed.seed, CANONICAL_SIZE);
    assert.equal(reapplied[0].svg, renderFlagSvg(direct.flag, flagSymbols));
    assert.deepEqual(reapplied[0].visualSignature, direct.visualSignature);
  }
});

test("v4 10-card batches enforce visual distance, distinct geometry, and family/motif/color diversity", async () => {
  const roots = ["v4:1", "v4:7", "v4:aurora", "v4:solstice"] as const;

  for (const rawRoot of roots) {
    const parsed = parseSeed(rawRoot);
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.seed.version !== "v4") continue;

    const cards = await collectBatch(parsed.seed, 10, CANONICAL_SIZE);
    assert.equal(cards.length, 10);

    const strippedSvgs = new Set<string>();
    const families = new Set<string>();
    const mainMotifs = new Set<string>();
    const primaryColors = new Set<string>();

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      assert.ok(card.visualSignature, `${rawRoot}[${i}] missing visualSignature`);
      strippedSvgs.add(stripSvgColorsAndIds(card.svg));

      const reparsed = parseSeed(card.seedLabel);
      assert.equal(reparsed.ok, true);
      if (!reparsed.ok || reparsed.seed.version !== "v4") continue;

      const design = await generateFlagV4(reparsed.seed, CANONICAL_SIZE);
      families.add(design.compositionFamily);
      if (design.motifIds.length > 0) {
        mainMotifs.add(design.motifIds[0]);
      }
      if (design.flag.layers.length > 0) {
        primaryColors.add(design.flag.layers[0].fill.toLowerCase());
      }

      for (let j = i + 1; j < cards.length; j++) {
        const other = cards[j];
        assert.ok(other.visualSignature);
        const dist = compareV4Visuals(card.visualSignature, other.visualSignature);
        assert.equal(
          areV4VisualsSimilar(card.visualSignature, other.visualSignature),
          false,
          `${rawRoot}: cards ${i} and ${j} are visually similar (distance=${dist.toFixed(4)} < ${V4_VISUAL_SIMILARITY_THRESHOLD})`,
        );
      }
    }

    assert.equal(strippedSvgs.size, 10, `${rawRoot}: expected 10 distinct stripped SVGs`);
    assert.ok(families.size >= 5, `${rawRoot}: expected >= 5 families, got ${families.size}`);
    assert.ok(mainMotifs.size >= 6, `${rawRoot}: expected >= 6 main motifs, got ${mainMotifs.size}`);
    assert.ok(
      primaryColors.size >= 4,
      `${rawRoot}: expected >= 4 distinct primary colors, got ${primaryColors.size}`,
    );
  }
});

test("v4 batch skips visually similar candidates and prefers fresh colors among equal structural scores", async () => {
  const root: V4Seed = { version: "v4", value: "v4:mock-root" };
  const cand1 = await deriveV4BatchSeed(root, 1);
  const cand2 = await deriveV4BatchSeed(root, 2);
  const cand3 = await deriveV4BatchSeed(root, 3);

  const mockGenerateV4 = async (seed: V4Seed, size: FlagSize): Promise<V4Design> => {
    if (seed.value === root.value) {
      const flag = makeSimpleFlagDesign(size, "#0b2545", "#f8fafc", {
        id: "star",
        fill: "#f59e0b",
      });
      return {
        flag,
        compositionFamily: "divided",
        compositionId: "divided-horizontal",
        motifIds: ["star"],
        motifFamily: "celestial",
        visualSignature: createVisualSignature(makeSimpleFlagDesign(CANONICAL_SIZE, "#0b2545", "#f8fafc", {
          id: "star",
          fill: "#f59e0b",
        })),
      };
    }

    if (seed.value === cand1.value) {
      // Near-duplicate of root (tiny color tint + tiny symbol nudge, distinct geometryKey/family, but visually similar!).
      const flag = makeSimpleFlagDesign(size, "#0d2748", "#f7f9fc", {
        id: "star",
        fill: "#f6a00d",
        offsetX: 0.005,
      });
      return {
        flag,
        compositionFamily: "wedge",
        compositionId: "wedge-hoist-motif",
        motifIds: ["sun"],
        motifFamily: "celestial",
        visualSignature: createVisualSignature(
          makeSimpleFlagDesign(CANONICAL_SIZE, "#0d2748", "#f7f9fc", {
            id: "star",
            fill: "#f6a00d",
            offsetX: 0.005,
          }),
        ),
      };
    }

    if (seed.value === cand2.value) {
      // Distinct structure & motif, but reuses root's exact primary and secondary colors.
      const flag = makeSimpleFlagDesign(size, "#0b2545", "#f8fafc", {
        id: "eagle",
        fill: "#f59e0b",
      });
      return {
        flag,
        compositionFamily: "cross",
        compositionId: "cross-hub-motif",
        motifIds: ["eagle"],
        motifFamily: "birds",
        visualSignature: createVisualSignature(
          makeSimpleFlagDesign(CANONICAL_SIZE, "#0b2545", "#f8fafc", {
            id: "eagle",
            fill: "#f59e0b",
          }),
        ),
      };
    }

    if (seed.value === cand3.value) {
      // Same structural tier as cand2, PLUS completely fresh colors.
      const flag = makeSimpleFlagDesign(size, "#166534", "#fef08a", {
        id: "anchor",
        fill: "#7f1d1d",
      });
      return {
        flag,
        compositionFamily: "saltire",
        compositionId: "saltire-medallion-motif",
        motifIds: ["anchor"],
        motifFamily: "navigation",
        visualSignature: createVisualSignature(
          makeSimpleFlagDesign(CANONICAL_SIZE, "#166534", "#fef08a", {
            id: "anchor",
            fill: "#7f1d1d",
          }),
        ),
      };
    }

    // Remaining candidates match root so they are visually excluded.
    const flag = makeSimpleFlagDesign(size, "#0b2545", "#f8fafc", {
      id: "star",
      fill: "#f59e0b",
    });
    return {
      flag,
      compositionFamily: "divided",
      compositionId: "divided-horizontal",
      motifIds: ["star"],
      motifFamily: "celestial",
      visualSignature: createVisualSignature(
        makeSimpleFlagDesign(CANONICAL_SIZE, "#0b2545", "#f8fafc", {
          id: "star",
          fill: "#f59e0b",
        }),
      ),
    };
  };

  const batch = await collectBatch(root, 2, CANONICAL_SIZE, {
    maxCandidates: 4,
    v4ReserveSeeds: [],
    generateV4: mockGenerateV4,
  });

  assert.equal(batch.length, 2);
  assert.equal(batch[0].seedLabel, root.value);
  // cand1 must be skipped due to visual similarity; cand3 beats cand2 due to color diversity.
  assert.equal(batch[1].seedLabel, cand3.value);
});

test("v4 batch uses deterministic V4_RESERVE_SEEDS fallback and rejects cleanly on exhaustion", async () => {
  // Even when maxCandidates=0 and root is one of the reserve seeds, reserve fallback fills 10 distinct cards.
  const reserveCardsA = await collectBatch(V4_RESERVE_SEEDS[0], 10, CANONICAL_SIZE, {
    maxCandidates: 0,
  });
  const reserveCardsB = await collectBatch(V4_RESERVE_SEEDS[0], 10, CANONICAL_SIZE, {
    maxCandidates: 0,
  });
  assert.equal(reserveCardsA.length, 10);
  assert.deepEqual(reserveCardsA, reserveCardsB);

  const uniqueReserveLabels = new Set(reserveCardsA.map((c) => c.seedLabel));
  assert.equal(uniqueReserveLabels.size, 10);

  for (let i = 0; i < reserveCardsA.length; i++) {
    for (let j = i + 1; j < reserveCardsA.length; j++) {
      assert.equal(
        areV4VisualsSimilar(reserveCardsA[i].visualSignature!, reserveCardsA[j].visualSignature!),
        false,
        `Reserve cards ${i} and ${j} must not be visually similar`,
      );
    }
  }

  // Exhaustion error must preserve already-yielded items before throwing.
  const root: V4Seed = { version: "v4", value: "v4:exhaust-test" };
  const yieldedBeforeError: BatchFlag[] = [];
  await assert.rejects(
    async () => {
      for await (const item of generateFlagBatch(
        { rootSeed: root, count: 4, size: CANONICAL_SIZE },
        describeLegacyUnused,
        undefined,
        {
          maxCandidates: 2,
          v4ReserveSeeds: [],
          generateV4: async (seed, size) => {
            if (seed.value === root.value) {
              return generateFlagV4(seed, size);
            }
            return generateFlagV4({ version: "v4", value: "v4:1" }, size);
          },
        },
      )) {
        yieldedBeforeError.push(item);
      }
    },
    /exhausted/i,
  );
  assert.equal(yieldedBeforeError.length, 2);
});

test("v4 candidate selection is stable across 1:4, 3:2, and 4:1 aspect ratios", async () => {
  const parsed = parseSeed("v4:aspect-stability");
  assert.equal(parsed.ok, true);
  if (!parsed.ok || parsed.seed.version !== "v4") return;
  const root = parsed.seed;

  const sizes: readonly FlagSize[] = [
    { width: 160, height: 640 }, // 1:4
    { width: 768, height: 512 }, // 3:2
    { width: 640, height: 160 }, // 4:1
  ];

  const batches = await Promise.all(sizes.map((sz) => collectBatch(root, 10, sz)));
  const baselineLabels = batches[1].map((c) => c.seedLabel);
  const baselineSigs = batches[1].map((c) => c.visualSignature);

  for (let sIdx = 0; sIdx < sizes.length; sIdx++) {
    const size = sizes[sIdx];
    const cards = batches[sIdx];
    assert.deepEqual(
      cards.map((c) => c.seedLabel),
      baselineLabels,
      `size ${size.width}x${size.height} changed selected candidate seeds`,
    );
    assert.deepEqual(
      cards.map((c) => c.visualSignature),
      baselineSigs,
      `size ${size.width}x${size.height} changed canonical visual signatures`,
    );

    for (const card of cards) {
      assert.equal(card.seed.version, "v4");
      if (card.seed.version === "v4") {
        const direct = await generateFlagV4(card.seed, size);
        assert.equal(card.svg, renderFlagSvg(direct.flag, flagSymbols));
      }
    }
  }
});

test("v4 batch generation honors AbortSignal before and during streaming", async () => {
  const root: V4Seed = { version: "v4", value: "v4:abort-check" };

  const preAborted = new AbortController();
  preAborted.abort();
  const preItems: BatchFlag[] = [];
  await assert.rejects(async () => {
    for await (const item of generateFlagBatch(
      { rootSeed: root, count: 10, size: CANONICAL_SIZE },
      describeLegacyUnused,
      preAborted.signal,
    )) {
      preItems.push(item);
    }
  });
  assert.equal(preItems.length, 0);

  const midController = new AbortController();
  const midItems: BatchFlag[] = [];
  await assert.rejects(async () => {
    for await (const item of generateFlagBatch(
      { rootSeed: root, count: 10, size: CANONICAL_SIZE },
      describeLegacyUnused,
      midController.signal,
    )) {
      midItems.push(item);
      if (midItems.length === 2) {
        midController.abort();
      }
    }
  });
  assert.equal(midItems.length, 2);
});
