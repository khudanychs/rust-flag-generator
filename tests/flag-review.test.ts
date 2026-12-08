import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createReviewStore,
  exportReview,
} from '../src/app/review-store.ts';
import { generateModernFlag } from '../src/flags/generate-v6.ts';
import { generateFlagV4, type V4Design } from '../src/flags/generate-v4.ts';
import { generateHistoricFlag, HISTORIC_MOTIF_IDS } from '../src/flags/generate-v7.ts';
import {
  REVIEW_GENERATOR_REVISION,
  REVIEW_ROUND_SIZE,
  REVIEW_SCHEMA_VERSION,
  REVIEW_TARGET_APPROVALS,
  countApprovedFlags,
  createEmptyReviewSession,
  drawReviewRound,
  hashSvg,
  validateReviewSessionJson,
  verifyDraftRound,
  type ReviewCard,
  type ReviewRound,
  type ReviewSession,
} from '../src/flags/preferences/review.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import type { V4Seed, V6Seed, V7Seed } from '../src/flags/seed.ts';
import {
  COMPOSITION_SIMILARITY_THRESHOLD,
  compositionDistance,
} from '../src/flags/structure.ts';
import { flagSymbols, type HistoricMotifId } from '../src/flags/symbols.ts';
import {
  APPROVED_HISTORIC_SYMBOL_IDS,
  APPROVED_SYMBOL_ID_SET,
} from '../src/flags/v8/catalog.ts';
import type { FlagSize, SymbolId } from '../src/flags/types.ts';
import { areV4VisualsSimilar, type V4VisualSignature } from '../src/flags/v4/quality.ts';

const CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };

/**
 * Lightweight transactional in-memory IDBFactory mock that serializes overlapping
 * `readwrite` transactions across connections (matching real IndexedDB cross-tab semantics)
 * and supports optional failure injection for atomicity testing.
 */
function createMockIndexedDB(options?: {
  failNextPut?: boolean;
}): {
  indexedDB: IDBFactory;
  setFailNextPut: (value: boolean) => void;
} {
  let failNextPut = options?.failNextPut ?? false;

  interface DbState {
    version: number;
    stores: Map<string, Map<IDBValidKey, unknown>>;
    rwQueue: Promise<void>;
  }

  const databases = new Map<string, DbState>();

  function cloneValue<T>(value: T): T {
    return structuredClone(value);
  }

  function makeDomStringList(names: Iterable<string>): DOMStringList {
    const arr = Array.from(names);
    return {
      length: arr.length,
      contains: (name: string) => arr.includes(name),
      item: (index: number) => arr[index] ?? null,
      [Symbol.iterator]: () => arr[Symbol.iterator](),
    } as unknown as DOMStringList;
  }

  const indexedDB = {
    open(name: string, version = 1): IDBOpenDBRequest {
      const request: {
        result?: IDBDatabase;
        error: DOMException | null;
        onupgradeneeded: ((ev: IDBVersionChangeEvent) => void) | null;
        onsuccess: ((ev: Event) => void) | null;
        onerror: ((ev: Event) => void) | null;
        onblocked: ((ev: Event) => void) | null;
      } = {
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };

      queueMicrotask(() => {
        let state = databases.get(name);
        const needsUpgrade = !state || state.version < version;
        if (!state) {
          state = {
            version: 0,
            stores: new Map(),
            rwQueue: Promise.resolve(),
          };
          databases.set(name, state);
        }

        const dbState = state;
        const db = {
          name,
          version,
          get objectStoreNames() {
            return makeDomStringList(dbState.stores.keys());
          },
          onversionchange: null as ((ev: IDBVersionChangeEvent) => void) | null,
          onclose: null as ((ev: Event) => void) | null,
          close() {
            // no-op in mock
          },
          createObjectStore(storeName: string) {
            if (!dbState.stores.has(storeName)) {
              dbState.stores.set(storeName, new Map());
            }
            return {} as IDBObjectStore;
          },
          transaction(storeName: string | string[], mode: IDBTransactionMode = 'readonly') {
            const targetName = Array.isArray(storeName) ? storeName[0] : storeName;
            const tx: {
              error: DOMException | null;
              oncomplete: ((ev: Event) => void) | null;
              onabort: ((ev: Event) => void) | null;
              onerror: ((ev: Event) => void) | null;
              objectStore: (sName: string) => IDBObjectStore;
            } = {
              error: null,
              oncomplete: null,
              onabort: null,
              onerror: null,
              objectStore: () => {
                throw new Error('Transaction not initialized');
              },
            };

            const ops: Array<() => void> = [];
            let aborted = false;
            let workingCopy: Map<IDBValidKey, unknown> | null = null;

            const scheduleFinish = () => {
              const runTx = async () => {
                const liveStore = dbState.stores.get(targetName);
                if (!liveStore) {
                  tx.error = new DOMException(
                    `Object store "${targetName}" not found.`,
                    'NotFoundError',
                  );
                  tx.onerror?.(new Event('error'));
                  return;
                }
                workingCopy = new Map<IDBValidKey, unknown>();
                for (const [k, v] of liveStore.entries()) {
                  workingCopy.set(k, cloneValue(v));
                }

                // Drain queued operations synchronously-in-turn (including ops added inside onsuccess).
                while (ops.length > 0 && !aborted) {
                  const op = ops.shift();
                  op?.();
                }

                if (aborted) {
                  // Roll back: liveStore is untouched.
                  tx.onabort?.(new Event('abort'));
                } else {
                  if (mode === 'readwrite') {
                    dbState.stores.set(targetName, workingCopy);
                  }
                  tx.oncomplete?.(new Event('complete'));
                }
              };

              if (mode === 'readwrite') {
                const next = dbState.rwQueue.then(runTx, runTx);
                dbState.rwQueue = next.catch(() => {});
              } else {
                void dbState.rwQueue.then(runTx, runTx);
              }
            };

            tx.objectStore = (sName: string) => {
              if (sName !== targetName) {
                throw new DOMException(`Store "${sName}" not in transaction`, 'NotFoundError');
              }
              return {
                get(key: IDBValidKey) {
                  const req: {
                    result: unknown;
                    error: DOMException | null;
                    onsuccess: ((ev: Event) => void) | null;
                    onerror: ((ev: Event) => void) | null;
                  } = {
                    result: undefined,
                    error: null,
                    onsuccess: null,
                    onerror: null,
                  };
                  ops.push(() => {
                    req.result = cloneValue(workingCopy?.get(key));
                    req.onsuccess?.(new Event('success'));
                  });
                  return req as unknown as IDBRequest;
                },
                put(value: unknown, key?: IDBValidKey) {
                  const req: {
                    result: IDBValidKey | undefined;
                    error: DOMException | null;
                    onsuccess: ((ev: Event) => void) | null;
                    onerror: ((ev: Event) => void) | null;
                  } = {
                    result: undefined,
                    error: null,
                    onsuccess: null,
                    onerror: null,
                  };
                  ops.push(() => {
                    if (failNextPut) {
                      failNextPut = false;
                      aborted = true;
                      const err = new DOMException('Simulated quota error', 'QuotaExceededError');
                      req.error = err;
                      tx.error = err;
                      req.onerror?.(new Event('error'));
                      return;
                    }
                    workingCopy?.set(key as IDBValidKey, cloneValue(value));
                    req.result = key;
                    req.onsuccess?.(new Event('success'));
                  });
                  return req as unknown as IDBRequest;
                },
              } as unknown as IDBObjectStore;
            };

            queueMicrotask(scheduleFinish);
            return tx as unknown as IDBTransaction;
          },
        } as unknown as IDBDatabase;

        request.result = db;
        if (needsUpgrade) {
          dbState.version = version;
          request.onupgradeneeded?.(new Event('upgradeneeded') as IDBVersionChangeEvent);
        }
        request.onsuccess?.(new Event('success'));
      });

      return request as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;

  return {
    indexedDB,
    setFailNextPut(value: boolean) {
      failNextPut = value;
    },
  };
}

function makeSyntheticCard(index: number, overrides?: Partial<ReviewCard>): ReviewCard {
  return {
    seed: { version: 'v4', value: `v4:synthetic-seed-${index}` },
    svgHash: `hash-${index.toString(16).padStart(60, '0')}`,
    compositionId: 'divided-bicolor',
    motifIds: [],
    features: {
      'compFamily:divided': 1,
      'motifCount:none': 1,
      colorCountNorm: 0.25,
    },
    ...overrides,
  };
}

function makeSyntheticRound(
  id: string,
  startIndex: number,
  status: 'draft' | 'confirmed',
  selectedIndices: readonly number[] = [],
): ReviewRound {
  const cards = Array.from({ length: REVIEW_ROUND_SIZE }, (_, i) =>
    makeSyntheticCard(startIndex + i),
  );
  const selected = selectedIndices.map((idx) => cards[idx].seed.value);
  return { id, cards, selected, status };
}

function makeDeterministicSeedFactory(prefix: string): () => V4Seed {
  let counter = 0;
  return () => {
    counter += 1;
    return { version: 'v4', value: `v4:${prefix}-${counter}` };
  };
}

function makeDeterministicRandom(seed = 42): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 0x1_0000_0000;
  };
}

