import type { Xoshiro128StarStar } from '../seed.ts';
import { motifCatalog } from '../symbols.ts';
import type { Box, CatalogEntry, FlagLayer, FlagSize, Point, SymbolId } from '../types.ts';
import type {
  V4ColorCount,
  V4ColorPair,
  V4ColorRole,
  V4PaletteRequest,
} from './palette.ts';

export type V4Shape = {
  [Kind in FlagLayer['kind']]: Omit<Extract<FlagLayer, { kind: Kind }>, 'fill'> & {
    readonly role: V4ColorRole;
  };
}[FlagLayer['kind']];

export type V4Layout = Readonly<{
  compositionId: string;
  family: string;
  size: FlagSize;
  shapes: readonly V4Shape[];
  palette: V4PaletteRequest;
}>;

export type V4LayoutRecipe = (size: FlagSize) => V4Layout;

export type V4Composition = Readonly<{
  id: string;
  family: string;
  colorCounts: readonly V4ColorCount[];
  sample: (colorCount: V4ColorCount, rng: Xoshiro128StarStar) => V4LayoutRecipe;
}>;

type SlotType = 'small' | 'wide' | 'tall' | 'center';

const ROLE_ORDER: readonly V4ColorRole[] = ['field', 'secondary', 'accent', 'trim', 'motif'];

function roundCoord(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function assertValidSize(size: FlagSize): void {
  if (
    !Number.isFinite(size.width) ||
    size.width <= 0 ||
    !Number.isFinite(size.height) ||
    size.height <= 0
  ) {
    throw new RangeError(
      `FlagSize dimensions must be finite positive numbers, got ${size.width}x${size.height}`,
    );
  }
}

function assertSupportedColorCount(
  compId: string,
  colorCount: V4ColorCount,
  supported: readonly V4ColorCount[],
): void {
  if (!supported.includes(colorCount)) {
    throw new RangeError(
      `Composition "${compId}" does not support colorCount=${colorCount} (supported: ${supported.join(', ')})`,
    );
  }
}

function hasVerifiedOrigin(entry: CatalogEntry): boolean {
  if (entry.origin === 'original') return true;
  return (
    (entry.origin.license === 'CC0-1.0' || entry.origin.license === 'Public Domain') &&
    entry.origin.url.trim().length > 0 &&
    entry.origin.author.trim().length > 0 &&
    entry.origin.changes.trim().length > 0
  );
}

const VERIFIED_CATALOG_IDS: readonly SymbolId[] = (Object.keys(motifCatalog) as SymbolId[]).filter(
  (id) => hasVerifiedOrigin(motifCatalog[id]),
);

const MOTIFS_BY_SLOT: Readonly<Record<SlotType, readonly SymbolId[]>> = {
  small: VERIFIED_CATALOG_IDS.filter((id) => (motifCatalog[id].slots as readonly SlotType[]).includes('small')),
  wide: VERIFIED_CATALOG_IDS.filter((id) => (motifCatalog[id].slots as readonly SlotType[]).includes('wide')),
  tall: VERIFIED_CATALOG_IDS.filter((id) => (motifCatalog[id].slots as readonly SlotType[]).includes('tall')),
  center: VERIFIED_CATALOG_IDS.filter((id) => (motifCatalog[id].slots as readonly SlotType[]).includes('center')),
};

function pickMotif(slot: SlotType, rng: Xoshiro128StarStar): SymbolId {
  return rng.pick(MOTIFS_BY_SLOT[slot]);
}

function pickMotifFromSlots(
  slots: readonly SlotType[],
  rng: Xoshiro128StarStar,
): { readonly id: SymbolId; readonly slot: SlotType } {
  const slot = rng.pick(slots);
  return { id: pickMotif(slot, rng), slot };
}

function makeRectShape(
  x: number,
  y: number,
  width: number,
  height: number,
  role: V4ColorRole,
): V4Shape {
  return {
    kind: 'rect',
    box: {
      x: roundCoord(x),
      y: roundCoord(y),
      width: roundCoord(width),
      height: roundCoord(height),
    },
    role,
  };
}

/**
 * Emits a rectangle spanning `[x0, x1] x [y0, y1]` with shared edge coordinates
 * rounded prior to width/height subtraction so adjacent shapes abut cleanly.
 */
function makeSpanRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  role: V4ColorRole,
): V4Shape {
  const rx0 = roundCoord(x0);
  const ry0 = roundCoord(y0);
  const rx1 = roundCoord(x1);
  const ry1 = roundCoord(y1);
  return {
    kind: 'rect',
    box: {
      x: rx0,
      y: ry0,
      width: roundCoord(Math.max(0.01, rx1 - rx0)),
      height: roundCoord(Math.max(0.01, ry1 - ry0)),
    },
    role,
  };
}

function makePolygonShape(points: readonly Point[], role: V4ColorRole): V4Shape {
  return {
    kind: 'polygon',
    points: points.map(([x, y]): Point => [roundCoord(x), roundCoord(y)]),
    role,
  };
}

function makeCircleShape(
  cx: number,
  cy: number,
  radius: number,
  role: V4ColorRole,
): V4Shape {
  return {
    kind: 'circle',
    center: [roundCoord(cx), roundCoord(cy)],
    radius: roundCoord(Math.max(0.5, radius)),
    role,
  };
}

/**
 * Fits a motif tightly inside `maxW x maxH` around `(cx, cy)` preserving its viewBox
 * aspect ratio so `shape.box` equals the exact rendered silhouette bounds.
 */
function makeFittedMotif(
  id: SymbolId,
  cx: number,
  cy: number,
  maxW: number,
  maxH: number,
  role: V4ColorRole = 'motif',
): V4Shape {
  const vb = motifCatalog[id].geometry.viewBox;
  const safeW = Math.max(1, maxW);
  const safeH = Math.max(1, maxH);
  const scale = Math.min(safeW / vb.width, safeH / vb.height);
  const bw = roundCoord(Math.max(1, Math.min(safeW, vb.width * scale)));
  const bh = roundCoord(Math.max(1, Math.min(safeH, vb.height * scale)));
  const box: Box = {
    x: roundCoord(cx - bw / 2),
    y: roundCoord(cy - bh / 2),
    width: bw,
    height: bh,
  };
  return {
    kind: 'symbol',
    id,
    box,
    role,
  };
}

/**
 * Clips a convex polygon against `[0, w] x [0, h]` via Sutherland-Hodgman half-plane clipping.
 */
function clipPolygonToCanvas(points: readonly Point[], w: number, h: number): Point[] {
  const clipEdge = (
    poly: readonly Point[],
    inside: (p: Point) => boolean,
    intersect: (a: Point, b: Point) => Point,
  ): Point[] => {
    if (poly.length === 0) return [];
    const out: Point[] = [];
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i];
      const prev = poly[(i + poly.length - 1) % poly.length];
      const curIn = inside(cur);
      const prevIn = inside(prev);
      if (curIn) {
        if (!prevIn) out.push(intersect(prev, cur));
        out.push(cur);
      } else if (prevIn) {
        out.push(intersect(prev, cur));
      }
    }
    return out;
  };

  let poly = [...points];
  poly = clipEdge(
    poly,
    ([x]) => x >= 0,
    ([x1, y1], [x2, y2]) => [0, y1 + ((0 - x1) * (y2 - y1)) / (x2 - x1)],
  );
  poly = clipEdge(
    poly,
    ([x]) => x <= w,
    ([x1, y1], [x2, y2]) => [w, y1 + ((w - x1) * (y2 - y1)) / (x2 - x1)],
  );
  poly = clipEdge(
    poly,
    ([, y]) => y >= 0,
    ([x1, y1], [x2, y2]) => [x1 + ((0 - y1) * (x2 - x1)) / (y2 - y1), 0],
  );
  poly = clipEdge(
    poly,
    ([, y]) => y <= h,
    ([x1, y1], [x2, y2]) => [x1 + ((h - y1) * (x2 - x1)) / (y2 - y1), h],
  );

  const rounded: Point[] = [];
  for (const [x, y] of poly) {
    const pt: Point = [roundCoord(x), roundCoord(y)];
    const prev = rounded[rounded.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 0.02) {
      rounded.push(pt);
    }
  }
  if (rounded.length > 2) {
    const first = rounded[0];
    const last = rounded[rounded.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 0.02) {
      rounded.pop();
    }
  }
  return rounded;
}

/**
 * Builds an exact perpendicular ribbon of half-thickness `halfThickness` along `A -> B`,
 * clipped cleanly to `[0, w] x [0, h]`.
 */
function makeClippedBand(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  halfThickness: number,
  w: number,
  h: number,
  role: V4ColorRole,
): V4Shape {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const ext = Math.hypot(w, h) * 2.5;

  const raw: Point[] = [
    [ax - ux * ext - nx * halfThickness, ay - uy * ext - ny * halfThickness],
    [bx + ux * ext - nx * halfThickness, by + uy * ext - ny * halfThickness],
    [bx + ux * ext + nx * halfThickness, by + uy * ext + ny * halfThickness],
    [ax - ux * ext + nx * halfThickness, ay - uy * ext + ny * halfThickness],
  ];
  return makePolygonShape(clipPolygonToCanvas(raw, w, h), role);
}

/**
 * Clips the half-plane on one side of line `A -> B` to `[0, w] x [0, h]`.
 */
function makeClippedHalfPlane(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  positiveNormalSide: boolean,
  w: number,
  h: number,
  role: V4ColorRole,
): V4Shape {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const sign = positiveNormalSide ? 1 : -1;
  const nx = -uy * sign;
  const ny = ux * sign;
  const ext = Math.hypot(w, h) * 4;

  const raw: Point[] = [
    [ax - ux * ext, ay - uy * ext],
    [bx + ux * ext, by + uy * ext],
    [bx + ux * ext + nx * ext, by + uy * ext + ny * ext],
    [ax - ux * ext + nx * ext, ay - uy * ext + ny * ext],
  ];
  return makePolygonShape(clipPolygonToCanvas(raw, w, h), role);
}

/**
 * Emits horizontal bands atop a full-bleed `'field'` base layer, skipping any band
 * whose role is `'field'` so the base layer renders seamlessly without duplicate rects.
 */
function buildHorizontalBandShapes(
  w: number,
  h: number,
  fractions: readonly number[],
  roles: readonly V4ColorRole[],
): V4Shape[] {
  const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
  let cursor = 0;
  let yStart = 0;
  for (let i = 0; i < fractions.length; i++) {
    cursor += fractions[i];
    const yEnd = i === fractions.length - 1 ? roundCoord(h) : roundCoord(h * cursor);
    if (roles[i] !== 'field') {
      shapes.push(makeSpanRect(0, yStart, w, yEnd, roles[i]));
    }
    yStart = yEnd;
  }
  return shapes;
}

/**
 * Emits vertical bands atop a full-bleed `'field'` base layer, skipping `'field'` bands.
 */
function buildVerticalBandShapes(
  w: number,
  h: number,
  fractions: readonly number[],
  roles: readonly V4ColorRole[],
): V4Shape[] {
  const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
  let cursor = 0;
  let xStart = 0;
  for (let i = 0; i < fractions.length; i++) {
    cursor += fractions[i];
    const xEnd = i === fractions.length - 1 ? roundCoord(w) : roundCoord(w * cursor);
    if (roles[i] !== 'field') {
      shapes.push(makeSpanRect(xStart, 0, xEnd, h, roles[i]));
    }
    xStart = xEnd;
  }
  return shapes;
}

/**
 * Computes `palette` strictly from the realized visible roles, removing self-pairs
 * and duplicate edges while keeping role order deterministic.
 */
function buildPalette(
  shapes: readonly V4Shape[],
  rawNeighbors: readonly V4ColorPair[],
  rawFocalPairs: readonly V4ColorPair[],
): V4PaletteRequest {
  const present = new Set<V4ColorRole>();
  for (const shape of shapes) {
    present.add(shape.role);
  }
  const roles = ROLE_ORDER.filter((role) => present.has(role));

  const dedupe = (pairs: readonly V4ColorPair[]): V4ColorPair[] => {
    const seen = new Set<string>();
    const result: V4ColorPair[] = [];
    for (const [a, b] of pairs) {
      if (a === b || !present.has(a) || !present.has(b)) continue;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push([a, b]);
    }
    return result;
  };

  return {
    roles,
    neighbors: dedupe(rawNeighbors),
    focalPairs: dedupe(rawFocalPairs),
  };
}

function makeLayout(
  compositionId: string,
  family: string,
  size: FlagSize,
  shapes: readonly V4Shape[],
  neighbors: readonly V4ColorPair[],
  focalPairs: readonly V4ColorPair[],
): V4Layout {
  return {
    compositionId,
    family,
    size: { width: size.width, height: size.height },
    shapes,
    palette: buildPalette(shapes, neighbors, focalPairs),
  };
}

