import { contrastRatio } from '../compositions/colors.ts';
import { type Xoshiro128StarStar } from '../seed.ts';
import { motifCatalog } from '../symbols.ts';
import type { FlagDesign, FlagLayer, FlagSize, Point, SymbolId } from '../types.ts';
import { hexToOklab, oklchToHex } from '../v4/palette.ts';
import { createVisualSignature, V4_SIGNATURE_GRID_COLS as COLS, V4_SIGNATURE_GRID_ROWS as ROWS } from '../v4/quality.ts';

export const CIVIC_EMBLEMS = [
  'anchor', 'star', 'sun', 'crescent', 'oak-leaf', 'rose', 'fleur-de-lis',
  'eagle', 'caravel', 'estoile', 'lighthouse', 'compass-rose', 'mountain',
] as const satisfies readonly SymbolId[];

export const UNIT = { width: 3, height: 2 } as const;

export type FieldProposal = {
  field: FlagDesign;
  family: string;
  id: string;
  emblem: SymbolId | null;
  palette: readonly string[];
};

// A field boundary is a crest, an elbow, a sloping line, or a step. Reuse its
// vertices for every parallel edge so borders follow the turn exactly.
function contour(rng: Xoshiro128StarStar) {
  const turn = rng.pick(['level', 'slope', 'peak', 'step', 'elbow'] as const);
  const pivot = rng.pick([1 / 3, 0.5, 2 / 3]);
  const rise = (0.25 + 0.47 * rng.nextFloat()) * (rng.chance(0.5) ? 1 : -1);
  let knots: Point[];
  switch (turn) {
    case 'level': knots = [[0, 0], [1, 0]]; break;
    case 'slope': knots = [[0, -0.5], [1, 0.5]]; break;
    case 'peak': knots = [[0, 0.45], [pivot, -0.5], [1, 0.45]]; break;
    case 'elbow': knots = [[0, 0.45], [pivot, -0.45], [1, -0.45]]; break;
    case 'step': knots = [[0, -0.36], [pivot, -0.36], [pivot, 0.36], [1, 0.36]]; break;
  }
  return { turn, knots: knots.map(([x, y]): Point => [x, y * rise]) };
}

function samplePalette(rng: Xoshiro128StarStar): string[] {
  const hue = rng.pick([22, 38, 148, 174, 245, 263, 350]) + rng.nextFloat() * 14 - 7;
  const dark = oklchToHex({ l: 0.32 + rng.nextFloat() * 0.13, c: 0.12 + rng.nextFloat() * 0.07, h: hue });
  const lightness = 0.81 + rng.nextFloat() * 0.11;
  const lightHue = rng.pick([84, 95, 230]);
  const light = rng.chance(0.59) ? '#fff9e8'
    : oklchToHex({ l: lightness, c: lightHue === 230 ? 0.065 : 0.15, h: lightHue });
  const accent = oklchToHex({ l: 0.52 + rng.nextFloat() * 0.11, c: 0.17, h: hue + rng.pick([0, 95, 155, 215]) });
  return rng.chance(0.5) ? [dark, light, accent] : [light, dark, accent];
}

type Ground = 'plain' | 'halves' | 'pale' | 'canton' | 'pennant';

