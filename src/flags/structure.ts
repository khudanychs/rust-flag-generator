import { V4_SIGNATURE_GRID_COLS as COLS, V4_SIGNATURE_GRID_ROWS as ROWS, type V4VisualSignature } from './v1/quality.ts';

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

const CANONICAL_ASPECT_RATIO = COLS / ROWS; // 24 / 16 = 1.5 (square grid cells on 3:2)
const BOUNDARY_DT_CAP = 4.5;
const BOUNDARY_DT_INF = 1e6;
const SQRT2 = Math.SQRT2;

/**
 * Default threshold for `compositionDistance` below which two v8 compositions
 * are treated as near-duplicates (e.g. recolored, symbol-swapped, or minor
 * proportion tweaks of the same layout).
 */
export const COMPOSITION_SIMILARITY_THRESHOLD = 0.18;

type PrimaryMotifDescriptor = Readonly<{
  cx: number;
  cy: number;
  effSize: number;
}>;

type CompositionDescriptor = Readonly<{
  sampleCount: number;
  compIds: Uint16Array;
  compCount: number;
  compAreas: Float64Array;
  colorAreas: Float64Array;
  vIndices: Uint16Array;
  vDt: Float32Array;
  hIndices: Uint16Array;
  hDt: Float32Array;
  motifCount: number;
  primaryMotif: PrimaryMotifDescriptor | null;
}>;

const descriptorCache = new WeakMap<V4VisualSignature, CompositionDescriptor>();

function computeChamferDt(
  width: number,
  height: number,
  edges: Uint8Array,
): Float32Array {
  const len = width * height;
  const dt = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    dt[i] = edges[i] ? 0 : BOUNDARY_DT_INF;
  }

  // Forward pass (top-left to bottom-right)
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      let d = dt[idx];
      if (d === 0) continue;
      if (x > 0) {
        const cand = dt[idx - 1] + 1;
        if (cand < d) d = cand;
      }
      if (y > 0) {
        const up = idx - width;
        const cand = dt[up] + 1;
        if (cand < d) d = cand;
        if (x > 0) {
          const diagL = dt[up - 1] + SQRT2;
          if (diagL < d) d = diagL;
        }
        if (x + 1 < width) {
          const diagR = dt[up + 1] + SQRT2;
          if (diagR < d) d = diagR;
        }
      }
      dt[idx] = d;
    }
  }

  // Backward pass (bottom-right to top-left)
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    for (let x = width - 1; x >= 0; x--) {
      const idx = row + x;
      let d = dt[idx];
      if (d === 0) continue;
      if (x + 1 < width) {
        const cand = dt[idx + 1] + 1;
        if (cand < d) d = cand;
      }
      if (y + 1 < height) {
        const down = idx + width;
        const cand = dt[down] + 1;
        if (cand < d) d = cand;
        if (x + 1 < width) {
          const diagR = dt[down + 1] + SQRT2;
          if (diagR < d) d = diagR;
        }
        if (x > 0) {
          const diagL = dt[down - 1] + SQRT2;
          if (diagL < d) d = diagL;
        }
      }
      dt[idx] = d;
    }
  }

  return dt;
}

function extractPrimaryMotif(
  motifs: V4VisualSignature['motifs'],
): PrimaryMotifDescriptor | null {
  if (motifs.length === 0) return null;

  let best = motifs[0];
  let bestArea = Math.max(0, best.box.width) * Math.max(0, best.box.height);
  let bestCenterDist = Math.hypot(
    (best.box.x + best.box.width * 0.5 - 0.5) * CANONICAL_ASPECT_RATIO,
    best.box.y + best.box.height * 0.5 - 0.5,
  );

  for (let i = 1; i < motifs.length; i++) {
    const candidate = motifs[i];
    const area = Math.max(0, candidate.box.width) * Math.max(0, candidate.box.height);
    const centerDist = Math.hypot(
      (candidate.box.x + candidate.box.width * 0.5 - 0.5) * CANONICAL_ASPECT_RATIO,
      candidate.box.y + candidate.box.height * 0.5 - 0.5,
    );
    if (
      area > bestArea + 1e-9 ||
      (Math.abs(area - bestArea) <= 1e-9 && centerDist < bestCenterDist)
    ) {
      best = candidate;
      bestArea = area;
      bestCenterDist = centerDist;
    }
  }

  const wIso = Math.max(0, best.box.width) * CANONICAL_ASPECT_RATIO;
  const hIso = Math.max(0, best.box.height);
  const eqDiam = Math.sqrt(wIso * hIso);
  const meanSpan = 0.5 * (wIso + hIso);

  return {
    cx: best.box.x + best.box.width * 0.5,
    cy: best.box.y + best.box.height * 0.5,
    effSize: 0.7 * eqDiam + 0.3 * meanSpan,
  };
}