/**
 * Computes an aspect-adaptive canton rectangle that stays legible and balanced
 * across 1:4 portrait through 4:1 panoramic aspect ratios.
 */
function computeAdaptiveCanton(
  w: number,
  h: number,
  baseWFrac: number,
  baseHFrac: number,
): { readonly cw: number; readonly ch: number } {
  const ar = w / h;
  let cw = w * baseWFrac;
  let ch = h * baseHFrac;
  if (ar < 0.7) {
    cw = w * Math.min(0.68, baseWFrac + 0.2);
    ch = Math.min(h * 0.44, cw * 1.2);
  } else if (ar > 2.2) {
    cw = Math.min(w * baseWFrac, h * 1.38);
    ch = h * Math.min(0.6, baseHFrac + 0.04);
  }
  return { cw: roundCoord(cw), ch: roundCoord(ch) };
}

/**
 * Computes a safe box side/dimensions strictly inside a hoist triangle `(0,0)-(apexX,h/2)-(0,h)`.
 */
function computeHoistTriangleMotifBounds(
  apexX: number,
  h: number,
): { readonly cx: number; readonly cy: number; readonly maxW: number; readonly maxH: number } {
  const cx = apexX * 0.36;
  const cy = h * 0.5;
  const maxHalfW = Math.min(cx * 0.64, (apexX - cx) * 0.48);
  const maxHalfH = 0.76 * (h * 0.5) * (1 - (cx + maxHalfW) / apexX);
  return {
    cx,
    cy,
    maxW: Math.max(8, maxHalfW * 2),
    maxH: Math.max(8, maxHalfH * 2),
  };
}

/**
 * Places 3 identical `'small'` motifs rhythmically along the longer axis of a rectangular band
 * `(bx, by, bw, bh)` with generous margins and inter-motif gaps.
 */
function placeRhythmThreeInRect(
  id: SymbolId,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  role: V4ColorRole = 'motif',
): V4Shape[] {
  const horizontal = bw >= bh * 0.85;
  if (horizontal) {
    const padX = bw * 0.1;
    const padY = bh * 0.16;
    const cellW = (bw - 2 * padX) / 3;
    const maxW = cellW * 0.72;
    const maxH = bh - 2 * padY;
    return [0, 1, 2].map((idx) =>
      makeFittedMotif(id, bx + padX + (idx + 0.5) * cellW, by + bh * 0.5, maxW, maxH, role),
    );
  }
  const padX = bw * 0.16;
  const padY = bh * 0.1;
  const cellH = (bh - 2 * padY) / 3;
  const maxW = bw - 2 * padX;
  const maxH = cellH * 0.72;
  return [0, 1, 2].map((idx) =>
    makeFittedMotif(id, bx + bw * 0.5, by + padY + (idx + 0.5) * cellH, maxW, maxH, role),
  );
}

// ============================================================================
// 1. DIVIDED FAMILY (3 motif-free, 1 motif)
// ============================================================================

const dividedHorizontal: V4Composition = {
  id: 'divided-horizontal',
  family: 'divided',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    if (colorCount === 2) {
      const mode = rng.pick(['equal', 'weighted-top', 'weighted-bot', 'fess', 'offset-bar'] as const);
      const offsetY = rng.pick([0.18, 0.28, 0.6] as const);
      const barH = rng.pick([0.16, 0.22] as const);
      const fessH = rng.pick([0.36, 0.46, 0.56] as const);
      return (size) => {
        assertValidSize(size);
        const { width: w, height: h } = size;
        let fracs: readonly number[];
        let roles: readonly V4ColorRole[];
        if (mode === 'equal') {
          fracs = [0.5, 0.5];
          roles = ['field', 'secondary'];
        } else if (mode === 'weighted-top') {
          fracs = [0.64, 0.36];
          roles = ['field', 'secondary'];
        } else if (mode === 'weighted-bot') {
          fracs = [0.36, 0.64];
          roles = ['field', 'secondary'];
        } else if (mode === 'fess') {
          const edge = (1 - fessH) / 2;
          fracs = [edge, fessH, edge];
          roles = ['field', 'secondary', 'field'];
        } else {
          fracs = [offsetY, barH, 1 - offsetY - barH];
          roles = ['field', 'secondary', 'field'];
        }
        const shapes = buildHorizontalBandShapes(w, h, fracs, roles);
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'secondary']],
          [['secondary', 'field']],
        );
      };
    }

    if (colorCount === 3) {
      const mode = rng.pick(['equal', 'wide-mid', 'heavy-top', 'heavy-bot', 'fimbriated'] as const);
      const splitFrac = rng.pick([0.5, 0.38] as const);
      const trimFrac = rng.pick([0.08, 0.12] as const);
      return (size) => {
        assertValidSize(size);
        const { width: w, height: h } = size;
        if (mode === 'fimbriated') {
          const top = Math.max(0.24, splitFrac - trimFrac * 0.5);
          const bot = Math.max(0.24, 1 - top - trimFrac);
          const shapes = buildHorizontalBandShapes(
            w,
            h,
            [top, trimFrac, bot],
            ['field', 'trim', 'secondary'],
          );
          return makeLayout(
            this.id,
            this.family,
            size,
            shapes,
            [
              ['field', 'trim'],
              ['trim', 'secondary'],
            ],
            [
              ['trim', 'field'],
              ['trim', 'secondary'],
            ],
          );
        }
        const fracs: readonly number[] =
          mode === 'equal'
            ? [1 / 3, 1 / 3, 1 / 3]
            : mode === 'wide-mid'
              ? [0.22, 0.56, 0.22]
              : mode === 'heavy-top'
                ? [0.5, 0.25, 0.25]
                : [0.25, 0.25, 0.5];
        const shapes = buildHorizontalBandShapes(w, h, fracs, ['field', 'secondary', 'accent']);
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [
            ['field', 'secondary'],
            ['secondary', 'accent'],
          ],
          [['secondary', 'field']],
        );
      };
    }

    const mode4 = rng.pick(['fimbriated-tricolor', 'quad-asymmetric'] as const);
    const trimFrac4 = rng.pick([0.075, 0.1] as const);
    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      if (mode4 === 'fimbriated-tricolor') {
        const outer = (1 - 0.26 - 2 * trimFrac4) / 2;
        const shapes = buildHorizontalBandShapes(
          w,
          h,
          [outer, trimFrac4, 0.26, trimFrac4, outer],
          ['field', 'trim', 'secondary', 'trim', 'accent'],
        );
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [
            ['field', 'trim'],
            ['trim', 'secondary'],
            ['secondary', 'trim'],
            ['trim', 'accent'],
          ],
          [['secondary', 'trim']],
        );
      }
      const shapes = buildHorizontalBandShapes(
        w,
        h,
        [0.42, 0.14, 0.14, 0.3],
        ['field', 'secondary', 'trim', 'accent'],
      );
      return makeLayout(
        this.id,
        this.family,
        size,
        shapes,
        [
          ['field', 'secondary'],
          ['secondary', 'trim'],
          ['trim', 'accent'],
        ],
        [['secondary', 'field']],
      );
    };
  },
};

const dividedVertical: V4Composition = {
  id: 'divided-vertical',
  family: 'divided',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    if (colorCount === 2) {
      const mode = rng.pick(['equal', 'hoist-third', 'hoist-two-thirds', 'pale', 'offset-pale'] as const);
      return (size) => {
        assertValidSize(size);
        const { width: w, height: h } = size;
        const fracs: readonly number[] =
          mode === 'equal'
            ? [0.5, 0.5]
            : mode === 'hoist-third'
              ? [0.34, 0.66]
              : mode === 'hoist-two-thirds'
                ? [0.66, 0.34]
                : mode === 'pale'
                  ? [0.24, 0.52, 0.24]
                  : [0.16, 0.22, 0.62];
        const roles: readonly V4ColorRole[] =
          mode === 'pale' || mode === 'offset-pale' ? ['field', 'secondary', 'field'] : ['field', 'secondary'];
        const shapes = buildVerticalBandShapes(w, h, fracs, roles);
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'secondary']],
          [['secondary', 'field']],
        );
      };
    }

    if (colorCount === 3) {
      const mode = rng.pick(['equal', 'canadian-pale', 'hoist-heavy', 'fimbriated'] as const);
      return (size) => {
        assertValidSize(size);
        const { width: w, height: h } = size;
        if (mode === 'fimbriated') {
          const shapes = buildVerticalBandShapes(
            w,
            h,
            [0.36, 0.09, 0.55],
            ['field', 'trim', 'secondary'],
          );
          return makeLayout(
            this.id,
            this.family,
            size,
            shapes,
            [
              ['field', 'trim'],
              ['trim', 'secondary'],
            ],
            [
              ['trim', 'field'],
              ['trim', 'secondary'],
            ],
          );
        }
        const fracs: readonly number[] =
          mode === 'equal'
            ? [1 / 3, 1 / 3, 1 / 3]
            : mode === 'canadian-pale'
              ? [0.23, 0.54, 0.23]
              : [0.46, 0.27, 0.27];
        const shapes = buildVerticalBandShapes(w, h, fracs, ['field', 'secondary', 'accent']);
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [
            ['field', 'secondary'],
            ['secondary', 'accent'],
          ],
          [['secondary', 'field']],
        );
      };
    }

    const mode4 = rng.pick(['fimbriated-tricolor', 'pale-split-fly'] as const);
    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      if (mode4 === 'fimbriated-tricolor') {
        const shapes = buildVerticalBandShapes(
          w,
          h,
          [0.29, 0.08, 0.26, 0.08, 0.29],
          ['field', 'trim', 'secondary', 'trim', 'accent'],
        );
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [
            ['field', 'trim'],
            ['trim', 'secondary'],
            ['secondary', 'trim'],
            ['trim', 'accent'],
          ],
          [['secondary', 'trim']],
        );
      }
      const x1 = roundCoord(w * 0.32);
      const x2 = roundCoord(w * 0.39);
      const cy = roundCoord(h * 0.5);
      const shapes: V4Shape[] = [
        makeRectShape(0, 0, w, h, 'field'),
        makeSpanRect(x1, 0, x2, h, 'trim'),
        makeSpanRect(x2, 0, w, cy, 'secondary'),
        makeSpanRect(x2, cy, w, h, 'accent'),
      ];
      return makeLayout(
        this.id,
        this.family,
        size,
        shapes,
        [
          ['field', 'trim'],
          ['trim', 'secondary'],
          ['trim', 'accent'],
          ['secondary', 'accent'],
        ],
        [['trim', 'field']],
      );
    };
  },
};

const dividedQuartered: V4Composition = {
  id: 'divided-quartered',
  family: 'divided',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const sxFrac = rng.pick([0.5, 0.38, 0.62] as const);
    const syFrac = rng.pick([0.5, 0.42, 0.58] as const);
    const crossFrac = rng.pick([0.07, 0.1] as const);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const sx = roundCoord(w * sxFrac);
      const sy = roundCoord(h * syFrac);
      const shapes: V4Shape[] = [
        makeRectShape(0, 0, w, h, 'field'),
        makeSpanRect(sx, 0, w, sy, 'secondary'),
      ];

      if (colorCount === 2) {
        shapes.push(makeSpanRect(0, sy, sx, h, 'secondary'));
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'secondary']],
          [['secondary', 'field']],
        );
      }

      shapes.push(makeSpanRect(0, sy, sx, h, 'accent'));
      if (colorCount === 3) {
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [
            ['field', 'secondary'],
            ['field', 'accent'],
          ],
          [
            ['secondary', 'field'],
            ['accent', 'field'],
          ],
        );
      }

      const halfT = roundCoord(Math.max(2, Math.min(w, h) * crossFrac * 0.5));
      shapes.push(
        makeSpanRect(sx - halfT, 0, sx + halfT, h, 'trim'),
        makeSpanRect(0, sy - halfT, w, sy + halfT, 'trim'),
      );
      return makeLayout(
        this.id,
        this.family,
        size,
        shapes,
        [
          ['field', 'trim'],
          ['secondary', 'trim'],
          ['accent', 'trim'],
        ],
        [['trim', 'field']],
      );
    };
  },
};