export function sampleField(rng: Xoshiro128StarStar, withEmblem: boolean): FieldProposal {
  const palette = samplePalette(rng);
  const [base, ink, accent] = palette;
  const ground: Ground = rng.pick(['plain', 'plain', 'halves', 'pale', 'canton', 'pennant']);
  const { turn, knots } = contour(rng);
  const cut = rng.pick(['partition', 'band', 'paired'] as const);
  const upright = rng.chance(0.43);
  const flip = rng.chance(0.5);
  const edged = rng.chance(0.36);
  const axis = 0.41 + 0.18 * rng.nextFloat();
  const half = 0.055 + 0.075 * rng.nextFloat();
  const layers: FlagLayer[] = [{ kind: 'rect', box: { x: 0, y: 0, ...UNIT }, fill: base }];
  function polygon(vertices: readonly Point[], fill: string) {
    const points = vertices.map(([u, v]): Point => {
      const t = flip ? 1 - v : v;
      return upright ? [t * UNIT.width, u * UNIT.height] : [u * UNIT.width, t * UNIT.height];
    });
    layers.push({ kind: 'polygon', points, fill });
  }
  const divider = rng.pick([1 / 3, 0.5, 2 / 3]);
  const groundColor = rng.chance(0.55) ? ink : accent;
  if (ground === 'halves') polygon([[0, 0], [divider, 0], [divider, 1], [0, 1]], groundColor);
  if (ground === 'pale') polygon([[0.38, 0], [0.62, 0], [0.62, 1], [0.38, 1]], groundColor);
  if (ground === 'canton') polygon([[0, 0], [divider, 0], [divider, axis], [0, axis]], groundColor);
  if (ground === 'pennant') polygon([[0, 0], [divider, axis], [0, 1]], groundColor);
  // One spine controls the partition, band, optional parallel stripe and edging.
  const path = (offset: number): Point[] => knots.map(([x, y]) => [x, Math.max(0, Math.min(1, axis + y + offset))]);
  const region = (near: number, far: number | null, fill: string) => {
    const end: Point[] = far === null ? [[1, 1], [0, 1]] : path(far).reverse();
    polygon([...path(near), ...end], fill);
  };
  if (edged) region(-half - 0.04, cut === 'partition' ? null : half + 0.04, accent);
  region(-half, cut === 'partition' ? null : half, ink);
  if (cut === 'paired') region(half + 0.075, half + 0.14, ink);
  const family = turn === 'peak' ? 'wedge' : turn === 'slope' || turn === 'elbow' ? 'diagonal'
    : ground === 'canton' ? 'canton' : ground === 'pale' ? 'cross' : 'divided';
  return {
    field: { size: UNIT, layers }, family,
    id: [ground, turn, cut, upright ? 'vertical' : 'horizontal', edged ? 'edged' : 'plain'].join('/'),
    emblem: withEmblem ? rng.pick(CIVIC_EMBLEMS) : null, palette,
  };
}

export type EmblemSlot = { x: number; y: number; side: number; fill: string };

// Find a contiguous patch of cloth for the symbol, allowing margin on all four
// sides. Checking the whole slot prevents a glyph from straddling a color seam.
export function findSlot(samples: readonly string[], palette: readonly string[]): EmblemSlot | null {
  for (const side of [0.39, 0.32, 0.26]) {
    for (const [x, y] of [[0.38, 0.5], [0.5, 0.5], [0.24, 0.5], [0.73, 0.5], [0.26, 0.26], [0.5, 0.25], [0.5, 0.75], [0.26, 0.74]]) {
      const background = samples[Math.floor(y * ROWS) * COLS + Math.floor(x * COLS)];
      const pad = side * 0.56;
      let clear = true;
      for (let j = Math.floor((y - pad) * ROWS); clear && j <= Math.floor((y + pad) * ROWS); j++) {
        for (let i = Math.floor((x - pad / 1.5) * COLS); i <= Math.floor((x + pad / 1.5) * COLS); i++) {
          if (samples[j * COLS + i] !== background) { clear = false; break; }
        }
      }
      if (clear) {
        const fill = palette.find(color => contrastRatio(color, background) >= 3);
        if (fill) return { x, y, side, fill };
      }
    }
  }
  return null;
}

export function realizeField(proposal: FieldProposal, slot: EmblemSlot | null, size: FlagSize): FlagDesign {
  const layers: FlagLayer[] = proposal.field.layers.map(layer => {
    if (layer.kind === 'polygon') return {
      ...layer, points: layer.points.map(([x, y]): Point => [x / UNIT.width * size.width, y / UNIT.height * size.height]),
    };
    return { kind: 'rect', box: { x: 0, y: 0, ...size }, fill: layer.fill };
  });
  if (slot && proposal.emblem) {
    const view = motifCatalog[proposal.emblem].geometry.viewBox;
    // Keep the entire canonical slot inside its field even on tall, narrow flags.
    const scale = slot.side * Math.min(size.width / 1.5, size.height) / Math.max(view.width, view.height);
    const width = view.width * scale, height = view.height * scale;
    layers.push({ kind: 'symbol', id: proposal.emblem, fill: slot.fill, box: {
      x: size.width * slot.x - width / 2, y: size.height * slot.y - height / 2, width, height,
    } });
  }
  return { size, layers };
}