test('drawReviewRound enforces 3 geometric + 3 single-motif + 3 free quota, shuffles, and stores snapshots', async () => {
  const session = createEmptyReviewSession();
  const controller = new AbortController();

  const round = await drawReviewRound(session, controller.signal, {
    createSeed: makeDeterministicSeedFactory('quota-check'),
    random: makeDeterministicRandom(7),
  });

  assert.equal(round.status, 'draft');
  assert.deepEqual(round.selected, []);
  assert.equal(round.cards.length, REVIEW_ROUND_SIZE);

  // Verify uniqueness within round and inspect real symbol layer counts.
  const seenSeeds = new Set<string>();
  const seenHashes = new Set<string>();
  let geometricCount = 0;
  let singleMotifCount = 0;
  const bucketSequence: string[] = [];

  for (const card of round.cards) {
    assert.equal(card.seed.version, 'v4');
    assert.equal(seenSeeds.has(card.seed.value), false);
    assert.equal(seenHashes.has(card.svgHash), false);
    seenSeeds.add(card.seed.value);
    seenHashes.add(card.svgHash);

    assert.match(card.svgHash, /^[0-9a-f]{64}$/);
    assert.ok(card.compositionId.length > 0);

    const featureEntries = Object.entries(card.features);
    assert.ok(featureEntries.length > 0);
    for (const [key, val] of featureEntries) {
      assert.equal(typeof val, 'number', `Feature ${key} must be numeric`);
      assert.equal(Number.isFinite(val), true, `Feature ${key} must be finite`);
    }

    const design = await generateModernFlag(card.seed, CANONICAL_SIZE);
    const symbolLayerCount = design.flag.layers.filter((l) => l.kind === 'symbol').length;
    if (symbolLayerCount === 0) {
      geometricCount++;
      bucketSequence.push('G');
    } else if (symbolLayerCount === 1) {
      singleMotifCount++;
      bucketSequence.push('S');
    } else {
      bucketSequence.push('M');
    }

    const svg = renderFlagSvg(design.flag, flagSymbols);
    assert.equal(await hashSvg(svg), card.svgHash);
  }

  assert.ok(geometricCount >= 3, `Expected >= 3 geometric flags, got ${geometricCount}`);
  assert.ok(singleMotifCount >= 3, `Expected >= 3 single-motif flags, got ${singleMotifCount}`);
  // Shuffling should not leave all 3 geometric cards strictly clustered at indices 0..2
  // unless by rare chance; verify deterministic shuffle order differs from identity.
  const unshuffledPrefix = bucketSequence.slice(0, 3).join('');
  assert.notEqual(unshuffledPrefix, 'GGG');
});