const dividedFessMotif: V4Composition = {
  id: 'divided-fess-motif',
  family: 'divided',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const arrangement = rng.pick(['single', 'rhythm-3'] as const);
    const bandFrac = rng.pick([0.46, 0.56] as const);
    const trimFrac = rng.pick([0.045, 0.065] as const);
    const twoColorFieldFess = colorCount === 2 && rng.chance(0.45);
    const motifId =
      arrangement === 'rhythm-3'
        ? pickMotif('small', rng)
        : pickMotifFromSlots(['wide', 'center'], rng).id;
    const useAccentBottom = colorCount === 4 ? rng.chance(0.5) : colorCount === 5;
    const useTrim = colorCount === 5 || (colorCount === 4 && !useAccentBottom);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const edge = (1 - bandFrac) / 2;
      const y1 = roundCoord(h * edge);
      const y2 = roundCoord(h * (1 - edge));
      const bandH = roundCoord(y2 - y1);

      if (colorCount === 2) {
        if (twoColorFieldFess) {
          const shapes: V4Shape[] = [
            makeRectShape(0, 0, w, h, 'field'),
            makeSpanRect(0, 0, w, y1, 'motif'),
            makeSpanRect(0, y2, w, h, 'motif'),
          ];
          if (arrangement === 'rhythm-3') {
            shapes.push(...placeRhythmThreeInRect(motifId, 0, y1, w, bandH, 'motif'));
          } else {
            shapes.push(makeFittedMotif(motifId, w * 0.5, h * 0.5, w * 0.64, bandH * 0.72, 'motif'));
          }
          return makeLayout(
            this.id,
            this.family,
            size,
            shapes,
            [['field', 'motif']],
            [['motif', 'field']],
          );
        }
        const shapes: V4Shape[] = [
          makeRectShape(0, 0, w, h, 'field'),
          makeSpanRect(0, y1, w, y2, 'secondary'),
        ];
        if (arrangement === 'rhythm-3') {
          shapes.push(...placeRhythmThreeInRect(motifId, 0, y1, w, bandH, 'field'));
        } else {
          shapes.push(makeFittedMotif(motifId, w * 0.5, h * 0.5, w * 0.64, bandH * 0.72, 'field'));
        }
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'secondary']],
          [['field', 'secondary']],
        );
      }

      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (useAccentBottom) {
        shapes.push(makeSpanRect(0, y2, w, h, 'accent'));
      }

      if (useTrim) {
        const trimPx = roundCoord(Math.max(3, Math.min(w, h) * trimFrac));
        const ty1 = roundCoord(y1 - trimPx);
        const ty2 = roundCoord(y2 + trimPx);
        shapes.push(
          makeSpanRect(0, ty1, w, y1, 'trim'),
          makeSpanRect(0, y2, w, ty2, 'trim'),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (useAccentBottom) {
          neighbors.push(['accent', 'trim']);
        }
      } else {
        neighbors.push(['field', 'secondary']);
        if (useAccentBottom) {
          neighbors.push(['secondary', 'accent']);
        }
      }

      shapes.push(makeSpanRect(0, y1, w, y2, 'secondary'));
      if (arrangement === 'rhythm-3') {
        shapes.push(...placeRhythmThreeInRect(motifId, 0, y1, w, bandH, 'motif'));
      } else {
        shapes.push(makeFittedMotif(motifId, w * 0.5, h * 0.5, w * 0.64, bandH * 0.72, 'motif'));
      }
      neighbors.push(['secondary', 'motif']);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [['motif', 'secondary']]);
    };
  },
};

const dividedSplitMotif: V4Composition = {
  id: 'divided-split-motif',
  family: 'divided',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const splitMode = rng.pick(['horizontal', 'vertical', 'quartered'] as const);
    const arrangement = splitMode === 'quartered' ? 'single' : rng.pick(['single', 'rhythm-3'] as const);
    const splitFrac = rng.pick([0.52, 0.6] as const);
    const motifId =
      arrangement === 'rhythm-3'
        ? pickMotif('small', rng)
        : pickMotifFromSlots(
            splitMode === 'vertical' ? ['tall', 'center'] : splitMode === 'horizontal' ? ['wide', 'center'] : ['center', 'small'],
            rng,
          ).id;
    const hasAccentSplit = colorCount === 5 || (colorCount === 4 && rng.chance(0.5));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentSplit);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];
      const secondRole: V4ColorRole = colorCount === 2 ? 'motif' : 'secondary';
      const motifRole: V4ColorRole = 'motif';

      if (splitMode === 'horizontal') {
        const ySplit = roundCoord(h * splitFrac);
        const trimHalf = hasTrim ? roundCoord(Math.max(2, minDim * 0.035)) : 0;
        const trimTop = roundCoord(ySplit - trimHalf);
        const trimBot = roundCoord(ySplit + trimHalf);

        if (hasAccentSplit) {
          const midX = roundCoord(w * 0.5);
          shapes.push(
            makeSpanRect(0, trimBot, midX, h, secondRole),
            makeSpanRect(midX, trimBot, w, h, 'accent'),
          );
          neighbors.push([secondRole, 'accent']);
        } else {
          shapes.push(makeSpanRect(0, trimBot, w, h, secondRole));
        }

        if (hasTrim) {
          shapes.push(makeSpanRect(0, trimTop, w, trimBot, 'trim'));
          neighbors.push(['field', 'trim'], [secondRole, 'trim']);
          if (hasAccentSplit) neighbors.push(['accent', 'trim']);
        } else {
          neighbors.push(['field', secondRole]);
          if (hasAccentSplit) neighbors.push(['field', 'accent']);
        }

        const clearH = trimTop;
        if (arrangement === 'rhythm-3') {
          shapes.push(...placeRhythmThreeInRect(motifId, 0, 0, w, clearH, motifRole));
        } else {
          shapes.push(
            makeFittedMotif(motifId, w * 0.5, clearH * 0.5, w * 0.62, clearH * 0.72, motifRole),
          );
        }
        neighbors.push(['field', motifRole]);
        return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'field']]);
      }

      if (splitMode === 'vertical') {
        const xSplit = roundCoord(w * splitFrac);
        const trimHalf = hasTrim ? roundCoord(Math.max(2, minDim * 0.035)) : 0;
        const trimLeft = roundCoord(xSplit - trimHalf);
        const trimRight = roundCoord(xSplit + trimHalf);

        if (hasAccentSplit) {
          const midY = roundCoord(h * 0.5);
          shapes.push(
            makeSpanRect(trimRight, 0, w, midY, secondRole),
            makeSpanRect(trimRight, midY, w, h, 'accent'),
          );
          neighbors.push([secondRole, 'accent']);
        } else {
          shapes.push(makeSpanRect(trimRight, 0, w, h, secondRole));
        }

        if (hasTrim) {
          shapes.push(makeSpanRect(trimLeft, 0, trimRight, h, 'trim'));
          neighbors.push(['field', 'trim'], [secondRole, 'trim']);
          if (hasAccentSplit) neighbors.push(['accent', 'trim']);
        } else {
          neighbors.push(['field', secondRole]);
          if (hasAccentSplit) neighbors.push(['field', 'accent']);
        }

        const clearW = trimLeft;
        if (arrangement === 'rhythm-3') {
          shapes.push(...placeRhythmThreeInRect(motifId, 0, 0, clearW, h, motifRole));
        } else {
          shapes.push(
            makeFittedMotif(motifId, clearW * 0.5, h * 0.5, clearW * 0.68, h * 0.68, motifRole),
          );
        }
        neighbors.push(['field', motifRole]);
        return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'field']]);
      }

      // Quartered split with focal emblem in top-hoist 'field' quarter.
      const sx = roundCoord(w * 0.5);
      const sy = roundCoord(h * 0.5);
      const halfT = hasTrim ? roundCoord(Math.max(2, minDim * 0.035)) : 0;
      const q2Role: V4ColorRole = hasAccentSplit ? 'accent' : secondRole;

      shapes.push(
        makeSpanRect(sx, 0, w, sy, secondRole),
        makeSpanRect(0, sy, sx, h, q2Role),
      );

      if (hasTrim) {
        shapes.push(
          makeSpanRect(sx - halfT, 0, sx + halfT, h, 'trim'),
          makeSpanRect(0, sy - halfT, w, sy + halfT, 'trim'),
        );
        neighbors.push(['field', 'trim'], [secondRole, 'trim']);
        if (hasAccentSplit) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', secondRole]);
        if (hasAccentSplit) neighbors.push(['field', 'accent']);
      }

      const qw = sx - halfT;
      const qh = sy - halfT;
      shapes.push(makeFittedMotif(motifId, qw * 0.5, qh * 0.5, qw * 0.64, qh * 0.64, motifRole));
      neighbors.push(['field', motifRole]);
      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'field']]);
    };
  },
};

// ============================================================================
// 2. WEDGE FAMILY (2 motif-free, 2 motif)
// ============================================================================

const wedgeDividedPlain: V4Composition = {
  id: 'wedge-divided-plain',
  family: 'wedge',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const depthFrac = rng.pick([0.28, 0.38, 0.48, 0.6] as const);
    const fromFly = colorCount === 2 && rng.chance(0.35);
    const flyMode = rng.pick(['bicolor', 'tricolor-band'] as const);
    const trimFrac = rng.pick([0.07, 0.11] as const);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const apexX = roundCoord(w * depthFrac);
      const cy = roundCoord(h * 0.5);

      if (colorCount === 2) {
        const triPoints: readonly Point[] = fromFly
          ? [
              [roundCoord(w), 0],
              [roundCoord(w - apexX), cy],
              [roundCoord(w), roundCoord(h)],
            ]
          : [
              [0, 0],
              [apexX, cy],
              [0, roundCoord(h)],
            ];
        const shapes: V4Shape[] = [
          makeRectShape(0, 0, w, h, 'field'),
          makePolygonShape(triPoints, 'secondary'),
        ];
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'secondary']],
          [['secondary', 'field']],
        );
      }

      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];
      const focalPairs: V4ColorPair[] = [];

      if (flyMode === 'bicolor') {
        shapes.push(makeSpanRect(0, cy, w, h, 'accent'));
        neighbors.push(['field', 'accent']);
      } else {
        const y1 = roundCoord(h * 0.25);
        const y2 = roundCoord(h * 0.75);
        shapes.push(makeSpanRect(0, y1, w, y2, 'accent'));
        neighbors.push(['field', 'accent']);
      }

      if (colorCount === 4) {
        const trimPerp = Math.max(3, Math.min(w, h) * trimFrac);
        const rawDx = (trimPerp * Math.hypot(apexX, h * 0.5)) / (h * 0.5);
        const dx = roundCoord(Math.min(w * 0.25, w * 0.85 - apexX, rawDx));
        shapes.push(
          makePolygonShape(
            [
              [0, 0],
              [dx, 0],
              [roundCoord(apexX + dx), cy],
              [dx, roundCoord(h)],
              [0, roundCoord(h)],
            ],
            'trim',
          ),
        );
        neighbors.push(['field', 'trim'], ['accent', 'trim'], ['trim', 'secondary']);
        focalPairs.push(['secondary', 'trim']);
      } else {
        neighbors.push(['secondary', 'field'], ['secondary', 'accent']);
        focalPairs.push(['secondary', 'field'], ['secondary', 'accent']);
      }

      shapes.push(
        makePolygonShape(
          [
            [0, 0],
            [apexX, cy],
            [0, roundCoord(h)],
          ],
          'secondary',
        ),
      );
      return makeLayout(this.id, this.family, size, shapes, neighbors, focalPairs);
    };
  },
};

const wedgePallPlain: V4Composition = {
  id: 'wedge-pall-plain',
  family: 'wedge',
  colorCounts: [3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const junctionFrac = rng.pick([0.38, 0.48, 0.56] as const);
    const armHalfFrac = rng.pick([0.09, 0.13] as const);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cy = roundCoord(h * 0.5);
      const ht = roundCoord(Math.max(3, minDim * armHalfFrac));
      const jx = roundCoord(w * junctionFrac);
      const dx = roundCoord(Math.min(w * 0.22, (ht * Math.hypot(jx, cy)) / cy));
      const pallTopY = roundCoord(cy - ht);
      const pallBotY = roundCoord(cy + ht);
      const hoistApexX = roundCoord(Math.max(w * 0.14, jx - dx * 0.5));
      const armJoinX =
        colorCount === 4
          ? roundCoord(Math.min(w * 0.86, hoistApexX * ((cy - ht) / cy) + dx))
          : roundCoord(Math.min(w * 0.84, jx + dx));

      const shapes: V4Shape[] = [
        makeRectShape(0, 0, w, h, 'field'),
        makeSpanRect(0, cy, w, h, 'accent'),
      ];

      const pallPoly = makePolygonShape(
        [
          [0, 0],
          [dx, 0],
          [armJoinX, pallTopY],
          [roundCoord(w), pallTopY],
          [roundCoord(w), pallBotY],
          [armJoinX, pallBotY],
          [dx, roundCoord(h)],
          [0, roundCoord(h)],
        ],
        colorCount === 4 ? 'trim' : 'secondary',
      );
      shapes.push(pallPoly);

      if (colorCount === 3) {
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [
            ['field', 'secondary'],
            ['accent', 'secondary'],
          ],
          [
            ['secondary', 'field'],
            ['secondary', 'accent'],
          ],
        );
      }

      shapes.push(
        makePolygonShape(
          [
            [0, 0],
            [hoistApexX, cy],
            [0, roundCoord(h)],
          ],
          'secondary',
        ),
      );
      return makeLayout(
        this.id,
        this.family,
        size,
        shapes,
        [
          ['field', 'trim'],
          ['accent', 'trim'],
          ['trim', 'secondary'],
        ],
        [
          ['trim', 'field'],
          ['trim', 'accent'],
          ['secondary', 'trim'],
        ],
      );
    };
  },
};

