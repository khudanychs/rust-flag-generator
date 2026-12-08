import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { createReviewStore, exportReview } from '../src/app/review-store.ts';
import { deriveFabricSeed } from '../src/app/useFlagWorker.ts';
import { generateFlag } from '../src/flags/generate.ts';
import { generateFlagV3 } from '../src/flags/generate-v3.ts';
import { generateFlagV4 } from '../src/flags/generate-v4.ts';
import { generateFlagV5 } from '../src/flags/generate-v5.ts';
import { generateFlagV6, generateModernFlag } from '../src/flags/generate-v6.ts';
import { generateHistoricFlag } from '../src/flags/generate-v7.ts';
import { generateFlagV8, V8_RESERVE_SEEDS } from '../src/flags/generate-v8.ts';
import {
  extractPreferenceFeatures,
  fitPreferences,
  scorePreference,
} from '../src/flags/preferences/ranking.ts';
import {
  countApprovedFlags,
  createEmptyReviewSession,
  hashSvg,
  REVIEW_GENERATOR_REVISION,
  REVIEW_ROUND_SIZE,
  validateReviewSessionJson,
  verifyDraftRound,
  type ReviewCard,
  type ReviewRound,
  type ReviewSession,
} from '../src/flags/preferences/review.ts';
import { renderFlagSvg, renderLegacyDesign } from '../src/flags/render.ts';
import {
  createRandomSeed,
  parseSeed,
  seedState,
  type ModernSeed,
  type V8Seed,
} from '../src/flags/seed.ts';
import { structureKey } from '../src/flags/structure.ts';
import { flagSymbols, legacyMotifIds, motifCatalog } from '../src/flags/symbols.ts';
import type { FlagSize, LegacyLayout, SymbolId } from '../src/flags/types.ts';
import { APPROVED_SYMBOL_IDS, isApprovedSymbolId } from '../src/flags/v8/catalog.ts';

interface WasmModule {
  initSync?: (arg: { module: BufferSource }) => unknown;
  default: (arg?: { module_or_path: BufferSource }) => Promise<unknown>;
  describe_layout: (seed: number) => string;
}

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const pkgDir = path.resolve(testsDir, '../src/pkg');

const SIZE_3_2: FlagSize = { width: 768, height: 512 };
const SIZE_1_4: FlagSize = { width: 192, height: 768 };
const SIZE_4_1: FlagSize = { width: 768, height: 192 };

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

let wasmPromise: Promise<WasmModule> | null = null;
async function loadWasm(): Promise<WasmModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const jsPath = path.join(pkgDir, 'flag_processor.js');
      const wasmPath = path.join(pkgDir, 'flag_processor_bg.wasm');
      const mod = (await import(jsPath)) as WasmModule;
      const wasmBytes = fs.readFileSync(wasmPath);
      if (typeof mod.initSync === 'function') {
        mod.initSync({ module: wasmBytes });
      } else {
        await mod.default({ module_or_path: wasmBytes });
      }
      return mod;
    })();
  }
  return wasmPromise;
}

/**
 * Isolated in-memory transactional IDBFactory for mixed v4–v8 review persistence tests.
 */