test('drawReviewRound deduplicates seeds and svgHashes across the entire session (draft + confirmed)', async () => {
  const controller = new AbortController();
  const baseSession = createEmptyReviewSession();

  const round1 = await drawReviewRound(baseSession, controller.signal, {
    createSeed: makeDeterministicSeedFactory('dedupe-r1'),
    random: makeDeterministicRandom(11),
  });

  // Put round1 as confirmed and also create a draft round with one card from round1's generator stream.
  const confirmedRound1: ReviewRound = {
    ...round1,
    selected: [round1.cards[0].seed.value, round1.cards[1].seed.value],
    status: 'confirmed',
  };

  // Create a seed factory that first replays all 9 seeds from round1, then fresh seeds.
  const replaySeeds = round1.cards.map((c) => {
    assert.equal(c.seed.version, 'v4');
    return c.seed;
  });
  const freshFactory = makeDeterministicSeedFactory('dedupe-r2');
  let replayIdx = 0;
  const seedFactoryWithDuplicates = (): V4Seed => {
    if (replayIdx < replaySeeds.length) {
      return replaySeeds[replayIdx++];
    }
    return freshFactory();
  };

  // Also wrap generateFlagV4 so the first fresh seed produces an IDENTICAL design (and thus svgHash)
  // to round1.cards[0], testing svgHash deduplication even when seed.value differs!
  const duplicateDesign = await generateModernFlag(round1.cards[0].seed, CANONICAL_SIZE);
  let injectedDuplicateSvg = false;
  const generateWithSvgCollision: typeof generateFlagV4 = async (seed, size, opts) => {
    if (!injectedDuplicateSvg && seed.value.startsWith('v4:dedupe-r2-')) {
      injectedDuplicateSvg = true;
      return duplicateDesign;
    }
    return generateFlagV4(seed, size, opts);
  };

  const sessionWithRound1: ReviewSession = {
    ...baseSession,
    rounds: [confirmedRound1],
  };

  const round2 = await drawReviewRound(sessionWithRound1, controller.signal, {
    createSeed: seedFactoryWithDuplicates,
    generateV4: generateWithSvgCollision,
    random: makeDeterministicRandom(12),
  });

  assert.equal(injectedDuplicateSvg, true);
  assert.equal(round2.cards.length, REVIEW_ROUND_SIZE);

  const r1Seeds = new Set(round1.cards.map((c) => c.seed.value));
  const r1Hashes = new Set(round1.cards.map((c) => c.svgHash));
  for (const card of round2.cards) {
    assert.equal(r1Seeds.has(card.seed.value), false, `Repeated seed ${card.seed.value}`);
    assert.equal(r1Hashes.has(card.svgHash), false, `Repeated svgHash ${card.svgHash}`);
  }
});

test('drawReviewRound selects independently of prior votes', async () => {
  const controller = new AbortController();
  const baseSession = createEmptyReviewSession();
  const r1 = await drawReviewRound(baseSession, controller.signal, {
    createSeed: makeDeterministicSeedFactory('indep-r1'),
    random: makeDeterministicRandom(1),
  });

  const sessionNoVotes: ReviewSession = {
    ...baseSession,
    rounds: [{ ...r1, status: 'confirmed', selected: [] }],
  };
  const sessionAllVotes: ReviewSession = {
    ...baseSession,
    rounds: [{ ...r1, status: 'confirmed', selected: r1.cards.map((c) => c.seed.value) }],
  };

  const nextA = await drawReviewRound(sessionNoVotes, controller.signal, {
    createSeed: makeDeterministicSeedFactory('indep-r2'),
    random: makeDeterministicRandom(99),
  });
  const nextB = await drawReviewRound(sessionAllVotes, controller.signal, {
    createSeed: makeDeterministicSeedFactory('indep-r2'),
    random: makeDeterministicRandom(99),
  });

  assert.deepEqual(
    nextA.cards.map((c) => c.seed.value),
    nextB.cards.map((c) => c.seed.value),
  );
  assert.deepEqual(
    nextA.cards.map((c) => c.svgHash),
    nextB.cards.map((c) => c.svgHash),
  );
});

test('drawReviewRound honors AbortSignal before and during candidate generation', async () => {
  const session = createEmptyReviewSession();

  // 1. Pre-aborted signal
  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(
    () => drawReviewRound(session, preAborted.signal),
    (err: unknown) => err instanceof Error && err.name === 'AbortError',
  );

  // 2. Abort mid-draw
  const midAbort = new AbortController();
  let calls = 0;
  await assert.rejects(
    () =>
      drawReviewRound(session, midAbort.signal, {
        createSeed: makeDeterministicSeedFactory('abort-mid'),
        generateV4: async (seed, size, opts) => {
          calls++;
          if (calls === 2) {
            midAbort.abort();
          }
          return generateFlagV4(seed, size, opts);
        },
      }),
    (err: unknown) => err instanceof Error && err.name === 'AbortError',
  );
  assert.equal(calls, 2);
});