const wedgeHoistMotif: V4Composition = {
  id: 'wedge-hoist-motif',
  family: 'wedge',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const depthFrac = rng.pick([0.38, 0.48, 0.58] as const);
    const flyMode = rng.pick(['bicolor', 'tricolor-band'] as const);
    const motifId = pickMotifFromSlots(['center', 'small'], rng).id;
    const hasAccentFly = colorCount === 5 || (colorCount === 4 && rng.chance(0.5));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentFly);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const apexX = roundCoord(w * depthFrac);
      const cy = roundCoord(h * 0.5);
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];

      if (colorCount === 2) {
        shapes.push(
          makePolygonShape(
            [
              [0, 0],
              [apexX, cy],
              [0, roundCoord(h)],
            ],
            'secondary',
          ),
        );
        const bounds = computeHoistTriangleMotifBounds(apexX, h);
        shapes.push(makeFittedMotif(motifId, bounds.cx, bounds.cy, bounds.maxW, bounds.maxH, 'field'));
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'secondary']],
          [['field', 'secondary']],
        );
      }

      const neighbors: V4ColorPair[] = [];

      if (hasAccentFly) {
        if (flyMode === 'bicolor') {
          shapes.push(makeSpanRect(0, cy, w, h, 'accent'));
        } else {
          shapes.push(makeSpanRect(0, roundCoord(h * 0.25), w, roundCoord(h * 0.75), 'accent'));
        }
      }

      if (hasTrim) {
        const trimPerp = Math.max(3, Math.min(w, h) * 0.06);
        const rawDx = (trimPerp * Math.hypot(apexX, h * 0.5)) / (h * 0.5);
        const dx = roundCoord(Math.min(w * 0.22, w * 0.85 - apexX, rawDx));
        shapes.push(
          makePolygonShape(
            [
              [0, 0],
              [dx, 0],
              [roundCoord(apexX + dx), cy],
              [dx, roundCoord(h)],
              [0, roundCoord(h)],
            ],
            'trim',
          ),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasAccentFly) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
        if (hasAccentFly) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(
        makePolygonShape(
          [
            [0, 0],
            [apexX, cy],
            [0, roundCoord(h)],
          ],
          'secondary',
        ),
      );

      const bounds = computeHoistTriangleMotifBounds(apexX, h);
      shapes.push(makeFittedMotif(motifId, bounds.cx, bounds.cy, bounds.maxW, bounds.maxH, 'motif'));
      neighbors.push(['secondary', 'motif']);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [['motif', 'secondary']]);
    };
  },
};

const wedgeFlyMotif: V4Composition = {
  id: 'wedge-fly-motif',
  family: 'wedge',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const depthFrac = rng.pick([0.26, 0.34] as const);
    const motifId = pickMotifFromSlots(['wide', 'center'], rng).id;
    const hasBorders = colorCount === 5 || (colorCount === 4 && rng.chance(0.5));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasBorders);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const apexX = roundCoord(w * depthFrac);
      const cy = roundCoord(h * 0.5);
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];

      if (colorCount === 2) {
        shapes.push(
          makePolygonShape(
            [
              [0, 0],
              [apexX, cy],
              [0, roundCoord(h)],
            ],
            'motif',
          ),
        );
        const flyW = w - apexX;
        const cx = apexX + flyW * 0.52;
        shapes.push(makeFittedMotif(motifId, cx, cy, flyW * 0.66, h * 0.66, 'motif'));
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'motif']],
          [['motif', 'field']],
        );
      }

      const neighbors: V4ColorPair[] = [];

      let borderH = 0;
      if (hasBorders) {
        borderH = roundCoord(h * 0.13);
        shapes.push(
          makeSpanRect(0, 0, w, borderH, 'accent'),
          makeSpanRect(0, roundCoord(h - borderH), w, h, 'accent'),
        );
        neighbors.push(['field', 'accent']);
      }

      let wedgeEdgeX = apexX;
      if (hasTrim) {
        const trimPerp = Math.max(3, Math.min(w, h) * 0.055);
        const rawDx = (trimPerp * Math.hypot(apexX, h * 0.5)) / (h * 0.5);
        const dx = roundCoord(Math.min(w * 0.16, w * 0.65 - apexX, rawDx));
        wedgeEdgeX = roundCoord(apexX + dx);
        shapes.push(
          makePolygonShape(
            [
              [0, 0],
              [dx, 0],
              [wedgeEdgeX, cy],
              [dx, roundCoord(h)],
              [0, roundCoord(h)],
            ],
            'trim',
          ),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasBorders) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
        if (hasBorders) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(
        makePolygonShape(
          [
            [0, 0],
            [apexX, cy],
            [0, roundCoord(h)],
          ],
          'secondary',
        ),
      );

      const flyStart = wedgeEdgeX;
      const flyW = w - flyStart;
      const clearH = h - 2 * borderH;
      const cx = flyStart + flyW * 0.52;
      shapes.push(makeFittedMotif(motifId, cx, cy, flyW * 0.66, clearH * 0.66, 'motif'));
      neighbors.push(['field', 'motif']);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [['motif', 'field']]);
    };
  },
};

// ============================================================================
// 3. CROSS FAMILY (2 motif-free, 2 motif)
// ============================================================================

const crossOffsetPlain: V4Composition = {
  id: 'cross-offset-plain',
  family: 'cross',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const crossXFrac = rng.pick([0.28, 0.38, 0.5, 0.62] as const);
    const crossYFrac = rng.pick([0.38, 0.5, 0.62] as const);
    const armFrac = rng.pick([0.13, 0.18, 0.24] as const);
    const quartered = colorCount === 4 || (colorCount === 3 && rng.chance(0.45));
    const hasTrim = colorCount === 4 || (colorCount === 3 && !quartered);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = roundCoord(w * crossXFrac);
      const cy = roundCoord(h * crossYFrac);
      const armT = roundCoord(Math.min(minDim * armFrac, w * 0.36, h * 0.36));
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (quartered) {
        shapes.push(makeSpanRect(cx, 0, w, cy, 'accent'), makeSpanRect(0, cy, cx, h, 'accent'));
      }

      if (hasTrim) {
        const trimT = roundCoord(Math.max(3, armT * 0.22));
        const outerT = armT + 2 * trimT;
        shapes.push(
          makeSpanRect(cx - outerT * 0.5, 0, cx + outerT * 0.5, h, 'trim'),
          makeSpanRect(0, cy - outerT * 0.5, w, cy + outerT * 0.5, 'trim'),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (quartered) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
        if (quartered) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(
        makeSpanRect(cx - armT * 0.5, 0, cx + armT * 0.5, h, 'secondary'),
        makeSpanRect(0, cy - armT * 0.5, w, cy + armT * 0.5, 'secondary'),
      );

      const focalPairs: V4ColorPair[] = hasTrim
        ? [['secondary', 'trim']]
        : quartered
          ? [
              ['secondary', 'field'],
              ['secondary', 'accent'],
            ]
          : [['secondary', 'field']];
      return makeLayout(this.id, this.family, size, shapes, neighbors, focalPairs);
    };
  },
};

const crossBarOffsetPlain: V4Composition = {
  id: 'cross-bar-offset-plain',
  family: 'cross',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const vertical = rng.chance(0.55);
    const posFrac = rng.pick([0.24, 0.36, 0.5, 0.64] as const);
    const barFrac = rng.pick([0.14, 0.2, 0.26] as const);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];
      const focalPairs: V4ColorPair[] = [];

      if (vertical) {
        const bx = roundCoord(w * posFrac);
        const bw = roundCoord(w * barFrac);
        const x0 = roundCoord(bx - bw * 0.5);
        const x1 = roundCoord(bx + bw * 0.5);
        if (colorCount === 4) {
          shapes.push(makeSpanRect(bx, 0, w, h, 'accent'));
        }
        if (colorCount >= 3) {
          const trimW = roundCoord(Math.max(3, bw * 0.24));
          shapes.push(makeSpanRect(x0 - trimW, 0, x1 + trimW, h, 'trim'));
          neighbors.push(['field', 'trim'], ['trim', 'secondary']);
          if (colorCount === 4) neighbors.push(['accent', 'trim']);
          focalPairs.push(['secondary', 'trim']);
        } else {
          neighbors.push(['field', 'secondary']);
          focalPairs.push(['secondary', 'field']);
        }
        shapes.push(makeSpanRect(x0, 0, x1, h, 'secondary'));
      } else {
        const by = roundCoord(h * posFrac);
        const bh = roundCoord(h * barFrac);
        const y0 = roundCoord(by - bh * 0.5);
        const y1 = roundCoord(by + bh * 0.5);
        if (colorCount === 4) {
          shapes.push(makeSpanRect(0, by, w, h, 'accent'));
        }
        if (colorCount >= 3) {
          const trimH = roundCoord(Math.max(3, bh * 0.24));
          shapes.push(makeSpanRect(0, y0 - trimH, w, y1 + trimH, 'trim'));
          neighbors.push(['field', 'trim'], ['trim', 'secondary']);
          if (colorCount === 4) neighbors.push(['accent', 'trim']);
          focalPairs.push(['secondary', 'trim']);
        } else {
          neighbors.push(['field', 'secondary']);
          focalPairs.push(['secondary', 'field']);
        }
        shapes.push(makeSpanRect(0, y0, w, y1, 'secondary'));
      }

      return makeLayout(this.id, this.family, size, shapes, neighbors, focalPairs);
    };
  },
};

const crossHubMotif: V4Composition = {
  id: 'cross-hub-motif',
  family: 'cross',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const nordic = rng.chance(0.5);
    const crossXFrac = nordic ? 0.38 : 0.5;
    const armFrac = rng.pick([0.19, 0.24] as const);
    const motifId = pickMotif(nordic ? 'small' : 'center', rng);
    const hasAccentQuarters = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentQuarters);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = roundCoord(w * crossXFrac);
      const cy = roundCoord(h * 0.5);
      const armT = roundCoord(minDim * armFrac);
      const hubR = roundCoord(Math.min(armT * 0.96, cx * 0.72, (w - cx) * 0.72, cy * 0.72));
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];

      if (colorCount === 2) {
        shapes.push(
          makeSpanRect(cx - armT * 0.5, 0, cx + armT * 0.5, h, 'secondary'),
          makeSpanRect(0, cy - armT * 0.5, w, cy + armT * 0.5, 'secondary'),
          makeCircleShape(cx, cy, hubR, 'secondary'),
          makeFittedMotif(motifId, cx, cy, hubR * 1.16, hubR * 1.16, 'field'),
        );
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'secondary']],
          [['field', 'secondary']],
        );
      }

      const neighbors: V4ColorPair[] = [];

      if (hasAccentQuarters) {
        shapes.push(makeSpanRect(cx, 0, w, cy, 'accent'), makeSpanRect(0, cy, cx, h, 'accent'));
      }

      if (hasTrim) {
        const trimT = roundCoord(Math.max(3, armT * 0.2));
        const outerT = armT + 2 * trimT;
        shapes.push(
          makeSpanRect(cx - outerT * 0.5, 0, cx + outerT * 0.5, h, 'trim'),
          makeSpanRect(0, cy - outerT * 0.5, w, cy + outerT * 0.5, 'trim'),
          makeCircleShape(cx, cy, hubR + trimT, 'trim'),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasAccentQuarters) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
        if (hasAccentQuarters) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(
        makeSpanRect(cx - armT * 0.5, 0, cx + armT * 0.5, h, 'secondary'),
        makeSpanRect(0, cy - armT * 0.5, w, cy + armT * 0.5, 'secondary'),
        makeCircleShape(cx, cy, hubR, 'secondary'),
      );

      const maxSide = hubR * 1.16;
      shapes.push(makeFittedMotif(motifId, cx, cy, maxSide, maxSide, 'motif'));
      neighbors.push(['secondary', 'motif']);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [['motif', 'secondary']]);
    };
  },
};

