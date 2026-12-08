import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { selectRandomV4Seed } from '../src/app/random-v4.ts';
import { deriveFabricSeed } from '../src/app/useFlagWorker.ts';
import { generateFlagBatch } from '../src/flags/batch.ts';
import { contrastRatio } from '../src/flags/compositions/colors.ts';
import { generateFlag } from '../src/flags/generate.ts';
import { generateFlagV3 } from '../src/flags/generate-v3.ts';
import { generateFlagV4 } from '../src/flags/generate-v4.ts';
import { generateFlagV5 } from '../src/flags/generate-v5.ts';
import { generateFlagV6, generateModernFlag } from '../src/flags/generate-v6.ts';
import {
  generateHistoricFlag,
  HISTORIC_MOTIF_IDS,
  inspectHistoricFlag,
  isHistoricMotifSuitableForSlot,
  selectHistoricMotifsForSlot,
  V7_RESERVE_SEEDS,
} from '../src/flags/generate-v7.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import { createRandomSeed, parseSeed, seedState, type V7Seed } from '../src/flags/seed.ts';
import {
  flagSymbols,
  historicMotifs,
  motifCatalog,
  type HistoricMotifId,
} from '../src/flags/symbols.ts';
import type { FlagSize, Point } from '../src/flags/types.ts';
import { matchesNationalPattern } from '../src/flags/v4/national-patterns.ts';
import {
  auditConstructionInks,
  auditFlagDesignColors,
  MIN_DETAIL_CONTRAST,
} from '../src/flags/v6/colors.ts';
import {
  isConstructionGeometricallyValid,
  minDistanceToPolygonBoundary,
  pointInPolygon,
  type EmblemSlot,
} from '../src/flags/v6/geometry.ts';

const SIZE_3_2: FlagSize = { width: 768, height: 512 };
const SIZE_1_4: FlagSize = { width: 192, height: 768 };
const SIZE_4_1: FlagSize = { width: 768, height: 192 };
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

