import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { exportReview } from '../src/app/review-store.ts';
import {
  fitPreferences,
  scorePreference,
} from '../src/flags/preferences/ranking.ts';
import {
  countApprovedFlags,
  createEmptyReviewSession,
  drawReviewRound,
  hashSvg,
  type ReviewCard,
  type ReviewRound,
  type ReviewSession,
} from '../src/flags/preferences/review.ts';
import { generateModernFlag } from '../src/flags/generate-v6.ts';
import { extractPreferenceFeatures } from '../src/flags/preferences/ranking.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import type { ModernSeed, V4Seed } from '../src/flags/seed.ts';
import { structureKey } from '../src/flags/structure.ts';
import { flagSymbols } from '../src/flags/symbols.ts';
import { isApprovedSymbolId } from '../src/flags/v8/catalog.ts';

const execFileAsync = promisify(execFile);

const scriptUrl = new URL('../scripts/analyze-flag-preferences.mjs', import.meta.url);
const scriptPath = fileURLToPath(scriptUrl);

type AnalyzeModule = Readonly<{
  analyzeFlagPreferences: (inputJsonPath: string) => Promise<string>;
}>;

const { analyzeFlagPreferences } = (await import(scriptUrl.href)) as AnalyzeModule;

function createDeterministicSeedFactory(prefix: string): () => V4Seed {
  let index = 0;
  return () => {
    index++;
    return { version: 'v4', value: `v4:${prefix}-${index}` };
  };
}

