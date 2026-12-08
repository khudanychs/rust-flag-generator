import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { selectRandomV4Seed } from '../src/app/random-v4.ts';
import { deriveFabricSeed } from '../src/app/useFlagWorker.ts';
import { generateFlagBatch } from '../src/flags/batch.ts';
import { generateFlag } from '../src/flags/generate.ts';
import { generateFlagV3 } from '../src/flags/generate-v3.ts';
import { generateFlagV4 } from '../src/flags/generate-v4.ts';
import { generateFlagV5 } from '../src/flags/generate-v5.ts';
import {
  generateFlagV6,
  generateModernFlag,
  inspectFlagV6,
  V6_RESERVE_SEEDS,
} from '../src/flags/generate-v6.ts';
import {
  extractPreferenceFeatures,
  PREFERENCE_FEATURE_KEYS,
  scorePreference,
  type PreferenceProfile,
} from '../src/flags/preferences/ranking.ts';
import {
  createEmptyReviewSession,
  drawReviewRound,
  validateReviewSessionJson,
  verifyDraftRound,
} from '../src/flags/preferences/review.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import { createRandomSeed, parseSeed, seedState } from '../src/flags/seed.ts';
import { similarStructure } from '../src/flags/structure.ts';
import { flagSymbols } from '../src/flags/symbols.ts';
import { matchesNationalPattern } from '../src/flags/v4/national-patterns.ts';
import { auditConstructionInks, auditFlagDesignColors, hasRedundantBorder } from '../src/flags/v6/colors.ts';
import { isConstructionGeometricallyValid } from '../src/flags/v6/geometry.ts';

const SIZE = { width: 768, height: 512 };
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

test('preserves exact pre-v6 SVG fingerprints for v2, v3, v4, and v5 baseline seeds', async () => {
  const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/flag-design-review.json', import.meta.url), 'utf8'),
  ) as { baselineFingerprints: Record<string, string> };

  for (const [seedText, expectedHash] of Object.entries(fixture.baselineFingerprints)) {
    const parsed = parseSeed(seedText);
    assert.ok(parsed.ok, `Expected valid seed: ${seedText}`);
    let flag;
    if (parsed.seed.version === 'v2') {
      flag = await generateFlag(parsed.seed, SIZE);
    } else if (parsed.seed.version === 'v3') {
      flag = (await generateFlagV3(parsed.seed, SIZE)).flag;
    } else if (parsed.seed.version === 'v4') {
      flag = (await generateFlagV4(parsed.seed, SIZE)).flag;
    } else if (parsed.seed.version === 'v5') {
      flag = (await generateFlagV5(parsed.seed, SIZE)).flag;
    } else {
      throw new Error(`Unexpected baseline seed version: ${parsed.seed.version}`);
    }
    const actualHash = sha256(renderFlagSvg(flag, flagSymbols));
    assert.equal(actualHash, expectedHash, `Baseline output drifted for ${seedText}`);
  }
});

test('v6 seed parsing, random seed creation, hashing, and fabric seed namespaces stay isolated', async () => {
  const parsed = parseSeed('  v6:nordic-anchor  ');
  assert.deepEqual(parsed, { ok: true, seed: { version: 'v6', value: 'v6:nordic-anchor' } });

  assert.equal(parseSeed('v6:').ok, false);
  assert.equal(parseSeed('v6:' + 'a'.repeat(257)).ok, false);

  const randDefault = createRandomSeed();
  assert.match(randDefault, /^v2:[0-9a-f]{32}$/);
  const randV6 = createRandomSeed('v6');
  assert.match(randV6, /^v6:[0-9a-f]{32}$/);

  const stateV5 = await seedState({ version: 'v5', value: 'v5:same-token' });
  const stateV6 = await seedState({ version: 'v6', value: 'v6:same-token' });
  assert.notDeepEqual(stateV5, stateV6);

  const fabV5 = deriveFabricSeed({ version: 'v5', value: 'v5:same-token' });
  const fabV6 = deriveFabricSeed({ version: 'v6', value: 'v6:same-token' });
  assert.notEqual(fabV5, fabV6);
});