const crossCantonMotif: V4Composition = {
  id: 'cross-canton-motif',
  family: 'cross',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const crossXFrac = rng.pick([0.38, 0.46] as const);
    const armFrac = rng.pick([0.15, 0.19] as const);
    const motifId = pickMotif('small', rng);
    const hasAccent = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccent);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = roundCoord(w * crossXFrac);
      const cy = roundCoord(h * 0.5);
      const armT = roundCoord(minDim * armFrac);
      const trimT = hasTrim ? roundCoord(Math.max(3, armT * 0.2)) : 0;
      const clearT = armT + 2 * trimT;

      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      if (colorCount === 2) {
        shapes.push(
          makeSpanRect(cx - armT * 0.5, 0, cx + armT * 0.5, h, 'motif'),
          makeSpanRect(0, cy - armT * 0.5, w, cy + armT * 0.5, 'motif'),
        );
        const qxMax = cx - armT * 0.5;
        const qyMax = cy - armT * 0.5;
        shapes.push(
          makeFittedMotif(motifId, qxMax * 0.5, qyMax * 0.5, qxMax * 0.68, qyMax * 0.68, 'motif'),
        );
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'motif']],
          [['motif', 'field']],
        );
      }

      const neighbors: V4ColorPair[] = [];

      if (hasAccent) {
        shapes.push(makeSpanRect(cx, 0, w, cy, 'accent'), makeSpanRect(0, cy, cx, h, 'accent'));
      }

      if (hasTrim) {
        shapes.push(
          makeSpanRect(cx - clearT * 0.5, 0, cx + clearT * 0.5, h, 'trim'),
          makeSpanRect(0, cy - clearT * 0.5, w, cy + clearT * 0.5, 'trim'),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasAccent) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
        if (hasAccent) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(
        makeSpanRect(cx - armT * 0.5, 0, cx + armT * 0.5, h, 'secondary'),
        makeSpanRect(0, cy - armT * 0.5, w, cy + armT * 0.5, 'secondary'),
      );

      const qxMax = cx - clearT * 0.5;
      const qyMax = cy - clearT * 0.5;
      const maxW = qxMax * 0.68;
      const maxH = qyMax * 0.68;
      shapes.push(makeFittedMotif(motifId, qxMax * 0.5, qyMax * 0.5, maxW, maxH, 'motif'));
      neighbors.push(['field', 'motif']);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [['motif', 'field']]);
    };
  },
};

// ============================================================================
// 4. DIAGONAL FAMILY (2 motif-free, 2 motif)
// ============================================================================

const diagonalSplitTrim: V4Composition = {
  id: 'diagonal-split-trim',
  family: 'diagonal',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const rising = rng.chance(0.5);
    const shiftFrac = rng.pick([0, 0.12, -0.12, 0.22] as const);
    const trimFrac = rng.pick([0.05, 0.085] as const);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      let pA: Point;
      let pB: Point;
      if (rising) {
        pA = shiftFrac >= 0 ? [w * shiftFrac, h] : [0, h * (1 + shiftFrac)];
        pB = shiftFrac >= 0 ? [w * (1 - shiftFrac), 0] : [w, h * -shiftFrac];
      } else {
        pA = shiftFrac >= 0 ? [w * shiftFrac, 0] : [0, h * -shiftFrac];
        pB = shiftFrac >= 0 ? [w * (1 - shiftFrac), h] : [w, h * (1 + shiftFrac)];
      }

      const halfSideRole: V4ColorRole = colorCount === 4 ? 'accent' : 'secondary';
      const shapes: V4Shape[] = [
        makeRectShape(0, 0, w, h, 'field'),
        makeClippedHalfPlane(pA[0], pA[1], pB[0], pB[1], rising, w, h, halfSideRole),
      ];

      if (colorCount === 2) {
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'secondary']],
          [['secondary', 'field']],
        );
      }

      if (colorCount === 3) {
        const halfT = Math.max(3, minDim * trimFrac);
        shapes.push(makeClippedBand(pA[0], pA[1], pB[0], pB[1], halfT, w, h, 'trim'));
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [
            ['field', 'trim'],
            ['trim', 'secondary'],
          ],
          [
            ['trim', 'field'],
            ['trim', 'secondary'],
          ],
        );
      }

      const outerHalfT = Math.max(6, minDim * (trimFrac + 0.055));
      const innerHalfT = Math.max(3, minDim * 0.045);
      shapes.push(
        makeClippedBand(pA[0], pA[1], pB[0], pB[1], outerHalfT, w, h, 'trim'),
        makeClippedBand(pA[0], pA[1], pB[0], pB[1], innerHalfT, w, h, 'secondary'),
      );
      return makeLayout(
        this.id,
        this.family,
        size,
        shapes,
        [
          ['field', 'trim'],
          ['accent', 'trim'],
          ['trim', 'secondary'],
        ],
        [['secondary', 'trim']],
      );
    };
  },
};

const diagonalBendPlain: V4Composition = {
  id: 'diagonal-bend-plain',
  family: 'diagonal',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const rising = rng.chance(0.5);
    const halfFrac = rng.pick([0.1, 0.15, 0.2, 0.24] as const);
    const splitField = colorCount === 4 || (colorCount === 3 && rng.chance(0.45));
    const hasTrim = colorCount === 4 || (colorCount === 3 && !splitField);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const pA: Point = rising ? [0, h] : [0, 0];
      const pB: Point = rising ? [w, 0] : [w, h];
      const ht = Math.min(minDim * halfFrac, (w * h * 0.34) / Math.hypot(w, h));

      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (splitField) {
        shapes.push(makeClippedHalfPlane(pA[0], pA[1], pB[0], pB[1], rising, w, h, 'accent'));
      }

      if (hasTrim) {
        const trimT = Math.max(3, ht * 0.28);
        shapes.push(makeClippedBand(pA[0], pA[1], pB[0], pB[1], ht + trimT, w, h, 'trim'));
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (splitField) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
        if (splitField) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(makeClippedBand(pA[0], pA[1], pB[0], pB[1], ht, w, h, 'secondary'));
      const focalPairs: V4ColorPair[] = hasTrim
        ? [['secondary', 'trim']]
        : splitField
          ? [
              ['secondary', 'field'],
              ['secondary', 'accent'],
            ]
          : [['secondary', 'field']];
      return makeLayout(this.id, this.family, size, shapes, neighbors, focalPairs);
    };
  },
};

const diagonalBendMotif: V4Composition = {
  id: 'diagonal-bend-motif',
  family: 'diagonal',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const rising = rng.chance(0.5);
    const rhythm = rng.chance(0.65);
    const motifId = rhythm ? pickMotif('small', rng) : pickMotifFromSlots(['center', 'small'], rng).id;
    const splitField = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !splitField);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const len = Math.hypot(w, h);
      const pA: Point = rising ? [0, h] : [0, 0];
      const pB: Point = rising ? [w, 0] : [w, h];
      const ht = Math.min(minDim * 0.17, (w * h * 0.34) / len);
      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';

      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (splitField) {
        shapes.push(makeClippedHalfPlane(pA[0], pA[1], pB[0], pB[1], rising, w, h, 'accent'));
      }

      if (hasTrim) {
        const trimT = Math.max(3, ht * 0.25);
        shapes.push(makeClippedBand(pA[0], pA[1], pB[0], pB[1], ht + trimT, w, h, 'trim'));
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (splitField) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
        if (splitField) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(makeClippedBand(pA[0], pA[1], pB[0], pB[1], ht, w, h, 'secondary'));

      // Guarantee box corners stay inside bend with >= 20% perpendicular margin.
      const maxPerpSide = ((1.56 * ht * len) / (w + h));
      const positions = rhythm ? [0.26, 0.5, 0.74] : [0.5];
      const maxSpacingSide = rhythm ? 0.22 * len * 0.68 : maxPerpSide;
      const side = Math.min(maxPerpSide, maxSpacingSide);

      for (const t of positions) {
        const mx = t * w;
        const my = rising ? (1 - t) * h : t * h;
        shapes.push(makeFittedMotif(motifId, mx, my, side, side, motifRole));
      }
      neighbors.push(['secondary', motifRole]);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

const diagonalCornerMotif: V4Composition = {
  id: 'diagonal-corner-motif',
  family: 'diagonal',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const rising = rng.chance(0.5);
    const motifId = pickMotifFromSlots(['center', 'small'], rng).id;
    const hasAccentBorder = colorCount === 5;
    const hasTrim = colorCount >= 4;

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const pA: Point = rising ? [0, h] : [0, 0];
      const pB: Point = rising ? [w, 0] : [w, h];
      const halfRole: V4ColorRole = colorCount === 2 ? 'motif' : 'secondary';

      const shapes: V4Shape[] = [
        makeRectShape(0, 0, w, h, 'field'),
        makeClippedHalfPlane(pA[0], pA[1], pB[0], pB[1], rising, w, h, halfRole),
      ];
      const neighbors: V4ColorPair[] = [];

      let bandHalfT = 0;
      if (hasTrim) {
        bandHalfT = Math.max(3, minDim * 0.045);
        shapes.push(makeClippedBand(pA[0], pA[1], pB[0], pB[1], bandHalfT, w, h, 'trim'));
        neighbors.push(['field', 'trim'], [halfRole, 'trim']);
      } else {
        neighbors.push(['field', halfRole]);
      }

      let edgePad = 0;
      if (hasAccentBorder) {
        edgePad = roundCoord(Math.max(4, minDim * 0.055));
        shapes.push(
          makeSpanRect(0, 0, w, edgePad, 'accent'),
          makeSpanRect(0, h - edgePad, w, h, 'accent'),
        );
        neighbors.push(['field', 'accent'], [halfRole, 'accent']);
        if (hasTrim) neighbors.push(['trim', 'accent']);
      }

      // Upper-hoist triangle incenter for rising, lower-hoist triangle incenter for falling.
      const innerW = w * (1 - edgePad / h);
      const innerH = h - 2 * edgePad;
      const inradius = (innerW * innerH) / (innerW + innerH + Math.hypot(innerW, innerH));
      const clearR = Math.max(8, inradius - bandHalfT);
      const cx = inradius * 0.94;
      const cy = rising ? edgePad + inradius * 0.94 : h - edgePad - inradius * 0.94;
      const side = clearR * 0.96;

      shapes.push(makeFittedMotif(motifId, cx, cy, side, side, 'motif'));
      neighbors.push(['field', 'motif']);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [['motif', 'field']]);
    };
  },
};

// ============================================================================
// 5. SALTIRE FAMILY (1 motif-free, 2 motif)
// ============================================================================

const saltirePlain: V4Composition = {
  id: 'saltire-plain',
  family: 'saltire',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const halfFrac = rng.pick([0.085, 0.12, 0.16, 0.2] as const);
    const hasSideTriangles = colorCount === 4 || (colorCount === 3 && rng.chance(0.5));
    const hasTrim = colorCount === 4 || (colorCount === 3 && !hasSideTriangles);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const len = Math.hypot(w, h);
      const ht = Math.min(minDim * halfFrac, (w * h * 0.24) / len);
      const cx = roundCoord(w * 0.5);
      const cy = roundCoord(h * 0.5);

      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (hasSideTriangles) {
        shapes.push(
          makePolygonShape(
            [
              [0, 0],
              [cx, cy],
              [0, roundCoord(h)],
            ],
            'accent',
          ),
          makePolygonShape(
            [
              [roundCoord(w), 0],
              [roundCoord(w), roundCoord(h)],
              [cx, cy],
            ],
            'accent',
          ),
        );
      }

      if (hasTrim) {
        const trimT = Math.max(3, ht * 0.3);
        shapes.push(
          makeClippedBand(0, 0, w, h, ht + trimT, w, h, 'trim'),
          makeClippedBand(0, h, w, 0, ht + trimT, w, h, 'trim'),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasSideTriangles) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
        if (hasSideTriangles) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(
        makeClippedBand(0, 0, w, h, ht, w, h, 'secondary'),
        makeClippedBand(0, h, w, 0, ht, w, h, 'secondary'),
      );

      const focalPairs: V4ColorPair[] = hasTrim
        ? [['secondary', 'trim']]
        : hasSideTriangles
          ? [
              ['secondary', 'field'],
              ['secondary', 'accent'],
            ]
          : [['secondary', 'field']];
      return makeLayout(this.id, this.family, size, shapes, neighbors, focalPairs);
    };
  },
};