// On a large field an electric cyan or violet becomes the focal point by itself.
// Allow deeper shades and small accents; reserve bright field colors for warm golds.
export function hasRestrainedFields(samples: readonly string[]): boolean {
  const areas = new Map<string, number>();
  for (const fill of samples) areas.set(fill, (areas.get(fill) ?? 0) + 1);
  for (const [fill, count] of areas) {
    if (count < samples.length * 0.15) continue;
    const { l, a, b } = hexToOklab(fill);
    const hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
    const chroma = Math.hypot(a, b);
    if (hue >= 165 && hue < 240 && l > 0.72 && chroma > 0.105) return false;
    if (hue >= 275 && hue < 335 && chroma > 0.20) return false;
  }
  return true;
}

// A clipped overlay can leave a disconnected fleck at a corner or seam.
// Flood each visible patch at thumbnail scale, including patches of the same ink.
function hasStrayPatch(samples: readonly string[]): boolean {
  const visited = new Uint8Array(samples.length);
  const stack: number[] = [];
  for (let start = 0; start < samples.length; start++) {
    if (visited[start]) continue;
    const fill = samples[start];
    let count = 0;
    visited[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      count++;
      const x = i % COLS;
      for (const neighbor of [x > 0 ? i - 1 : -1, x < COLS - 1 ? i + 1 : -1, i - COLS, i + COLS]) {
        if (!visited[neighbor] && samples[neighbor] === fill) {
          visited[neighbor] = 1;
          stack.push(neighbor);
        }
      }
    }
    if (count < 4) return true;
  }
  return false;
}

// Evaluate the visible cloth rather than layer metadata. A coarse grid is also
// the scale at which a narrow trim or an accidental sliver becomes illegible.
export function gradeField(samples: readonly string[]): number | null {
  const area = new Map<string, number>();
  const pairs = new Set<string>();
  let vertical = 0, horizontal = 0, rotation = 0;
  let boundaries = 0;
  for (let i = 0; i < samples.length; i++) {
    const fill = samples[i], x = i % COLS, y = Math.floor(i / COLS);
    area.set(fill, (area.get(fill) ?? 0) + 1);
    if (fill === samples[y * COLS + COLS - 1 - x]) vertical++;
    if (fill === samples[(ROWS - 1 - y) * COLS + x]) horizontal++;
    if (fill === samples[samples.length - 1 - i]) rotation++;
    for (const other of [x > 0 ? samples[i - 1] : fill, y > 0 ? samples[i - COLS] : fill]) {
      if (fill !== other) { boundaries++; pairs.add([fill, other].sort().join('/')); }
    }
  }
  const shares = [...area.values()].sort((a, b) => b - a).map(count => count / samples.length);
  if (!shares[1] || shares[1] < 0.13 || shares.some(share => share < 0.025)) return null;
  let weakest = Infinity;
  for (const pair of pairs) {
    const [a, b] = pair.split('/');
    weakest = Math.min(weakest, contrastRatio(a, b));
  }
  if (weakest < 2.4 || boundaries > 116 || hasStrayPatch(samples)) return null;
  const symmetry = Math.max(vertical, horizontal, rotation) / samples.length;
  return Math.min(weakest, 5) / 5 + symmetry * 0.55 + (1 - Math.abs(shares[0] - 0.57)) * 0.5;
}

export function inspectField(proposal: FieldProposal) {
  const signature = createVisualSignature(proposal.field);
  const score = gradeField(signature.fieldSamples);
  if (score === null) return null;
  const slot = proposal.emblem ? findSlot(signature.fieldSamples, proposal.palette) : null;
  if (proposal.emblem && !slot) return null;
  return { slot, score };
}