test('drawReviewRound throws a clear retryable error when candidate budget is exhausted', async () => {
  const session = createEmptyReviewSession();
  const controller = new AbortController();

  // Mock generator always returns a purely geometric flag, so single-motif quota can never be met.
  const geometricOnly = async (seed: V4Seed, size: FlagSize): Promise<V4Design> => {
    const colorHex = `#${(seed.value.length * 17 % 255).toString(16).padStart(2, '0')}3366`;
    return {
      flag: {
        size,
        layers: [{ kind: 'rect', box: { x: 0, y: 0, width: size.width, height: size.height }, fill: colorHex }],
      },
      compositionFamily: 'divided',
      compositionId: 'divided-bicolor',
      motifIds: [] as SymbolId[],
      motifFamily: null,
      visualSignature: {
        fieldSamples: Array.from({ length: 24 * 16 }, () => colorHex),
        motifs: [],
      },
    };
  };

  await assert.rejects(
    () =>
      drawReviewRound(session, controller.signal, {
        maxCandidates: 10,
        createSeed: makeDeterministicSeedFactory('budget-exhaust'),
        generateV4: geometricOnly as typeof generateFlagV4,
      }),
    /within 10 candidates.*Please retry/i,
  );
});

test('verifyDraftRound passes on valid draft and reports mismatches on tampered svgHash', async () => {
  const controller = new AbortController();
  const round = await drawReviewRound(createEmptyReviewSession(), controller.signal, {
    createSeed: makeDeterministicSeedFactory('verify-draft'),
    random: makeDeterministicRandom(21),
  });

  const okResult = await verifyDraftRound(round, controller.signal);
  assert.equal(okResult.ok, true);
  assert.equal(okResult.svgs.length, REVIEW_ROUND_SIZE);
  assert.ok(okResult.svgs.every((svg) => svg.includes('<svg')));

  // Tamper with card 2 and card 7 svgHash
  const tamperedRound: ReviewRound = {
    ...round,
    cards: round.cards.map((card, idx) =>
      idx === 2 || idx === 7 ? { ...card, svgHash: '0'.repeat(64) } : card,
    ),
  };

  const mismatchResult = await verifyDraftRound(tamperedRound, controller.signal);
  assert.equal(mismatchResult.ok, false);
  if (!mismatchResult.ok) {
    assert.deepEqual(mismatchResult.mismatches, [
      round.cards[2].seed.value,
      round.cards[7].seed.value,
    ]);
    assert.equal(mismatchResult.svgs.length, REVIEW_ROUND_SIZE);
  }
});

test('countApprovedFlags counts unique confirmed seeds, ignores drafts, and counts the full last round', () => {
  // 11 confirmed rounds x 9 selected = 99, plus 1 final round with 5 selected = 104 (full last round counted)
  const rounds: ReviewRound[] = [];
  for (let r = 0; r < 11; r++) {
    rounds.push(
      makeSyntheticRound(`round-${r}`, r * 9, 'confirmed', [0, 1, 2, 3, 4, 5, 6, 7, 8]),
    );
  }
  rounds.push(makeSyntheticRound('round-final', 11 * 9, 'confirmed', [0, 1, 2, 3, 4]));
  // Open draft round with selections must NOT be counted
  rounds.push(makeSyntheticRound('round-draft', 12 * 9, 'draft', [0, 1, 2]));

  const session: ReviewSession = {
    ...createEmptyReviewSession(),
    rounds,
  };
  assert.equal(countApprovedFlags(session), 104);

  // Deduplication check: duplicate seed in selected across rounds still counted once
  const dupSession: ReviewSession = {
    ...createEmptyReviewSession(),
    rounds: [
      makeSyntheticRound('r1', 0, 'confirmed', [0, 1]),
      {
        ...makeSyntheticRound('r2', 9, 'confirmed', [0]),
        selected: [
          makeSyntheticCard(0).seed.value, // duplicate of r1[0]
          makeSyntheticCard(9).seed.value,
        ],
      },
    ],
  };
  assert.equal(countApprovedFlags(dupSession), 3);
});

