import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PREFERENCE_RANKING_STORAGE_KEY,
  loadPreferenceRankingEnabled,
  savePreferenceRankingEnabled,
  selectRandomV4Seed,
} from '../src/app/random-v4.ts';
import { generateFlagV4, type V4Design } from '../src/flags/generate-v4.ts';
import {
  PREFERENCE_FEATURE_KEYS,
  PREFERENCE_FEATURE_VERSION,
  extractPreferenceFeatures,
  fitPreferences,
  isExperimentalPreferenceResult,
  scorePreference,
  type PreferenceFeatures,
  type PreferenceProfile,
} from '../src/flags/preferences/ranking.ts';
import type {
  ReviewCard,
  ReviewRound,
  ReviewSession,
} from '../src/flags/preferences/review.ts';
import type { V4Seed } from '../src/flags/seed.ts';
import type { FlagSize, SymbolId } from '../src/flags/types.ts';
import { createVisualSignature } from '../src/flags/v4/quality.ts';

const CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };

function makeV4Seed(id: string): V4Seed {
  return { version: 'v4', value: `v4:${id}` };
}

function makeZeroFeatures(overrides: Record<string, number> = {}): PreferenceFeatures {
  const base: Record<string, number> = {};
  for (const key of PREFERENCE_FEATURE_KEYS) {
    base[key] = 0;
  }
  return Object.freeze({ ...base, ...overrides });
}

function makeCard(
  seedId: string,
  features: PreferenceFeatures,
  overrides: Partial<ReviewCard> = {},
): ReviewCard {
  return {
    seed: makeV4Seed(seedId),
    svgHash: `hash-${seedId}`,
    compositionId: 'divided-horizontal',
    motifIds: [],
    features,
    ...overrides,
  };
}

function makeSession(rounds: readonly ReviewRound[]): ReviewSession {
  return {
    schema: 1,
    generatorRevision: 'v4-1',
    featureVersion: 1,
    target: 100,
    rounds,
  };
}

function makeSyntheticV4Design(options: {
  compositionFamily: string;
  compositionId: string;
  colors: readonly [string, string];
  symbolIds?: readonly SymbolId[];
  motifFill?: string;
}): V4Design {
  const { width, height } = CANONICAL_SIZE;
  const symbolIds = options.symbolIds ?? [];
  const motifFill = options.motifFill ?? '#ffffff';
  const layers: V4Design['flag']['layers'][number][] = [
    { kind: 'rect', box: { x: 0, y: 0, width, height }, fill: options.colors[0] },
    {
      kind: 'rect',
      box: { x: 0, y: height / 2, width, height: height / 2 },
      fill: options.colors[1],
    },
    ...symbolIds.map((id, idx) => ({
      kind: 'symbol' as const,
      id,
      box: {
        x: 120 + idx * 180,
        y: 180,
        width: 120,
        height: 120,
      },
      fill: motifFill,
    })),
  ];

  const flag = { size: CANONICAL_SIZE, layers };
  const visualSignature = createVisualSignature(flag);
  const uniqueMotifs = Array.from(new Set(symbolIds));

  return {
    flag,
    compositionFamily: options.compositionFamily,
    compositionId: options.compositionId,
    motifIds: uniqueMotifs,
    motifFamily: null,
    visualSignature,
  };
}

test('PREFERENCE_FEATURE_KEYS defines fixed 35-feature schema without metadata keys', () => {
  assert.equal(PREFERENCE_FEATURE_VERSION, 1);
  assert.equal(PREFERENCE_FEATURE_KEYS.length, 35);
  assert.equal(new Set(PREFERENCE_FEATURE_KEYS).size, 35);

  const compKeys = PREFERENCE_FEATURE_KEYS.filter((k) => k.startsWith('compFamily:'));
  const countKeys = PREFERENCE_FEATURE_KEYS.filter((k) => k.startsWith('motifCount:'));
  const motifFamilyKeys = PREFERENCE_FEATURE_KEYS.filter((k) => k.startsWith('motifFamily:'));
  assert.equal(compKeys.length, 9);
  assert.equal(countKeys.length, 3);
  assert.equal(motifFamilyKeys.length, 12);

  for (const forbidden of ['seed', 'cardOrder', 'order', 'roundId', 'id', 'svgHash']) {
    assert.ok(!PREFERENCE_FEATURE_KEYS.includes(forbidden), `must not include ${forbidden}`);
  }
});