function rectPoly(x: number, y: number, w: number, h: number): Point[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

test('v7 seed parsing, random seed creation, hashing, and fabric seed namespaces stay isolated while defaults remain unchanged', async () => {
  const parsed = parseSeed('  v7:e\u0301cu-historic  ');
  assert.deepEqual(parsed, {
    ok: true,
    seed: { version: 'v7', value: 'v7:\u00e9cu-historic' },
  });

  assert.equal(parseSeed('v7:').ok, false);
  assert.equal(parseSeed('v7:' + 'a'.repeat(256)).ok, true);
  assert.equal(parseSeed('v7:' + 'a'.repeat(257)).ok, false);
  assert.equal(parseSeed('v7:' + 'č'.repeat(128)).ok, true);
  assert.equal(parseSeed('v7:' + 'č'.repeat(129)).ok, false);

  // Default createRandomSeed remains v2; startup / Generate random selector defaults to v8.
  assert.match(createRandomSeed(), /^v2:[0-9a-f]{32}$/);
  assert.match(createRandomSeed('v7'), /^v7:[0-9a-f]{32}$/);
  const generatedRandom = await selectRandomV4Seed([]);
  assert.equal(generatedRandom.version, 'v8');

  const stateV6 = await seedState({ version: 'v6', value: 'v6:same-token' });
  const stateV7 = await seedState({ version: 'v7', value: 'v7:same-token' });
  assert.notDeepEqual(stateV6, stateV7);

  const fabV6 = deriveFabricSeed({ version: 'v6', value: 'v6:same-token' });
  const fabV7 = deriveFabricSeed({ version: 'v7', value: 'v7:same-token' });
  assert.notEqual(fabV6, fabV7);
});

test('slot suitability rules match each of the 6 historic motifs to its intended panel proportions', () => {
  // Compact square cross hub (128x128 at center).
  const crossHubSlot: EmblemSlot = {
    kind: 'cross-hub',
    shape: 'rect',
    background: 'division',
    hostPolygon: rectPoly(320, 192, 128, 128),
    usableWidth: 92,
    usableHeight: 92,
    usableAspect: 1,
    usableArea: 92 * 92,
    centered: true,
    fit: {
      shape: 'rect',
      rect: { x: 320, y: 192, width: 128, height: 128 },
      margin: 12.8,
      fillFrac: 0.9,
    },
  };
  assert.equal(isHistoricMotifSuitableForSlot('cinquefoil', crossHubSlot), true);
  assert.equal(isHistoricMotifSuitableForSlot('gothic-quatrefoil', crossHubSlot), true);
  assert.equal(isHistoricMotifSuitableForSlot('bar-knot', crossHubSlot), false);
  assert.equal(isHistoricMotifSuitableForSlot('plowshare', crossHubSlot), false);

  // Tall vertical hoist pillar (260x512).
  const hoistPillarSlot: EmblemSlot = {
    kind: 'hoist-pillar',
    shape: 'rect',
    background: 'division',
    hostPolygon: rectPoly(0, 0, 260, 512),
    usableWidth: 158,
    usableHeight: 339,
    usableAspect: 158 / 339,
    usableArea: 158 * 339,
    centered: false,
    fit: {
      shape: 'rect',
      rect: { x: 0, y: 0, width: 260, height: 512 },
      margin: 20.48,
      fillFrac: 0.72,
    },
  };
  assert.equal(isHistoricMotifSuitableForSlot('millrind', hoistPillarSlot), true);
  assert.equal(isHistoricMotifSuitableForSlot('chess-rook', hoistPillarSlot), true);
  assert.equal(isHistoricMotifSuitableForSlot('gothic-quatrefoil', hoistPillarSlot), false);
  assert.equal(isHistoricMotifSuitableForSlot('bar-knot', hoistPillarSlot), false);

  // Wide centered horizontal fess (768x256).
  const wideFessSlot: EmblemSlot = {
    kind: 'horizontal-band',
    shape: 'rect',
    background: 'division',
    hostPolygon: rectPoly(0, 128, 768, 256),
    usableWidth: 567,
    usableHeight: 168,
    usableAspect: 567 / 168,
    usableArea: 567 * 168,
    centered: true,
    fit: {
      shape: 'rect',
      rect: { x: 0, y: 128, width: 768, height: 256 },
      margin: 20.48,
      fillFrac: 0.78,
    },
  };
  assert.equal(isHistoricMotifSuitableForSlot('bar-knot', wideFessSlot), true);
  assert.equal(isHistoricMotifSuitableForSlot('gothic-quatrefoil', wideFessSlot), true);
  assert.equal(isHistoricMotifSuitableForSlot('plowshare', wideFessSlot), true);
  assert.equal(isHistoricMotifSuitableForSlot('millrind', wideFessSlot), false);
  assert.equal(isHistoricMotifSuitableForSlot('chess-rook', wideFessSlot), false);

  // Off-center horizontal top half should NOT accept gothic-quatrefoil (must be centered).
  const offCenterBand: EmblemSlot = { ...wideFessSlot, centered: false };
  assert.equal(isHistoricMotifSuitableForSlot('gothic-quatrefoil', offCenterBand), false);
  assert.equal(isHistoricMotifSuitableForSlot('bar-knot', offCenterBand), true);

  // Spacious framed inner panel (620x364).
  const framedSlot: EmblemSlot = {
    kind: 'framed-panel',
    shape: 'rect',
    background: 'division',
    hostPolygon: rectPoly(74, 74, 620, 364),
    usableWidth: 417,
    usableHeight: 233,
    usableAspect: 417 / 233,
    usableArea: 417 * 233,
    centered: true,
    fit: {
      shape: 'rect',
      rect: { x: 74, y: 74, width: 620, height: 364 },
      margin: 20.48,
      fillFrac: 0.72,
    },
  };
  const framedMotifs = selectHistoricMotifsForSlot(framedSlot);
  assert.ok(framedMotifs.includes('plowshare'));
  assert.ok(framedMotifs.includes('gothic-quatrefoil'));
  assert.ok(framedMotifs.includes('bar-knot'));
  assert.ok(framedMotifs.includes('millrind'));
  assert.ok(framedMotifs.includes('chess-rook'));
});

test('all 6 historic motifs are reachable via generateHistoricFlag and satisfy slot, contrast >= 3:1, native aspect, clearance, and size-invariance rules', async () => {
  const counts = new Map<HistoricMotifId, number>();
  for (const id of HISTORIC_MOTIF_IDS) {
    assert.ok(historicMotifs[id], `Missing historicMotifs entry for ${id}`);
    counts.set(id, 0);
  }

  const seeds: V7Seed[] = [
    ...V7_RESERVE_SEEDS,
    ...Array.from({ length: 60 }, (_, i) => ({
      version: 'v7' as const,
      value: `v7:historic-check-${i}`,
    })),
  ];

  for (const seed of seeds) {
    const inspected = await inspectHistoricFlag(seed, SIZE_3_2);
    const { design, construction, slot, motifId, inks } = inspected;

    assert.ok(HISTORIC_MOTIF_IDS.includes(motifId));
    assert.deepEqual(design.motifIds, [motifId]);
    assert.equal(design.motifFamily, motifCatalog[motifId].family);
    counts.set(motifId, (counts.get(motifId) ?? 0) + 1);

    // Slot suitability at canonical 3:2.
    assert.equal(
      isHistoricMotifSuitableForSlot(motifId, slot),
      true,
      `Motif ${motifId} failed slot suitability in ${construction.id} (${slot.kind})`,
    );
    if (motifId === 'gothic-quatrefoil') {
      assert.equal(slot.centered, true, `gothic-quatrefoil must sit in centered slot (${seed.value})`);
    }
    if (motifId === 'bar-knot') {
      assert.ok(slot.usableAspect >= 1.55, `bar-knot must sit in wide horizontal slot (${seed.value})`);
    }

    // Contrast >= 3:1, ink audit, design audit, national-pattern rejection.
    assert.ok(construction.emblem);
    const bgHex = inks[construction.emblem.background]!;
    const chargeHex = inks.charge!;
    assert.ok(
      contrastRatio(chargeHex, bgHex) >= MIN_DETAIL_CONTRAST,
      `Emblem contrast < 3:1 for ${seed.value}`,
    );
    assert.equal(auditConstructionInks(construction, inks).ok, true);
    assert.equal(auditFlagDesignColors(design.flag).ok, true);
    assert.equal(matchesNationalPattern(design.visualSignature), false);

    // Determinism across repeated Apply calls and generateModernFlag dispatch.
    const replayDirect = await generateHistoricFlag(seed, SIZE_3_2);
    const replayModern = await generateModernFlag(seed, SIZE_3_2);
    const svgCanonical = renderFlagSvg(design.flag, flagSymbols);
    assert.equal(renderFlagSvg(replayDirect.flag, flagSymbols), svgCanonical);
    assert.equal(renderFlagSvg(replayModern.flag, flagSymbols), svgCanonical);

    // Deterministic replay across 3:2, 1:4, and 4:1 preserves motif, composition, visualSignature,
    // upright native aspect ratio, and positive clearance inside host polygon.
    for (const altSize of [SIZE_1_4, SIZE_4_1]) {
      const alt = await inspectHistoricFlag(seed, altSize);
      assert.equal(alt.motifId, motifId, `Motif drifted at ${altSize.width}x${altSize.height} for ${seed.value}`);
      assert.equal(alt.design.compositionId, design.compositionId);
      assert.equal(alt.design.compositionFamily, design.compositionFamily);
      assert.deepEqual(alt.design.motifIds, design.motifIds);
      assert.deepEqual(alt.design.visualSignature, design.visualSignature);
      assert.ok(
        isConstructionGeometricallyValid(alt.construction, altSize, alt.construction.hostPolygon),
        `Invalid geometry at ${altSize.width}x${altSize.height} for ${seed.value}`,
      );

      const emblem = alt.construction.emblem!;
      const view = motifCatalog[motifId].geometry.viewBox;
      const expectedRatio = view.width / view.height;
      const actualRatio = emblem.box.width / emblem.box.height;
      assert.ok(
        Math.abs(actualRatio - expectedRatio) / expectedRatio < 1e-3,
        `Aspect ratio stretched for ${motifId} at ${altSize.width}x${altSize.height}`,
      );

      const host = alt.construction.hostPolygon!;
      const corners: Point[] = [
        [emblem.box.x, emblem.box.y],
        [emblem.box.x + emblem.box.width, emblem.box.y],
        [emblem.box.x + emblem.box.width, emblem.box.y + emblem.box.height],
        [emblem.box.x, emblem.box.y + emblem.box.height],
      ];
      for (const corner of corners) {
        assert.equal(pointInPolygon(corner, host), true);
        assert.ok(minDistanceToPolygonBoundary(corner, host) >= 1.5);
      }
    }
  }

  // Every one of the 6 historic motifs must appear across the sampled seeds.
  for (const id of HISTORIC_MOTIF_IDS) {
    assert.ok((counts.get(id) ?? 0) >= 5, `Expected motif ${id} to appear >= 5 times, got ${counts.get(id)}`);
  }
});

test('reserve fallback produces valid flags across all 6 historic motifs without bypassing any gate', async () => {
  const seen = new Set<HistoricMotifId>();

  for (let i = 0; i < 48 && seen.size < HISTORIC_MOTIF_IDS.length; i++) {
    const seed: V7Seed = { version: 'v7', value: `v7:reserve-fallback-${i}` };
    const inspected = await inspectHistoricFlag(seed, SIZE_3_2, { maxAttempts: 0 });
    seen.add(inspected.motifId);

    assert.equal(isHistoricMotifSuitableForSlot(inspected.motifId, inspected.slot), true);
    assert.equal(
      isConstructionGeometricallyValid(
        inspected.construction,
        SIZE_3_2,
        inspected.construction.hostPolygon,
      ),
      true,
    );
    assert.equal(auditConstructionInks(inspected.construction, inspected.inks).ok, true);
    assert.equal(auditFlagDesignColors(inspected.design.flag).ok, true);
    assert.equal(matchesNationalPattern(inspected.design.visualSignature), false);

    for (const altSize of [SIZE_1_4, SIZE_4_1]) {
      const alt = await inspectHistoricFlag(seed, altSize, { maxAttempts: 0 });
      assert.equal(alt.motifId, inspected.motifId);
      assert.equal(alt.design.compositionId, inspected.design.compositionId);
      assert.equal(
        isConstructionGeometricallyValid(alt.construction, altSize, alt.construction.hostPolygon),
        true,
      );
    }
  }

  assert.equal(
    seen.size,
    HISTORIC_MOTIF_IDS.length,
    `Expected reserve fallback to cover all 6 historic motifs, covered ${[...seen].join(', ')}`,
  );
});

test('v7 batch of 10 preserves prefixes, replays standalone seeds, covers all 6 motifs, handles reserve exhaustion and AbortSignal', async () => {
  const rootSeed: V7Seed = { version: 'v7', value: 'v7:batch-root-historic' };
  const collect = async (count: number, signal?: AbortSignal) => {
    const items = [];
    for await (const item of generateFlagBatch(
      { rootSeed, count, size: SIZE_3_2 },
      () => {
        throw new Error('Unexpected legacy call');
      },
      signal,
    )) {
      items.push(item);
    }
    return items;
  };

  const batch10 = await collect(10);
  assert.equal(batch10.length, 10);
  assert.equal(batch10[0].seedLabel, rootSeed.value);

  const batch4 = await collect(4);
  assert.deepEqual(batch10.slice(0, 4), batch4);

  const seenMotifs = new Set<string>();
  const families = new Set<string>();
  for (const item of batch10) {
    const parsed = parseSeed(item.seedLabel);
    assert.ok(parsed.ok && parsed.seed.version === 'v7');
    const replay = await generateHistoricFlag(parsed.seed, SIZE_3_2);
    assert.equal(renderFlagSvg(replay.flag, flagSymbols), item.svg);
    families.add(replay.compositionFamily);
    for (const m of replay.motifIds) {
      seenMotifs.add(m);
    }
  }
  assert.equal(seenMotifs.size, HISTORIC_MOTIF_IDS.length, 'Expected all 6 historic motifs in v7 batch of 10');
  assert.ok(families.size >= 5, `Expected >= 5 families in v7 batch of 10, got ${families.size}`);

  // Reserve fallback path when maxCandidates is 0.
  const reserveBatch = [];
  for await (const item of generateFlagBatch(
    { rootSeed, count: 3, size: SIZE_3_2 },
    () => {
      throw new Error('Unexpected legacy call');
    },
    undefined,
    { maxCandidates: 0 },
  )) {
    reserveBatch.push(item);
  }
  assert.equal(reserveBatch.length, 3);
  assert.equal(reserveBatch[0].seedLabel, rootSeed.value);
  assert.ok(reserveBatch[1].seedLabel.startsWith('v7:reserve-'));

  // Budget exhaustion fails cleanly when search and reserve are both empty.
  await assert.rejects(
    async () => {
      for await (const item of generateFlagBatch(
        { rootSeed, count: 2, size: SIZE_3_2 },
        () => {
          throw new Error('Unexpected legacy call');
        },
        undefined,
        { maxCandidates: 0, v7ReserveSeeds: [] },
      )) {
        void item;
      }
    },
    /Exhausted v7 batch candidate search and reserve/,
  );

  // AbortSignal cancellation stops streaming immediately.
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    async () => collect(5, controller.signal),
    (err: unknown) => err instanceof Error && err.name === 'AbortError',
  );
});

