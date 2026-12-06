import { generateFlagV4, type V4Design } from './generate-v4.ts';
import { createRng, seedState, type V4Seed, type V5Seed } from './seed.ts';
import { motifCatalog } from './symbols.ts';
import type { FlagSize, SymbolId } from './types.ts';
import { matchesNationalPattern } from './v4/national-patterns.ts';
import { createVisualSignature } from './v4/quality.ts';
import { CIVIC_EMBLEMS, gradeField, hasRestrainedFields, inspectField, realizeField, sampleField, type FieldProposal, type EmblemSlot } from './v5/field.ts';

const CANONICAL = { width: 768, height: 512 };
const RESERVE_FIELDS: readonly FieldProposal[] = ['#124636', '#233963', '#781d32'].map(ink => ({
  field: { size: { width: 3, height: 2 }, layers: [
    { kind: 'rect', box: { x: 0, y: 0, width: 3, height: 2 }, fill: '#fff9e8' },
    { kind: 'polygon', points: [[0, 0], [1.32, 1], [0, 2]], fill: '#af7a18' },
    { kind: 'polygon', points: [[0, 0.13], [1.12, 1], [0, 1.87]], fill: ink },
  ] }, family: 'wedge', id: 'reserve/edged-pennant', emblem: null, palette: [ink, '#fff9e8', '#af7a18'],
}));

const civicMotifs = new Set<SymbolId>(CIVIC_EMBLEMS);

type Candidate = {
  proposal: FieldProposal;
  slot: EmblemSlot | null;
  score: number;
  signature: V4Design['visualSignature'];
};

export async function generateFlagV5(seed: V5Seed, size: FlagSize): Promise<V4Design> {
  if (seed.version !== 'v5') throw new TypeError('generateFlagV5 requires a v5 seed.');
  if (![size.width, size.height].every(n => Number.isFinite(n) && n > 0)) {
    throw new RangeError('Flag dimensions must be finite and positive.');
  }
  const normalized = seed.value.startsWith('v5:') ? seed.value : 'v5:' + seed.value;
  const rng = createRng(await seedState(seed));
  // Retain a smaller classical stream for crosses, saltires and integrated emblems.
  // Grade it on the same visible field and restrict repeated charges in this edition.
  if (rng.chance(0.25)) {
    for (let i = 0; i < 4; i++) {
      const classicSeed = { version: 'v4' as const, value: 'v4:classic:' + i + ':' + normalized };
      const design = await generateFlagV4(classicSeed, size);
      if (design.visualSignature.motifs.length <= 1 && design.motifIds.every(id => civicMotifs.has(id))
          && hasRestrainedFields(design.visualSignature.fieldSamples)
          && gradeField(design.visualSignature.fieldSamples) !== null) return design;
    }
  }

  const withEmblem = rng.chance(0.53);
  let best: Candidate | null = null;
  for (let i = 0, accepted = 0; i < 32 && accepted < 4; i++) {
    const proposal = sampleField(rng, withEmblem);
    const grade = inspectField(proposal);
    if (!grade) continue;
    const signature = createVisualSignature(realizeField(proposal, grade.slot, CANONICAL));
    if (matchesNationalPattern(signature)) continue;
    accepted++;
    if (!best || grade.score > best.score) best = { proposal, ...grade, signature };
  }
  if (!best) {
    const proposal = rng.pick(RESERVE_FIELDS);
    const signature = createVisualSignature(realizeField(proposal, null, CANONICAL));
    best = { proposal, slot: null, score: 0, signature };
  }
  const { proposal, slot, signature } = best;
  return {
    flag: realizeField(proposal, slot, size), visualSignature: signature,
    compositionId: proposal.id, compositionFamily: proposal.family,
    motifIds: proposal.emblem ? [proposal.emblem] : [],
    motifFamily: proposal.emblem ? motifCatalog[proposal.emblem].family : null,
  };
}

export function generateModernFlag(seed: V4Seed | V5Seed, size: FlagSize): Promise<V4Design> {
  return seed.version === 'v5' ? generateFlagV5(seed, size) : generateFlagV4(seed, size);
}