function buildCompositionDescriptor(sig: V4VisualSignature): CompositionDescriptor {
  const cached = descriptorCache.get(sig);
  if (cached) return cached;

  const samples = sig.fieldSamples;
  const sampleCount = samples.length;
  if (sampleCount !== COLS * ROWS) {
    throw new RangeError(
      `compositionDistance expects ${COLS * ROWS} fieldSamples, got ${sampleCount}`,
    );
  }

  // 1. Color-class areas (invariant to palette color values)
  const colorCounts = new Map<string, number>();
  for (let i = 0; i < sampleCount; i++) {
    const c = samples[i];
    colorCounts.set(c, (colorCounts.get(c) ?? 0) + 1);
  }
  const colorAreasArr = Array.from(colorCounts.values(), (count) => count / sampleCount).sort(
    (a, b) => b - a,
  );

  // 2. 4-connected geometric field components (captures physical panels regardless of color reuse)
  const compIds = new Uint16Array(sampleCount);
  const visited = new Uint8Array(sampleCount);
  const queue = new Int32Array(sampleCount);
  const compSizes: number[] = [];
  let compCount = 0;

  for (let start = 0; start < sampleCount; start++) {
    if (visited[start]) continue;
    const label = compCount++;
    const color = samples[start];
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;
    compIds[start] = label;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % COLS;
      const y = (idx - x) / COLS;

      if (x > 0) {
        const left = idx - 1;
        if (!visited[left] && samples[left] === color) {
          visited[left] = 1;
          compIds[left] = label;
          queue[tail++] = left;
        }
      }
      if (x + 1 < COLS) {
        const right = idx + 1;
        if (!visited[right] && samples[right] === color) {
          visited[right] = 1;
          compIds[right] = label;
          queue[tail++] = right;
        }
      }
      if (y > 0) {
        const up = idx - COLS;
        if (!visited[up] && samples[up] === color) {
          visited[up] = 1;
          compIds[up] = label;
          queue[tail++] = up;
        }
      }
      if (y + 1 < ROWS) {
        const down = idx + COLS;
        if (!visited[down] && samples[down] === color) {
          visited[down] = 1;
          compIds[down] = label;
          queue[tail++] = down;
        }
      }
    }
    compSizes.push(tail);
  }

  const compAreasArr = compSizes
    .map((size) => size / sampleCount)
    .sort((a, b) => b - a);

  // 3. Oriented field boundary maps (color-independent transition courses)
  const vWidth = COLS - 1;
  const vEdges = new Uint8Array(vWidth * ROWS);
  const vIdxList: number[] = [];
  for (let y = 0; y < ROWS; y++) {
    const sRow = y * COLS;
    const eRow = y * vWidth;
    for (let x = 0; x < vWidth; x++) {
      if (samples[sRow + x] !== samples[sRow + x + 1]) {
        const eIdx = eRow + x;
        vEdges[eIdx] = 1;
        vIdxList.push(eIdx);
      }
    }
  }

  const hHeight = ROWS - 1;
  const hEdges = new Uint8Array(COLS * hHeight);
  const hIdxList: number[] = [];
  for (let y = 0; y < hHeight; y++) {
    const sRow = y * COLS;
    for (let x = 0; x < COLS; x++) {
      if (samples[sRow + x] !== samples[sRow + COLS + x]) {
        const eIdx = sRow + x;
        hEdges[eIdx] = 1;
        hIdxList.push(eIdx);
      }
    }
  }

  const descriptor: CompositionDescriptor = {
    sampleCount,
    compIds,
    compCount,
    compAreas: Float64Array.from(compAreasArr),
    colorAreas: Float64Array.from(colorAreasArr),
    vIndices: Uint16Array.from(vIdxList),
    vDt: computeChamferDt(vWidth, ROWS, vEdges),
    hIndices: Uint16Array.from(hIdxList),
    hDt: computeChamferDt(COLS, hHeight, hEdges),
    motifCount: sig.motifs.length,
    primaryMotif: extractPrimaryMotif(sig.motifs),
  };

  descriptorCache.set(sig, descriptor);
  return descriptor;
}