function createDeterministicRandom(): () => number {
  let state = 0x12345678;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

/**
 * Builds a realistic multi-round ReviewSession using the real `drawReviewRound`
 * generator: 6 confirmed mixed rounds (with a consistent preference for
 * motif-free geometric flags plus deliberate counterexamples), 1 uniform
 * confirmed round (0 selected), and 1 open draft round.
 */
async function buildRealisticSession(): Promise<ReviewSession> {
  const createSeed = createDeterministicSeedFactory('export-cli-test');
  const random = createDeterministicRandom();
  const controller = new AbortController();

  let session = createEmptyReviewSession();
  const rounds: ReviewRound[] = [];

  for (let roundIdx = 0; roundIdx < 6; roundIdx++) {
    const draft = await drawReviewRound(session, controller.signal, {
      createSeed,
      random,
    });

    // Prefer geometric (motifCount:none) flags consistently so the model learns a
    // strong signal, while introducing 1 deliberate counterexample on odd rounds.
    const selected: string[] = [];
    let skippedFirstGeometric = false;
    let pickedOneMotif = false;

    for (const card of draft.cards) {
      const isGeometric = (card.features['motifCount:none'] ?? 0) >= 0.5;
      if (isGeometric) {
        if (roundIdx % 2 === 1 && !skippedFirstGeometric) {
          skippedFirstGeometric = true;
          continue;
        }
        selected.push(card.seed.value);
      } else if (roundIdx % 2 === 1 && !pickedOneMotif) {
        pickedOneMotif = true;
        selected.push(card.seed.value);
      }
    }

    const confirmed: ReviewRound = {
      ...draft,
      selected,
      status: 'confirmed',
    };
    rounds.push(confirmed);
    session = { ...session, rounds: [...rounds] };
  }

  // Add one uniform confirmed round (0 selected) to verify it is counted in summary
  // but excluded from comparable mixed rounds.
  const emptyConfirmedDraft = await drawReviewRound(session, controller.signal, {
    createSeed,
    random,
  });
  rounds.push({
    ...emptyConfirmedDraft,
    selected: [],
    status: 'confirmed',
  });
  session = { ...session, rounds: [...rounds] };

  // Add one open draft round to verify it is counted as draft and excluded from training.
  const openDraft = await drawReviewRound(session, controller.signal, {
    createSeed,
    random,
  });
  rounds.push({
    ...openDraft,
    selected: [openDraft.cards[0].seed.value],
    status: 'draft',
  });

  return { ...session, rounds };
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'flag-pref-export-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function parseReportedCardScores(markdown: string): Array<{ seed: string; score: number }> {
  const matches: Array<{ seed: string; score: number }> = [];
  const rowPattern =
    /^\|\s*`(v[4-8]:[^`]+)`\s*\|\s*`[^`]+`\s*\|\s*`[^`]+`\s*\|\s*`[^`]+`\s*\|\s*`([^`]+)`\s*\|$/gm;

  for (const match of markdown.matchAll(rowPattern)) {
    const seed = match[1];
    const score = Number(match[2]);
    assert.ok(Number.isFinite(score), `Expected finite score for ${seed}, got "${match[2]}"`);
    matches.push({ seed, score });
  }
  return matches;
}

describe('flag preference export and CLI analysis', () => {
  it('exports a multi-round session, analyzes it via API & CLI, and matches in-app scores bit-for-bit', async () => {
    const session = await buildRealisticSession();
    const blob = exportReview(session);
    assert.equal(blob.type, 'application/json');
    const exportedJson = await blob.text();

    const inAppResult = fitPreferences(session);
    assert.ok(inAppResult.profile !== null, 'Expected a fitted in-app preference profile');
    const inAppProfile = inAppResult.profile;
    assert.equal(inAppResult.comparableRounds, 6);
    assert.ok(inAppResult.heldOutPairAccuracy !== null);

    const cardBySeed = new Map<string, ReviewCard>();
    for (const round of session.rounds) {
      if (round.status !== 'confirmed') continue;
      for (const card of round.cards) {
        cardBySeed.set(card.seed.value, card);
      }
    }

    await withTempDir(async (dir) => {
      const exportPath = path.join(dir, 'review-export.json');
      await writeFile(exportPath, exportedJson, 'utf8');

      const report = await analyzeFlagPreferences(exportPath);

      // Required report sections and summary metrics.
      assert.match(report, /# Flag Preference Analysis Report/);
      assert.match(report, /## Session Summary/);
      assert.match(report, /`schema=1`, `featureVersion=1`/);
      assert.match(report, /8 total \(7 confirmed, 1 draft, 6 comparable mixed/);
      assert.match(report, new RegExp(`${countApprovedFlags(session)} unique approved seeds`));
      assert.match(report, /## Held-Out Group Cross-Validation/);
      assert.match(report, /## Strongest Personal Preferences/);
      assert.match(report, /## Family Breakdown & Sample Sizes/);
      assert.match(report, /## Counterexamples/);
      assert.match(report, /## Concrete Seeds for Visual Check/);
      assert.match(report, /## Evidence-Backed Suggestions/);
      assert.match(report, /low sample/i);

      // Held-out accuracy matches in-app fitPreferences exactly.
      const accMatch = report.match(
        /Held-Out Pair Accuracy\*\*: \*\*[0-9.]+%\*\* \(`([^`]+)`\)/,
      );
      assert.ok(accMatch, 'Expected exact heldOutPairAccuracy value in report');
      assert.strictEqual(Number(accMatch[1]), inAppResult.heldOutPairAccuracy);

      // Every reported card score in counterexamples and visual-check tables matches
      // scorePreference(inAppResult.profile, card.features) to exact floating-point equality.
      const reportedCards = parseReportedCardScores(report);
      assert.ok(
        reportedCards.length >= 4,
        `Expected at least 4 scored card rows in report, got ${reportedCards.length}`,
      );

      for (const { seed, score } of reportedCards) {
        const card = cardBySeed.get(seed);
        assert.ok(card, `Reported seed ${seed} must exist in confirmed rounds`);
        const expected = scorePreference(inAppProfile, card.features);
        assert.strictEqual(
          score,
          expected,
          `Score mismatch for ${seed}: CLI reported ${score}, in-app computed ${expected}`,
        );
      }

      // CLI subprocess smoke test produces identical output to analyzeFlagPreferences().
      const cli = await execFileAsync(process.execPath, [scriptPath, exportPath], {
        encoding: 'utf8',
      });
      assert.strictEqual(cli.stdout, report);
      assert.strictEqual(cli.stderr, '');
    });
  });

  it('rejects malformed exports with clear validation errors', async () => {
    const validSession = await buildRealisticSession();
    const baseObject = JSON.parse(await exportReview(validSession).text()) as Record<
      string,
      unknown
    >;

    await withTempDir(async (dir) => {
      const writeMutated = async (
        name: string,
        mutate: (draft: Record<string, unknown>) => void,
      ): Promise<string> => {
        const clone = structuredClone(baseObject);
        mutate(clone);
        const filePath = path.join(dir, `${name}.json`);
        await writeFile(filePath, JSON.stringify(clone, null, 2), 'utf8');
        return filePath;
      };

      // 1. Wrong schema version
      const wrongSchemaPath = await writeMutated('wrong-schema', (draft) => {
        draft.schema = 2;
      });
      await assert.rejects(() => analyzeFlagPreferences(wrongSchemaPath), /Expected schema === 1/);

      // 2. Wrong featureVersion
      const wrongFeatureVerPath = await writeMutated('wrong-feature-ver', (draft) => {
        draft.featureVersion = 2;
      });
      await assert.rejects(
        () => analyzeFlagPreferences(wrongFeatureVerPath),
        /Expected featureVersion === 1/,
      );

      // 3. Round with != 9 cards
      const wrongCardCountPath = await writeMutated('wrong-card-count', (draft) => {
        const rounds = draft.rounds as Array<{ cards: unknown[]; selected: string[] }>;
        rounds[0].cards = rounds[0].cards.slice(0, 8);
        rounds[0].selected = [];
      });
      await assert.rejects(
        () => analyzeFlagPreferences(wrongCardCountPath),
        /must contain exactly 9 cards/,
      );

      // 4. Non-numeric feature value
      const badFeaturePath = await writeMutated('bad-feature', (draft) => {
        const rounds = draft.rounds as Array<{
          cards: Array<{ features: Record<string, unknown> }>;
        }>;
        rounds[0].cards[0].features['motifCount:none'] = 'not-a-number';
      });
      await assert.rejects(
        () => analyzeFlagPreferences(badFeaturePath),
        /must be a finite number/,
      );

      // 5. Selection outside the round
      const foreignSelectionPath = await writeMutated('foreign-selection', (draft) => {
        const rounds = draft.rounds as Array<{ selected: string[] }>;
        rounds[0].selected = ['v4:not-in-this-round'];
      });
      await assert.rejects(
        () => analyzeFlagPreferences(foreignSelectionPath),
        /does not belong to rounds\[0\]\.cards/,
      );

      // 6. Duplicate card seed across rounds
      const dupSeedPath = await writeMutated('dup-seed', (draft) => {
        const rounds = draft.rounds as Array<{
          cards: Array<{ seed: { version: string; value: string } }>;
          selected: string[];
        }>;
        rounds[1].cards[0].seed.value = rounds[0].cards[0].seed.value;
        rounds[1].selected = [];
      });
      await assert.rejects(() => analyzeFlagPreferences(dupSeedPath), /Duplicate seed/);

      // 7. Duplicate round ID
      const dupRoundIdPath = await writeMutated('dup-round-id', (draft) => {
        const rounds = draft.rounds as Array<{ id: string }>;
        rounds[1].id = rounds[0].id;
      });
      await assert.rejects(() => analyzeFlagPreferences(dupRoundIdPath), /Duplicate round id/);

      // 8. Malformed v8 seed in export
      const badV8SeedPath = await writeMutated('bad-v8-seed', (draft) => {
        const rounds = draft.rounds as Array<{
          cards: Array<{ seed: { version: string; value: string } }>;
          selected: string[];
        }>;
        rounds[0].cards[0].seed = { version: 'v8', value: 'v8:' };
        rounds[0].selected = [];
      });
      await assert.rejects(
        () => analyzeFlagPreferences(badV8SeedPath),
        /not a valid matching seed/,
      );

      // 9. Invalid JSON syntax
      const invalidJsonPath = path.join(dir, 'broken.json');
      await writeFile(invalidJsonPath, '{ not valid json', 'utf8');
      await assert.rejects(() => analyzeFlagPreferences(invalidJsonPath), /Invalid JSON syntax/);

      // 9. CLI exits non-zero on missing args and invalid export
      await assert.rejects(
        () => execFileAsync(process.execPath, [scriptPath], { encoding: 'utf8' }),
        (err: unknown) => {
          const e = err as { code?: number; stderr?: string };
          return e.code === 1 && typeof e.stderr === 'string' && /Missing input JSON/.test(e.stderr);
        },
      );

      await assert.rejects(
        () => execFileAsync(process.execPath, [scriptPath, wrongSchemaPath], { encoding: 'utf8' }),
        (err: unknown) => {
          const e = err as { code?: number; stderr?: string };
          return (
            e.code === 1 &&
            typeof e.stderr === 'string' &&
            /Review export validation failed/.test(e.stderr)
          );
        },
      );
    });
  });

  it('handles sessions with zero comparable rounds cleanly without NaN', async () => {
    const createSeed = createDeterministicSeedFactory('empty-comparable');
    const random = createDeterministicRandom();
    const controller = new AbortController();

    const emptySession = createEmptyReviewSession();
    const round = await drawReviewRound(emptySession, controller.signal, {
      createSeed,
      random,
    });
    const session: ReviewSession = {
      ...emptySession,
      rounds: [{ ...round, selected: [], status: 'confirmed' }],
    };

    await withTempDir(async (dir) => {
      const filePath = path.join(dir, 'no-comparable.json');
      await writeFile(filePath, await exportReview(session).text(), 'utf8');

      const report = await analyzeFlagPreferences(filePath);
      assert.match(report, /Comparable Rounds\*\*: 0/);
      assert.match(report, /Experimental/);
      assert.doesNotMatch(report, /\bNaN\b/);
    });
  });

  it('exports and analyzes a mixed v4/v5/v6/v7/v8 session with a favorited removed-symbol flag, Keep none, and open v8 draft via API & CLI', async () => {
    const controller = new AbortController();
    const random = createDeterministicRandom();
    let session = createEmptyReviewSession();
    const rounds: ReviewRound[] = [];

    const appendRound = (round: ReviewRound, selected: readonly string[], status: 'confirmed' | 'draft') => {
      rounds.push({ ...round, selected: [...selected], status });
      session = { ...session, rounds: [...rounds] };
    };

    const pickBySingleMotif = (round: ReviewRound, mustInclude?: string): string[] => {
      const picks = new Set(
        round.cards
          .filter((card) => (card.features['motifCount:single'] ?? 0) >= 0.5)
          .map((card) => card.seed.value),
      );
      if (mustInclude) picks.add(mustInclude);
      const list = [...picks];
      return list.length > 0 && list.length < round.cards.length
        ? list
        : [mustInclude ?? round.cards[0].seed.value];
    };

    const makeCard = async (seed: ModernSeed): Promise<ReviewCard> => {
      const design = await generateModernFlag(seed, { width: 768, height: 512 });
      const svg = renderFlagSvg(design.flag, flagSymbols);
      return {
        seed,
        structure: structureKey(design.visualSignature),
        svgHash: await hashSvg(svg),
        compositionId: design.compositionId,
        motifIds: [...design.motifIds],
        features: extractPreferenceFeatures(design),
      };
    };

    // 1. Confirmed v4 round with an older favorited flag carrying a removed symbol (`pine-tree`).
    let v4Idx = 0;
    const v4Round = await drawReviewRound(session, controller.signal, {
      createSeed: () => ({ version: 'v4', value: `v4:mixed-export-${++v4Idx}` }),
      random,
    });
    const removedV4Card = await makeCard({ version: 'v4', value: 'v4:removed-check-2' });
    assert.ok(
      removedV4Card.motifIds.some((id) => !isApprovedSymbolId(id)),
      'Expected legacy v4 card to contain a removed (non-approved) symbol',
    );
    const v4WithRemoved: ReviewRound = {
      ...v4Round,
      cards: [removedV4Card, ...v4Round.cards.slice(1)],
    };
    appendRound(v4WithRemoved, pickBySingleMotif(v4WithRemoved, removedV4Card.seed.value), 'confirmed');

    // 2. Confirmed v5 round
    let v5Idx = 0;
    const v5Round = await drawReviewRound(session, controller.signal, {
      createSeed: () => ({ version: 'v5', value: `v5:mixed-export-${++v5Idx}` }),
      random,
    });
    appendRound(v5Round, pickBySingleMotif(v5Round), 'confirmed');

    // 3. Confirmed v6 round with a favorited removed-symbol flag (`caravel`).
    let v6Idx = 0;
    const v6Round = await drawReviewRound(session, controller.signal, {
      createSeed: () => ({ version: 'v6', value: `v6:mixed-export-${++v6Idx}` }),
      random,
    });
    const removedV6Card = await makeCard({ version: 'v6', value: 'v6:removed-check-2' });
    assert.ok(removedV6Card.motifIds.some((id) => !isApprovedSymbolId(id)));
    const v6WithRemoved: ReviewRound = {
      ...v6Round,
      cards: [removedV6Card, ...v6Round.cards.slice(1)],
    };
    appendRound(v6WithRemoved, pickBySingleMotif(v6WithRemoved, removedV6Card.seed.value), 'confirmed');

    // 4. Confirmed v7 historic round (including removed historic symbol `plowshare`).
    let v7Idx = 0;
    const v7Base = await drawReviewRound(session, controller.signal, {
      createSeed: () => ({ version: 'v6', value: `v6:mixed-v7-host-${++v7Idx}` }),
      createHistoricSeed: () => ({ version: 'v7', value: `v7:mixed-export-${++v7Idx}` }),
      random,
    });
    const removedV7Card = await makeCard({ version: 'v7', value: 'v7:removed-check-1' });
    assert.ok(removedV7Card.motifIds.some((id) => !isApprovedSymbolId(id)));
    const v7Round: ReviewRound = {
      ...v7Base,
      cards: [removedV7Card, ...v7Base.cards.slice(1)],
    };
    appendRound(v7Round, pickBySingleMotif(v7Round, removedV7Card.seed.value), 'confirmed');

    // 5-6. Confirmed default v8 rounds
    for (let i = 0; i < 2; i++) {
      const defaultV8Round = await drawReviewRound(session, controller.signal, { random });
      assert.ok(
        defaultV8Round.cards.every((card) => card.seed.version === 'v8'),
        'Expected default drawReviewRound to emit v8 cards',
      );
      appendRound(defaultV8Round, pickBySingleMotif(defaultV8Round), 'confirmed');
    }

    // 7. Confirmed Keep none v8 round
    const keepNoneRound = await drawReviewRound(session, controller.signal, { random });
    assert.ok(keepNoneRound.cards.every((card) => card.seed.version === 'v8'));
    appendRound(keepNoneRound, [], 'confirmed');

    // 8. Open v8 draft round
    const openDraftRound = await drawReviewRound(session, controller.signal, { random });
    assert.ok(openDraftRound.cards.every((card) => card.seed.version === 'v8'));
    appendRound(openDraftRound, [openDraftRound.cards[0].seed.value], 'draft');

    const exportedJson = await exportReview(session).text();
    const inAppResult = fitPreferences(session);
    assert.ok(inAppResult.profile !== null);
    assert.equal(inAppResult.comparableRounds, 6);
    assert.ok(inAppResult.heldOutPairAccuracy !== null);

    const cardBySeed = new Map<string, ReviewCard>();
    for (const round of session.rounds) {
      if (round.status !== 'confirmed') continue;
      for (const card of round.cards) {
        cardBySeed.set(card.seed.value, card);
      }
    }

    await withTempDir(async (dir) => {
      const exportPath = path.join(dir, 'mixed-v8-review-export.json');
      await writeFile(exportPath, exportedJson, 'utf8');

      const report = await analyzeFlagPreferences(exportPath);
      assert.match(report, /8 total \(7 confirmed, 1 draft, 6 comparable mixed, 1 all-unselected confirmed/);
      assert.match(report, new RegExp(`${countApprovedFlags(session)} unique approved seeds`));
      assert.doesNotMatch(report, /\bNaN\b/);

      const accMatch = report.match(
        /Held-Out Pair Accuracy\*\*: \*\*[0-9.]+%\*\* \(`([^`]+)`\)/,
      );
      assert.ok(accMatch);
      assert.strictEqual(Number(accMatch[1]), inAppResult.heldOutPairAccuracy);

      const reportedCards = parseReportedCardScores(report);
      assert.ok(reportedCards.length >= 4);
      for (const { seed, score } of reportedCards) {
        const card = cardBySeed.get(seed);
        assert.ok(card, `Reported seed ${seed} must belong to confirmed rounds`);
        assert.strictEqual(score, scorePreference(inAppResult.profile!, card.features));
      }

      const cli = await execFileAsync(process.execPath, [scriptPath, exportPath], {
        encoding: 'utf8',
      });
      assert.strictEqual(cli.stdout, report);
      assert.strictEqual(cli.stderr, '');
    });
  });
});