test('zero regression on v2-v6 baseline fingerprints and deterministic v6 replay', async () => {
  const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/flag-design-review.json', import.meta.url), 'utf8'),
  ) as { baselineFingerprints: Record<string, string> };

  for (const [seedText, expectedHash] of Object.entries(fixture.baselineFingerprints)) {
    const parsed = parseSeed(seedText);
    assert.ok(parsed.ok, `Expected valid seed: ${seedText}`);
    let flag;
    if (parsed.seed.version === 'v2') {
      flag = await generateFlag(parsed.seed, SIZE_3_2);
    } else if (parsed.seed.version === 'v3') {
      flag = (await generateFlagV3(parsed.seed, SIZE_3_2)).flag;
    } else if (parsed.seed.version === 'v4') {
      flag = (await generateFlagV4(parsed.seed, SIZE_3_2)).flag;
    } else if (parsed.seed.version === 'v5') {
      flag = (await generateFlagV5(parsed.seed, SIZE_3_2)).flag;
    } else {
      throw new Error(`Unexpected baseline seed version: ${parsed.seed.version}`);
    }
    const actualHash = sha256(renderFlagSvg(flag, flagSymbols));
    assert.equal(actualHash, expectedHash, `Baseline output drifted for ${seedText}`);
  }

  // Confirm v6 seeds never draw historic motifs unexpectedly and remain deterministic.
  for (let i = 0; i < 20; i++) {
    const seed = { version: 'v6' as const, value: `v6:blind-holdout-r2-${i}` };
    const a = await generateFlagV6(seed, SIZE_3_2);
    const b = await generateModernFlag(seed, SIZE_3_2);
    assert.equal(renderFlagSvg(a.flag, flagSymbols), renderFlagSvg(b.flag, flagSymbols));
    for (const m of a.motifIds) {
      assert.equal(
        HISTORIC_MOTIF_IDS.includes(m as HistoricMotifId),
        false,
        `v6 seed ${seed.value} must not emit historic motif ${m}`,
      );
    }
  }
});