test('extractPreferenceFeatures produces bounded [0, 1] features for real v4 designs and motif counts', async () => {
  const sampleSeeds = ['alpha-1', 'beta-2', 'gamma-3', 'delta-4', 'epsilon-5', 'zeta-6'];
  for (const id of sampleSeeds) {
    const design = await generateFlagV4(makeV4Seed(id), CANONICAL_SIZE);
    const f1 = extractPreferenceFeatures(design);
    const f2 = extractPreferenceFeatures(design);

    assert.deepEqual(Object.keys(f1), [...PREFERENCE_FEATURE_KEYS]);
    assert.deepEqual(f1, f2);

    for (const key of PREFERENCE_FEATURE_KEYS) {
      const val = f1[key];
      assert.ok(Number.isFinite(val), `${key} must be finite`);
      assert.ok(val >= 0 && val <= 1, `${key} must be in [0, 1], got ${val}`);
    }

    assert.equal(f1[`compFamily:${design.compositionFamily}`], 1);
    const compSum = PREFERENCE_FEATURE_KEYS.filter((k) => k.startsWith('compFamily:')).reduce(
      (acc, k) => acc + f1[k],
      0,
    );
    assert.equal(compSum, 1);

    const motifCountSum =
      f1['motifCount:none'] + f1['motifCount:single'] + f1['motifCount:repeated'];
    assert.equal(motifCountSum, 1);
  }

  const noneDesign = makeSyntheticV4Design({
    compositionFamily: 'divided',
    compositionId: 'divided-horizontal',
    colors: ['#0f172a', '#ffffff'],
    symbolIds: [],
  });
  const singleDesign = makeSyntheticV4Design({
    compositionFamily: 'cross',
    compositionId: 'cross-hub-motif',
    colors: ['#0f172a', '#ffffff'],
    symbolIds: ['star'],
  });
  const repeatedDesign = makeSyntheticV4Design({
    compositionFamily: 'canton',
    compositionId: 'canton-rhythm-motif',
    colors: ['#0f172a', '#ffffff'],
    symbolIds: ['star', 'star', 'star'],
  });

  const fNone = extractPreferenceFeatures(noneDesign);
  const fSingle = extractPreferenceFeatures(singleDesign);
  const fRepeated = extractPreferenceFeatures(repeatedDesign);

  assert.equal(fNone['motifCount:none'], 1);
  assert.equal(fNone['motifCount:single'], 0);
  assert.equal(fNone['motifCount:repeated'], 0);
  assert.equal(fNone.motifAreaShare, 0);

  assert.equal(fSingle['motifCount:none'], 0);
  assert.equal(fSingle['motifCount:single'], 1);
  assert.equal(fSingle['motifCount:repeated'], 0);
  assert.equal(fSingle['motifFamily:celestial'], 1);
  assert.ok(fSingle.motifAreaShare > 0);

  assert.equal(fRepeated['motifCount:none'], 0);
  assert.equal(fRepeated['motifCount:single'], 0);
  assert.equal(fRepeated['motifCount:repeated'], 1);
  assert.ok(fRepeated.motifAreaShare > fSingle.motifAreaShare);
  assert.ok(fNone.majorFieldContrast > 0.8);
});

