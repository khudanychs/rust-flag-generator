import assert from 'node:assert/strict';
import test from 'node:test';

import { contrastRatio } from '../src/flags/compositions/colors.ts';
import {
  generateFlagV8,
  inspectFlagV8,
  V8_RESERVE_SEEDS,
  type PlacementMode,
} from '../src/flags/generate-v8.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import type { V8Seed } from '../src/flags/seed.ts';
import { flagSymbols, historicMotifs, motifCatalog } from '../src/flags/symbols.ts';
import type { FlagSize, Point } from '../src/flags/types.ts';
import { matchesNationalPattern } from '../src/flags/v4/national-patterns.ts';
import {
  auditConstructionInks,
  auditFlagDesignColors,
  hasRedundantBorder,
  MIN_DETAIL_CONTRAST,
} from '../src/flags/v6/colors.ts';
import {
  isConstructionGeometricallyValid,
  minDistanceToPolygonBoundary,
  pointInPolygon,
  V6_EMBLEMS,
  type EmblemSlot,
} from '../src/flags/v6/geometry.ts';
import {
  APPROVED_EXPANDED_SYMBOL_IDS,
  APPROVED_HISTORIC_SYMBOL_IDS,
  APPROVED_REGULAR_SYMBOL_IDS,
  APPROVED_SYMBOL_IDS,
  APPROVED_SYMBOL_SPECS,
  boxCornerClearance,
  isApprovedSymbolId,
  isApprovedSymbolSuitableForSlot,
  type ApprovedSymbolId,
} from '../src/flags/v8/catalog.ts';

const SIZE_3_2: FlagSize = { width: 768, height: 512 };
const SIZE_1_4: FlagSize = { width: 192, height: 768 };
const SIZE_4_1: FlagSize = { width: 768, height: 192 };

const EXPECTED_APPROVED_IDS: readonly ApprovedSymbolId[] = [
  'star', 'crescent', 'sun', 'fleur-de-lis', 'rose', 'eagle',
  'snowflake', 'cyclone', 'maple-leaf', 'olive-branch', 'wheat-sheaf', 'lotus',
  'acorn', 'cactus', 'tulip', 'clover', 'dove', 'swan',
  'raven', 'rooster', 'nautilus', 'comet', 'estoile', 'spiral-galaxy',
  'greek-cross', 'maltese-cross', 'cross-pattee', 'cross-fleury', 'cross-potent', 'celtic-cross',
  'cross-of-lorraine', 'cross-bottony', 'cross-moline', 'brigid-cross',
  'sickle', 'wheel', 'axe', 'pickaxe', 'gear', 'key',
  'scales', 'shears', 'anchor', 'compass-rose', 'sextant', 'astrolabe',
  'tower', 'gate', 'bridge', 'column', 'obelisk', 'dome',
  'pyramid', 'aqueduct', 'crown', 'shield', 'sword', 'chalice',
  'torch', 'gonfalon', 'trident', 'cinquefoil', 'gothic-quatrefoil', 'bar-knot',
];