const saltireMedallionMotif: V4Composition = {
  id: 'saltire-medallion-motif',
  family: 'saltire',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const htFrac = rng.pick([0.095, 0.125] as const);
    const radiusFrac = rng.pick([0.25, 0.3] as const);
    const motifId = pickMotif('center', rng);
    const hasSideTriangles = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasSideTriangles);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const len = Math.hypot(w, h);
      const cx = roundCoord(w * 0.5);
      const cy = roundCoord(h * 0.5);
      const ht = Math.min(minDim * htFrac, (w * h * 0.24) / len);
      const radius = roundCoord(minDim * radiusFrac);
      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';

      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (hasSideTriangles) {
        shapes.push(
          makePolygonShape(
            [
              [0, 0],
              [cx, cy],
              [0, roundCoord(h)],
            ],
            'accent',
          ),
          makePolygonShape(
            [
              [roundCoord(w), 0],
              [roundCoord(w), roundCoord(h)],
              [cx, cy],
            ],
            'accent',
          ),
        );
      }

      if (hasTrim) {
        const trimT = Math.max(3, ht * 0.3);
        shapes.push(
          makeClippedBand(0, 0, w, h, ht + trimT, w, h, 'trim'),
          makeClippedBand(0, h, w, 0, ht + trimT, w, h, 'trim'),
          makeClippedBand(0, 0, w, h, ht, w, h, 'secondary'),
          makeClippedBand(0, h, w, 0, ht, w, h, 'secondary'),
          makeCircleShape(cx, cy, radius + trimT, 'trim'),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasSideTriangles) neighbors.push(['accent', 'trim']);
      } else {
        shapes.push(
          makeClippedBand(0, 0, w, h, ht, w, h, 'secondary'),
          makeClippedBand(0, h, w, 0, ht, w, h, 'secondary'),
        );
        neighbors.push(['field', 'secondary']);
        if (hasSideTriangles) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(makeCircleShape(cx, cy, radius, 'secondary'));
      const maxSide = radius * 1.18;
      shapes.push(makeFittedMotif(motifId, cx, cy, maxSide, maxSide, motifRole));
      neighbors.push(['secondary', motifRole]);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

const saltireLozengeMotif: V4Composition = {
  id: 'saltire-lozenge-motif',
  family: 'saltire',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const motifId = pickMotifFromSlots(['center', 'small'], rng).id;
    const hasSideTriangles = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasSideTriangles);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const len = Math.hypot(w, h);
      const cx = roundCoord(w * 0.5);
      const cy = roundCoord(h * 0.5);
      const ht = Math.min(minDim * 0.095, (w * h * 0.22) / len);
      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';

      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (hasSideTriangles) {
        shapes.push(
          makePolygonShape(
            [
              [0, 0],
              [cx, cy],
              [0, roundCoord(h)],
            ],
            'accent',
          ),
          makePolygonShape(
            [
              [roundCoord(w), 0],
              [roundCoord(w), roundCoord(h)],
              [cx, cy],
            ],
            'accent',
          ),
        );
      }

      const dx = roundCoord(Math.min(w * 0.28, minDim * 0.36));
      const dy = roundCoord(Math.min(h * 0.32, minDim * 0.36));

      if (hasTrim) {
        const trimT = Math.max(3, ht * 0.32);
        const odx = roundCoord(Math.min(w * 0.36, dx + trimT * 1.4));
        const ody = roundCoord(Math.min(h * 0.4, dy + trimT * 1.4));
        shapes.push(
          makeClippedBand(0, 0, w, h, ht + trimT, w, h, 'trim'),
          makeClippedBand(0, h, w, 0, ht + trimT, w, h, 'trim'),
          makeClippedBand(0, 0, w, h, ht, w, h, 'secondary'),
          makeClippedBand(0, h, w, 0, ht, w, h, 'secondary'),
          makePolygonShape(
            [
              [cx, roundCoord(cy - ody)],
              [roundCoord(cx + odx), cy],
              [cx, roundCoord(cy + ody)],
              [roundCoord(cx - odx), cy],
            ],
            'trim',
          ),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasSideTriangles) neighbors.push(['accent', 'trim']);
      } else {
        shapes.push(
          makeClippedBand(0, 0, w, h, ht, w, h, 'secondary'),
          makeClippedBand(0, h, w, 0, ht, w, h, 'secondary'),
        );
        neighbors.push(['field', 'secondary']);
        if (hasSideTriangles) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(
        makePolygonShape(
          [
            [cx, roundCoord(cy - dy)],
            [roundCoord(cx + dx), cy],
            [cx, roundCoord(cy + dy)],
            [roundCoord(cx - dx), cy],
          ],
          'secondary',
        ),
      );

      const maxSide = ((2 * dx * dy) / (dx + dy)) * 0.8;
      shapes.push(makeFittedMotif(motifId, cx, cy, maxSide, maxSide, motifRole));
      neighbors.push(['secondary', motifRole]);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

// ============================================================================
// 6. CANTON FAMILY (1 motif-free, 3 motif)
// ============================================================================

const cantonPlain: V4Composition = {
  id: 'canton-plain',
  family: 'canton',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const baseW = rng.pick([0.34, 0.42, 0.5] as const);
    const baseH = rng.pick([0.42, 0.52, 0.6] as const);
    const stripeCount = rng.pick([2, 3, 5] as const);
    const twoColorFeature = rng.pick(['plain', 'inner-cross', 'bottom-band'] as const);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const { cw, ch } = computeAdaptiveCanton(w, h, baseW, baseH);
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (colorCount >= 3) {
        if (stripeCount === 2) {
          shapes.push(makeSpanRect(0, ch, w, h, 'accent'));
        } else {
          for (let i = 1; i < stripeCount; i += 2) {
            const y0 = roundCoord((i * h) / stripeCount);
            const y1 = roundCoord(((i + 1) * h) / stripeCount);
            shapes.push(makeSpanRect(0, y0, w, y1, 'accent'));
          }
        }
        neighbors.push(['field', 'accent']);
      }

      if (colorCount === 4) {
        const trimT = roundCoord(Math.max(3, Math.min(cw, ch) * 0.08));
        shapes.push(
          makeSpanRect(0, 0, cw + trimT, ch + trimT, 'trim'),
          makeSpanRect(0, 0, cw, ch, 'secondary'),
        );
        neighbors.push(['field', 'trim'], ['accent', 'trim'], ['trim', 'secondary']);
        return makeLayout(this.id, this.family, size, shapes, neighbors, [['secondary', 'trim']]);
      }

      shapes.push(makeSpanRect(0, 0, cw, ch, 'secondary'));
      if (colorCount === 2 && twoColorFeature === 'inner-cross') {
        const arm = roundCoord(Math.min(cw, ch) * 0.22);
        const cx = roundCoord(cw * 0.5);
        const cy = roundCoord(ch * 0.5);
        const pad = roundCoord(Math.min(cw, ch) * 0.14);
        shapes.push(
          makeSpanRect(cx - arm * 0.5, pad, cx + arm * 0.5, ch - pad, 'field'),
          makeSpanRect(pad, cy - arm * 0.5, cw - pad, cy + arm * 0.5, 'field'),
        );
      } else if (colorCount === 2 && twoColorFeature === 'bottom-band') {
        const bandY = roundCoord(ch + (h - ch) * 0.45);
        shapes.push(makeSpanRect(0, bandY, w, h, 'secondary'));
      }

      neighbors.push(['field', 'secondary']);
      if (colorCount >= 3) neighbors.push(['accent', 'secondary']);
      return makeLayout(this.id, this.family, size, shapes, neighbors, [['secondary', 'field']]);
    };
  },
};

const cantonEmblemMotif: V4Composition = {
  id: 'canton-emblem-motif',
  family: 'canton',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const baseW = rng.pick([0.4, 0.48] as const);
    const baseH = rng.pick([0.5, 0.58] as const);
    const motifId = pickMotifFromSlots(['center', 'small'], rng).id;
    const hasStripes = colorCount === 5 || (colorCount === 4 && rng.chance(0.65));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasStripes);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const { cw, ch } = computeAdaptiveCanton(w, h, baseW, baseH);
      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (hasStripes) {
        shapes.push(
          makeSpanRect(0, roundCoord(h * 0.25), w, roundCoord(h * 0.5), 'accent'),
          makeSpanRect(0, roundCoord(h * 0.75), w, h, 'accent'),
        );
        neighbors.push(['field', 'accent']);
      }

      if (hasTrim) {
        const trimT = roundCoord(Math.max(3, Math.min(cw, ch) * 0.08));
        shapes.push(
          makeSpanRect(0, 0, cw + trimT, ch + trimT, 'trim'),
          makeSpanRect(0, 0, cw, ch, 'secondary'),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasStripes) neighbors.push(['accent', 'trim']);
      } else {
        shapes.push(makeSpanRect(0, 0, cw, ch, 'secondary'));
        neighbors.push(['field', 'secondary']);
        if (hasStripes) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(
        makeFittedMotif(motifId, cw * 0.5, ch * 0.5, cw * 0.66, ch * 0.66, motifRole),
      );
      neighbors.push(['secondary', motifRole]);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

const cantonRhythmMotif: V4Composition = {
  id: 'canton-rhythm-motif',
  family: 'canton',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const layoutMode = rng.pick(['grid-2x2', 'row-3'] as const);
    const motifId = pickMotif('small', rng);
    const hasStripes = colorCount === 5 || (colorCount === 4 && rng.chance(0.65));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasStripes);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const { cw, ch } = computeAdaptiveCanton(w, h, 0.45, 0.56);
      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (hasStripes) {
        for (const i of [1, 3]) {
          shapes.push(makeSpanRect(0, roundCoord((i * h) / 5), w, roundCoord(((i + 1) * h) / 5), 'accent'));
        }
        neighbors.push(['field', 'accent']);
      }

      if (hasTrim) {
        const trimT = roundCoord(Math.max(3, Math.min(cw, ch) * 0.075));
        shapes.push(
          makeSpanRect(0, 0, cw + trimT, ch + trimT, 'trim'),
          makeSpanRect(0, 0, cw, ch, 'secondary'),
        );
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasStripes) neighbors.push(['accent', 'trim']);
      } else {
        shapes.push(makeSpanRect(0, 0, cw, ch, 'secondary'));
        neighbors.push(['field', 'secondary']);
        if (hasStripes) neighbors.push(['accent', 'secondary']);
      }

      if (layoutMode === 'grid-2x2') {
        const padX = cw * 0.14;
        const padY = ch * 0.14;
        const cellW = (cw - 2 * padX) / 2;
        const cellH = (ch - 2 * padY) / 2;
        const maxW = cellW * 0.7;
        const maxH = cellH * 0.7;
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 2; c++) {
            shapes.push(
              makeFittedMotif(
                motifId,
                padX + (c + 0.5) * cellW,
                padY + (r + 0.5) * cellH,
                maxW,
                maxH,
                motifRole,
              ),
            );
          }
        }
      } else {
        shapes.push(...placeRhythmThreeInRect(motifId, 0, 0, cw, ch, motifRole));
      }
      neighbors.push(['secondary', motifRole]);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

const cantonFlyMotif: V4Composition = {
  id: 'canton-fly-motif',
  family: 'canton',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const motifId = pickMotifFromSlots(['wide', 'center'], rng).id;
    const hasAccentStripe = colorCount === 5 || (colorCount === 4 && rng.chance(0.5));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentStripe);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const { cw, ch } = computeAdaptiveCanton(w, h, 0.36, 0.46);
      const cantonRole: V4ColorRole = colorCount === 2 ? 'motif' : 'secondary';
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      const bottomStripeH = hasAccentStripe ? roundCoord(h * 0.14) : 0;
      if (hasAccentStripe) {
        shapes.push(makeSpanRect(0, h - bottomStripeH, w, h, 'accent'));
        neighbors.push(['field', 'accent']);
      }

      let edgeW = cw;
      let edgeH = ch;
      if (hasTrim) {
        const trimT = roundCoord(Math.max(3, Math.min(cw, ch) * 0.08));
        edgeW = roundCoord(cw + trimT);
        edgeH = roundCoord(Math.min(h - bottomStripeH, ch + trimT));
        shapes.push(
          makeSpanRect(0, 0, edgeW, edgeH, 'trim'),
          makeSpanRect(0, 0, cw, ch, cantonRole),
        );
        neighbors.push(['field', 'trim'], ['trim', cantonRole]);
      } else {
        shapes.push(makeSpanRect(0, 0, cw, ch, cantonRole));
        neighbors.push(['field', cantonRole]);
      }

      // Place motif in whichever continuous 'field' region has larger clear area.
      const portrait = w < h * 0.7;
      if (portrait) {
        const freeTop = edgeH;
        const freeBot = h - bottomStripeH;
        const freeH = freeBot - freeTop;
        shapes.push(
          makeFittedMotif(
            motifId,
            w * 0.5,
            freeTop + freeH * 0.5,
            w * 0.68,
            freeH * 0.68,
            'motif',
          ),
        );
      } else {
        const freeLeft = edgeW;
        const freeW = w - freeLeft;
        const freeH = h - bottomStripeH;
        shapes.push(
          makeFittedMotif(
            motifId,
            freeLeft + freeW * 0.5,
            freeH * 0.5,
            freeW * 0.66,
            freeH * 0.66,
            'motif',
          ),
        );
      }
      neighbors.push(['field', 'motif']);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [['motif', 'field']]);
    };
  },
};