test('fitPreferences returns null profile when no comparable confirmed rounds exist', () => {
  const emptyResult = fitPreferences(makeSession([]));
  assert.deepEqual(emptyResult, {
    profile: null,
    comparableRounds: 0,
    heldOutPairAccuracy: null,
  });

  const fA = makeZeroFeatures({ 'compFamily:cross': 1 });
  const fB = makeZeroFeatures({ 'compFamily:divided': 1 });

  const nonComparable = makeSession([
    {
      id: 'draft-mixed',
      status: 'draft',
      cards: [makeCard('d1', fA), makeCard('d2', fB)],
      selected: ['v4:d1'],
    },
    {
      id: 'confirmed-none',
      status: 'confirmed',
      cards: [makeCard('n1', fA), makeCard('n2', fB)],
      selected: [],
    },
    {
      id: 'confirmed-all',
      status: 'confirmed',
      cards: [makeCard('a1', fA), makeCard('a2', fB)],
      selected: ['v4:a1', 'v4:a2'],
    },
  ]);

  const result = fitPreferences(nonComparable);
  assert.deepEqual(result, {
    profile: null,
    comparableRounds: 0,
    heldOutPairAccuracy: null,
  });
});

test('fitPreferences gives every comparable round equal total weight regardless of pair count', () => {
  // Round 1: 1 selected vs 8 unselected (8 pairs) preferring meanLightness = 1 over 0.
  const round1Cards: ReviewCard[] = [
    makeCard('r1-pos', makeZeroFeatures({ meanLightness: 1 })),
    ...Array.from({ length: 8 }, (_, i) =>
      makeCard(`r1-neg-${i}`, makeZeroFeatures({ meanLightness: 0 })),
    ),
  ];

  // Round 2: 4 selected vs 5 unselected (20 pairs) preferring meanChroma = 1 over 0.
  const round2Cards: ReviewCard[] = [
    ...Array.from({ length: 4 }, (_, i) =>
      makeCard(`r2-pos-${i}`, makeZeroFeatures({ meanChroma: 1 })),
    ),
    ...Array.from({ length: 5 }, (_, i) =>
      makeCard(`r2-neg-${i}`, makeZeroFeatures({ meanChroma: 0 })),
    ),
  ];

  const session = makeSession([
    {
      id: 'round-1',
      status: 'confirmed',
      cards: round1Cards,
      selected: ['v4:r1-pos'],
    },
    {
      id: 'round-2',
      status: 'confirmed',
      cards: round2Cards,
      selected: ['v4:r2-pos-0', 'v4:r2-pos-1', 'v4:r2-pos-2', 'v4:r2-pos-3'],
    },
  ]);

  const result = fitPreferences(session);
  assert.equal(result.comparableRounds, 2);
  assert.ok(result.profile !== null);

  const wLight = result.profile.weights.meanLightness;
  const wChroma = result.profile.weights.meanChroma;
  assert.ok(wLight > 0, 'meanLightness weight should be positive');
  assert.ok(wChroma > 0, 'meanChroma weight should be positive');
  assert.ok(
    Math.abs(wLight - wChroma) < 1e-9,
    `equal round weighting expected identical weights, got ${wLight} vs ${wChroma}`,
  );
});