test('IndexedDB store persists drafts/confirmations, enforces atomicity, idempotency, stale-draft guard, and concurrent tab safety', async () => {
  const mock = createMockIndexedDB();
  const dbName = 'test-review-db';
  const tabA = createReviewStore({ indexedDB: mock.indexedDB, dbName });
  const tabB = createReviewStore({ indexedDB: mock.indexedDB, dbName });

  // 1. Fresh DB loads empty session
  const initial = await tabA.loadReviewSession();
  assert.deepEqual(initial, createEmptyReviewSession());

  // 2. Save draft round and update selections
  const draft1 = makeSyntheticRound('round-1', 0, 'draft', [0, 2]);
  const afterDraft = await tabA.saveReviewRound(draft1);
  assert.equal(afterDraft.rounds.length, 1);
  assert.equal(afterDraft.rounds[0].status, 'draft');
  assert.deepEqual(afterDraft.rounds[0].selected, draft1.selected);

  // 3. Atomicity: failed put rejects and leaves previous state intact
  mock.setFailNextPut(true);
  const failedDraftUpdate: ReviewRound = {
    ...draft1,
    selected: [draft1.cards[0].seed.value, draft1.cards[1].seed.value, draft1.cards[2].seed.value],
  };
  await assert.rejects(() => tabA.saveReviewRound(failedDraftUpdate), /QuotaExceededError|quota/i);
  const afterFailure = await tabA.loadReviewSession();
  assert.deepEqual(afterFailure.rounds[0].selected, draft1.selected);

  // 4. Confirm round-1
  const confirmed1: ReviewRound = {
    ...draft1,
    selected: [draft1.cards[0].seed.value, draft1.cards[4].seed.value],
    status: 'confirmed',
  };
  const afterConfirm = await tabA.saveReviewRound(confirmed1);
  assert.equal(afterConfirm.rounds.length, 1);
  assert.equal(afterConfirm.rounds[0].status, 'confirmed');
  assert.deepEqual(afterConfirm.rounds[0].selected, confirmed1.selected);

  // 5. Idempotency on double-click (even with conflicting selection payload)
  const doubleClickConfirm: ReviewRound = {
    ...draft1,
    selected: [draft1.cards[8].seed.value],
    status: 'confirmed',
  };
  const afterDoubleClick = await tabA.saveReviewRound(doubleClickConfirm);
  assert.equal(afterDoubleClick.rounds.length, 1);
  assert.deepEqual(afterDoubleClick.rounds[0].selected, confirmed1.selected);

  // 6. Stale draft write MUST NOT overwrite confirmed votes
  const staleDraft: ReviewRound = {
    ...draft1,
    selected: [],
    status: 'draft',
  };
  const afterStaleDraft = await tabB.saveReviewRound(staleDraft);
  assert.equal(afterStaleDraft.rounds[0].status, 'confirmed');
  assert.deepEqual(afterStaleDraft.rounds[0].selected, confirmed1.selected);

  // 7. Concurrent tab race on round-2: Tab A confirms while Tab B concurrently flushes a stale draft
  //    and another conflicting confirmation.
  const round2Base = makeSyntheticRound('round-2', 9, 'draft', [1]);
  await tabA.saveReviewRound(round2Base);

  const tabAConfirm: ReviewRound = {
    ...round2Base,
    selected: [round2Base.cards[1].seed.value, round2Base.cards[3].seed.value],
    status: 'confirmed',
  };
  const tabBStaleDraft: ReviewRound = {
    ...round2Base,
    selected: [round2Base.cards[7].seed.value],
    status: 'draft',
  };
  const tabBConflictingConfirm: ReviewRound = {
    ...round2Base,
    selected: [round2Base.cards[8].seed.value],
    status: 'confirmed',
  };

  await Promise.all([
    tabA.saveReviewRound(tabAConfirm),
    tabB.saveReviewRound(tabBStaleDraft),
    tabB.saveReviewRound(tabBConflictingConfirm),
  ]);

  const finalSession = await tabA.loadReviewSession();
  assert.equal(finalSession.rounds.length, 2);
  const persistedR2 = finalSession.rounds[1];
  assert.equal(persistedR2.id, 'round-2');
  assert.equal(persistedR2.status, 'confirmed');
  assert.deepEqual(persistedR2.selected, tabAConfirm.selected);
});

test('exportReview produces valid JSON Blob and validateReviewSessionJson catches all schema violations', async () => {
  const session: ReviewSession = {
    schema: REVIEW_SCHEMA_VERSION,
    generatorRevision: REVIEW_GENERATOR_REVISION,
    featureVersion: 1,
    target: REVIEW_TARGET_APPROVALS,
    rounds: [
      makeSyntheticRound('round-a', 0, 'confirmed', [0, 3, 6]),
      makeSyntheticRound('round-b', 9, 'draft', [2]),
    ],
  };

  const blob = exportReview(session);
  assert.equal(blob.type, 'application/json');
  const text = await blob.text();
  const parsed: unknown = JSON.parse(text);

  const valid = validateReviewSessionJson(parsed);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(valid.session, session);
  }

  // Wrong schema / featureVersion / target / generatorRevision
  const badMeta = validateReviewSessionJson({
    ...session,
    schema: 2,
    featureVersion: 2,
    target: 50,
    generatorRevision: '   ',
  });
  assert.equal(badMeta.ok, false);
  if (!badMeta.ok) {
    assert.ok(badMeta.errors.length >= 4);
  }

  // Round with != 9 cards
  const badCardCount = validateReviewSessionJson({
    ...session,
    rounds: [{ ...session.rounds[0], cards: session.rounds[0].cards.slice(0, 8) }],
  });
  assert.equal(badCardCount.ok, false);

  // Duplicate round IDs
  const dupRoundId = validateReviewSessionJson({
    ...session,
    rounds: [
      makeSyntheticRound('same-id', 0, 'confirmed', [0]),
      makeSyntheticRound('same-id', 9, 'draft', []),
    ],
  });
  assert.equal(dupRoundId.ok, false);

  // Duplicate seed and svgHash across rounds
  const r1 = makeSyntheticRound('r1', 0, 'confirmed', [0]);
  const r2 = makeSyntheticRound('r2', 9, 'confirmed', []);
  const r2WithDupCard: ReviewRound = {
    ...r2,
    cards: [r1.cards[0], ...r2.cards.slice(1)],
  };
  const dupAcrossRounds = validateReviewSessionJson({
    ...session,
    rounds: [r1, r2WithDupCard],
  });
  assert.equal(dupAcrossRounds.ok, false);
  if (!dupAcrossRounds.ok) {
    assert.ok(dupAcrossRounds.errors.some((e) => e.includes('Duplicate seed')));
    assert.ok(dupAcrossRounds.errors.some((e) => e.includes('Duplicate svgHash')));
  }

  // Non-finite numeric feature
  const badFeature = validateReviewSessionJson({
    ...session,
    rounds: [
      {
        ...r1,
        cards: [
          { ...r1.cards[0], features: { ...r1.cards[0].features, colorCountNorm: Number.NaN } },
          ...r1.cards.slice(1),
        ],
      },
    ],
  });
  assert.equal(badFeature.ok, false);

  // Selected outside round & duplicate selected
  const badSelected = validateReviewSessionJson({
    ...session,
    rounds: [
      {
        ...r1,
        selected: [r1.cards[0].seed.value, r1.cards[0].seed.value, 'v4:not-in-round'],
      },
    ],
  });
  assert.equal(badSelected.ok, false);
  if (!badSelected.ok) {
    assert.ok(badSelected.errors.some((e) => e.includes('Duplicate selected')));
    assert.ok(badSelected.errors.some((e) => e.includes('does not belong')));
  }

  // Invalid v7/v8 seed value or mismatched version/value is rejected
  const badV7Seed = validateReviewSessionJson({
    ...session,
    rounds: [
      {
        ...r1,
        cards: [
          { ...r1.cards[0], seed: { version: 'v7', value: 'v7:' } },
          { ...r1.cards[1], seed: { version: 'v7', value: 'v6:mismatched' } },
          { ...r1.cards[2], seed: { version: 'v8', value: 'v8:' } },
          { ...r1.cards[3], seed: { version: 'v8', value: 'v6:mismatched-v8' } },
          ...r1.cards.slice(4),
        ],
        selected: [],
      },
    ],
  });
  assert.equal(badV7Seed.ok, false);
  if (!badV7Seed.ok) {
    assert.ok(badV7Seed.errors.length >= 4);
  }
});