function sortedHistogramL1(a: Float64Array, b: Float64Array): number {
  const n = Math.max(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const va = i < a.length ? a[i] : 0;
    const vb = i < b.length ? b[i] : 0;
    sum += Math.abs(va - vb);
  }
  return Math.min(1, 0.5 * sum);
}

/**
 * Exact maximum-weight 1-to-1 bipartite matching via the Hungarian algorithm.
 * Returns the maximum sum of matched integer overlap weights in `overlaps` (`rows x cols`).
 */
function maxBipartiteOverlap(rows: number, cols: number, overlaps: Int32Array): number {
  const n = Math.max(rows, cols);
  if (n === 0) return 0;

  let maxWeight = 0;
  for (let i = 0; i < overlaps.length; i++) {
    if (overlaps[i] > maxWeight) maxWeight = overlaps[i];
  }
  if (maxWeight === 0) return 0;

  // Potential-based Hungarian algorithm (1-indexed) solving min-cost on (maxWeight - weight).
  const u = new Int32Array(n + 1);
  const v = new Int32Array(n + 1);
  const p = new Int32Array(n + 1);
  const way = new Int32Array(n + 1);
  const minv = new Int32Array(n + 1);
  const used = new Uint8Array(n + 1);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    minv.fill(0x3fffffff);
    used.fill(0);

    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = 0x3fffffff;
      let j1 = 0;
      const rowOffset = (i0 - 1) * cols;

      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const w = i0 <= rows && j <= cols ? overlaps[rowOffset + (j - 1)] : 0;
        const cur = maxWeight - w - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }

      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  let matched = 0;
  for (let j = 1; j <= cols; j++) {
    const i = p[j];
    if (i >= 1 && i <= rows) {
      matched += overlaps[(i - 1) * cols + (j - 1)];
    }
  }
  return matched;
}

function symmetricChamferDistance(
  idxA: Uint16Array,
  dtB: Float32Array,
  idxB: Uint16Array,
  dtA: Float32Array,
): number {
  const lenA = idxA.length;
  const lenB = idxB.length;
  if (lenA === 0 && lenB === 0) return 0;
  if (lenA === 0 || lenB === 0) return 1;

  let sumA = 0;
  for (let i = 0; i < lenA; i++) {
    const d = dtB[idxA[i]];
    sumA += d < BOUNDARY_DT_CAP ? d : BOUNDARY_DT_CAP;
  }

  let sumB = 0;
  for (let i = 0; i < lenB; i++) {
    const d = dtA[idxB[i]];
    sumB += d < BOUNDARY_DT_CAP ? d : BOUNDARY_DT_CAP;
  }

  return 0.5 * (sumA / (lenA * BOUNDARY_DT_CAP) + sumB / (lenB * BOUNDARY_DT_CAP));
}

function computeBoundaryDistance(a: CompositionDescriptor, b: CompositionDescriptor): number {
  const wV = a.vIndices.length + b.vIndices.length;
  const wH = a.hIndices.length + b.hIndices.length;
  if (wV === 0 && wH === 0) return 0;

  const dV = symmetricChamferDistance(a.vIndices, b.vDt, b.vIndices, a.vDt);
  const dH = symmetricChamferDistance(a.hIndices, b.hDt, b.hIndices, a.hDt);

  const weighted = (wV * dV + wH * dH) / (wV + wH);
  const worstAxis = Math.max(dV, dH);
  return 0.7 * weighted + 0.3 * worstAxis;
}