// ============================================================================
// 7. BORDERED FAMILY (1 motif-free, 2 motif)
// ============================================================================

const borderedPlain: V4Composition = {
  id: 'bordered-plain',
  family: 'bordered',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const borderFrac = rng.pick([0.085, 0.125, 0.165] as const);
    const mode = rng.pick(['full-frame', 'top-bottom', 'hoist-fly'] as const);
    const splitInner = colorCount === 4 || (colorCount === 3 && rng.chance(0.45));
    const hasTrim = colorCount === 4 || (colorCount === 3 && !splitInner);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const t = roundCoord(Math.min(minDim * borderFrac, w * 0.2, h * 0.2));
      const x0 = mode === 'top-bottom' ? 0 : t;
      const x1 = mode === 'top-bottom' ? roundCoord(w) : roundCoord(w - t);
      const y0 = mode === 'hoist-fly' ? 0 : t;
      const y1 = mode === 'hoist-fly' ? roundCoord(h) : roundCoord(h - t);

      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (hasTrim) {
        const trimT = roundCoord(
          Math.max(4.6, t * 0.32, mode === 'hoist-fly' ? w * 0.016 : h * 0.012),
        );
        shapes.push(makeSpanRect(x0, y0, x1, y1, 'trim'));
        const ix0 = mode === 'top-bottom' ? 0 : roundCoord(x0 + trimT);
        const ix1 = mode === 'top-bottom' ? roundCoord(w) : roundCoord(x1 - trimT);
        const iy0 = mode === 'hoist-fly' ? 0 : roundCoord(y0 + trimT);
        const iy1 = mode === 'hoist-fly' ? roundCoord(h) : roundCoord(y1 - trimT);
        shapes.push(makeSpanRect(ix0, iy0, ix1, iy1, 'secondary'));
        if (splitInner) {
          const midY = roundCoord((iy0 + iy1) * 0.5);
          shapes.push(makeSpanRect(ix0, midY, ix1, iy1, 'accent'));
          neighbors.push(['accent', 'trim'], ['secondary', 'accent']);
        }
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        return makeLayout(this.id, this.family, size, shapes, neighbors, [['secondary', 'trim']]);
      }

      shapes.push(makeSpanRect(x0, y0, x1, y1, 'secondary'));
      if (splitInner) {
        const midY = roundCoord((y0 + y1) * 0.5);
        shapes.push(makeSpanRect(x0, midY, x1, y1, 'accent'));
        neighbors.push(['field', 'accent'], ['secondary', 'accent']);
      }
      neighbors.push(['field', 'secondary']);
      return makeLayout(this.id, this.family, size, shapes, neighbors, [['secondary', 'field']]);
    };
  },
};

const borderedCenterMotif: V4Composition = {
  id: 'bordered-center-motif',
  family: 'bordered',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const borderFrac = rng.pick([0.1, 0.14] as const);
    const motifId = pickMotif('center', rng);
    const hasAccentHoist = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentHoist);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const t = roundCoord(Math.min(minDim * borderFrac, w * 0.18, h * 0.18));
      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      let ix0 = t;
      let iy0 = t;
      let ix1 = roundCoord(w - t);
      let iy1 = roundCoord(h - t);

      if (hasTrim) {
        const trimT = roundCoord(Math.max(3, t * 0.28));
        shapes.push(makeSpanRect(ix0, iy0, ix1, iy1, 'trim'));
        ix0 = roundCoord(ix0 + trimT);
        iy0 = roundCoord(iy0 + trimT);
        ix1 = roundCoord(ix1 - trimT);
        iy1 = roundCoord(iy1 - trimT);
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
      } else {
        neighbors.push(['field', 'secondary']);
      }

      shapes.push(makeSpanRect(ix0, iy0, ix1, iy1, 'secondary'));

      if (hasAccentHoist) {
        const barW = roundCoord((ix1 - ix0) * 0.22);
        shapes.push(makeSpanRect(ix0, iy0, roundCoord(ix0 + barW), iy1, 'accent'));
        ix0 = roundCoord(ix0 + barW);
        neighbors.push(['secondary', 'accent']);
        neighbors.push(hasTrim ? ['accent', 'trim'] : ['accent', 'field']);
      }

      const iw = ix1 - ix0;
      const ih = iy1 - iy0;
      shapes.push(
        makeFittedMotif(motifId, ix0 + iw * 0.5, iy0 + ih * 0.5, iw * 0.64, ih * 0.64, motifRole),
      );
      neighbors.push(['secondary', motifRole]);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

const borderedRowMotif: V4Composition = {
  id: 'bordered-row-motif',
  family: 'bordered',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const borderFrac = rng.pick([0.13, 0.18] as const);
    const motifId = pickMotif('small', rng);
    const hasAccentCorners = colorCount === 5 || (colorCount === 4 && rng.chance(0.4));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentCorners);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const portrait = w < h * 0.7;
      const minDim = Math.min(w, h);
      const t = roundCoord(minDim * borderFrac);
      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      let bx = 0;
      let by = 0;
      let bw = w;
      let bh = h;
      const trimT = hasTrim ? roundCoord(Math.max(3, t * 0.28)) : 0;

      if (portrait) {
        bx = t;
        bw = roundCoord(w - 2 * t);
        if (hasTrim) {
          shapes.push(makeSpanRect(bx, 0, bx + bw, h, 'trim'));
          bx = roundCoord(bx + trimT);
          bw = roundCoord(bw - 2 * trimT);
          neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        } else {
          neighbors.push(['field', 'secondary']);
        }
        shapes.push(makeSpanRect(bx, 0, bx + bw, h, 'secondary'));
      } else {
        by = t;
        bh = roundCoord(h - 2 * t);
        if (hasTrim) {
          shapes.push(makeSpanRect(0, by, w, by + bh, 'trim'));
          by = roundCoord(by + trimT);
          bh = roundCoord(bh - 2 * trimT);
          neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        } else {
          neighbors.push(['field', 'secondary']);
        }
        shapes.push(makeSpanRect(0, by, w, by + bh, 'secondary'));
      }

      if (hasAccentCorners) {
        const capSize = portrait ? roundCoord(bh * 0.13) : roundCoord(bw * 0.13);
        if (portrait) {
          shapes.push(
            makeSpanRect(bx, 0, bx + bw, capSize, 'accent'),
            makeSpanRect(bx, h - capSize, bx + bw, h, 'accent'),
          );
          by = capSize;
          bh = roundCoord(h - 2 * capSize);
        } else {
          shapes.push(
            makeSpanRect(0, by, capSize, by + bh, 'accent'),
            makeSpanRect(w - capSize, by, w, by + bh, 'accent'),
          );
          bx = capSize;
          bw = roundCoord(w - 2 * capSize);
        }
        neighbors.push(['secondary', 'accent']);
        neighbors.push(hasTrim ? ['accent', 'trim'] : ['accent', 'field']);
      }

      shapes.push(...placeRhythmThreeInRect(motifId, bx, by, bw, bh, motifRole));
      neighbors.push(['secondary', motifRole]);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

// ============================================================================
// 8. CENTER-EMBLEM FAMILY (1 motif-free, 2 motif)
// ============================================================================

const centerDiscPlain: V4Composition = {
  id: 'center-disc-plain',
  family: 'center-emblem',
  colorCounts: [2, 3, 4],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const shapeKind = rng.pick(['disc', 'lozenge'] as const);
    const scaleFrac = rng.pick([0.24, 0.31, 0.38] as const);
    const cxFrac = colorCount === 2 ? rng.pick([0.42, 0.5, 0.5, 0.58] as const) : 0.5;
    const splitBg = colorCount === 4 || (colorCount === 3 && rng.chance(0.5));
    const hasTrim = colorCount === 4 || (colorCount === 3 && !splitBg);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = roundCoord(w * cxFrac);
      const cy = roundCoord(h * 0.5);
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];
      const neighbors: V4ColorPair[] = [];

      if (splitBg) {
        shapes.push(makeSpanRect(0, cy, w, h, 'accent'));
      }

      if (shapeKind === 'disc') {
        const radius = roundCoord(minDim * scaleFrac);
        if (hasTrim) {
          const trimT = roundCoord(Math.max(3, radius * 0.16));
          shapes.push(makeCircleShape(cx, cy, radius + trimT, 'trim'));
          neighbors.push(['field', 'trim'], ['trim', 'secondary']);
          if (splitBg) neighbors.push(['accent', 'trim']);
        } else {
          neighbors.push(['field', 'secondary']);
          if (splitBg) neighbors.push(['accent', 'secondary']);
        }
        shapes.push(makeCircleShape(cx, cy, radius, 'secondary'));
      } else {
        const dx = roundCoord(Math.min(w * 0.4, minDim * scaleFrac * 1.18));
        const dy = roundCoord(Math.min(h * 0.4, minDim * scaleFrac * 1.18));
        if (hasTrim) {
          const trimT = roundCoord(Math.max(4, minDim * 0.045));
          const odx = roundCoord(Math.min(w * 0.46, dx + trimT));
          const ody = roundCoord(Math.min(h * 0.46, dy + trimT));
          shapes.push(
            makePolygonShape(
              [
                [cx, roundCoord(cy - ody)],
                [roundCoord(cx + odx), cy],
                [cx, roundCoord(cy + ody)],
                [roundCoord(cx - odx), cy],
              ],
              'trim',
            ),
          );
          neighbors.push(['field', 'trim'], ['trim', 'secondary']);
          if (splitBg) neighbors.push(['accent', 'trim']);
        } else {
          neighbors.push(['field', 'secondary']);
          if (splitBg) neighbors.push(['accent', 'secondary']);
        }
        shapes.push(
          makePolygonShape(
            [
              [cx, roundCoord(cy - dy)],
              [roundCoord(cx + dx), cy],
              [cx, roundCoord(cy + dy)],
              [roundCoord(cx - dx), cy],
            ],
            'secondary',
          ),
        );
      }

      const focalPairs: V4ColorPair[] = hasTrim
        ? [['secondary', 'trim']]
        : splitBg
          ? [
              ['secondary', 'field'],
              ['secondary', 'accent'],
            ]
          : [['secondary', 'field']];
      return makeLayout(this.id, this.family, size, shapes, neighbors, focalPairs);
    };
  },
};

const centerSoloMotif: V4Composition = {
  id: 'center-solo-motif',
  family: 'center-emblem',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const frameKind = rng.pick(['disc', 'lozenge'] as const);
    const framed2Color = colorCount === 2 && rng.chance(0.45);
    const motifId =
      colorCount === 2 && !framed2Color
        ? pickMotifFromSlots(['center', 'wide', 'tall'], rng).id
        : pickMotif('center', rng);
    const hasAccentSplit = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentSplit);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = roundCoord(w * 0.5);
      const cy = roundCoord(h * 0.5);
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];

      if (colorCount === 2 && !framed2Color) {
        shapes.push(makeFittedMotif(motifId, cx, cy, w * 0.62, h * 0.62, 'motif'));
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'motif']],
          [['motif', 'field']],
        );
      }

      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';
      const neighbors: V4ColorPair[] = [];

      if (hasAccentSplit) {
        shapes.push(makeSpanRect(0, cy, w, h, 'accent'));
      }

      let maxMotifSide: number;
      if (frameKind === 'disc') {
        const radius = roundCoord(minDim * 0.34);
        if (hasTrim) {
          const trimT = roundCoord(Math.max(3, radius * 0.15));
          shapes.push(makeCircleShape(cx, cy, radius + trimT, 'trim'));
          neighbors.push(['field', 'trim'], ['trim', 'secondary']);
          if (hasAccentSplit) neighbors.push(['accent', 'trim']);
        } else {
          neighbors.push(['field', 'secondary']);
          if (hasAccentSplit) neighbors.push(['accent', 'secondary']);
        }
        shapes.push(makeCircleShape(cx, cy, radius, 'secondary'));
        maxMotifSide = radius * 1.18;
      } else {
        const dx = roundCoord(Math.min(w * 0.39, minDim * 0.42));
        const dy = roundCoord(Math.min(h * 0.39, minDim * 0.42));
        if (hasTrim) {
          const trimT = roundCoord(Math.max(4, minDim * 0.045));
          const odx = roundCoord(Math.min(w * 0.46, dx + trimT));
          const ody = roundCoord(Math.min(h * 0.46, dy + trimT));
          shapes.push(
            makePolygonShape(
              [
                [cx, roundCoord(cy - ody)],
                [roundCoord(cx + odx), cy],
                [cx, roundCoord(cy + ody)],
                [roundCoord(cx - odx), cy],
              ],
              'trim',
            ),
          );
          neighbors.push(['field', 'trim'], ['trim', 'secondary']);
          if (hasAccentSplit) neighbors.push(['accent', 'trim']);
        } else {
          neighbors.push(['field', 'secondary']);
          if (hasAccentSplit) neighbors.push(['accent', 'secondary']);
        }
        shapes.push(
          makePolygonShape(
            [
              [cx, roundCoord(cy - dy)],
              [roundCoord(cx + dx), cy],
              [cx, roundCoord(cy + dy)],
              [roundCoord(cx - dx), cy],
            ],
            'secondary',
          ),
        );
        maxMotifSide = ((2 * dx * dy) / (dx + dy)) * 0.8;
      }

      shapes.push(makeFittedMotif(motifId, cx, cy, maxMotifSide, maxMotifSide, motifRole));
      neighbors.push(['secondary', motifRole]);
      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