test('fitPreferences GroupKFold prevents leakage across rounds sharing seed.value or svgHash', () => {
  const high = makeZeroFeatures({ 'compFamily:cross': 1, meanLightness: 1 });
  const low = makeZeroFeatures({ 'compFamily:divided': 1, meanLightness: 0 });

  // Two rounds sharing the same seed.value (different svgHash) -> merged into 1 group.
  const sharedSeedSession = makeSession([
    {
      id: 'r1',
      status: 'confirmed',
      cards: [
        makeCard('shared-seed', high, { svgHash: 'hash-a1' }),
        makeCard('u1', low, { svgHash: 'hash-u1' }),
      ],
      selected: ['v4:shared-seed'],
    },
    {
      id: 'r2',
      status: 'confirmed',
      cards: [
        makeCard('shared-seed', high, { svgHash: 'hash-a2' }),
        makeCard('u2', low, { svgHash: 'hash-u2' }),
      ],
      selected: ['v4:shared-seed'],
    },
  ]);

  const sharedSeedRes = fitPreferences(sharedSeedSession);
  assert.equal(sharedSeedRes.comparableRounds, 2);
  assert.ok(sharedSeedRes.profile !== null);
  assert.equal(sharedSeedRes.heldOutPairAccuracy, null);

  // Two rounds sharing the same svgHash (different seed.value) -> merged into 1 group.
  const sharedHashSession = makeSession([
    {
      id: 'r1',
      status: 'confirmed',
      cards: [
        makeCard('seed-a', high, { svgHash: 'identical-svg-hash' }),
        makeCard('u1', low, { svgHash: 'hash-u1' }),
      ],
      selected: ['v4:seed-a'],
    },
    {
      id: 'r2',
      status: 'confirmed',
      cards: [
        makeCard('seed-b', high, { svgHash: 'identical-svg-hash' }),
        makeCard('u2', low, { svgHash: 'hash-u2' }),
      ],
      selected: ['v4:seed-b'],
    },
  ]);

  const sharedHashRes = fitPreferences(sharedHashSession);
  assert.equal(sharedHashRes.comparableRounds, 2);
  assert.ok(sharedHashRes.profile !== null);
  assert.equal(sharedHashRes.heldOutPairAccuracy, null);

  // Three rounds: r0 & r1 share a design and prefer `high`; r2 is independent and prefers `low`.
  // Because r0 & r1 are grouped together, holding out {r0, r1} trains only on r2 (predicts opposite -> 0),
  // and holding out {r2} trains on {r0, r1} (predicts opposite -> 0), yielding 0.0 instead of leaky > 0!
  const groupedAntiLeakSession = makeSession([
    {
      id: 'r0',
      status: 'confirmed',
      cards: [makeCard('dup', high, { svgHash: 'h0' }), makeCard('o0', low)],
      selected: ['v4:dup'],
    },
    {
      id: 'r1',
      status: 'confirmed',
      cards: [makeCard('dup', high, { svgHash: 'h1' }), makeCard('o1', low)],
      selected: ['v4:dup'],
    },
    {
      id: 'r2',
      status: 'confirmed',
      cards: [makeCard('ind-pos', low), makeCard('ind-neg', high)],
      selected: ['v4:ind-pos'],
    },
  ]);

  const groupedRes = fitPreferences(groupedAntiLeakSession);
  assert.equal(groupedRes.comparableRounds, 3);
  assert.equal(groupedRes.heldOutPairAccuracy, 0);
});

test('fitPreferences scores ties as 0.5 and achieves 1.0 on clean separable independent rounds', () => {
  // Identical features on selected & unselected cards -> zero weights -> exact tie = 0.5.
  const identical = makeZeroFeatures({ 'compFamily:divided': 1, meanLightness: 0.5 });
  const tieSession = makeSession([
    {
      id: 't1',
      status: 'confirmed',
      cards: [makeCard('t1a', identical), makeCard('t1b', identical)],
      selected: ['v4:t1a'],
    },
    {
      id: 't2',
      status: 'confirmed',
      cards: [makeCard('t2a', identical), makeCard('t2b', identical)],
      selected: ['v4:t2a'],
    },
  ]);

  const tieRes = fitPreferences(tieSession);
  assert.equal(tieRes.comparableRounds, 2);
  assert.equal(tieRes.heldOutPairAccuracy, 0.5);

  // 6 independent rounds consistently preferring cross + high contrast over divided + low contrast.
  const preferred = makeZeroFeatures({ 'compFamily:cross': 1, majorFieldContrast: 0.9 });
  const rejected = makeZeroFeatures({ 'compFamily:divided': 1, majorFieldContrast: 0.2 });

  const rounds: ReviewRound[] = Array.from({ length: 6 }, (_, i) => ({
    id: `sep-${i}`,
    status: 'confirmed',
    cards: [
      makeCard(`sep-${i}-p1`, preferred),
      makeCard(`sep-${i}-p2`, preferred),
      makeCard(`sep-${i}-n1`, rejected),
      makeCard(`sep-${i}-n2`, rejected),
    ],
    selected: [`v4:sep-${i}-p1`, `v4:sep-${i}-p2`],
  }));

  const sepRes = fitPreferences(makeSession(rounds));
  assert.equal(sepRes.comparableRounds, 6);
  assert.equal(sepRes.heldOutPairAccuracy, 1);
  assert.ok(sepRes.profile !== null);
  assert.ok(
    scorePreference(sepRes.profile, preferred) > scorePreference(sepRes.profile, rejected),
  );
  assert.equal(isExperimentalPreferenceResult(sepRes), false);
});

