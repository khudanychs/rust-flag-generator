import { V4_SIGNATURE_GRID_COLS as COLS, V4_SIGNATURE_GRID_ROWS as ROWS, type V4VisualSignature } from './v4/quality.ts';

// Sample the field at thumbnail scale. Each digit names a region color only within
// this flag. Motif identities and palette values intentionally carry no weight.
export function structureKey(signature: V4VisualSignature): string {
  const regions = new Map<string, number>();
  let field = '';
  for (let y = 1; y < ROWS; y += 2) {
    for (let x = 1; x < COLS; x += 2) {
      const color = signature.fieldSamples[y * COLS + x];
      if (!regions.has(color)) regions.set(color, regions.size);
      field += regions.get(color);
    }
  }
  const slots = signature.motifs.map(({ box }) => {
    const x = Math.min(3, Math.floor(4 * (box.x + box.width / 2)));
    const y = Math.min(2, Math.floor(3 * (box.y + box.height / 2)));
    return y * 4 + x;
  }).sort((a, b) => a - b);
  return field + '/' + slots.join('.');
}

export function similarStructure(a: string, b: string): boolean {
  const [field, slots] = a.split('/');
  const [other, otherSlots] = b.split('/');
  if (slots !== otherSlots || field.length !== other.length) return false;
  // Match regions by overlap in both directions. A change to the first sampled
  // pixel can renumber every region without changing the visible composition.
  const overlaps = new Uint8Array(25);
  for (let i = 0; i < field.length; i++) {
    overlaps[5 * Number(field[i]) + Number(other[i])]++;
  }
  let matched = 0;
  for (let i = 0; i < 5; i++) {
    let row = 0, col = 0;
    for (let j = 0; j < 5; j++) {
      row = Math.max(row, overlaps[i * 5 + j]);
      col = Math.max(col, overlaps[j * 5 + i]);
    }
    matched += row + col;
  }
  return matched >= 2 * field.length * 0.92;
}