const centerRhythmMotif: V4Composition = {
  id: 'center-rhythm-motif',
  family: 'center-emblem',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const motifId = pickMotif('small', rng);
    const twoColorRing = colorCount === 2 && rng.chance(0.45);
    const ringMode = colorCount >= 3 && rng.chance(0.4);
    const hasAccent = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccent);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = roundCoord(w * 0.5);
      const cy = roundCoord(h * 0.5);
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];

      if (colorCount === 2) {
        if (twoColorRing) {
          const ringR = minDim * 0.27;
          const slotSide = minDim * 0.22;
          for (let i = 0; i < 5; i++) {
            const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
            shapes.push(
              makeFittedMotif(
                motifId,
                cx + Math.cos(angle) * ringR,
                cy + Math.sin(angle) * ringR,
                slotSide,
                slotSide,
                'motif',
              ),
            );
          }
        } else {
          shapes.push(...placeRhythmThreeInRect(motifId, 0, 0, w, h, 'motif'));
        }
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'motif']],
          [['motif', 'field']],
        );
      }

      const neighbors: V4ColorPair[] = [];

      if (hasAccent) {
        shapes.push(makeSpanRect(0, cy, w, h, 'accent'));
      }

      if (ringMode) {
        const radius = roundCoord(minDim * 0.39);
        if (hasTrim) {
          const trimT = roundCoord(Math.max(3, minDim * 0.035));
          shapes.push(makeCircleShape(cx, cy, radius + trimT, 'trim'));
          neighbors.push(['field', 'trim'], ['trim', 'secondary']);
          if (hasAccent) neighbors.push(['accent', 'trim']);
        } else {
          neighbors.push(['field', 'secondary']);
          if (hasAccent) neighbors.push(['accent', 'secondary']);
        }
        shapes.push(makeCircleShape(cx, cy, radius, 'secondary'));
        const ringR = radius * 0.58;
        const slotSide = radius * 0.44;
        for (let i = 0; i < 5; i++) {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
          shapes.push(
            makeFittedMotif(
              motifId,
              cx + Math.cos(angle) * ringR,
              cy + Math.sin(angle) * ringR,
              slotSide,
              slotSide,
              'motif',
            ),
          );
        }
      } else {
        const portrait = w < h * 0.7;
        const bandHalf = roundCoord(minDim * 0.34);
        if (portrait) {
          const bx0 = roundCoord(cx - bandHalf);
          const bx1 = roundCoord(cx + bandHalf);
          if (hasTrim) {
            const trimT = roundCoord(Math.max(3, minDim * 0.035));
            shapes.push(makeSpanRect(bx0 - trimT, 0, bx1 + trimT, h, 'trim'));
            neighbors.push(['field', 'trim'], ['trim', 'secondary']);
            if (hasAccent) neighbors.push(['accent', 'trim']);
          } else {
            neighbors.push(['field', 'secondary']);
            if (hasAccent) neighbors.push(['accent', 'secondary']);
          }
          shapes.push(makeSpanRect(bx0, 0, bx1, h, 'secondary'));
          shapes.push(...placeRhythmThreeInRect(motifId, bx0, 0, bx1 - bx0, h, 'motif'));
        } else {
          const by0 = roundCoord(cy - bandHalf);
          const by1 = roundCoord(cy + bandHalf);
          if (hasTrim) {
            const trimT = roundCoord(Math.max(3, minDim * 0.035));
            shapes.push(makeSpanRect(0, by0 - trimT, w, by1 + trimT, 'trim'));
            neighbors.push(['field', 'trim'], ['trim', 'secondary']);
            if (hasAccent) neighbors.push(['accent', 'trim']);
          } else {
            neighbors.push(['field', 'secondary']);
            if (hasAccent) neighbors.push(['accent', 'secondary']);
          }
          shapes.push(makeSpanRect(0, by0, w, by1, 'secondary'));
          shapes.push(...placeRhythmThreeInRect(motifId, 0, by0, w, by1 - by0, 'motif'));
        }
      }

      neighbors.push(['secondary', 'motif']);
      return makeLayout(this.id, this.family, size, shapes, neighbors, [['motif', 'secondary']]);
    };
  },
};

// ============================================================================
// 9. HOIST-EMBLEM FAMILY (3 motif)
// ============================================================================

const hoistPillarMotif: V4Composition = {
  id: 'hoist-pillar-motif',
  family: 'hoist-emblem',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const hoistFrac = rng.pick([0.3, 0.37, 0.44] as const);
    const rhythm = rng.chance(0.4);
    const motifId = rhythm
      ? pickMotif('small', rng)
      : pickMotifFromSlots(['tall', 'center'], rng).id;
    const hasAccentFly = colorCount === 5 || (colorCount === 4 && rng.chance(0.55));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentFly);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const hoistW = roundCoord(w * hoistFrac);
      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';
      const shapes: V4Shape[] = [
        makeRectShape(0, 0, w, h, 'field'),
        makeSpanRect(0, 0, hoistW, h, 'secondary'),
      ];
      const neighbors: V4ColorPair[] = [];

      let flyStart = hoistW;
      if (hasTrim) {
        const trimW = roundCoord(Math.max(3, w * 0.04));
        flyStart = roundCoord(hoistW + trimW);
        shapes.push(makeSpanRect(hoistW, 0, flyStart, h, 'trim'));
        neighbors.push(['secondary', 'trim'], ['field', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
      }

      if (hasAccentFly) {
        const cy = roundCoord(h * 0.5);
        shapes.push(makeSpanRect(flyStart, cy, w, h, 'accent'));
        neighbors.push(['field', 'accent']);
        neighbors.push(hasTrim ? ['accent', 'trim'] : ['accent', 'secondary']);
      }

      if (rhythm) {
        shapes.push(...placeRhythmThreeInRect(motifId, 0, 0, hoistW, h, motifRole));
      } else {
        shapes.push(
          makeFittedMotif(motifId, hoistW * 0.5, h * 0.5, hoistW * 0.68, h * 0.68, motifRole),
        );
      }
      neighbors.push(['secondary', motifRole]);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

const hoistFlyMotif: V4Composition = {
  id: 'hoist-fly-motif',
  family: 'hoist-emblem',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const hoistFrac = rng.pick([0.22, 0.3] as const);
    const motifId = pickMotifFromSlots(['wide', 'center'], rng).id;
    const hasAccentBars = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentBars);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const hoistW = roundCoord(w * hoistFrac);
      const pillarRole: V4ColorRole = colorCount === 2 ? 'motif' : 'secondary';
      const shapes: V4Shape[] = [
        makeRectShape(0, 0, w, h, 'field'),
        makeSpanRect(0, 0, hoistW, h, pillarRole),
      ];
      const neighbors: V4ColorPair[] = [];

      let flyStart = hoistW;
      if (hasTrim) {
        const trimW = roundCoord(Math.max(3, w * 0.04));
        flyStart = roundCoord(hoistW + trimW);
        shapes.push(makeSpanRect(hoistW, 0, flyStart, h, 'trim'));
        neighbors.push([pillarRole, 'trim'], ['field', 'trim']);
      } else {
        neighbors.push(['field', pillarRole]);
      }

      let barH = 0;
      if (hasAccentBars) {
        barH = roundCoord(h * 0.14);
        shapes.push(
          makeSpanRect(flyStart, 0, w, barH, 'accent'),
          makeSpanRect(flyStart, roundCoord(h - barH), w, h, 'accent'),
        );
        neighbors.push(['field', 'accent']);
        neighbors.push(hasTrim ? ['accent', 'trim'] : ['accent', pillarRole]);
      }

      const flyW = w - flyStart;
      const clearH = h - 2 * barH;
      shapes.push(
        makeFittedMotif(
          motifId,
          flyStart + flyW * 0.5,
          h * 0.5,
          flyW * 0.66,
          clearH * 0.66,
          'motif',
        ),
      );
      neighbors.push(['field', 'motif']);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [['motif', 'field']]);
    };
  },
};

const hoistPaleMotif: V4Composition = {
  id: 'hoist-pale-motif',
  family: 'hoist-emblem',
  colorCounts: [2, 3, 4, 5],
  sample(colorCount, rng) {
    assertSupportedColorCount(this.id, colorCount, this.colorCounts);
    const paleFrac = rng.pick([0.44, 0.54] as const);
    const usePale2 = colorCount === 2 && rng.chance(0.5);
    const motifId =
      colorCount === 2 && !usePale2
        ? pickMotifFromSlots(['tall', 'center'], rng).id
        : pickMotifFromSlots(['center', 'tall'], rng).id;
    const hasAccentFly = colorCount === 5 || (colorCount === 4 && rng.chance(0.45));
    const hasTrim = colorCount === 5 || (colorCount === 4 && !hasAccentFly);

    return (size) => {
      assertValidSize(size);
      const { width: w, height: h } = size;
      const shapes: V4Shape[] = [makeRectShape(0, 0, w, h, 'field')];

      if (colorCount === 2 && !usePale2) {
        // Off-center hoist focal motif on solid field.
        shapes.push(makeFittedMotif(motifId, w * 0.34, h * 0.5, w * 0.42, h * 0.64, 'motif'));
        return makeLayout(
          this.id,
          this.family,
          size,
          shapes,
          [['field', 'motif']],
          [['motif', 'field']],
        );
      }

      const motifRole: V4ColorRole = colorCount === 2 ? 'field' : 'motif';
      const sideFrac = (1 - paleFrac) * 0.5;
      const x1 = roundCoord(w * sideFrac);
      const x2 = roundCoord(w * (1 - sideFrac));
      const neighbors: V4ColorPair[] = [];

      if (hasAccentFly) {
        shapes.push(makeSpanRect(x2, 0, w, h, 'accent'));
      }

      if (hasTrim) {
        const trimW = roundCoord(Math.max(3, w * 0.035));
        shapes.push(makeSpanRect(x1 - trimW, 0, x2 + trimW, h, 'trim'));
        neighbors.push(['field', 'trim'], ['trim', 'secondary']);
        if (hasAccentFly) neighbors.push(['accent', 'trim']);
      } else {
        neighbors.push(['field', 'secondary']);
        if (hasAccentFly) neighbors.push(['accent', 'secondary']);
      }

      shapes.push(makeSpanRect(x1, 0, x2, h, 'secondary'));
      const paleW = x2 - x1;
      shapes.push(makeFittedMotif(motifId, w * 0.5, h * 0.5, paleW * 0.68, h * 0.68, motifRole));
      neighbors.push(['secondary', motifRole]);

      return makeLayout(this.id, this.family, size, shapes, neighbors, [[motifRole, 'secondary']]);
    };
  },
};

export const V4_COMPOSITIONS: readonly V4Composition[] = [
  // divided (5)
  dividedHorizontal,
  dividedVertical,
  dividedQuartered,
  dividedFessMotif,
  dividedSplitMotif,
  // wedge (4)
  wedgeDividedPlain,
  wedgePallPlain,
  wedgeHoistMotif,
  wedgeFlyMotif,
  // cross (4)
  crossOffsetPlain,
  crossBarOffsetPlain,
  crossHubMotif,
  crossCantonMotif,
  // diagonal (4)
  diagonalSplitTrim,
  diagonalBendPlain,
  diagonalBendMotif,
  diagonalCornerMotif,
  // saltire (3)
  saltirePlain,
  saltireMedallionMotif,
  saltireLozengeMotif,
  // canton (4)
  cantonPlain,
  cantonEmblemMotif,
  cantonRhythmMotif,
  cantonFlyMotif,
  // bordered (3)
  borderedPlain,
  borderedCenterMotif,
  borderedRowMotif,
  // center-emblem (3)
  centerDiscPlain,
  centerSoloMotif,
  centerRhythmMotif,
  // hoist-emblem (3)
  hoistPillarMotif,
  hoistFlyMotif,
  hoistPaleMotif,
];