function rectPoly(x: number, y: number, w: number, h: number): Point[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

test('v8 catalog is the single source of truth for the exact 64 approved symbols (42 regular, 3 historic, 19 expanded) sharing local geometry', () => {
  // Archive of all 130 catalog IDs remains untouched.
  assert.equal(Object.keys(motifCatalog).length, 130);
  assert.equal(Object.keys(flagSymbols).length, 130);

  // Exact 64 approved IDs with zero duplicates.
  assert.equal(APPROVED_SYMBOL_IDS.length, 64);
  assert.equal(new Set(APPROVED_SYMBOL_IDS).size, 64);
  assert.deepEqual([...APPROVED_SYMBOL_IDS], [...EXPECTED_APPROVED_IDS]);

  // Exact 42 + 3 + 19 provenance breakdown.
  const v6Set = new Set<string>(V6_EMBLEMS);
  const historicSet = new Set<string>(Object.keys(historicMotifs));
  assert.equal(APPROVED_REGULAR_SYMBOL_IDS.length, 42);
  assert.equal(APPROVED_HISTORIC_SYMBOL_IDS.length, 3);
  assert.deepEqual([...APPROVED_HISTORIC_SYMBOL_IDS], ['cinquefoil', 'gothic-quatrefoil', 'bar-knot']);
  assert.equal(APPROVED_EXPANDED_SYMBOL_IDS.length, 19);

  for (const id of APPROVED_REGULAR_SYMBOL_IDS) {
    assert.equal(v6Set.has(id), true, `Regular symbol "${id}" must belong to V6_EMBLEMS`);
    assert.equal(historicSet.has(id), false);
    assert.equal(APPROVED_SYMBOL_SPECS[id].source, 'regular');
  }
  for (const id of APPROVED_HISTORIC_SYMBOL_IDS) {
    assert.equal(historicSet.has(id), true, `Historic symbol "${id}" must belong to historicMotifs`);
    assert.equal(APPROVED_SYMBOL_SPECS[id].source, 'historic');
  }
  for (const id of APPROVED_EXPANDED_SYMBOL_IDS) {
    assert.equal(v6Set.has(id), false, `Expanded symbol "${id}" must be outside V6_EMBLEMS`);
    assert.equal(historicSet.has(id), false, `Expanded symbol "${id}" must be outside historicMotifs`);
    assert.equal(APPROVED_SYMBOL_SPECS[id].source, 'expanded');
  }

  // Every approved spec shares exact SymbolGeometry reference from motifCatalog (no path duplication).
  for (const id of APPROVED_SYMBOL_IDS) {
    const spec = APPROVED_SYMBOL_SPECS[id];
    const catalogEntry = motifCatalog[id];
    assert.ok(catalogEntry, `Missing motifCatalog entry for ${id}`);
    assert.strictEqual(spec.geometry, catalogEntry.geometry, `Geometry was duplicated for ${id}`);
    const expectedAr = catalogEntry.geometry.viewBox.width / catalogEntry.geometry.viewBox.height;
    assert.ok(Math.abs(spec.aspectRatio - expectedAr) < 1e-9);
    assert.ok(spec.pathCommandCount > 0);
    assert.equal(isApprovedSymbolId(id), true);
  }

  // Removed symbols are excluded from the active v8 catalog.
  for (const removed of ['mountain', 'millrind', 'chess-rook', 'plowshare', 'lyre', 'lion', 'dolphin']) {
    assert.equal(isApprovedSymbolId(removed), false);
  }
});

test('slot suitability rules handle silhouette proportions, post-margin panel space, and 32px legibility', () => {
  // Roomy cross intersection hub (136x136 -> usable 88x88): bold compact anchor fits; olive-branch/eagle/bar-knot/torch rejected.
  const roomyCrossHub: EmblemSlot = {
    kind: 'cross-hub',
    shape: 'rect',
    background: 'division',
    hostPolygon: rectPoly(316, 188, 136, 136),
    usableWidth: 88,
    usableHeight: 88,
    usableAspect: 1,
    usableArea: 88 * 88,
    centered: true,
    fit: {
      shape: 'rect',
      rect: { x: 316, y: 188, width: 136, height: 136 },
      margin: 19,
      fillFrac: 0.9,
    },
  };
  assert.equal(isApprovedSymbolSuitableForSlot('anchor', roomyCrossHub, { forbidCross: true }), true);
  assert.equal(isApprovedSymbolSuitableForSlot('star', roomyCrossHub, { forbidCross: true }), true);
  assert.equal(isApprovedSymbolSuitableForSlot('cinquefoil', roomyCrossHub, { forbidCross: true }), true);
  assert.equal(isApprovedSymbolSuitableForSlot('greek-cross', roomyCrossHub, { forbidCross: true }), false);
  assert.equal(isApprovedSymbolSuitableForSlot('olive-branch', roomyCrossHub, { forbidCross: true }), false);
  assert.equal(isApprovedSymbolSuitableForSlot('bar-knot', roomyCrossHub, { forbidCross: true }), false);
  assert.equal(isApprovedSymbolSuitableForSlot('bridge', roomyCrossHub, { forbidCross: true }), false);
  assert.equal(isApprovedSymbolSuitableForSlot('eagle', roomyCrossHub, { forbidCross: true }), false);
  assert.equal(isApprovedSymbolSuitableForSlot('torch', roomyCrossHub, { forbidCross: true }), false);

  // Cramped cross intersection hub (76x76 -> usable 49x49): even bold anchor/star fail 32px legibility floor.
  const crampedCrossHub: EmblemSlot = {
    kind: 'cross-hub',
    shape: 'rect',
    background: 'division',
    hostPolygon: rectPoly(346, 218, 76, 76),
    usableWidth: 49,
    usableHeight: 49,
    usableAspect: 1,
    usableArea: 49 * 49,
    centered: true,
    fit: {
      shape: 'rect',
      rect: { x: 346, y: 218, width: 76, height: 76 },
      margin: 10.6,
      fillFrac: 0.9,
    },
  };
  assert.equal(isApprovedSymbolSuitableForSlot('anchor', crampedCrossHub, { forbidCross: true }), false);
  assert.equal(isApprovedSymbolSuitableForSlot('star', crampedCrossHub, { forbidCross: true }), false);

  // Roomy saltire intersection hub (halfBand=70): anchor fits cleanly with clearance.
  const roomySaltireHub: EmblemSlot = {
    kind: 'saltire-hub',
    shape: 'circle',
    background: 'division',
    hostPolygon: [
      [384, 171],
      [510, 256],
      [384, 341],
      [258, 256],
    ],
    usableWidth: 75.2,
    usableHeight: 75.2,
    usableAspect: 1,
    usableArea: 75.2 * 75.2,
    centered: true,
    fit: { shape: 'circle', cx: 384, cy: 256, radius: 70, margin: 14 },
  };
  assert.equal(isApprovedSymbolSuitableForSlot('anchor', roomySaltireHub, { forbidCross: true }), true);
  assert.equal(isApprovedSymbolSuitableForSlot('olive-branch', roomySaltireHub, { forbidCross: true }), false);
  assert.equal(isApprovedSymbolSuitableForSlot('bar-knot', roomySaltireHub, { forbidCross: true }), false);

  // Spacious framed rectangular panel (620x364): olive-branch, eagle, rose, bridge, bar-knot all fit cleanly.
  const framedPanel: EmblemSlot = {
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
  assert.equal(isApprovedSymbolSuitableForSlot('olive-branch', framedPanel), true);
  assert.equal(isApprovedSymbolSuitableForSlot('bar-knot', framedPanel), true);
  assert.equal(isApprovedSymbolSuitableForSlot('bridge', framedPanel), true);
  assert.equal(isApprovedSymbolSuitableForSlot('eagle', framedPanel), true);
  assert.equal(isApprovedSymbolSuitableForSlot('rose', framedPanel), true);

  // Narrow vertical hoist pillar (220x512): tall silhouettes (torch, obelisk, anchor) fit; olive-branch/bar-knot/bridge/dove rejected.
  const hoistPillar: EmblemSlot = {
    kind: 'hoist-pillar',
    shape: 'rect',
    background: 'division',
    hostPolygon: rectPoly(0, 0, 220, 512),
    usableWidth: 129,
    usableHeight: 339,
    usableAspect: 129 / 339,
    usableArea: 129 * 339,
    centered: false,
    fit: {
      shape: 'rect',
      rect: { x: 0, y: 0, width: 220, height: 512 },
      margin: 20.48,
      fillFrac: 0.72,
    },
  };
  assert.equal(isApprovedSymbolSuitableForSlot('torch', hoistPillar), true);
  assert.equal(isApprovedSymbolSuitableForSlot('obelisk', hoistPillar), true);
  assert.equal(isApprovedSymbolSuitableForSlot('anchor', hoistPillar), true);
  assert.equal(isApprovedSymbolSuitableForSlot('olive-branch', hoistPillar), false);
  assert.equal(isApprovedSymbolSuitableForSlot('bar-knot', hoistPillar), false);
  assert.equal(isApprovedSymbolSuitableForSlot('bridge', hoistPillar), false);
  assert.equal(isApprovedSymbolSuitableForSlot('dove', hoistPillar), false);

  // Wide horizontal band (768x170 -> usable 567x101): bar-knot and bridge fit; very-tall torch/obelisk rejected.
  const narrowHorizontalBand: EmblemSlot = {
    kind: 'horizontal-band',
    shape: 'rect',
    background: 'division',
    hostPolygon: rectPoly(0, 171, 768, 170),
    usableWidth: 567,
    usableHeight: 101,
    usableAspect: 567 / 101,
    usableArea: 567 * 101,
    centered: true,
    fit: {
      shape: 'rect',
      rect: { x: 0, y: 171, width: 768, height: 170 },
      margin: 20.48,
      fillFrac: 0.78,
    },
  };
  assert.equal(isApprovedSymbolSuitableForSlot('bar-knot', narrowHorizontalBand), true);
  assert.equal(isApprovedSymbolSuitableForSlot('bridge', narrowHorizontalBand), true);
  assert.equal(isApprovedSymbolSuitableForSlot('torch', narrowHorizontalBand), false);
  assert.equal(isApprovedSymbolSuitableForSlot('obelisk', narrowHorizontalBand), false);
});

test('all 64 approved symbols and pure geometric flags are reachable via normal production generateFlagV8', async () => {
  const witnessSeeds = new Map<ApprovedSymbolId, string>();
  const familiesSeen = new Set<string>();
  let plainCount = 0;

  for (let i = 0; i < 900; i++) {
    const seed: V8Seed = { version: 'v8', value: `v8:reach-${i}` };
    const design = await generateFlagV8(seed, SIZE_3_2);

    assert.equal(design.redundantBorder, false, `Redundant border on ${seed.value}`);
    assert.equal(matchesNationalPattern(design.visualSignature), false);
    familiesSeen.add(design.compositionFamily);

    if (design.motifIds.length === 0) {
      plainCount++;
    } else {
      assert.equal(design.motifIds.length, 1);
      const id = design.motifIds[0];
      if (!isApprovedSymbolId(id)) {
        assert.fail(`Unapproved symbol "${id}" emitted on ${seed.value}`);
      }
      assert.equal(design.motifFamily, motifCatalog[id].family);
      if (!witnessSeeds.has(id)) {
        witnessSeeds.set(id, seed.value);
      }
    }

    if (witnessSeeds.size === APPROVED_SYMBOL_IDS.length && plainCount >= 100 && familiesSeen.size === 9) {
      break;
    }
  }

  const missing = APPROVED_SYMBOL_IDS.filter((id) => !witnessSeeds.has(id));
  assert.deepEqual(missing, [], `Missing reachable production v8 seeds for: ${missing.join(', ')}`);
  assert.equal(witnessSeeds.size, 64);
  assert.equal(familiesSeen.size, 9, 'Expected all 9 structural families to be reachable');
  assert.ok(plainCount >= 100, `Expected pure geometric flags to remain common, got ${plainCount}`);
});

test('anchor at intersection and wide olive-branch in panel verify across 3:2, 1:4, and 4:1 with >= 3:1 contrast and clean clearance', async () => {
  const anchorIntersectionSeeds: readonly { seed: V8Seed; expectedSlot: 'cross-hub' | 'saltire-hub'; expectedFamily: 'cross' | 'saltire' }[] = [
    { seed: { version: 'v8', value: 'v8:reach-683' }, expectedSlot: 'cross-hub', expectedFamily: 'cross' },
    { seed: { version: 'v8', value: 'v8:reach-1126' }, expectedSlot: 'saltire-hub', expectedFamily: 'saltire' },
  ];
  for (const { seed: anchorSeed, expectedSlot, expectedFamily } of anchorIntersectionSeeds) {
    const anchorInspected = await inspectFlagV8(anchorSeed, SIZE_3_2, 'candidate');
    assert.equal(anchorInspected.motifId, 'anchor');
    assert.ok(anchorInspected.slot);
    assert.equal(anchorInspected.slot.kind, expectedSlot);
    assert.equal(anchorInspected.design.compositionFamily, expectedFamily);
    assert.equal(isApprovedSymbolSuitableForSlot('anchor', anchorInspected.slot, { forbidCross: true }), true);
    assert.ok(anchorInspected.construction.emblem);
    assert.ok(
      boxCornerClearance(anchorInspected.construction.emblem.box, anchorInspected.slot.hostPolygon) >= 8,
    );
    assert.ok(
      contrastRatio(
        anchorInspected.inks.charge!,
        anchorInspected.inks[anchorInspected.construction.emblem.background]!,
      ) >= MIN_DETAIL_CONTRAST,
    );
    assert.equal(hasRedundantBorder(anchorInspected.construction, anchorInspected.inks), false);
  }

  const oliveSeeds: readonly V8Seed[] = [
    { version: 'v8', value: 'v8:reach-1014' }, // center-panel
    { version: 'v8', value: 'v8:reach-1124' }, // framed-panel
  ];
  for (const oliveSeed of oliveSeeds) {
    const olive = await inspectFlagV8(oliveSeed, SIZE_3_2, 'candidate');
    assert.equal(olive.motifId, 'olive-branch');
    assert.ok(olive.slot);
    assert.equal(olive.slot.shape, 'rect');
    assert.ok(olive.slot.kind === 'center-panel' || olive.slot.kind === 'framed-panel');
    assert.equal(isApprovedSymbolSuitableForSlot('olive-branch', olive.slot), true);
    assert.ok(olive.construction.emblem);
    assert.ok(olive.construction.emblem.box.width >= 180);
    assert.ok(olive.construction.emblem.box.height >= 180);
    assert.ok(
      boxCornerClearance(olive.construction.emblem.box, olive.slot.hostPolygon) >= 12,
    );
    assert.ok(
      contrastRatio(
        olive.inks.charge!,
        olive.inks[olive.construction.emblem.background]!,
      ) >= MIN_DETAIL_CONTRAST,
    );
    assert.equal(hasRedundantBorder(olive.construction, olive.inks), false);
  }

  // Verify extreme aspect ratios 1:4 and 4:1 preserve identity, aspect ratio, and host clearance.
  for (const seed of [...anchorIntersectionSeeds.map((e) => e.seed), ...oliveSeeds]) {
    const canon = await inspectFlagV8(seed, SIZE_3_2, 'candidate');
    const motifId = canon.motifId!;
    const view = motifCatalog[motifId].geometry.viewBox;
    const expectedRatio = view.width / view.height;

    for (const altSize of [SIZE_1_4, SIZE_4_1]) {
      const alt = await inspectFlagV8(seed, altSize, 'candidate');
      assert.equal(alt.motifId, motifId);
      assert.equal(alt.design.compositionId, canon.design.compositionId);
      assert.equal(alt.design.compositionFamily, canon.design.compositionFamily);
      assert.deepEqual(alt.design.motifIds, canon.design.motifIds);
      assert.deepEqual(alt.design.visualSignature, canon.design.visualSignature);
      assert.equal(
        isConstructionGeometricallyValid(alt.construction, altSize, alt.construction.hostPolygon),
        true,
        `Invalid geometry at ${altSize.width}x${altSize.height} for ${seed.value}`,
      );

      const emblem = alt.construction.emblem!;
      const actualRatio = emblem.box.width / emblem.box.height;
      assert.ok(Math.abs(actualRatio - expectedRatio) / expectedRatio < 1e-3);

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
});

test('redundant borders are prohibited across primary proposals, V8_RESERVE_SEEDS, and forced reserve fallbacks', async () => {
  assert.equal(V8_RESERVE_SEEDS.length, 24);
  const reserveFamilies = new Set<string>();

  for (const seed of V8_RESERVE_SEEDS) {
    for (const mode of ['candidate', 'baseline'] as const satisfies readonly PlacementMode[]) {
      const canon = await inspectFlagV8(seed, SIZE_3_2, mode);
      if (mode === 'candidate') reserveFamilies.add(canon.design.compositionFamily);

      assert.equal(hasRedundantBorder(canon.construction, canon.inks), false);
      assert.equal(canon.design.redundantBorder, false);
      assert.equal(auditConstructionInks(canon.construction, canon.inks).ok, true);
      assert.equal(auditFlagDesignColors(canon.design.flag).ok, true);
      assert.equal(matchesNationalPattern(canon.design.visualSignature), false);
      if (canon.construction.emblem) {
        assert.equal(isApprovedSymbolId(canon.construction.emblem.id), true);
        assert.ok(
          contrastRatio(
            canon.inks.charge!,
            canon.inks[canon.construction.emblem.background]!,
          ) >= MIN_DETAIL_CONTRAST,
        );
      }

      for (const altSize of [SIZE_1_4, SIZE_4_1]) {
        const alt = await inspectFlagV8(seed, altSize, mode);
        assert.equal(alt.design.compositionId, canon.design.compositionId);
        assert.deepEqual(alt.design.motifIds, canon.design.motifIds);
        assert.equal(
          isConstructionGeometricallyValid(alt.construction, altSize, alt.construction.hostPolygon),
          true,
        );
      }
    }
  }

  assert.equal(reserveFamilies.size, 9, 'V8_RESERVE_SEEDS must span all 9 structural families');

  // Force reserve fallback path (maxAttempts: 0) across 36 seeds in both modes.
  let sawEdgedReserve = false;
  for (let i = 0; i < 36; i++) {
    const seed: V8Seed = { version: 'v8', value: `v8:forced-reserve-${i}` };
    for (const mode of ['candidate', 'baseline'] as const satisfies readonly PlacementMode[]) {
      const res = await inspectFlagV8(seed, SIZE_3_2, { mode, maxAttempts: 0 });
      assert.equal(res.usedReserve, true);
      assert.equal(hasRedundantBorder(res.construction, res.inks), false);
      assert.equal(res.design.redundantBorder, false);
      assert.equal(auditConstructionInks(res.construction, res.inks).ok, true);
      assert.equal(auditFlagDesignColors(res.design.flag).ok, true);
      assert.equal(matchesNationalPattern(res.design.visualSignature), false);
      if (res.inks.border) {
        sawEdgedReserve = true;
        // Negative control: forcing equal adjacent field inks across the border triggers hasRedundantBorder.
        const fieldNeighbors = res.construction.contacts
          .filter(([a, b]) => (a === 'border' || b === 'border') && a !== 'charge' && b !== 'charge')
          .map(([a, b]) => (a === 'border' ? b : a));
        const uniqueNeighbors = Array.from(new Set(fieldNeighbors));
        if (uniqueNeighbors.length >= 2) {
          const poisoned = { ...res.inks, [uniqueNeighbors[1]]: res.inks[uniqueNeighbors[0]] };
          assert.equal(hasRedundantBorder(res.construction, poisoned), true);
        }
      }
      if (mode === 'candidate' && res.motifId && res.slot) {
        const forbidCross =
          res.design.compositionFamily === 'cross' || res.design.compositionFamily === 'saltire';
        assert.equal(isApprovedSymbolSuitableForSlot(res.motifId, res.slot, { forbidCross }), true);
      }
    }
  }
  assert.equal(sawEdgedReserve, true, 'Expected at least one edged reserve to verify non-redundant border audit');
});

test('baseline mode shares the exact 64 symbols, palettes, and rules while candidate mode eliminates unsuitable slot placements', async () => {
  // Default mode equals explicit 'candidate' mode byte-for-byte.
  const sampleSeed: V8Seed = { version: 'v8', value: 'v8:mode-default-check' };
  const defaultDesign = await generateFlagV8(sampleSeed, SIZE_3_2);
  const candidateDesign = await generateFlagV8(sampleSeed, SIZE_3_2, 'candidate');
  const candidateReplay = await generateFlagV8(sampleSeed, SIZE_3_2, 'candidate');
  assert.equal(
    renderFlagSvg(defaultDesign.flag, flagSymbols),
    renderFlagSvg(candidateDesign.flag, flagSymbols),
  );
  assert.equal(
    renderFlagSvg(candidateReplay.flag, flagSymbols),
    renderFlagSvg(candidateDesign.flag, flagSymbols),
  );

  // Baseline replay determinism.
  const baselineA = await generateFlagV8(sampleSeed, SIZE_3_2, 'baseline');
  const baselineB = await generateFlagV8(sampleSeed, SIZE_3_2, 'baseline');
  assert.equal(
    renderFlagSvg(baselineA.flag, flagSymbols),
    renderFlagSvg(baselineB.flag, flagSymbols),
  );

  let baselineEmblems = 0;
  let baselineUnsuitable = 0;
  let candidateEmblems = 0;
  let candidateUnsuitable = 0;

  for (let i = 0; i < 200; i++) {
    const seed: V8Seed = { version: 'v8', value: `v8:ab-${i}` };
    const baseline = await inspectFlagV8(seed, SIZE_3_2, 'baseline');
    const candidate = await inspectFlagV8(seed, SIZE_3_2, 'candidate');

    assert.equal(hasRedundantBorder(baseline.construction, baseline.inks), false);
    assert.equal(hasRedundantBorder(candidate.construction, candidate.inks), false);
    assert.equal(auditConstructionInks(baseline.construction, baseline.inks).ok, true);
    assert.equal(auditConstructionInks(candidate.construction, candidate.inks).ok, true);
    assert.equal(matchesNationalPattern(baseline.design.visualSignature), false);
    assert.equal(matchesNationalPattern(candidate.design.visualSignature), false);

    if (baseline.motifId) {
      assert.equal(isApprovedSymbolId(baseline.motifId), true);
      baselineEmblems++;
      if (baseline.slot) {
        const forbidCross =
          baseline.design.compositionFamily === 'cross' ||
          baseline.design.compositionFamily === 'saltire';
        if (!isApprovedSymbolSuitableForSlot(baseline.motifId, baseline.slot, { forbidCross })) {
          baselineUnsuitable++;
        }
      }
    }

    if (candidate.motifId) {
      assert.equal(isApprovedSymbolId(candidate.motifId), true);
      candidateEmblems++;
      if (candidate.slot) {
        const forbidCross =
          candidate.design.compositionFamily === 'cross' ||
          candidate.design.compositionFamily === 'saltire';
        if (!isApprovedSymbolSuitableForSlot(candidate.motifId, candidate.slot, { forbidCross })) {
          candidateUnsuitable++;
        }
      }
    }
  }

  assert.ok(baselineEmblems >= 80);
  assert.ok(candidateEmblems >= 80);
  assert.equal(candidateUnsuitable, 0, 'Candidate mode must have 0 unsuitable slot placements');
  assert.ok(
    baselineUnsuitable >= 10,
    `Expected legacy baseline blind selection to exhibit unsuitable placements (>= 10), got ${baselineUnsuitable}`,
  );
});

test('generateFlagV8 validates seed version, dimensions, mode, and maxAttempts', async () => {
  await assert.rejects(
    async () => generateFlagV8({ version: 'v6', value: 'v6:wrong' } as unknown as V8Seed, SIZE_3_2),
    TypeError,
  );
  await assert.rejects(
    async () => generateFlagV8({ version: 'v8', value: 'v8:bad-size' }, { width: 0, height: 512 }),
    RangeError,
  );
  await assert.rejects(
    async () => generateFlagV8({ version: 'v8', value: 'v8:bad-mode' }, SIZE_3_2, 'unknown' as PlacementMode),
    RangeError,
  );
  await assert.rejects(
    async () => inspectFlagV8({ version: 'v8', value: 'v8:bad-attempts' }, SIZE_3_2, { maxAttempts: -1 }),
    RangeError,
  );
});