test('generateFlagV6 and all V6_RESERVE_SEEDS pass geometry, color, national-pattern, and size-invariance checks', async () => {
  const seeds = [
    ...V6_RESERVE_SEEDS,
    ...Array.from({ length: 40 }, (_, i) => ({ version: 'v6' as const, value: `v6:check-${i}` })),
  ];

  for (const seed of seeds) {
    const inspected = await inspectFlagV6(seed, SIZE);
    assert.ok(
      isConstructionGeometricallyValid(inspected.construction, SIZE, inspected.construction.hostPolygon),
      `Geometry invalid for ${seed.value}`,
    );
    assert.equal(auditConstructionInks(inspected.construction, inspected.inks).ok, true);
    assert.equal(auditFlagDesignColors(inspected.design.flag).ok, true);
    assert.equal(matchesNationalPattern(inspected.design.visualSignature), false);

    // Deterministic replay at 1:4 and 4:1 preserves compositionId, motifs, and canonical visualSignature.
    for (const altSize of [{ width: 192, height: 768 }, { width: 768, height: 192 }]) {
      const alt = await inspectFlagV6(seed, altSize);
      assert.equal(alt.design.compositionId, inspected.design.compositionId);
      assert.equal(alt.design.compositionFamily, inspected.design.compositionFamily);
      assert.deepEqual(alt.design.motifIds, inspected.design.motifIds);
      assert.deepEqual(alt.design.visualSignature, inspected.design.visualSignature);
      assert.ok(isConstructionGeometricallyValid(alt.construction, altSize, alt.construction.hostPolygon));
    }
  }
});