function makeDeterministicV6SeedFactory(prefix: string): () => V6Seed {
  let counter = 0;
  return () => {
    counter += 1;
    return { version: 'v6', value: `v6:${prefix}-${counter}` };
  };
}

function makeDeterministicV7SeedFactory(prefix: string): () => V7Seed {
  let counter = 0;
  return () => {
    counter += 1;
    return { version: 'v7', value: `v7:${prefix}-${counter}` };
  };
}

test('drawReviewRound default v8 sampling draws diverse vote-independent rounds with no mandatory historic quota', async () => {
  const controller = new AbortController();
  const random = makeDeterministicRandom(2026);
  let session = createEmptyReviewSession();

  const approvedHistoricSet = new Set<string>(APPROVED_HISTORIC_SYMBOL_IDS);
  let roundsWithZeroHistoric = 0;

  const TOTAL_ROUNDS = 12;
  for (let r = 0; r < TOTAL_ROUNDS; r++) {
    const round = await drawReviewRound(session, controller.signal, { random });
    assert.equal(round.cards.length, REVIEW_ROUND_SIZE);

    let geometricCount = 0;
    let singleMotifCount = 0;
    let approvedHistoricCount = 0;
    const roundEmblems = new Set<SymbolId>();
    const familyCounts = new Map<string, number>();
    const roundSignatures: V4VisualSignature[] = [];

    for (const card of round.cards) {
      assert.equal(
        card.seed.version,
        'v8',
        `Expected v8 card in default round, got ${card.seed.version}`,
      );
      assert.ok(card.structure, 'Expected structural key on default card');

      const design = await generateModernFlag(card.seed, CANONICAL_SIZE);
      const svg = renderFlagSvg(design.flag, flagSymbols);
      assert.equal(await hashSvg(svg), card.svgHash);

      const symbolLayerCount = design.flag.layers.filter((l) => l.kind === 'symbol').length;
      if (symbolLayerCount === 0) geometricCount++;
      if (symbolLayerCount === 1) singleMotifCount++;

      for (const m of card.motifIds) {
        assert.ok(APPROVED_SYMBOL_ID_SET.has(m), `Unexpected non-approved v8 symbol ${m}`);
        assert.equal(roundEmblems.has(m), false, `Duplicate emblem ${m} in round ${r}`);
        roundEmblems.add(m);
        if (approvedHistoricSet.has(m)) approvedHistoricCount++;
      }

      const familyKey = Object.entries(card.features).find(
        ([key, value]) => key.startsWith('compFamily:') && value === 1,
      )?.[0];
      assert.ok(familyKey, 'Card must record one-hot composition family feature');
      familyCounts.set(familyKey, (familyCounts.get(familyKey) ?? 0) + 1);

      for (const prevSig of roundSignatures) {
        assert.equal(
          areV4VisualsSimilar(design.visualSignature, prevSig),
          false,
          `Visually similar cards in round ${r}`,
        );
        assert.ok(
          compositionDistance(design.visualSignature, prevSig) >= COMPOSITION_SIMILARITY_THRESHOLD,
          `Compositionally similar cards in round ${r}`,
        );
      }
      roundSignatures.push(design.visualSignature);
    }

    assert.ok(geometricCount >= 3, `Expected >= 3 geometric cards in round ${r}, got ${geometricCount}`);
    assert.ok(singleMotifCount >= 3, `Expected >= 3 single-motif cards in round ${r}, got ${singleMotifCount}`);
    for (const [family, count] of familyCounts) {
      assert.ok(count <= 2, `Family ${family} appeared ${count} times in round ${r} (max 2)`);
    }
    if (approvedHistoricCount === 0) roundsWithZeroHistoric++;

    session = {
      ...session,
      rounds: [...session.rounds, { ...round, status: 'confirmed', selected: [] }],
    };
  }

  assert.ok(
    roundsWithZeroHistoric > 0,
    'Expected rounds with zero historic motifs to occur naturally (no forced minimum quota)',
  );
});