function computePartitionDistance(a: CompositionDescriptor, b: CompositionDescriptor): number {
  const rows = a.compCount;
  const cols = b.compCount;
  const overlaps = new Int32Array(rows * cols);
  const aIds = a.compIds;
  const bIds = b.compIds;
  const n = a.sampleCount;

  for (let i = 0; i < n; i++) {
    overlaps[aIds[i] * cols + bIds[i]] += 1;
  }

  const matched = maxBipartiteOverlap(rows, cols, overlaps);
  return 1 - matched / n;
}

function computeMotifLayoutDistance(a: CompositionDescriptor, b: CompositionDescriptor): number {
  if (a.motifCount === 0 && b.motifCount === 0) return 0;
  if (a.motifCount === 0 || b.motifCount === 0) return 1;

  const ma = a.primaryMotif!;
  const mb = b.primaryMotif!;

  const centerDist = Math.min(
    1,
    Math.hypot((ma.cx - mb.cx) * CANONICAL_ASPECT_RATIO, ma.cy - mb.cy) / 0.75,
  );
  const sizeDist = Math.min(
    1,
    Math.abs(ma.effSize - mb.effSize) / Math.max(ma.effSize, mb.effSize, 0.12),
  );
  const countDist =
    a.motifCount === b.motifCount
      ? 0
      : Math.abs(a.motifCount - b.motifCount) / Math.max(a.motifCount, b.motifCount);

  const linear = 0.55 * centerDist + 0.3 * sizeDist + 0.15 * countDist;
  const dominant = Math.max(centerDist, sizeDist * 0.85, countDist * 0.85);
  return Math.min(1, 0.75 * dominant + 0.25 * linear);
}

/**
 * Palette- and symbol-identity-invariant structural composition distance in `[0, 1]`
 * for v8 candidate diversity screening. Compares:
 * 1. Oriented field boundary trajectories (2D Chamfer distance on 24x16 edge courses),
 * 2. Geometric field partition overlap & field area distributions,
 * 3. Primary motif presence, position, and isotropic scale (ignoring symbol ID and color).
 *
 * Returns `0` for identical or bijectively recolored layouts with matching motif boxes.
 */
export function compositionDistance(a: V4VisualSignature, b: V4VisualSignature): number {
  if (a.fieldSamples.length === 0 || a.fieldSamples.length !== b.fieldSamples.length) {
    throw new RangeError(
      `V4VisualSignature sample lengths must match and be non-empty (${a.fieldSamples.length} vs ${b.fieldSamples.length})`,
    );
  }
  if (a === b) return 0;

  const descA = buildCompositionDescriptor(a);
  const descB = buildCompositionDescriptor(b);

  const motifDist = computeMotifLayoutDistance(descA, descB);

  // When both flags have an undivided solid field, primary motif placement/size IS the composition.
  if (descA.compCount === 1 && descB.compCount === 1) {
    return motifDist;
  }

  const boundaryDist = computeBoundaryDistance(descA, descB);
  const partitionDist = computePartitionDistance(descA, descB);
  const compAreaDist = sortedHistogramL1(descA.compAreas, descB.compAreas);
  const colorAreaDist = sortedHistogramL1(descA.colorAreas, descB.colorAreas);

  const fieldDist =
    0.45 * boundaryDist +
    0.35 * partitionDist +
    0.12 * compAreaDist +
    0.08 * colorAreaDist;

  return Math.min(1, Math.max(0, 0.7 * fieldDist + 0.3 * motifDist));
}

export function areCompositionsSimilar(
  a: V4VisualSignature,
  b: V4VisualSignature,
  threshold = COMPOSITION_SIMILARITY_THRESHOLD,
): boolean {
  return compositionDistance(a, b) < threshold;
}