test('isExperimentalPreferenceResult enforces profile, accuracy, and comparableRounds thresholds', () => {
  const dummyProfile: PreferenceProfile = {
    featureVersion: 1,
    weights: makeZeroFeatures(),
  };

  assert.equal(
    isExperimentalPreferenceResult({
      profile: null,
      comparableRounds: 10,
      heldOutPairAccuracy: 0.9,
    }),
    true,
  );
  assert.equal(
    isExperimentalPreferenceResult({
      profile: dummyProfile,
      comparableRounds: 10,
      heldOutPairAccuracy: null,
    }),
    true,
  );
  assert.equal(
    isExperimentalPreferenceResult({
      profile: dummyProfile,
      comparableRounds: 4,
      heldOutPairAccuracy: 0.85,
    }),
    true,
  );
  assert.equal(
    isExperimentalPreferenceResult({
      profile: dummyProfile,
      comparableRounds: 10,
      heldOutPairAccuracy: 0.59,
    }),
    true,
  );
  assert.equal(
    isExperimentalPreferenceResult({
      profile: dummyProfile,
      comparableRounds: 5,
      heldOutPairAccuracy: 0.6,
    }),
    false,
  );
});

test('selectRandomV4Seed preserves baseline behavior without profile and ranks distinct candidates with profile', async () => {
  const designLow = makeSyntheticV4Design({
    compositionFamily: 'divided',
    compositionId: 'divided-horizontal',
    colors: ['#1e3a8a', '#f8fafc'],
    symbolIds: [],
  });
  const designMid = makeSyntheticV4Design({
    compositionFamily: 'wedge',
    compositionId: 'wedge-hoist-motif',
    colors: ['#14532d', '#ffd100'],
    symbolIds: ['star'],
  });
  const designHigh = makeSyntheticV4Design({
    compositionFamily: 'cross',
    compositionId: 'cross-hub-motif',
    colors: ['#7f1d1d', '#ffffff'],
    symbolIds: ['eagle'],
  });

  const designMap = new Map<string, V4Design>([
    ['v4:cand-low', designLow],
    ['v4:cand-mid', designMid],
    ['v4:cand-high', designHigh],
    ['v4:cand-high-tie', designHigh],
  ]);

  const profile: PreferenceProfile = {
    featureVersion: 1,
    weights: makeZeroFeatures({
      'compFamily:cross': 2.0,
      'compFamily:wedge': 1.0,
      'compFamily:divided': -1.0,
    }),
  };

  // 1. Without profile & empty recent: returns first candidate immediately (1 call).
  {
    const queue = [makeV4Seed('cand-low'), makeV4Seed('cand-high')];
    let idx = 0;
    let generateCalls = 0;
    const picked = await selectRandomV4Seed([], undefined, undefined, {
      maxCandidates: 2,
      createCandidateSeed: () => queue[idx++],
      generateV4: async (seed) => {
        generateCalls++;
        return designMap.get(seed.value)!;
      },
    });
    assert.equal(picked.value, 'v4:cand-low');
    assert.equal(generateCalls, 1);
  }

  // 2. With profile & empty recent: evaluates all candidates and selects highest-scoring.
  {
    const queue = [makeV4Seed('cand-low'), makeV4Seed('cand-mid'), makeV4Seed('cand-high')];
    let idx = 0;
    let generateCalls = 0;
    const picked = await selectRandomV4Seed([], undefined, profile, {
      maxCandidates: 3,
      createCandidateSeed: () => queue[idx++],
      generateV4: async (seed) => {
        generateCalls++;
        return designMap.get(seed.value)!;
      },
    });
    assert.equal(picked.value, 'v4:cand-high');
    assert.equal(generateCalls, 3);
  }

  // 3. With profile & similarity guard: rejects high-scoring candidate that matches recent, picks distinct mid.
  {
    const queue = [makeV4Seed('cand-high'), makeV4Seed('cand-low'), makeV4Seed('cand-mid')];
    let idx = 0;
    const picked = await selectRandomV4Seed([designHigh.visualSignature], undefined, profile, {
      maxCandidates: 3,
      createCandidateSeed: () => queue[idx++],
      generateV4: async (seed) => designMap.get(seed.value)!,
    });
    assert.equal(picked.value, 'v4:cand-mid');
  }

  // 4. Deterministic tie-break: earlier candidate wins on identical score.
  {
    const queue = [makeV4Seed('cand-high'), makeV4Seed('cand-high-tie')];
    let idx = 0;
    const picked = await selectRandomV4Seed([], undefined, profile, {
      maxCandidates: 2,
      createCandidateSeed: () => queue[idx++],
      generateV4: async (seed) => designMap.get(seed.value)!,
    });
    assert.equal(picked.value, 'v4:cand-high');
  }

  // 5. All candidates similar -> falls back to farthest candidate even with profile.
  {
    const queue = [makeV4Seed('cand-high'), makeV4Seed('cand-high-tie')];
    let idx = 0;
    const picked = await selectRandomV4Seed([designHigh.visualSignature], undefined, profile, {
      maxCandidates: 2,
      createCandidateSeed: () => queue[idx++],
      generateV4: async (seed) => designMap.get(seed.value)!,
    });
    assert.equal(picked.value, 'v4:cand-high');
  }

  // 6. AbortSignal cancellation (pre-aborted and mid-loop).
  {
    const preAborted = new AbortController();
    preAborted.abort();
    await assert.rejects(
      () => selectRandomV4Seed([], preAborted.signal, profile),
      (err: unknown) => err instanceof DOMException && err.name === 'AbortError',
    );

    const midAbort = new AbortController();
    const queue = [makeV4Seed('cand-low'), makeV4Seed('cand-mid'), makeV4Seed('cand-high')];
    let idx = 0;
    let calls = 0;
    await assert.rejects(
      () =>
        selectRandomV4Seed([], midAbort.signal, profile, {
          maxCandidates: 3,
          createCandidateSeed: () => queue[idx++],
          generateV4: async (seed) => {
            calls++;
            if (calls === 2) {
              midAbort.abort();
            }
            return designMap.get(seed.value)!;
          },
        }),
      (err: unknown) => err instanceof DOMException && err.name === 'AbortError',
    );
    assert.equal(calls, 2);
  }
});

test('preference ranking localStorage helpers degrade safely and persist boolean flag', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

  try {
    // Missing localStorage
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: undefined,
    });
    assert.equal(loadPreferenceRankingEnabled(), false);
    assert.doesNotThrow(() => savePreferenceRankingEnabled(true));

    // Working mock localStorage
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
    });
    assert.equal(loadPreferenceRankingEnabled(), false);
    savePreferenceRankingEnabled(true);
    assert.equal(store.get(PREFERENCE_RANKING_STORAGE_KEY), 'true');
    assert.equal(loadPreferenceRankingEnabled(), true);
    savePreferenceRankingEnabled(false);
    assert.equal(store.get(PREFERENCE_RANKING_STORAGE_KEY), 'false');
    assert.equal(loadPreferenceRankingEnabled(), false);

    // Throwing localStorage (e.g. private mode / SecurityError)
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    });
    assert.equal(loadPreferenceRankingEnabled(), false);
    assert.doesNotThrow(() => savePreferenceRankingEnabled(true));
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  }
});