test('drawReviewRound explicit legacy historic targeting rotates least-shown v7 motifs when requested', async () => {
  const controller = new AbortController();
  const random = makeDeterministicRandom(2026);
  let session = createEmptyReviewSession();
  const createV6 = makeDeterministicV6SeedFactory('legacy-hist-v6');
  const createV7 = makeDeterministicV7SeedFactory('legacy-hist-v7');

  const historicSet = new Set<string>(HISTORIC_MOTIF_IDS);
  const shownCounts = new Map<HistoricMotifId, number>(
    HISTORIC_MOTIF_IDS.map((id) => [id, 0]),
  );

  for (let r = 0; r < 12; r++) {
    const round = await drawReviewRound(session, controller.signal, {
      createSeed: createV6,
      createHistoricSeed: createV7,
      random,
    });
    assert.equal(round.cards.length, REVIEW_ROUND_SIZE);

    let historicCount = 0;
    for (const card of round.cards) {
      if (card.seed.version === 'v7') {
        historicCount++;
        const motifId = card.motifIds[0];
        assert.ok(historicSet.has(motifId));
        shownCounts.set(motifId as HistoricMotifId, (shownCounts.get(motifId as HistoricMotifId) ?? 0) + 1);
      }
    }
    assert.ok(historicCount === 1 || historicCount === 2);
    session = {
      ...session,
      rounds: [...session.rounds, { ...round, status: 'confirmed', selected: [] }],
    };
  }

  const counts = Array.from(shownCounts.values());
  assert.ok(Math.min(...counts) >= 2);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
});

test('drawReviewRound prioritizes an unseen historic motif regardless of prior votes', async () => {
  const controller = new AbortController();
  const missingMotif: HistoricMotifId = 'bar-knot';
  const otherMotifs = HISTORIC_MOTIF_IDS.filter((id) => id !== missingMotif);

  // Build two synthetic prior rounds showing the other 5 historic motifs twice each, leaving `bar-knot` at 0.
  const makePriorRound = (roundIdx: number, selectedIndices: readonly number[]): ReviewRound => {
    const cards = Array.from({ length: REVIEW_ROUND_SIZE }, (_, i) => {
      const motif = i < otherMotifs.length ? [otherMotifs[i]] : [];
      return makeSyntheticCard(roundIdx * 20 + i, {
        seed: { version: 'v6', value: `v6:prior-rot-${roundIdx}-${i}` },
        compositionId: `prior-comp-${roundIdx}-${i}`,
        motifIds: motif,
      });
    });
    return {
      id: `prior-round-${roundIdx}`,
      cards,
      selected: selectedIndices.map((idx) => cards[idx].seed.value),
      status: 'confirmed',
    };
  };

  const sessionNoVotes: ReviewSession = {
    ...createEmptyReviewSession(),
    rounds: [makePriorRound(0, []), makePriorRound(1, [])],
  };
  const sessionAllVotes: ReviewSession = {
    ...createEmptyReviewSession(),
    rounds: [
      makePriorRound(0, [0, 1, 2, 3, 4, 5, 6, 7, 8]),
      makePriorRound(1, [0, 1, 2, 3, 4, 5, 6, 7, 8]),
    ],
  };

  // First random() call (< 0.5) requests 1 historic card; rest drives deterministic shuffle.
  const makeRollOneRandom = () => {
    let first = true;
    const rng = makeDeterministicRandom(77);
    return () => {
      if (first) {
        first = false;
        return 0.1;
      }
      return rng();
    };
  };

  const roundA = await drawReviewRound(sessionNoVotes, controller.signal, {
    createSeed: makeDeterministicV6SeedFactory('vote-indep-v6'),
    createHistoricSeed: makeDeterministicV7SeedFactory('vote-indep-v7'),
    random: makeRollOneRandom(),
  });
  const roundB = await drawReviewRound(sessionAllVotes, controller.signal, {
    createSeed: makeDeterministicV6SeedFactory('vote-indep-v6'),
    createHistoricSeed: makeDeterministicV7SeedFactory('vote-indep-v7'),
    random: makeRollOneRandom(),
  });

  // Rotation depends strictly on shown counts, never on user votes.
  assert.deepEqual(
    roundA.cards.map((c) => c.seed.value),
    roundB.cards.map((c) => c.seed.value),
  );
  assert.deepEqual(
    roundA.cards.map((c) => c.svgHash),
    roundB.cards.map((c) => c.svgHash),
  );

  const historicCards = roundA.cards.filter((c) => c.seed.version === 'v7');
  assert.equal(historicCards.length, 1);
  assert.deepEqual(historicCards[0].motifIds, [missingMotif]);
});

test('drawReviewRound falls back gracefully to normal v6 cards when historic candidates run short', async () => {
  const controller = new AbortController();
  const session = createEmptyReviewSession();

  // Mock generateV7 to always return a 0-symbol geometric flag (ineligible for historic single-motif slot).
  const unavailableHistoric: typeof generateHistoricFlag = async (_seed, size) => ({
    flag: {
      size,
      layers: [{ kind: 'rect', box: { x: 0, y: 0, width: size.width, height: size.height }, fill: '#112233' }],
    },
    compositionFamily: 'divided',
    compositionId: 'divided-empty-mock',
    motifIds: [],
    motifFamily: null,
    visualSignature: {
      fieldSamples: Array.from({ length: 24 * 16 }, () => '#112233'),
      motifs: [],
    },
  });

  const round = await drawReviewRound(session, controller.signal, {
    createSeed: makeDeterministicV6SeedFactory('fallback-v6'),
    createHistoricSeed: makeDeterministicV7SeedFactory('fallback-v7'),
    generateV7: unavailableHistoric,
    maxHistoricCandidates: 6,
    random: makeDeterministicRandom(13),
  });

  assert.equal(round.cards.length, REVIEW_ROUND_SIZE);
  assert.ok(round.cards.every((card) => card.seed.version === 'v6'));
  assert.equal((await verifyDraftRound(round, controller.signal)).ok, true);
});