test('v6 batch of 10 preserves prefixes, replays standalone seeds, handles exhaustion and AbortSignal', async () => {
  const rootSeed = { version: 'v6' as const, value: 'v6:batch-root-1' };
  const collect = async (count: number, signal?: AbortSignal) => {
    const items = [];
    for await (const item of generateFlagBatch(
      { rootSeed, count, size: SIZE },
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
  const batch4 = await collect(4);
  assert.deepEqual(batch10.slice(0, 4), batch4);

  const families = new Set<string>();
  const motifs = new Set<string>();
  for (const item of batch10) {
    const parsed = parseSeed(item.seedLabel);
    assert.ok(parsed.ok && parsed.seed.version === 'v6');
    const replay = await generateModernFlag(parsed.seed, SIZE);
    assert.equal(renderFlagSvg(replay.flag, flagSymbols), item.svg);
    families.add(replay.compositionFamily);
    for (const m of replay.motifIds) {
      assert.equal(motifs.has(m), false, `Duplicate motif ${m} in v6 batch`);
      motifs.add(m);
    }
  }
  assert.ok(families.size >= 5, `Expected >= 5 families in batch of 10, got ${families.size}`);

  // Budget exhaustion fails cleanly when search and reserve are both empty.
  await assert.rejects(
    async () => {
      const drained: string[] = [];
      for await (const item of generateFlagBatch(
        { rootSeed, count: 2, size: SIZE },
        () => {
          throw new Error('Unexpected legacy call');
        },
        undefined,
        { maxCandidates: 0, v6ReserveSeeds: [] },
      )) {
        drained.push(item.seedLabel);
      }
      assert.ok(drained.length < 2);
    },
    /Exhausted v6 batch candidate search and reserve/,
  );

  // AbortSignal cancellation stops streaming immediately.
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    async () => collect(5, controller.signal),
    (err: unknown) => err instanceof Error && err.name === 'AbortError',
  );
});

test('review continues mixed v4 + v5 session for 30 v6 rounds with varied silhouettes, unique emblems, Keep none, exhaustion and abort', async () => {
  const signal = new AbortController().signal;
  let session = createEmptyReviewSession();

  let v4Idx = 0;
  const v4Round = await drawReviewRound(session, signal, {
    createSeed: () => ({ version: 'v4', value: `v4:legacy-${v4Idx++}` }),
  });
  session = {
    ...session,
    generatorRevision: 'v4-1',
    rounds: [{ ...v4Round, status: 'confirmed', selected: [v4Round.cards[0].seed.value] }],
  };

  let v5Idx = 0;
  const v5Draft = await drawReviewRound(session, signal, {
    createSeed: () => ({ version: 'v5', value: `v5:legacy-${v5Idx++}` }),
  });
  // Confirm v5 draft after verifying it still replays cleanly under v6 transition.
  assert.equal((await verifyDraftRound(v5Draft)).ok, true);
  session = {
    ...session,
    generatorRevision: 'v5-1',
    rounds: [...session.rounds, { ...v5Draft, status: 'confirmed', selected: [] }],
  };

  let v6Idx = 0;
  const uniqueCompositionIds = new Set<string>();
  const allFamilies = new Set<string>();

  for (let r = 0; r < 30; r++) {
    const round = await drawReviewRound(session, signal, {
      maxCandidates: 240,
      createSeed: () => ({ version: 'v6', value: `v6:study-r-${v6Idx++}` }),
    });
    assert.equal(round.cards.length, 9);

    const emblems = round.cards.flatMap((c) => c.motifIds);
    assert.equal(new Set(emblems).size, emblems.length, `Duplicate emblem in round ${r}`);

    const familyCounts = new Map<string, number>();
    const recent = session.rounds.slice(-2).flatMap((prev) => prev.cards);
    for (const card of round.cards) {
      assert.equal(card.seed.version, 'v6');
      assert.ok(card.structure);
      assert.ok(
        !recent.some(
          (oldCard) =>
            oldCard.compositionId === card.compositionId ||
            (oldCard.structure && similarStructure(card.structure!, oldCard.structure)),
        ),
        `Repeated structure across 3 rounds at round ${r}`,
      );
      recent.push(card);
      uniqueCompositionIds.add(card.compositionId);
      const fam = Object.entries(card.features).find(([k, v]) => k.startsWith('compFamily:') && v === 1)?.[0];
      if (fam) {
        allFamilies.add(fam);
        familyCounts.set(fam, (familyCounts.get(fam) ?? 0) + 1);
      }
    }
    for (const [fam, count] of familyCounts) {
      assert.ok(count <= 2, `Family ${fam} appeared ${count} times in round ${r} (max 2)`);
    }
    if (r === 0) assert.equal((await verifyDraftRound(round)).ok, true);
    // Keep none (selected: []) stays valid.
    session = { ...session, rounds: [...session.rounds, { ...round, status: 'confirmed', selected: [] }] };
  }

  assert.equal(allFamilies.size, 9, 'All 9 families must appear across 30 v6 rounds');
  assert.ok(uniqueCompositionIds.size >= 60, `Expected >= 60 distinct compositionIds, got ${uniqueCompositionIds.size}`);
  assert.equal((await verifyDraftRound(v4Round)).ok, true);
  assert.equal((await verifyDraftRound(v5Draft)).ok, true);
  assert.equal(validateReviewSessionJson(JSON.parse(JSON.stringify(session))).ok, true);

  // Budget exhaustion throws clear error.
  await assert.rejects(
    async () => drawReviewRound(session, signal, { maxCandidates: 2 }),
    /Could not draw 9 unique review flags/,
  );

  // AbortSignal cancellation.
  const abortController = new AbortController();
  abortController.abort();
  await assert.rejects(
    async () => drawReviewRound(session, abortController.signal),
    (err: unknown) => err instanceof Error && err.name === 'AbortError',
  );
});

test('selectRandomV4Seed defaults to v8, ranks only eligible distinct v6 candidates by personal profile, and honors AbortSignal', async () => {
  const first = await selectRandomV4Seed([]);
  assert.equal(first.version, 'v8');
  assert.match(first.value, /^v8:[0-9a-f]{32}$/);

  const weights: Record<string, number> = {};
  for (const key of PREFERENCE_FEATURE_KEYS) weights[key] = 0;
  weights['compFamily:cross'] = 4;
  weights['compFamily:wedge'] = -2;
  const profile: PreferenceProfile = { featureVersion: 1, weights };

  const fixedPool = Array.from({ length: 8 }, (_, i) => ({
    version: 'v6' as const,
    value: `v6:rank-pool-${i}`,
  }));
  let cursor = 0;
  const chosen = await selectRandomV4Seed([], undefined, profile, {
    maxCandidates: fixedPool.length,
    createCandidateSeed: () => fixedPool[cursor++],
  });

  // Verify the chosen candidate maximizes scorePreference among the 8 eligible candidates.
  const scored = await Promise.all(
    fixedPool.map(async (seed) => {
      const design = await generateFlagV6(seed, SIZE);
      return { seed, score: scorePreference(profile, extractPreferenceFeatures(design)) };
    }),
  );
  const maxScore = Math.max(...scored.map((s) => s.score));
  const chosenEntry = scored.find((s) => s.seed.value === chosen.value)!;
  assert.ok(Math.abs(chosenEntry.score - maxScore) < 1e-12);

  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    async () => selectRandomV4Seed([], ac.signal, profile),
    (err: unknown) => err instanceof Error && err.name === 'AbortError',
  );
});

test('new suggestions exclude the two reported outlines while their explicit seeds still replay', async () => {
  const values = ['v6:7202e7784afc0441debd9ab4b171dfac', 'v6:9bcc4ae9ae034887ffa48a4136d5d3c3'];
  for (const value of values) {
    const { design, construction, inks } = await inspectFlagV6({ version: 'v6', value }, SIZE);
    assert.equal(inks.division, inks.accent);
    assert.equal(design.redundantBorder, true);
    assert.equal(hasRedundantBorder(construction, { ...inks, division: '#8b0425', accent: '#8b0527' }), true);
    assert.equal(hasRedundantBorder(construction, { ...inks, accent: '#534285' }), false);
  }
  const clean = 'v6:2464055c3393177ab85c494ca8ff1a39';
  const pool = [...values, clean];
  let index = 0;
  const chosen = await selectRandomV4Seed([], undefined, undefined, {
    createCandidateSeed: () => ({ version: 'v6', value: pool[index++] }),
    maxCandidates: pool.length,
  });
  assert.equal(chosen.value, clean);
  const reserve = await selectRandomV4Seed([], undefined, undefined, {
    createCandidateSeed: () => ({ version: 'v6', value: values[0] }),
    maxCandidates: 1,
  });
  assert.ok(!(await generateModernFlag(reserve, SIZE)).redundantBorder);
});
