import assert from 'node:assert/strict';
import test from 'node:test';
import { generateFlagBatch } from '../src/flags/batch.ts';
import { generateFlagV5, generateModernFlag } from '../src/flags/generate-v5.ts';
import { createEmptyReviewSession, drawReviewRound, validateReviewSessionJson, verifyDraftRound } from '../src/flags/preferences/review.ts';
import { parseSeed } from '../src/flags/seed.ts';
import { similarStructure, structureKey } from '../src/flags/structure.ts';
import { gradeField } from '../src/flags/v5/field.ts';
import { matchesNationalPattern } from '../src/flags/v4/national-patterns.ts';
import type { V4VisualSignature } from '../src/flags/v4/quality.ts';

const size = { width: 768, height: 512 };
const signal = new AbortController().signal;

test('a five-emblem ring stays the same structure after recoloring, changing the emblem or jittering the field edge', () => {
  const motifs: V4VisualSignature['motifs'] = Array.from({ length: 5 }, (_, i) => ({
    id: 'star', fill: '#ffffff', box: {
      x: 0.45 + 0.24 * Math.cos(i * 2 * Math.PI / 5),
      y: 0.45 + 0.24 * Math.sin(i * 2 * Math.PI / 5), width: 0.1, height: 0.1,
    },
  }));
  const fieldSamples = Array.from({ length: 384 }, (_, i) => i % 24 < 12 ? '#455623' : '#ffffff');
  const original = structureKey({ fieldSamples, motifs });
  const alternate = structureKey({
    fieldSamples: fieldSamples.map((_, i) => i % 24 < 13 ? '#ffffff' : '#101062'),
    motifs: motifs.map(m => ({ ...m, id: 'anchor', fill: '#101062' })),
  });
  assert.ok(similarStructure(original, alternate));
  assert.ok(!similarStructure(original, structureKey({ fieldSamples, motifs: motifs.slice(0, 1) })));
});

test('grade rejects low-contrast boundaries, tiny disconnected marks and a flat field', () => {
  const fields = Array.from({ length: 384 }, (_, i) => i % 24 < 8 ? '#033926' : '#ffebbd');
  assert.notEqual(gradeField(fields), null);
  const withFleck = [...fields];
  withFleck[23] = fields[0];
  assert.equal(gradeField(withFleck), null);
  assert.equal(gradeField(fields.map(c => c === fields[0] ? '#303030' : '#333333')), null);
  assert.equal(gradeField(fields.map(() => fields[0])), null);
});

test('review can continue a v4 session for 30 new rounds with structurally distinct cards and zero picks', async () => {
  let index = 0;
  let session = createEmptyReviewSession();
  const old = await drawReviewRound(session, signal, {
    createSeed: () => ({ version: 'v4', value: 'v4:saved-' + index++ }),
  });
  const previous = { ...old, status: 'confirmed' as const, selected: [old.cards[0].seed.value] };
  session = { ...session, generatorRevision: 'v4-1', rounds: [previous] };
  const ids = new Set<string>();
  index = 0;
  for (let i = 0; i < 30; i++) {
    const round = await drawReviewRound(session, signal, {
      createSeed: () => ({ version: 'v5', value: 'v5:review-study-' + index++ }),
    });
    const emblems = round.cards.flatMap(card => card.motifIds);
    assert.equal(new Set(emblems).size, emblems.length);
    const recent = session.rounds.slice(-2).flatMap(r => r.cards);
    for (const card of round.cards) {
      assert.ok(card.structure);
      assert.ok(!recent.some(oldCard => oldCard.compositionId === card.compositionId ||
        (oldCard.structure && similarStructure(card.structure!, oldCard.structure))));
      recent.push(card);
      ids.add(card.compositionId);
    }
    if (i === 0) assert.ok((await verifyDraftRound(round)).ok);
    session = { ...session, rounds: [...session.rounds, { ...round, status: 'confirmed' }] };
  }
  assert.ok(ids.size >= 70, 'Proportions, paint and emblem IDs must not inflate this count');
  assert.ok((await verifyDraftRound(old)).ok);
  assert.deepEqual(validateReviewSessionJson(JSON.parse(JSON.stringify(session))), { ok: true, session });
});

test('v5 seeds replay a standalone batch item at varied sizes and pass visible field checks', async () => {
  const rootSeed = { version: 'v5' as const, value: 'v5:keep-me' };
  const collect = async (count: number) => {
    const cards = [];
    for await (const card of generateFlagBatch({ rootSeed, count, size }, () => {
      throw Error('Unexpected legacy renderer');
    })) cards.push(card);
    return cards;
  };
  const batch = await collect(10);
  assert.deepEqual(batch.slice(0, 4), await collect(4));
  for (const card of batch) {
    const parsed = parseSeed(card.seedLabel);
    assert.ok(parsed.ok && parsed.seed.version === 'v5');
    const original = await generateModernFlag(parsed.seed, size);
    assert.notEqual(gradeField(original.visualSignature.fieldSamples), null);
    assert.ok(!matchesNationalPattern(original.visualSignature));
    for (const otherSize of [{ width: 192, height: 768 }, { width: 768, height: 192 }]) {
      const other = await generateFlagV5(parsed.seed, otherSize);
      assert.equal(other.compositionId, original.compositionId);
      assert.deepEqual(other.visualSignature, original.visualSignature);
      for (const layer of other.flag.layers) {
        if (layer.kind !== 'symbol') continue;
        assert.ok(layer.box.x >= 0 && layer.box.y >= 0);
        assert.ok(layer.box.x + layer.box.width <= otherSize.width);
        assert.ok(layer.box.y + layer.box.height <= otherSize.height);
      }
    }
  }
});