test('mixed v4/v5/v6/v7/v8 session restores v8 draft with identical SVG & selection, confirms Keep none, and upgrades generatorRevision', async () => {
  const controller = new AbortController();
  const mock = createMockIndexedDB();
  const dbName = 'test-mixed-v8-review-db';
  const storeA = createReviewStore({ indexedDB: mock.indexedDB, dbName });
  const storeB = createReviewStore({ indexedDB: mock.indexedDB, dbName });

  // Seed legacy v4, v5, v6, and v7 rounds into the store, simulating a session upgraded across editions.
  let v4Idx = 0;
  const v4Round = await drawReviewRound(createEmptyReviewSession(), controller.signal, {
    createSeed: () => ({ version: 'v4', value: `v4:mixed-${v4Idx++}` }),
    random: makeDeterministicRandom(101),
  });
  const v4Confirmed: ReviewRound = {
    ...v4Round,
    status: 'confirmed',
    selected: [v4Round.cards[0].seed.value, v4Round.cards[1].seed.value],
  };

  let session: ReviewSession = {
    ...createEmptyReviewSession(),
    generatorRevision: 'v4-1',
    rounds: [v4Confirmed],
  };

  let v5Idx = 0;
  const v5Round = await drawReviewRound(session, controller.signal, {
    createSeed: () => ({ version: 'v5', value: `v5:mixed-${v5Idx++}` }),
    random: makeDeterministicRandom(102),
  });
  const v5Confirmed: ReviewRound = {
    ...v5Round,
    status: 'confirmed',
    selected: [v5Round.cards[2].seed.value],
  };
  session = { ...session, generatorRevision: 'v5-1', rounds: [...session.rounds, v5Confirmed] };

  let v6Idx = 0;
  const v6Round = await drawReviewRound(session, controller.signal, {
    createSeed: () => ({ version: 'v6', value: `v6:mixed-${v6Idx++}` }),
    random: makeDeterministicRandom(103),
  });
  const v6Confirmed: ReviewRound = {
    ...v6Round,
    status: 'confirmed',
    selected: [], // Keep none
  };
  session = { ...session, generatorRevision: 'v6-1', rounds: [...session.rounds, v6Confirmed] };

  const v7Round = await drawReviewRound(session, controller.signal, {
    createSeed: makeDeterministicV6SeedFactory('mixed-v7-base'),
    createHistoricSeed: makeDeterministicV7SeedFactory('mixed-v7-hist'),
    random: makeDeterministicRandom(104),
  });
  const historicCard = v7Round.cards.find((card) => card.seed.version === 'v7');
  assert.ok(historicCard, 'Expected historic v7 card in legacy v7 round');
  const v7Confirmed: ReviewRound = {
    ...v7Round,
    status: 'confirmed',
    selected: [historicCard.seed.value],
  };
  session = { ...session, generatorRevision: 'v7-1', rounds: [...session.rounds, v7Confirmed] };

  // Persist the prior v4, v5, v6, v7 rounds into IndexedDB.
  await storeA.saveReviewRound(v4Confirmed);
  await storeA.saveReviewRound(v5Confirmed);
  await storeA.saveReviewRound(v6Confirmed);
  await storeA.saveReviewRound(v7Confirmed);

  // Draw a new default v8 round and save as open draft with a v8 card selected.
  const v8DraftBase = await drawReviewRound(session, controller.signal, {
    random: makeDeterministicRandom(105),
  });
  assert.ok(v8DraftBase.cards.every((card) => card.seed.version === 'v8'));
  const targetV8Card = v8DraftBase.cards[0];

  const v8DraftWithSelection: ReviewRound = {
    ...v8DraftBase,
    status: 'draft',
    selected: [targetV8Card.seed.value],
  };
  await storeA.saveReviewRound(v8DraftWithSelection);

  // Restore from a fresh store instance (simulating page reload / new tab).
  const restoredSession = await storeB.loadReviewSession();
  assert.equal(restoredSession.generatorRevision, REVIEW_GENERATOR_REVISION);
  assert.equal(restoredSession.rounds.length, 5);
  assert.equal(countApprovedFlags(restoredSession), 4); // 2 from v4 + 1 from v5 + 0 from v6 + 1 from v7; draft excluded

  const restoredDraft = restoredSession.rounds[4];
  assert.equal(restoredDraft.status, 'draft');
  assert.deepEqual(restoredDraft.selected, [targetV8Card.seed.value]);

  const verifiedDraft = await verifyDraftRound(restoredDraft, controller.signal);
  assert.equal(verifiedDraft.ok, true);
  const directDesign = await generateModernFlag(targetV8Card.seed, CANONICAL_SIZE);
  const directSvg = renderFlagSvg(directDesign.flag, flagSymbols);
  assert.equal(verifiedDraft.svgs[0], directSvg);

  // Confirm the draft round as Keep none (0 selections) and verify persistence + JSON export validation.
  const confirmedKeepNone: ReviewRound = {
    ...restoredDraft,
    status: 'confirmed',
    selected: [],
  };
  const afterKeepNone = await storeB.saveReviewRound(confirmedKeepNone);
  assert.equal(afterKeepNone.rounds[4].status, 'confirmed');
  assert.deepEqual(afterKeepNone.rounds[4].selected, []);
  assert.equal(countApprovedFlags(afterKeepNone), 4);

  // Verify every earlier round (v4, v5, v6, v7) still replays cleanly and exported JSON passes strict validation.
  for (let i = 0; i < 4; i++) {
    assert.equal((await verifyDraftRound(afterKeepNone.rounds[i], controller.signal)).ok, true);
  }

  const exportedText = await exportReview(afterKeepNone).text();
  const validated = validateReviewSessionJson(JSON.parse(exportedText));
  assert.equal(validated.ok, true);
  if (validated.ok) {
    assert.deepEqual(validated.session, afterKeepNone);
  }
});