function createIsolatedIndexedDB(): IDBFactory {
  interface DbState {
    version: number;
    stores: Map<string, Map<IDBValidKey, unknown>>;
    rwQueue: Promise<void>;
  }
  const databases = new Map<string, DbState>();

  const makeDomStringList = (names: Iterable<string>): DOMStringList => {
    const arr = Array.from(names);
    return {
      length: arr.length,
      contains: (name: string) => arr.includes(name),
      item: (index: number) => arr[index] ?? null,
      [Symbol.iterator]: () => arr[Symbol.iterator](),
    } as unknown as DOMStringList;
  };

  return {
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
          state = { version: 0, stores: new Map(), rwQueue: Promise.resolve() };
          databases.set(name, state);
        }
        const dbState = state;
        const db = {
          name,
          version,
          get objectStoreNames() {
            return makeDomStringList(dbState.stores.keys());
          },
          onversionchange: null,
          onclose: null,
          close() {},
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
            let workingCopy: Map<IDBValidKey, unknown> | null = null;

            const scheduleFinish = () => {
              const runTx = async () => {
                const liveStore = dbState.stores.get(targetName);
                if (!liveStore) {
                  tx.error = new DOMException(`Store "${targetName}" not found.`, 'NotFoundError');
                  tx.onerror?.(new Event('error'));
                  return;
                }
                workingCopy = new Map<IDBValidKey, unknown>();
                for (const [k, v] of liveStore.entries()) {
                  workingCopy.set(k, structuredClone(v));
                }
                while (ops.length > 0) {
                  ops.shift()?.();
                }
                if (mode === 'readwrite') {
                  dbState.stores.set(targetName, workingCopy);
                }
                tx.oncomplete?.(new Event('complete'));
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
                  } = { result: undefined, error: null, onsuccess: null, onerror: null };
                  ops.push(() => {
                    req.result = structuredClone(workingCopy?.get(key));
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
                  } = { result: undefined, error: null, onsuccess: null, onerror: null };
                  ops.push(() => {
                    workingCopy?.set(key as IDBValidKey, structuredClone(value));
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
}

async function buildRealReviewCard(seed: ModernSeed): Promise<ReviewCard> {
  const design = await generateModernFlag(seed, SIZE_3_2);
  const svg = renderFlagSvg(design.flag, flagSymbols);
  const svgHash = await hashSvg(svg);
  const features = extractPreferenceFeatures(design);
  return {
    seed,
    structure: structureKey(design.visualSignature),
    svgHash,
    compositionId: design.compositionId,
    motifIds: [...design.motifIds],
    features,
  };
}

async function buildRealReviewRound(
  id: string,
  version: ModernSeed['version'],
  prefix: string,
  seenSeeds: Set<string>,
  seenHashes: Set<string>,
  requiredLeadSeeds: readonly ModernSeed[] = [],
): Promise<ReviewRound> {
  const cards: ReviewCard[] = [];

  for (const leadSeed of requiredLeadSeeds) {
    const card = await buildRealReviewCard(leadSeed);
    assert.equal(seenSeeds.has(card.seed.value), false, `Lead seed already used: ${card.seed.value}`);
    assert.equal(seenHashes.has(card.svgHash), false, `Lead hash already used: ${card.svgHash}`);
    seenSeeds.add(card.seed.value);
    seenHashes.add(card.svgHash);
    cards.push(card);
  }

  let idx = 1;
  while (cards.length < REVIEW_ROUND_SIZE) {
    const value = `${version}:${prefix}-${idx++}`;
    if (seenSeeds.has(value)) continue;
    const seed = { version, value } as ModernSeed;
    const card = await buildRealReviewCard(seed);
    if (seenHashes.has(card.svgHash)) continue;
    seenSeeds.add(card.seed.value);
    seenHashes.add(card.svgHash);
    cards.push(card);
  }

  return {
    id,
    cards,
    selected: [],
    status: 'draft',
  };
}

test('v8 seed parsing, normalization, bounds, random seed creation, hashing, and fabric seed namespaces stay isolated', async () => {
  // Trim + NFC normalization.
  const parsed = parseSeed('  v8:e\u0301cu-replay  ');
  assert.deepEqual(parsed, {
    ok: true,
    seed: { version: 'v8', value: 'v8:\u00e9cu-replay' },
  });

  // Empty & UTF-8 byte boundary checks (untruncated error message).
  assert.equal(parseSeed('v8:').ok, false);
  assert.equal(parseSeed('v8:' + 'a'.repeat(256)).ok, true);
  const overAscii = 'v8:' + 'a'.repeat(257);
  const overAsciiRes = parseSeed(overAscii);
  assert.equal(overAsciiRes.ok, false);
  if (!overAsciiRes.ok) {
    assert.ok(overAsciiRes.error.includes(overAscii), 'Oversized v8 error must not truncate input');
  }
  assert.equal(parseSeed('v8:' + 'č'.repeat(128)).ok, true);
  assert.equal(parseSeed('v8:' + 'č'.repeat(129)).ok, false);

  // createRandomSeed() default remains v2 while 'v8' produces a 128-bit v8 seed.
  assert.match(createRandomSeed(), /^v2:[0-9a-f]{32}$/);
  assert.match(createRandomSeed('v8'), /^v8:[0-9a-f]{32}$/);

  // seedState isolates v8 from v2..v7 and normalizes missing prefix consistently.
  const stateV8Prefixed = await seedState({ version: 'v8', value: 'v8:same-token' });
  const stateV8Bare = await seedState({ version: 'v8', value: 'same-token' });
  assert.deepEqual(stateV8Prefixed, stateV8Bare);

  for (const prevVersion of ['v2', 'v3', 'v4', 'v5', 'v6', 'v7'] as const) {
    const prevState = await seedState({ version: prevVersion, value: `${prevVersion}:same-token` });
    assert.notDeepEqual(stateV8Prefixed, prevState, `seedState must isolate v8 from ${prevVersion}`);
  }

  // deriveFabricSeed isolates v8 from v1..v7 and is deterministic.
  const fabV8 = deriveFabricSeed({ version: 'v8', value: 'v8:same-token' });
  assert.equal(fabV8, deriveFabricSeed({ version: 'v8', value: 'v8:same-token' }));
  assert.equal(fabV8, deriveFabricSeed({ version: 'v8', value: 'same-token' }));
  assert.notEqual(fabV8, deriveFabricSeed({ version: 'v1', value: 42 }));
  for (const prevVersion of ['v2', 'v3', 'v4', 'v5', 'v6', 'v7'] as const) {
    const prevFab = deriveFabricSeed({ version: prevVersion, value: `${prevVersion}:same-token` });
    assert.notEqual(fabV8, prevFab, `deriveFabricSeed must isolate v8 from ${prevVersion}`);
  }
});

test('v8 seeds replay deterministically via generateFlagV8 and generateModernFlag across sizes and only emit approved symbols', async () => {
  const sampleSeeds: readonly V8Seed[] = [
    V8_RESERVE_SEEDS[0],
    V8_RESERVE_SEEDS[5],
    { version: 'v8', value: 'v8:replay-check-1' },
    { version: 'v8', value: 'v8:replay-check-2' },
    { version: 'v8', value: 'v8:replay-check-3' },
  ];

  for (const seed of sampleSeeds) {
    const directDefault = await generateFlagV8(seed, SIZE_3_2);
    const directCandidate = await generateFlagV8(seed, SIZE_3_2, 'candidate');
    const viaModern = await generateModernFlag(seed, SIZE_3_2);

    const svgDefault = renderFlagSvg(directDefault.flag, flagSymbols);
    assert.equal(renderFlagSvg(directCandidate.flag, flagSymbols), svgDefault);
    assert.equal(renderFlagSvg(viaModern.flag, flagSymbols), svgDefault);

    for (const motifId of directDefault.motifIds) {
      assert.equal(
        isApprovedSymbolId(motifId),
        true,
        `v8 seed ${seed.value} emitted non-approved symbol ${motifId}`,
      );
    }

    for (const altSize of [SIZE_1_4, SIZE_4_1]) {
      const altModern = await generateModernFlag(seed, altSize);
      const altDirect = await generateFlagV8(seed, altSize);
      assert.equal(
        renderFlagSvg(altModern.flag, flagSymbols),
        renderFlagSvg(altDirect.flag, flagSymbols),
      );
      assert.equal(altModern.compositionId, directDefault.compositionId);
      assert.equal(altModern.compositionFamily, directDefault.compositionFamily);
      assert.deepEqual(altModern.motifIds, directDefault.motifIds);
      assert.deepEqual(altModern.visualSignature, directDefault.visualSignature);
    }
  }
});

test('legacy v1-v7 seeds remain bit-deterministic including removed symbols, and all 130 /symbols archive IDs stay intact', async () => {
  // 1. /symbols archive keeps all 130 IDs untouched (124 legacy + 6 historic, 64 approved + 66 removed).
  const allCatalogIds = Object.keys(motifCatalog) as SymbolId[];
  assert.equal(allCatalogIds.length, 130);
  assert.equal(Object.keys(flagSymbols).length, 130);
  assert.equal(legacyMotifIds.length, 124);
  assert.equal(APPROVED_SYMBOL_IDS.length, 64);

  const removedIds = allCatalogIds.filter((id) => !isApprovedSymbolId(id));
  assert.equal(removedIds.length, 66);
  for (const id of removedIds) {
    assert.ok(flagSymbols[id], `Removed archive symbol ${id} must remain renderable in flagSymbols`);
    assert.ok(flagSymbols[id].paths.length > 0);
  }

  // 2. v1 legacy WASM fingerprints.
  const wasm = await loadWasm();
  const v1Fingerprints: Readonly<Record<number, string>> = {
    2: '89f1e782ef4551a627f575663ed7b9e0d7cb434573adebe3c216b94948dd3ddd',
    10: 'cd01a4aef4225e6e3c7207c005b3de3a0b01437ff6574a555b3a359a4ef41fbc',
  };
  for (const [seedStr, expectedHash] of Object.entries(v1Fingerprints)) {
    const layout = JSON.parse(wasm.describe_layout(Number(seedStr))) as LegacyLayout;
    const svg = renderFlagSvg(renderLegacyDesign(layout, SIZE_3_2));
    assert.equal(sha256(svg), expectedHash, `v1 seed ${seedStr} drifted`);
  }

  // 3. v2-v7 legacy seeds containing removed (non-approved) symbols retain exact SVG hashes.
  const legacyRemovedCases: readonly Readonly<{
    seedText: string;
    expectedRemovedSymbol: SymbolId;
    expectedHash: string;
  }>[] = [
    {
      seedText: 'v2:15',
      expectedRemovedSymbol: 'mountain',
      expectedHash: '1b4bad69d3bbe7c5f937b37b41acb4e451d8d35f7d34abf0f8f2166736d05aa2',
    },
    {
      seedText: 'v3:3',
      expectedRemovedSymbol: 'oar',
      expectedHash: '06de66702d292db96042a6bf1cf2188dc8a5b3eddce6cc5fc6636e04ad2270a9',
    },
    {
      seedText: 'v4:removed-check-2',
      expectedRemovedSymbol: 'pine-tree',
      expectedHash: 'd29b7747b667f5be012b3a5c848731e9bd3b6e64dc0f816cd903425996983a9a',
    },
    {
      seedText: 'v5:removed-check-2',
      expectedRemovedSymbol: 'lighthouse',
      expectedHash: '0603bee7cfcf3a0fd4c38e398b1356d7a44b95f2168ce4241c683623385cf26e',
    },
    {
      seedText: 'v6:removed-check-2',
      expectedRemovedSymbol: 'caravel',
      expectedHash: '61229783b652547315e9dfbb20b721920c863f88058b1461bf2df3eeda97e980',
    },
    {
      seedText: 'v7:removed-check-1',
      expectedRemovedSymbol: 'plowshare',
      expectedHash: '7eff56545159b77e374de7ba8ae07dbdb813f559d4ca9fff81ed31b58df1a272',
    },
  ];

  for (const item of legacyRemovedCases) {
    assert.equal(
      isApprovedSymbolId(item.expectedRemovedSymbol),
      false,
      `${item.expectedRemovedSymbol} should be outside the v8 approved 64-symbol set`,
    );

    const parsed = parseSeed(item.seedText);
    assert.equal(parsed.ok, true, `Failed to parse ${item.seedText}`);
    if (!parsed.ok) continue;

    let svg: string;
    let emittedSymbols: SymbolId[];
    if (parsed.seed.version === 'v2') {
      const flag = await generateFlag(parsed.seed, SIZE_3_2);
      emittedSymbols = flag.layers.filter((l) => l.kind === 'symbol').map((l) => l.id);
      svg = renderFlagSvg(flag, flagSymbols);
    } else if (parsed.seed.version === 'v3') {
      const design = await generateFlagV3(parsed.seed, SIZE_3_2);
      emittedSymbols = design.flag.layers.filter((l) => l.kind === 'symbol').map((l) => l.id);
      svg = renderFlagSvg(design.flag, flagSymbols);
    } else if (parsed.seed.version === 'v4') {
      const direct = await generateFlagV4(parsed.seed, SIZE_3_2);
      const viaModern = await generateModernFlag(parsed.seed, SIZE_3_2);
      emittedSymbols = [...direct.motifIds];
      svg = renderFlagSvg(direct.flag, flagSymbols);
      assert.equal(renderFlagSvg(viaModern.flag, flagSymbols), svg);
    } else if (parsed.seed.version === 'v5') {
      const direct = await generateFlagV5(parsed.seed, SIZE_3_2);
      const viaModern = await generateModernFlag(parsed.seed, SIZE_3_2);
      emittedSymbols = [...direct.motifIds];
      svg = renderFlagSvg(direct.flag, flagSymbols);
      assert.equal(renderFlagSvg(viaModern.flag, flagSymbols), svg);
    } else if (parsed.seed.version === 'v6') {
      const direct = await generateFlagV6(parsed.seed, SIZE_3_2);
      const viaModern = await generateModernFlag(parsed.seed, SIZE_3_2);
      emittedSymbols = [...direct.motifIds];
      svg = renderFlagSvg(direct.flag, flagSymbols);
      assert.equal(renderFlagSvg(viaModern.flag, flagSymbols), svg);
    } else if (parsed.seed.version === 'v7') {
      const direct = await generateHistoricFlag(parsed.seed, SIZE_3_2);
      const viaModern = await generateModernFlag(parsed.seed, SIZE_3_2);
      emittedSymbols = [...direct.motifIds];
      svg = renderFlagSvg(direct.flag, flagSymbols);
      assert.equal(renderFlagSvg(viaModern.flag, flagSymbols), svg);
    } else {
      throw new Error(`Unexpected version: ${parsed.seed.version}`);
    }

    assert.ok(
      emittedSymbols.includes(item.expectedRemovedSymbol),
      `${item.seedText} must still emit removed symbol ${item.expectedRemovedSymbol}, got ${emittedSymbols.join(', ')}`,
    );
    assert.equal(sha256(svg), item.expectedHash, `Legacy seed ${item.seedText} SVG hash drifted`);
  }
});

test('isolated mixed v4-v8 review session preserves favorited removed-symbol flags, restores/confirms v8 draft, fits profile, and exports valid JSON', async () => {
  const controller = new AbortController();
  const indexedDB = createIsolatedIndexedDB();
  const dbName = 'isolated-v8-replay-review-db';
  const storeA = createReviewStore({ indexedDB, dbName });
  const storeB = createReviewStore({ indexedDB, dbName });

  const seenSeeds = new Set<string>();
  const seenHashes = new Set<string>();

  // Legacy confirmed rounds spanning v4, v5, v6, v7, each favoring an explicit removed-symbol flag.
  const v4RemovedLead: ModernSeed = { version: 'v4', value: 'v4:removed-check-2' }; // pine-tree
  const v5RemovedLead: ModernSeed = { version: 'v5', value: 'v5:removed-check-2' }; // lighthouse
  const v6RemovedLead: ModernSeed = { version: 'v6', value: 'v6:removed-check-2' }; // caravel
  const v7RemovedLead: ModernSeed = { version: 'v7', value: 'v7:removed-check-1' }; // plowshare

  const v4Round = await buildRealReviewRound('round-legacy-v4', 'v4', 'v8-replay', seenSeeds, seenHashes, [v4RemovedLead]);
  const v5Round = await buildRealReviewRound('round-legacy-v5', 'v5', 'v8-replay', seenSeeds, seenHashes, [v5RemovedLead]);
  const v6Round = await buildRealReviewRound('round-legacy-v6', 'v6', 'v8-replay', seenSeeds, seenHashes, [v6RemovedLead]);
  const v7Round = await buildRealReviewRound('round-legacy-v7', 'v7', 'v8-replay', seenSeeds, seenHashes, [v7RemovedLead]);

  const v4Confirmed: ReviewRound = {
    ...v4Round,
    status: 'confirmed',
    selected: [v4RemovedLead.value, v4Round.cards[2].seed.value],
  };
  const v5Confirmed: ReviewRound = {
    ...v5Round,
    status: 'confirmed',
    selected: [v5RemovedLead.value],
  };
  const v6Confirmed: ReviewRound = {
    ...v6Round,
    status: 'confirmed',
    selected: [v6RemovedLead.value, v6Round.cards[4].seed.value],
  };
  const v7Confirmed: ReviewRound = {
    ...v7Round,
    status: 'confirmed',
    selected: [v7RemovedLead.value],
  };

  // Persist legacy rounds sequentially and verify monotonic revision preservation.
  await storeA.saveReviewRound(v4Confirmed);
  await storeA.saveReviewRound(v5Confirmed);
  await storeA.saveReviewRound(v6Confirmed);
  const afterLegacy = await storeA.saveReviewRound(v7Confirmed);
  assert.equal(afterLegacy.rounds.length, 4);
  assert.equal(countApprovedFlags(afterLegacy), 6);

  // Add an open v8 draft round with partial selections.
  const v8DraftBase = await buildRealReviewRound('round-new-v8-draft', 'v8', 'v8-replay-draft', seenSeeds, seenHashes);
  const v8Draft: ReviewRound = {
    ...v8DraftBase,
    status: 'draft',
    selected: [v8DraftBase.cards[0].seed.value, v8DraftBase.cards[3].seed.value],
  };
  await storeA.saveReviewRound(v8Draft);

  // Restore from a fresh store instance (simulating reload).
  const restored = await storeB.loadReviewSession();
  assert.equal(restored.generatorRevision, REVIEW_GENERATOR_REVISION);
  assert.equal(restored.rounds.length, 5);
  assert.equal(countApprovedFlags(restored), 6); // open draft not counted yet

  // Prior confirmed votes and original hashes (including removed-symbol favorites) are intact.
  assert.deepEqual(restored.rounds[0].selected, v4Confirmed.selected);
  assert.deepEqual(restored.rounds[1].selected, v5Confirmed.selected);
  assert.deepEqual(restored.rounds[2].selected, v6Confirmed.selected);
  assert.deepEqual(restored.rounds[3].selected, v7Confirmed.selected);
  assert.equal(restored.rounds[0].cards[0].svgHash, v4Confirmed.cards[0].svgHash);
  assert.equal(restored.rounds[2].cards[0].svgHash, v6Confirmed.cards[0].svgHash);
  assert.equal(restored.rounds[3].cards[0].svgHash, v7Confirmed.cards[0].svgHash);

  // Every legacy round and the open v8 draft round verify bit-exact SVG hashes via generateModernFlag.
  for (const round of restored.rounds) {
    const verified = await verifyDraftRound(round, controller.signal);
    assert.equal(verified.ok, true, `Round ${round.id} failed verifyDraftRound`);
  }

  // Confirm the restored v8 draft round and verify idempotency against stale draft overwrites.
  const v8Confirmed: ReviewRound = {
    ...restored.rounds[4],
    status: 'confirmed',
    selected: [v8DraftBase.cards[0].seed.value, v8DraftBase.cards[3].seed.value],
  };
  const afterV8Confirm = await storeB.saveReviewRound(v8Confirmed);
  assert.equal(afterV8Confirm.rounds[4].status, 'confirmed');
  assert.deepEqual(afterV8Confirm.rounds[4].selected, v8Confirmed.selected);
  assert.equal(countApprovedFlags(afterV8Confirm), 8);

  const staleAttempt = await storeA.saveReviewRound({
    ...v8Draft,
    status: 'draft',
    selected: [],
  });
  assert.equal(staleAttempt.rounds[4].status, 'confirmed');
  assert.deepEqual(staleAttempt.rounds[4].selected, v8Confirmed.selected);

  // Also add a confirmed Keep none v8 round and confirm revision never downgrades on subsequent legacy writes.
  const v8KeepNoneBase = await buildRealReviewRound('round-new-v8-none', 'v8', 'v8-replay-none', seenSeeds, seenHashes);
  const finalSession = await storeB.saveReviewRound({
    ...v8KeepNoneBase,
    status: 'confirmed',
    selected: [],
  });
  assert.equal(finalSession.generatorRevision, REVIEW_GENERATOR_REVISION);
  assert.equal(countApprovedFlags(finalSession), 8);

  // Personal preference profile fits cleanly across mixed v4-v8 (5 comparable rounds) and scores both
  // older removed-symbol favorites and new v8 flags.
  const prefResult = fitPreferences(finalSession);
  assert.equal(prefResult.comparableRounds, 5);
  assert.ok(prefResult.profile !== null, 'Expected a fitted personal preference profile');
  assert.ok(
    prefResult.heldOutPairAccuracy !== null && Number.isFinite(prefResult.heldOutPairAccuracy),
    'Expected finite held-out pair accuracy across 5 comparable rounds',
  );
  const removedFavScore = scorePreference(prefResult.profile, v6Confirmed.cards[0].features);
  const newV8Score = scorePreference(prefResult.profile, v8Confirmed.cards[0].features);
  assert.ok(Number.isFinite(removedFavScore), 'Removed-symbol favorite must score finitely');
  assert.ok(Number.isFinite(newV8Score), 'New v8 flag must score finitely');

  // Exported JSON round-trips cleanly through strict schema validation.
  const exportedBlob = exportReview(finalSession);
  assert.equal(exportedBlob.type, 'application/json');
  const parsedExport: unknown = JSON.parse(await exportedBlob.text());
  const validated = validateReviewSessionJson(parsedExport);
  assert.equal(validated.ok, true, validated.ok ? undefined : validated.errors.join('; '));
  if (validated.ok) {
    assert.deepEqual(validated.session, finalSession);
  }

  // Malformed v8 seeds are rejected by strict validation.
  const badV8Session: ReviewSession = {
    ...createEmptyReviewSession(),
    rounds: [
      {
        ...v8Confirmed,
        cards: [
          { ...v8Confirmed.cards[0], seed: { version: 'v8', value: 'v8:' } },
          { ...v8Confirmed.cards[1], seed: { version: 'v8', value: 'v7:mismatched' } as unknown as V8Seed },
          ...v8Confirmed.cards.slice(2),
        ],
        selected: [],
      },
    ],
  };
  const badRes = validateReviewSessionJson(badV8Session);
  assert.equal(badRes.ok, false);
  if (!badRes.ok) {
    assert.ok(badRes.errors.length >= 2);
  }
});
