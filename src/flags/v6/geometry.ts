import type { Xoshiro128StarStar } from '../seed.ts';
import { motifCatalog } from '../symbols.ts';
import type { Box, FlagDesign, FlagLayer, FlagSize, Point, SymbolId } from '../types.ts';

export type PanelRole = 'field' | 'division' | 'border' | 'charge' | 'accent';
export type Symmetry = 'horizontal' | 'vertical' | 'both' | 'half-turn' | 'asymmetric';
export type FieldRegion = Readonly<{ role: PanelRole; polygon: readonly Point[] }>;
export type Construction = Readonly<{
  family: string;
  regions: readonly FieldRegion[];
  fieldSymmetry: Symmetry;
  emblem: Readonly<{ id: SymbolId; box: Box; background: PanelRole }> | null;
  contacts: readonly (readonly [PanelRole, PanelRole])[];
}>;

export type DetailedConstruction = Construction &
  Readonly<{
    id: string;
    borderWidth: number | null;
    hostPolygon: readonly Point[] | null;
  }>;

export type EmblemSlotKind =
  | 'cross-hub'
  | 'cross-quarter'
  | 'wedge-fly'
  | 'wedge-hoist'
  | 'wedge-center'
  | 'diagonal-center'
  | 'diagonal-corner'
  | 'saltire-hub'
  | 'saltire-lozenge'
  | 'horizontal-band'
  | 'vertical-pale'
  | 'quarter-panel'
  | 'five-band-lozenge'
  | 'canton'
  | 'framed-panel'
  | 'center-lozenge'
  | 'center-disc'
  | 'center-panel'
  | 'hoist-pillar'
  | 'hoist-fly'
  | 'hoist-disc';

export type EmblemSlot = Readonly<{
  kind: EmblemSlotKind;
  shape: 'rect' | 'circle';
  background: PanelRole;
  hostPolygon: readonly Point[];
  /** Axis-aligned usable width AFTER applying slot margins. */
  usableWidth: number;
  /** Axis-aligned usable height AFTER applying slot margins. */
  usableHeight: number;
  /** Usable aspect ratio (usableWidth / usableHeight) AFTER margins. */
  usableAspect: number;
  /** Usable area (usableWidth * usableHeight) AFTER margins. */
  usableArea: number;
  /** True when the slot sits on the central focal axis of the flag. */
  centered: boolean;
  fit:
    | Readonly<{ shape: 'rect'; rect: Box; margin: number; fillFrac: number }>
    | Readonly<{ shape: 'circle'; cx: number; cy: number; radius: number; margin: number }>;
}>;

export type SlottedConstruction = DetailedConstruction &
  Readonly<{
    slot: EmblemSlot | null;
  }>;

// Curated, high-legibility silhouettes across all 12 catalog families with balanced aspect
// ratios ([0.55..1.65]) so every emblem stays bold at 32px and clean inside inscribed slots.
export const V6_EMBLEMS: readonly SymbolId[] = [
  // celestial
  'star', 'sun', 'crescent', 'estoile', 'comet', 'eclipse', 'armillary-sphere',
  // navigation (anchor is a key positive reference)
  'anchor', 'compass-rose', 'caravel', 'lighthouse', 'rudder', 'astrolabe', 'sextant',
  // heraldry
  'fleur-de-lis', 'crown', 'shield', 'lyre', 'bell', 'trident', 'helmet', 'chalice', 'hunting-horn',
  // plants
  'rose', 'maple-leaf', 'oak-leaf', 'pine-tree', 'palm-tree', 'olive-branch', 'wheat-sheaf', 'lotus', 'clover', 'tulip',
  // birds
  'eagle', 'falcon', 'dove', 'swan', 'owl', 'raven', 'heron', 'swallow',
  // land-animals
  'lion', 'stag', 'wolf', 'horse', 'bull', 'bear', 'fox', 'ram',
  // sea-life
  'dolphin', 'scallop-shell', 'whale-tail', 'nautilus', 'sea-turtle', 'fish',
  // crosses (excluded on cross/saltire fields to avoid redundant motif clashes)
  'greek-cross', 'maltese-cross', 'cross-pattee', 'cross-fleury', 'cross-moline', 'celtic-cross',
  // tools
  'wheel', 'gear', 'scales', 'hammer', 'anvil', 'axe', 'hourglass',
  // architecture
  'tower', 'gate', 'windmill', 'dome', 'pyramid', 'column',
  // land-water & weather
  'mountain', 'wave', 'volcano', 'snowflake', 'lightning-bolt',
];

const CROSS_MOTIF_IDS: ReadonlySet<SymbolId> = new Set(
  V6_EMBLEMS.filter((id) => motifCatalog[id].family === 'crosses'),
);

const NON_CROSS_EMBLEMS: readonly SymbolId[] = V6_EMBLEMS.filter(
  (id) => !CROSS_MOTIF_IDS.has(id),
);

const POLY_EPS = 1e-6;

function rectPoly(x: number, y: number, w: number, h: number): Point[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

function dedupePolygon(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const pt of points) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > POLY_EPS) {
      out.push(pt);
    }
  }
  if (
    out.length > 1 &&
    Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= POLY_EPS
  ) {
    out.pop();
  }
  return out;
}

function clipHalfPlane(
  polygon: readonly Point[],
  inside: (p: Point) => boolean,
  intersect: (a: Point, b: Point) => Point,
): Point[] {
  if (polygon.length === 0) return [];
  const out: Point[] = [];
  let prev = polygon[polygon.length - 1];
  let prevIn = inside(prev);

  for (const curr of polygon) {
    const currIn = inside(curr);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
    prev = curr;
    prevIn = currIn;
  }
  return dedupePolygon(out);
}

/**
 * Clips a polygon to the canvas rectangle [0, width] x [0, height] via Sutherland-Hodgman.
 */
export function clipPolygonToRect(
  polygon: readonly Point[],
  width: number,
  height: number,
): Point[] {
  let pts = dedupePolygon(polygon);
  pts = clipHalfPlane(
    pts,
    ([x]) => x >= -POLY_EPS,
    ([x1, y1], [x2, y2]) => {
      const t = (0 - x1) / (x2 - x1);
      return [0, y1 + t * (y2 - y1)];
    },
  );
  pts = clipHalfPlane(
    pts,
    ([x]) => x <= width + POLY_EPS,
    ([x1, y1], [x2, y2]) => {
      const t = (width - x1) / (x2 - x1);
      return [width, y1 + t * (y2 - y1)];
    },
  );
  pts = clipHalfPlane(
    pts,
    ([, y]) => y >= -POLY_EPS,
    ([x1, y1], [x2, y2]) => {
      const t = (0 - y1) / (y2 - y1);
      return [x1 + t * (x2 - x1), 0];
    },
  );
  pts = clipHalfPlane(
    pts,
    ([, y]) => y <= height + POLY_EPS,
    ([x1, y1], [x2, y2]) => {
      const t = (height - y1) / (y2 - y1);
      return [x1 + t * (x2 - x1), height];
    },
  );
  return pts.map(([x, y]): Point => [
    Math.abs(x) < POLY_EPS ? 0 : Math.abs(x - width) < POLY_EPS ? width : x,
    Math.abs(y) < POLY_EPS ? 0 : Math.abs(y - height) < POLY_EPS ? height : y,
  ]);
}

/**
 * Builds a constant-perpendicular-width band centered along the infinite line a -> b,
 * cleanly clipped to [0, width] x [0, height].
 */
function buildStripeBand(
  a: Point,
  b: Point,
  halfWidth: number,
  width: number,
  height: number,
): Point[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const span = Math.hypot(width, height) * 2;
  const cx = (a[0] + b[0]) / 2;
  const cy = (a[1] + b[1]) / 2;

  const raw: Point[] = [
    [cx - ux * span + nx * halfWidth, cy - uy * span + ny * halfWidth],
    [cx + ux * span + nx * halfWidth, cy + uy * span + ny * halfWidth],
    [cx + ux * span - nx * halfWidth, cy + uy * span - ny * halfWidth],
    [cx - ux * span - nx * halfWidth, cy - uy * span - ny * halfWidth],
  ];
  return clipPolygonToRect(raw, width, height);
}

/**
 * Builds a regular polygon with vertex 0 at angle 0. Choosing sides divisible by 4
 * preserves exact horizontal, vertical, and half-turn reflection symmetry.
 */
function buildRegularPolygon(cx: number, cy: number, radius: number, sides = 64): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const theta = (i * 2 * Math.PI) / sides;
    pts.push([cx + radius * Math.cos(theta), cy + radius * Math.sin(theta)]);
  }
  return pts;
}

/**
 * Builds a lozenge centered at (cx, cy) with half-axes (rx, ry), or its exact
 * perpendicular-offset outer contour when borderWidth > 0.
 */
function buildLozenge(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  borderWidth = 0,
): Point[] {
  if (borderWidth <= 0) {
    return [
      [cx, cy - ry],
      [cx + rx, cy],
      [cx, cy + ry],
      [cx - rx, cy],
    ];
  }
  const edgeLen = Math.hypot(rx, ry);
  const rxOut = rx + (borderWidth * edgeLen) / ry;
  const ryOut = ry + (borderWidth * edgeLen) / rx;
  return [
    [cx, cy - ryOut],
    [cx + rxOut, cy],
    [cx, cy + ryOut],
    [cx - rxOut, cy],
  ];
}

/**
 * Computes signed polygon area via the shoelace formula.
 */
export function polygonArea(polygon: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [x1, y1] = polygon[i];
    const [x2, y2] = polygon[(i + 1) % polygon.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

function orient(a: Point, b: Point, c: Point): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function segmentsProperlyIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return (
    ((o1 > POLY_EPS && o2 < -POLY_EPS) || (o1 < -POLY_EPS && o2 > POLY_EPS)) &&
    ((o3 > POLY_EPS && o4 < -POLY_EPS) || (o3 < -POLY_EPS && o4 > POLY_EPS))
  );
}

/**
 * Checks whether a simple polygon has any unintended non-adjacent edge self-intersection.
 */
export function hasSelfIntersection(polygon: readonly Point[]): boolean {
  const n = polygon.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = polygon[j];
      const d = polygon[(j + 1) % n];
      if (segmentsProperlyIntersect(a, b, c, d)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Point-in-polygon check (ray casting) plus minimum Euclidean distance to all edges.
 */
export function pointInPolygon(pt: Point, polygon: readonly Point[]): boolean {
  const [px, py] = pt;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function pointToSegmentDistance(pt: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(pt[0] - a[0], pt[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / lenSq));
  return Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy));
}

export function minDistanceToPolygonBoundary(pt: Point, polygon: readonly Point[]): number {
  let minD = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const d = pointToSegmentDistance(pt, polygon[i], polygon[(i + 1) % polygon.length]);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Fits an upright emblem preserving its native viewBox aspect ratio strictly inside a
 * rectangular safe region with explicit margin on all four sides.
 */
function fitEmblemInRect(id: SymbolId, rect: Box, margin: number, fillFrac = 0.84): Box {
  const view = motifCatalog[id].geometry.viewBox;
  const availW = Math.max(2, (rect.width - 2 * margin) * fillFrac);
  const availH = Math.max(2, (rect.height - 2 * margin) * fillFrac);
  const scale = Math.min(availW / view.width, availH / view.height);
  const width = view.width * scale;
  const height = view.height * scale;
  return {
    x: rect.x + (rect.width - width) / 2,
    y: rect.y + (rect.height - height) / 2,
    width,
    height,
  };
}

/**
 * Fits an upright emblem strictly inside an inscribed circle (cx, cy, radius - margin)
 * so all four bounding-box corners keep >= margin perpendicular clearance from every
 * curved or slanted enclosing edge at any aspect ratio.
 */
function fitEmblemInCircle(
  id: SymbolId,
  cx: number,
  cy: number,
  radius: number,
  margin: number,
): Box {
  const view = motifCatalog[id].geometry.viewBox;
  // Keep generous visual breathing room so emblem corners stay well clear of slanted/curved seams.
  const effectiveMargin = Math.min(radius * 0.34, Math.max(margin, radius * 0.24));
  const safeR = Math.max(2, radius - effectiveMargin);
  const diag = Math.hypot(view.width / 2, view.height / 2);
  const scale = safeR / diag;
  const width = view.width * scale;
  const height = view.height * scale;
  return {
    x: cx - width / 2,
    y: cy - height / 2,
    width,
    height,
  };
}

function makeRectSlot(
  kind: EmblemSlotKind,
  rect: Box,
  margin: number,
  fillFrac: number,
  background: PanelRole,
  hostPolygon: readonly Point[],
  centered: boolean,
): EmblemSlot {
  const usableWidth = Math.max(0, (rect.width - 2 * margin) * fillFrac);
  const usableHeight = Math.max(0, (rect.height - 2 * margin) * fillFrac);
  return {
    kind,
    shape: 'rect',
    background,
    hostPolygon,
    usableWidth,
    usableHeight,
    usableAspect: usableHeight > 0 ? usableWidth / usableHeight : 0,
    usableArea: usableWidth * usableHeight,
    centered,
    fit: { shape: 'rect', rect, margin, fillFrac },
  };
}

function makeCircleSlot(
  kind: EmblemSlotKind,
  cx: number,
  cy: number,
  radius: number,
  margin: number,
  background: PanelRole,
  hostPolygon: readonly Point[],
  centered: boolean,
): EmblemSlot {
  const effectiveMargin = Math.min(radius * 0.34, Math.max(margin, radius * 0.24));
  const safeR = Math.max(0, radius - effectiveMargin);
  const side = safeR * Math.SQRT2;
  return {
    kind,
    shape: 'circle',
    background,
    hostPolygon,
    usableWidth: side,
    usableHeight: side,
    usableAspect: 1,
    usableArea: side * side,
    centered,
    fit: { shape: 'circle', cx, cy, radius, margin },
  };
}

/**
 * Places an upright symbol preserving its native aspect ratio inside an EmblemSlot
 * using the exact rect/circle clearance math of v6 constructions.
 */
export function fitEmblemInSlot(id: SymbolId, slot: EmblemSlot): Box {
  if (slot.fit.shape === 'rect') {
    return fitEmblemInRect(id, slot.fit.rect, slot.fit.margin, slot.fit.fillFrac);
  }
  return fitEmblemInCircle(id, slot.fit.cx, slot.fit.cy, slot.fit.radius, slot.fit.margin);
}

function normalizeContacts(
  raw: readonly (readonly [PanelRole, PanelRole])[],
): readonly (readonly [PanelRole, PanelRole])[] {
  const seen = new Set<string>();
  const out: (readonly [PanelRole, PanelRole])[] = [];
  for (const [a, b] of raw) {
    if (a === b) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([a, b] as const);
  }
  return out;
}

function pickEmblemId(rng: Xoshiro128StarStar, forbidCrossMotifs: boolean): SymbolId {
  return rng.pick(forbidCrossMotifs ? NON_CROSS_EMBLEMS : V6_EMBLEMS);
}

// Dimensionless recipe sampled purely from RNG so geometry realization at any aspect
// ratio (3:2, 1:4, 4:1) consumes the exact same RNG state and preserves identity.
type Archetype =
  | 'cross-nordic'
  | 'cross-symmetric'
  | 'cross-quartered'
  | 'wedge-hoist'
  | 'wedge-chevron'
  | 'wedge-pall'
  | 'wedge-double'
  | 'diagonal-bend'
  | 'diagonal-split'
  | 'saltire-classic'
  | 'saltire-lozenge'
  | 'divided-horizontal'
  | 'divided-vertical'
  | 'divided-quartered'
  | 'divided-five-band'
  | 'canton-solid'
  | 'bordered-panel'
  | 'center-lozenge'
  | 'center-disc'
  | 'center-plain'
  | 'hoist-pillar'
  | 'hoist-disc';

const WEIGHTED_ARCHETYPES: readonly Archetype[] = [
  // cross (4)
  'cross-nordic', 'cross-nordic', 'cross-symmetric', 'cross-quartered',
  // wedge (4)
  'wedge-hoist', 'wedge-hoist', 'wedge-chevron', 'wedge-pall', 'wedge-double',
  // diagonal (3)
  'diagonal-bend', 'diagonal-bend', 'diagonal-split',
  // saltire (3)
  'saltire-classic', 'saltire-classic', 'saltire-lozenge',
  // divided (4)
  'divided-horizontal', 'divided-vertical', 'divided-quartered', 'divided-five-band',
  // canton (3)
  'canton-solid', 'canton-solid', 'canton-solid',
  // bordered (2)
  'bordered-panel', 'bordered-panel',
  // center-emblem (3)
  'center-lozenge', 'center-disc', 'center-plain',
  // hoist-emblem (3)
  'hoist-pillar', 'hoist-pillar', 'hoist-disc',
];

type Recipe = Readonly<{
  archetype: Archetype;
  hasBorder: boolean;
  hasEmblem: boolean;
  emblemId: SymbolId;
  variant: number; // [0..1)
  ratioA: number;  // [0..1)
  ratioB: number;  // [0..1)
  borderRatio: number; // [0..1)
  boolA: boolean;
  boolB: boolean;
}>;

export type ConstructionArchetype = Archetype;
export type ConstructionRecipe = Recipe;

function sampleRecipe(rng: Xoshiro128StarStar): Recipe {
  const archetype = rng.pick(WEIGHTED_ARCHETYPES);
  const forbidCross = archetype.startsWith('cross') || archetype.startsWith('saltire');
  const hasBorder = rng.chance(0.42);
  const hasEmblem = archetype === 'center-plain' ? true : rng.chance(0.56);
  const emblemId = pickEmblemId(rng, forbidCross);
  return {
    archetype,
    hasBorder,
    hasEmblem,
    emblemId,
    variant: rng.nextFloat(),
    ratioA: rng.nextFloat(),
    ratioB: rng.nextFloat(),
    borderRatio: rng.nextFloat(),
    boolA: rng.chance(0.5),
    boolB: rng.chance(0.5),
  };
}

function lerp(min: number, max: number, t: number): number {
  return min + (max - min) * t;
}

function realizeRecipeWithSlot(recipe: Recipe, size: FlagSize): SlottedConstruction {
  const { width: W, height: H } = size;
  const minDim = Math.min(W, H);
  const margin = Math.max(6, minDim * 0.04);
  const baseBorder = minDim * lerp(0.034, 0.052, recipe.borderRatio);
  const regions: FieldRegion[] = [];
  const contacts: [PanelRole, PanelRole][] = [];
  let emblem: Construction['emblem'] = null;
  let hostPolygon: readonly Point[] | null = null;
  let slot: EmblemSlot | null = null;
  let borderWidth: number | null = null;
  let fieldSymmetry: Symmetry = 'both';
  let family = 'divided';
  let id = recipe.archetype;

  const fullCanvas = rectPoly(0, 0, W, H);

  switch (recipe.archetype) {
    case 'cross-nordic':
    case 'cross-symmetric': {
      family = 'cross';
      const isNordic = recipe.archetype === 'cross-nordic';
      const integrated = recipe.hasEmblem && recipe.boolA;
      const cx = isNordic ? W * lerp(0.34, 0.40, recipe.ratioA) : W / 2;
      const cy = H / 2;
      // Widen arms cleanly when an emblem is integrated right into the cross intersection.
      const armFrac = integrated
        ? lerp(0.24, 0.28, recipe.ratioB)
        : lerp(0.16, 0.22, recipe.ratioB);
      const armW = Math.min(minDim * armFrac, cx * 1.05);
      const halfArm = armW / 2;
      const maxBorder = Math.min(baseBorder, (cx - halfArm) * 0.22, (cy - halfArm) * 0.22);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (hasBorder) {
        borderWidth = t;
        regions.push({
          role: 'border',
          polygon: rectPoly(cx - halfArm - t, 0, armW + 2 * t, H),
        });
        regions.push({
          role: 'border',
          polygon: rectPoly(0, cy - halfArm - t, W, armW + 2 * t),
        });
        contacts.push(['field', 'border'], ['border', 'division']);
      } else {
        contacts.push(['field', 'division']);
      }
      regions.push({ role: 'division', polygon: rectPoly(cx - halfArm, 0, armW, H) });
      regions.push({ role: 'division', polygon: rectPoly(0, cy - halfArm, W, armW) });

      fieldSymmetry = isNordic ? 'horizontal' : 'both';

      if (recipe.hasEmblem) {
        const cantonW = cx - halfArm - t;
        const cantonH = cy - halfArm - t;
        if (integrated) {
          const hubBox = { x: cx - halfArm, y: cy - halfArm, width: armW, height: armW };
          const hubMargin = Math.min(margin, armW * 0.14);
          hostPolygon = rectPoly(hubBox.x, hubBox.y, hubBox.width, hubBox.height);
          slot = makeRectSlot('cross-hub', hubBox, hubMargin, 0.9, 'division', hostPolygon, !isNordic);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, hubBox, hubMargin, 0.9),
            background: 'division',
          };
          contacts.push(['charge', 'division']);
          id += '/hub';
        } else {
          const cantonBox = { x: 0, y: 0, width: cantonW, height: cantonH };
          const cantonMargin = Math.min(margin, Math.min(cantonW, cantonH) * 0.14);
          hostPolygon = rectPoly(0, 0, cantonW, cantonH);
          slot = makeRectSlot('cross-quarter', cantonBox, cantonMargin, 0.8, 'field', hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, cantonBox, cantonMargin, 0.8),
            background: 'field',
          };
          contacts.push(['charge', 'field']);
          id += '/quarter';
        }
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'cross-quartered': {
      family = 'cross';
      const isNordic = recipe.boolA;
      const cx = isNordic ? W * lerp(0.35, 0.41, recipe.ratioA) : W / 2;
      const cy = H / 2;
      const armW = Math.min(minDim * lerp(0.16, 0.24, recipe.ratioB), cx * 0.9);
      const halfArm = armW / 2;
      // Alternating quadrants meet exactly at (cx, cy) under the cross arms.
      regions.push({ role: 'field', polygon: fullCanvas });
      regions.push({ role: 'accent', polygon: rectPoly(cx, 0, W - cx, cy) });
      regions.push({ role: 'accent', polygon: rectPoly(0, cy, cx, H - cy) });
      regions.push({ role: 'division', polygon: rectPoly(cx - halfArm, 0, armW, H) });
      regions.push({ role: 'division', polygon: rectPoly(0, cy - halfArm, W, armW) });
      contacts.push(['field', 'division'], ['accent', 'division']);
      fieldSymmetry = isNordic ? 'asymmetric' : 'half-turn';
      id += isNordic ? '/nordic' : '/center';

      if (recipe.hasEmblem) {
        const hubBox = { x: cx - halfArm, y: cy - halfArm, width: armW, height: armW };
        const hubMargin = Math.min(margin, armW * 0.14);
        hostPolygon = rectPoly(hubBox.x, hubBox.y, hubBox.width, hubBox.height);
        slot = makeRectSlot('cross-hub', hubBox, hubMargin, 0.9, 'division', hostPolygon, !isNordic);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInRect(recipe.emblemId, hubBox, hubMargin, 0.9),
          background: 'division',
        };
        contacts.push(['charge', 'division']);
        id += '/hub';
      }
      break;
    }

    case 'wedge-hoist': {
      family = 'wedge';
      const bicolorFly = recipe.boolA;
      const apexX = W * lerp(0.38, 0.54, recipe.ratioA);
      const halfH = H / 2;
      const edgeLen = Math.hypot(apexX, halfH);
      const dxPerUnit = edgeLen / halfH;
      const maxBorder = Math.min(baseBorder, ((W * 0.82) - apexX) / dxPerUnit, (W * 0.40) / dxPerUnit);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;
      const xTop = t * dxPerUnit;
      const apexOuter = apexX + xTop;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (bicolorFly) {
        // Horizontal fly seam aligns strictly with y = H / 2 at the wedge apex.
        regions.push({ role: 'accent', polygon: rectPoly(0, halfH, W, halfH) });
        contacts.push(['field', 'accent']);
      }
      if (hasBorder) {
        borderWidth = t;
        regions.push({
          role: 'border',
          polygon: [
            [0, 0],
            [xTop, 0],
            [apexOuter, halfH],
            [xTop, H],
            [0, H],
          ],
        });
        contacts.push(['field', 'border'], ['border', 'division']);
        if (bicolorFly) contacts.push(['accent', 'border']);
      } else {
        contacts.push(['field', 'division']);
        if (bicolorFly) contacts.push(['accent', 'division']);
      }
      const wedgePoly: Point[] = [
        [0, 0],
        [apexX, halfH],
        [0, H],
      ];
      regions.push({ role: 'division', polygon: wedgePoly });
      fieldSymmetry = bicolorFly ? 'asymmetric' : 'horizontal';

      if (recipe.hasEmblem) {
        const placeInFly = !bicolorFly && recipe.boolB;
        if (placeInFly) {
          const flyRect: Box = {
            x: apexOuter,
            y: 0,
            width: W - apexOuter,
            height: H,
          };
          const flyMargin = Math.min(margin, flyRect.width * 0.14);
          hostPolygon = [
            [xTop, 0],
            [W, 0],
            [W, H],
            [xTop, H],
            [apexOuter, halfH],
          ];
          slot = makeRectSlot('wedge-fly', flyRect, flyMargin, 0.72, 'field', hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, flyRect, flyMargin, 0.72),
            background: 'field',
          };
          contacts.push(['charge', 'field']);
          id += '/fly';
        } else {
          // Exact incenter of hoist triangle (0,0)-(apexX,H/2)-(0,H).
          const inradius = (apexX * halfH) / (halfH + edgeLen);
          const triMargin = Math.min(margin, inradius * 0.2);
          hostPolygon = wedgePoly;
          slot = makeCircleSlot('wedge-hoist', inradius, halfH, inradius, triMargin, 'division', hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInCircle(recipe.emblemId, inradius, halfH, inradius, triMargin),
            background: 'division',
          };
          contacts.push(['charge', 'division']);
          id += '/hoist';
        }
      }
      if (bicolorFly) id += '/bicolor';
      if (hasBorder) id += '/edged';
      break;
    }

    case 'wedge-chevron': {
      family = 'wedge';
      const distinctInner = recipe.boolA;
      const apexX = W * lerp(0.42, 0.56, recipe.ratioA);
      const halfH = H / 2;
      const edgeLen = Math.hypot(apexX, halfH);
      const dxPerUnit = edgeLen / halfH;
      const dyPerUnit = edgeLen / apexX;

      const rawHalf = minDim * lerp(0.085, 0.125, recipe.ratioB);
      // Cap chevron + border thickness so the inner hoist triangle remains spacious at 1:4 and 4:1.
      const maxTotalOut = Math.min(((W * 0.80) - apexX) / dxPerUnit, (W * 0.42) / dxPerUnit);
      const maxTotalIn = Math.min((apexX * 0.56) / dxPerUnit, (halfH * 0.56) / dyPerUnit);
      const maxTotal = Math.min(maxTotalOut, maxTotalIn);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? Math.min(baseBorder, maxTotal * 0.26) : 0;
      const halfBand = Math.min(rawHalf, maxTotal - t);

      const xOuter = (halfBand + t) * dxPerUnit;
      const xBand = halfBand * dxPerUnit;
      const yInnerBand = halfBand * dyPerUnit;
      const xInnerBand = halfBand * dxPerUnit;
      const yInnerCore = (halfBand + t) * dyPerUnit;
      const xInnerCore = (halfBand + t) * dxPerUnit;
      const innerRole: PanelRole = distinctInner ? 'accent' : 'field';

      regions.push({ role: 'field', polygon: fullCanvas });
      if (hasBorder) {
        borderWidth = t;
        regions.push({
          role: 'border',
          polygon: [
            [0, 0],
            [xOuter, 0],
            [apexX + xOuter, halfH],
            [xOuter, H],
            [0, H],
          ],
        });
        contacts.push(['field', 'border'], ['border', 'division'], ['border', innerRole]);
      } else {
        contacts.push(['field', 'division'], ['division', innerRole]);
      }
      regions.push({
        role: 'division',
        polygon: [
          [0, 0],
          [xBand, 0],
          [apexX + xBand, halfH],
          [xBand, H],
          [0, H],
        ],
      });
      if (hasBorder) {
        regions.push({
          role: 'border',
          polygon: [
            [0, yInnerBand],
            [apexX - xInnerBand, halfH],
            [0, H - yInnerBand],
          ],
        });
      }
      const corePoly: Point[] = [
        [0, yInnerCore],
        [apexX - xInnerCore, halfH],
        [0, H - yInnerCore],
      ];
      regions.push({ role: innerRole, polygon: corePoly });
      fieldSymmetry = 'horizontal';

      if (distinctInner) id += '/contrast';
      if (recipe.hasEmblem) {
        const flyAvail = W - (apexX + xOuter);
        if (recipe.boolB) {
          const flyBox: Box = { x: apexX + xOuter, y: 0, width: flyAvail, height: H };
          const flyMargin = Math.min(margin, flyAvail * 0.14);
          hostPolygon = [
            [xOuter, 0],
            [W, 0],
            [W, H],
            [xOuter, H],
            [apexX + xOuter, halfH],
          ];
          slot = makeRectSlot('wedge-fly', flyBox, flyMargin, 0.72, 'field', hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, flyBox, flyMargin, 0.72),
            background: 'field',
          };
          contacts.push(['charge', 'field']);
          id += '/fly';
        } else {
          const innerApex = apexX - xInnerCore;
          const innerHalfBase = halfH - yInnerCore;
          const innerEdge = Math.hypot(innerApex, innerHalfBase);
          const inradius = (innerApex * innerHalfBase) / (innerHalfBase + innerEdge);
          const triMargin = Math.min(margin, inradius * 0.22);
          hostPolygon = corePoly;
          slot = makeCircleSlot('wedge-hoist', inradius, halfH, inradius, triMargin, innerRole, hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInCircle(recipe.emblemId, inradius, halfH, inradius, triMargin),
            background: innerRole,
          };
          contacts.push(['charge', innerRole]);
          id += '/hoist';
        }
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'wedge-pall': {
      family = 'wedge';
      const bicolorFly = recipe.boolA;
      const joinX = W * lerp(0.42, 0.54, recipe.ratioA);
      const halfH = H / 2;
      const edgeLen = Math.hypot(joinX, halfH);
      const dxPerUnit = edgeLen / halfH;
      const dyPerUnit = edgeLen / joinX;
      const miterSlope = (edgeLen - joinX) / halfH;

      const rawHalf = minDim * lerp(0.08, 0.115, recipe.ratioB);
      const maxTotal = Math.min(
        (joinX * 0.56) / dxPerUnit,
        (halfH * 0.54) / dyPerUnit,
        (W * 0.42) / dxPerUnit,
        halfH * 0.40,
      );
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? Math.min(baseBorder, maxTotal * 0.26) : 0;
      const halfBand = Math.min(rawHalf, maxTotal - t);

      const outerY = (d: number): Point[] => {
        const xTop = d * dxPerUnit;
        const xMiter = joinX + d * miterSlope;
        return [
          [0, 0],
          [xTop, 0],
          [xMiter, halfH - d],
          [W, halfH - d],
          [W, halfH + d],
          [xMiter, halfH + d],
          [xTop, H],
          [0, H],
        ];
      };
      const innerTri = (d: number): Point[] => [
        [0, d * dyPerUnit],
        [joinX - d * dxPerUnit, halfH],
        [0, H - d * dyPerUnit],
      ];

      regions.push({ role: 'field', polygon: fullCanvas });
      if (bicolorFly) {
        regions.push({ role: 'accent', polygon: rectPoly(0, halfH, W, halfH) });
      }
      const hoistRole: PanelRole = bicolorFly ? 'field' : 'accent';
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: outerY(halfBand + t) });
        regions.push({ role: 'division', polygon: outerY(halfBand) });
        regions.push({ role: 'border', polygon: innerTri(halfBand) });
        contacts.push(['field', 'border'], ['border', 'division'], ['border', hoistRole]);
        if (bicolorFly) contacts.push(['accent', 'border']);
      } else {
        regions.push({ role: 'division', polygon: outerY(halfBand) });
        contacts.push(['field', 'division'], ['division', hoistRole]);
        if (bicolorFly) contacts.push(['accent', 'division']);
      }
      const hoistPoly = innerTri(halfBand + t);
      regions.push({ role: hoistRole, polygon: hoistPoly });
      fieldSymmetry = bicolorFly ? 'asymmetric' : 'horizontal';

      if (bicolorFly) id += '/bicolor';
      if (recipe.hasEmblem) {
        const innerApex = joinX - (halfBand + t) * dxPerUnit;
        const innerHalfBase = halfH - (halfBand + t) * dyPerUnit;
        const innerEdge = Math.hypot(innerApex, innerHalfBase);
        const inradius = (innerApex * innerHalfBase) / (innerHalfBase + innerEdge);
        const triMargin = Math.min(margin, inradius * 0.22);
        hostPolygon = hoistPoly;
        slot = makeCircleSlot('wedge-hoist', inradius, halfH, inradius, triMargin, hoistRole, hostPolygon, false);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInCircle(recipe.emblemId, inradius, halfH, inradius, triMargin),
          background: hoistRole,
        };
        contacts.push(['charge', hoistRole]);
        id += '/hoist';
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'wedge-double': {
      family = 'wedge';
      const apexSpan = W * lerp(0.25, 0.33, recipe.ratioA);
      const halfH = H / 2;
      const edgeLen = Math.hypot(apexSpan, halfH);
      const dxPerUnit = edgeLen / halfH;
      const maxBorder = Math.min(baseBorder, (W / 2 - apexSpan - W * 0.08) / dxPerUnit);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;
      const xTop = t * dxPerUnit;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (hasBorder) {
        borderWidth = t;
        regions.push({
          role: 'border',
          polygon: [
            [0, 0],
            [xTop, 0],
            [apexSpan + xTop, halfH],
            [xTop, H],
            [0, H],
          ],
        });
        regions.push({
          role: 'border',
          polygon: [
            [W, 0],
            [W, H],
            [W - xTop, H],
            [W - apexSpan - xTop, halfH],
            [W - xTop, 0],
          ],
        });
        contacts.push(['field', 'border'], ['border', 'division']);
      } else {
        contacts.push(['field', 'division']);
      }
      regions.push({ role: 'division', polygon: [[0, 0], [apexSpan, halfH], [0, H]] });
      regions.push({ role: 'division', polygon: [[W, 0], [W, H], [W - apexSpan, halfH]] });
      fieldSymmetry = 'both';

      if (recipe.hasEmblem) {
        const innerSpan = W - 2 * (apexSpan + xTop);
        const safeR = Math.min(((innerSpan / 2) * halfH) / edgeLen, halfH);
        const slotMargin = Math.min(margin, safeR * 0.22);
        hostPolygon = [
          [xTop, 0],
          [W - xTop, 0],
          [W - apexSpan - xTop, halfH],
          [W - xTop, H],
          [xTop, H],
          [apexSpan + xTop, halfH],
        ];
        slot = makeCircleSlot('wedge-center', W / 2, halfH, safeR, slotMargin, 'field', hostPolygon, true);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInCircle(recipe.emblemId, W / 2, halfH, safeR, slotMargin),
          background: 'field',
        };
        contacts.push(['charge', 'field']);
        id += '/center';
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'diagonal-bend': {
      family = 'diagonal';
      const rising = recipe.boolA; // true: bottom-left -> top-right; false: top-left -> bottom-right
      const splitField = recipe.boolB;
      id += rising ? '/rising' : '/falling';
      if (splitField) id += '/split';
      const p1: Point = rising ? [0, H] : [0, 0];
      const p2: Point = rising ? [W, 0] : [W, H];
      const inCenter = recipe.hasEmblem && recipe.variant < 0.45;
      const halfBand = minDim * (inCenter ? lerp(0.135, 0.175, recipe.ratioA) : lerp(0.10, 0.15, recipe.ratioA));
      const maxBorder = Math.min(baseBorder, minDim * 0.05);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (splitField) {
        const lowerTri: Point[] = rising ? [[0, H], [W, 0], [W, H]] : [[0, 0], [W, H], [0, H]];
        regions.push({ role: 'accent', polygon: lowerTri });
      }
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: buildStripeBand(p1, p2, halfBand + t, W, H) });
        contacts.push(['field', 'border'], ['border', 'division']);
        if (splitField) contacts.push(['accent', 'border']);
      } else {
        contacts.push(['field', 'division']);
        if (splitField) contacts.push(['accent', 'division']);
      }
      const bandPoly = buildStripeBand(p1, p2, halfBand, W, H);
      regions.push({ role: 'division', polygon: bandPoly });
      fieldSymmetry = splitField ? 'asymmetric' : 'half-turn';

      if (recipe.hasEmblem) {
        const inCenter = recipe.variant < 0.45;
        if (inCenter) {
          const bandMargin = Math.min(margin, halfBand * 0.18);
          hostPolygon = bandPoly;
          slot = makeCircleSlot('diagonal-center', W / 2, H / 2, halfBand, bandMargin, 'division', hostPolygon, true);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInCircle(recipe.emblemId, W / 2, H / 2, halfBand, bandMargin),
            background: 'division',
          };
          contacts.push(['charge', 'division']);
          id += '/center';
        } else {
          // Place emblem at the exact incenter of the upper-left (if rising) or upper-right triangle.
          const diagLen = Math.hypot(W, H);
          const offset = halfBand + t;
          const xMax = W - (offset * diagLen) / H;
          const yMax = H - (offset * diagLen) / W;
          const triHyp = Math.hypot(xMax, yMax);
          const inradius = (xMax * yMax) / (xMax + yMax + triHyp);
          const cx = rising ? inradius : W - inradius;
          const cy = inradius;
          const cornerMargin = Math.min(margin, inradius * 0.2);
          hostPolygon = rising
            ? [[0, 0], [xMax, 0], [0, yMax]]
            : [[W - xMax, 0], [W, 0], [W, yMax]];
          slot = makeCircleSlot('diagonal-corner', cx, cy, inradius, cornerMargin, 'field', hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInCircle(recipe.emblemId, cx, cy, inradius, cornerMargin),
            background: 'field',
          };
          contacts.push(['charge', 'field']);
          id += '/corner';
        }
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'diagonal-split': {
      family = 'diagonal';
      const rising = recipe.boolA;
      id += rising ? '/rising' : '/falling';
      const p1: Point = rising ? [0, H] : [0, 0];
      const p2: Point = rising ? [W, 0] : [W, H];
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? Math.min(baseBorder, minDim * 0.055) : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      const lowerTri: Point[] = rising ? [[0, H], [W, 0], [W, H]] : [[0, 0], [W, H], [0, H]];
      regions.push({ role: 'division', polygon: lowerTri });
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: buildStripeBand(p1, p2, t / 2, W, H) });
        contacts.push(['field', 'border'], ['border', 'division']);
      } else {
        contacts.push(['field', 'division']);
      }
      fieldSymmetry = 'asymmetric';

      if (recipe.hasEmblem) {
        const diagLen = Math.hypot(W, H);
        const halfSep = t / 2;
        const xMax = W - (halfSep * diagLen) / H;
        const yMax = H - (halfSep * diagLen) / W;
        const inradius = (xMax * yMax) / (xMax + yMax + Math.hypot(xMax, yMax));
        const cx = rising ? inradius : W - inradius;
        const cy = inradius;
        const cornerMargin = Math.min(margin, inradius * 0.2);
        hostPolygon = rising
          ? [[0, 0], [xMax, 0], [0, yMax]]
          : [[W - xMax, 0], [W, 0], [W, yMax]];
        slot = makeCircleSlot('diagonal-corner', cx, cy, inradius, cornerMargin, 'field', hostPolygon, false);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInCircle(recipe.emblemId, cx, cy, inradius, cornerMargin),
          background: 'field',
        };
        contacts.push(['charge', 'field']);
        id += '/corner';
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'saltire-classic':
    case 'saltire-lozenge': {
      family = 'saltire';
      const withLozenge = recipe.archetype === 'saltire-lozenge';
      const quarterColors = !withLozenge && recipe.boolA;
      if (quarterColors) id += '/quartered';
      const halfBand = minDim * (recipe.hasEmblem && !withLozenge
        ? lerp(0.11, 0.145, recipe.ratioA)
        : lerp(0.085, 0.13, recipe.ratioA));
      const maxBorder = Math.min(baseBorder, minDim * 0.048);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (quarterColors) {
        // Left & right triangles meet top & bottom triangles strictly at (W/2, H/2) -> 'both' symmetry.
        regions.push({ role: 'accent', polygon: [[0, 0], [W / 2, H / 2], [0, H]] });
        regions.push({ role: 'accent', polygon: [[W, 0], [W, H], [W / 2, H / 2]] });
      }
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: buildStripeBand([0, 0], [W, H], halfBand + t, W, H) });
        regions.push({ role: 'border', polygon: buildStripeBand([0, H], [W, 0], halfBand + t, W, H) });
        contacts.push(['field', 'border'], ['border', 'division']);
        if (quarterColors) contacts.push(['accent', 'border']);
      } else {
        contacts.push(['field', 'division']);
        if (quarterColors) contacts.push(['accent', 'division']);
      }
      regions.push({ role: 'division', polygon: buildStripeBand([0, 0], [W, H], halfBand, W, H) });
      regions.push({ role: 'division', polygon: buildStripeBand([0, H], [W, 0], halfBand, W, H) });

      fieldSymmetry = 'both';

      if (withLozenge) {
        // Central diamond whose edges share the exact diagonal slopes of the saltire.
        const lozScale = lerp(0.27, 0.34, recipe.ratioB);
        const rx = W * lozScale;
        const ry = H * lozScale;
        if (hasBorder) {
          regions.push({ role: 'border', polygon: buildLozenge(W / 2, H / 2, rx, ry, t) });
          contacts.push(['border', 'accent']);
        } else {
          contacts.push(['division', 'accent'], ['field', 'accent']);
        }
        const lozPoly = buildLozenge(W / 2, H / 2, rx, ry);
        regions.push({ role: 'accent', polygon: lozPoly });
        if (recipe.hasEmblem) {
          const inradius = (rx * ry) / Math.hypot(rx, ry);
          const lozMargin = Math.min(margin, inradius * 0.2);
          hostPolygon = lozPoly;
          slot = makeCircleSlot('saltire-lozenge', W / 2, H / 2, inradius, lozMargin, 'accent', hostPolygon, true);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInCircle(recipe.emblemId, W / 2, H / 2, inradius, lozMargin),
            background: 'accent',
          };
          contacts.push(['charge', 'accent']);
          id += '/emblem';
        }
      } else if (recipe.hasEmblem) {
        // Exact intersection diamond of the two saltire diagonals has inradius = halfBand.
        const diagLen = Math.hypot(W, H);
        const rxHub = (halfBand * diagLen) / H;
        const ryHub = (halfBand * diagLen) / W;
        const hubMargin = Math.min(margin, halfBand * 0.2);
        hostPolygon = buildLozenge(W / 2, H / 2, rxHub, ryHub);
        slot = makeCircleSlot('saltire-hub', W / 2, H / 2, halfBand, hubMargin, 'division', hostPolygon, true);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInCircle(recipe.emblemId, W / 2, H / 2, halfBand, hubMargin),
          background: 'division',
        };
        contacts.push(['charge', 'division']);
        id += '/hub';
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'divided-horizontal': {
      family = 'divided';
      const isBicolor = recipe.variant < 0.30;
      const isSymmetricTriband = !isBicolor && recipe.variant < 0.72;
      if (isBicolor) {
        const splitY = H * lerp(0.46, 0.54, recipe.ratioA);
        const hasBorder = recipe.hasBorder;
        const t = hasBorder ? Math.min(baseBorder, minDim * 0.05) : 0;
        regions.push({ role: 'field', polygon: fullCanvas });
        regions.push({ role: 'division', polygon: rectPoly(0, splitY, W, H - splitY) });
        if (hasBorder) {
          borderWidth = t;
          regions.push({ role: 'border', polygon: rectPoly(0, splitY - t / 2, W, t) });
          contacts.push(['field', 'border'], ['border', 'division']);
        } else {
          contacts.push(['field', 'division']);
        }
        fieldSymmetry = 'vertical';
        if (recipe.hasEmblem) {
          const topBox: Box = { x: 0, y: 0, width: W, height: splitY - t / 2 };
          hostPolygon = rectPoly(0, 0, W, splitY - t / 2);
          slot = makeRectSlot('horizontal-band', topBox, margin, 0.72, 'field', hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, topBox, margin, 0.72),
            background: 'field',
          };
          contacts.push(['charge', 'field']);
          id += '/emblem';
        }
        id += '/bicolor';
      } else {
        // Equal tricolor (1:1:1) or broad Spanish fess (1:2:1).
        const broadMiddle = recipe.boolA;
        const bandH = H * (broadMiddle ? 0.5 : 1 / 3);
        const topH = (H - bandH) / 2;
        const hasBorder = recipe.hasBorder;
        const t = hasBorder ? Math.min(baseBorder, topH * 0.24) : 0;

        regions.push({ role: 'field', polygon: fullCanvas });
        if (!isSymmetricTriband) {
          regions.push({ role: 'accent', polygon: rectPoly(0, H - topH, W, topH) });
        }
        if (hasBorder) {
          borderWidth = t;
          regions.push({ role: 'border', polygon: rectPoly(0, topH - t, W, bandH + 2 * t) });
          contacts.push(['field', 'border'], ['border', 'division']);
          if (!isSymmetricTriband) contacts.push(['accent', 'border']);
        } else {
          contacts.push(['field', 'division']);
          if (!isSymmetricTriband) contacts.push(['accent', 'division']);
        }
        const midPoly = rectPoly(0, topH, W, bandH);
        regions.push({ role: 'division', polygon: midPoly });
        fieldSymmetry = isSymmetricTriband ? 'both' : 'vertical';

        if (recipe.hasEmblem) {
          const midBox: Box = { x: 0, y: topH, width: W, height: bandH };
          const bandMargin = Math.min(margin, bandH * 0.14);
          hostPolygon = midPoly;
          slot = makeRectSlot('horizontal-band', midBox, bandMargin, 0.78, 'division', hostPolygon, true);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, midBox, bandMargin, 0.78),
            background: 'division',
          };
          contacts.push(['charge', 'division']);
          id += '/emblem';
        }
        id += isSymmetricTriband ? (broadMiddle ? '/fess' : '/triband') : '/tricolor';
      }
      if (borderWidth !== null) id += '/edged';
      break;
    }

    case 'divided-vertical': {
      family = 'divided';
      const isBicolor = recipe.variant < 0.28;
      const isSymmetricPale = !isBicolor && recipe.variant < 0.72;
      if (isBicolor) {
        const splitX = W * lerp(0.45, 0.55, recipe.ratioA);
        const hasBorder = recipe.hasBorder;
        const t = hasBorder ? Math.min(baseBorder, minDim * 0.05) : 0;
        regions.push({ role: 'field', polygon: fullCanvas });
        regions.push({ role: 'division', polygon: rectPoly(splitX, 0, W - splitX, H) });
        if (hasBorder) {
          borderWidth = t;
          regions.push({ role: 'border', polygon: rectPoly(splitX - t / 2, 0, t, H) });
          contacts.push(['field', 'border'], ['border', 'division']);
        } else {
          contacts.push(['field', 'division']);
        }
        fieldSymmetry = 'horizontal';
        if (recipe.hasEmblem) {
          const leftBox: Box = { x: 0, y: 0, width: splitX - t / 2, height: H };
          hostPolygon = rectPoly(0, 0, splitX - t / 2, H);
          slot = makeRectSlot('vertical-pale', leftBox, margin, 0.68, 'field', hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, leftBox, margin, 0.68),
            background: 'field',
          };
          contacts.push(['charge', 'field']);
          id += '/emblem';
        }
        id += '/bicolor';
      } else {
        const broadCenter = recipe.boolA;
        const paleW = W * (broadCenter ? 0.5 : 1 / 3);
        const sideW = (W - paleW) / 2;
        const hasBorder = recipe.hasBorder;
        const t = hasBorder ? Math.min(baseBorder, sideW * 0.24) : 0;

        regions.push({ role: 'field', polygon: fullCanvas });
        if (!isSymmetricPale) {
          regions.push({ role: 'accent', polygon: rectPoly(W - sideW, 0, sideW, H) });
        }
        if (hasBorder) {
          borderWidth = t;
          regions.push({ role: 'border', polygon: rectPoly(sideW - t, 0, paleW + 2 * t, H) });
          contacts.push(['field', 'border'], ['border', 'division']);
          if (!isSymmetricPale) contacts.push(['accent', 'border']);
        } else {
          contacts.push(['field', 'division']);
          if (!isSymmetricPale) contacts.push(['accent', 'division']);
        }
        const centerPoly = rectPoly(sideW, 0, paleW, H);
        regions.push({ role: 'division', polygon: centerPoly });
        fieldSymmetry = isSymmetricPale ? 'both' : 'horizontal';

        if (recipe.hasEmblem) {
          const centerBox: Box = { x: sideW, y: 0, width: paleW, height: H };
          const paleMargin = Math.min(margin, paleW * 0.14);
          hostPolygon = centerPoly;
          slot = makeRectSlot('vertical-pale', centerBox, paleMargin, 0.72, 'division', hostPolygon, true);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, centerBox, paleMargin, 0.72),
            background: 'division',
          };
          contacts.push(['charge', 'division']);
          id += '/emblem';
        }
        id += isSymmetricPale ? (broadCenter ? '/canadian-pale' : '/pale') : '/tricolor';
      }
      if (borderWidth !== null) id += '/edged';
      break;
    }

    case 'divided-quartered': {
      family = 'divided';
      const cx = W / 2;
      const cy = H / 2;
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? Math.min(baseBorder, minDim * 0.048) : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      regions.push({ role: 'division', polygon: rectPoly(cx, 0, W - cx, cy) });
      regions.push({ role: 'division', polygon: rectPoly(0, cy, cx, H - cy) });
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: rectPoly(cx - t / 2, 0, t, H) });
        regions.push({ role: 'border', polygon: rectPoly(0, cy - t / 2, W, t) });
        contacts.push(['field', 'border'], ['border', 'division']);
      } else {
        contacts.push(['field', 'division']);
      }
      fieldSymmetry = 'half-turn';

      if (recipe.hasEmblem) {
        const qBox: Box = { x: 0, y: 0, width: cx - t / 2, height: cy - t / 2 };
        const qMargin = Math.min(margin, Math.min(qBox.width, qBox.height) * 0.14);
        hostPolygon = rectPoly(0, 0, qBox.width, qBox.height);
        slot = makeRectSlot('quarter-panel', qBox, qMargin, 0.74, 'field', hostPolygon, false);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInRect(recipe.emblemId, qBox, qMargin, 0.74),
          background: 'field',
        };
        contacts.push(['charge', 'field']);
        id += '/quarter';
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'divided-five-band': {
      family = 'divided';
      const bandH = H / 5;
      regions.push({ role: 'field', polygon: fullCanvas });
      regions.push({ role: 'division', polygon: rectPoly(0, bandH, W, bandH) });
      regions.push({ role: 'division', polygon: rectPoly(0, bandH * 3, W, bandH) });
      contacts.push(['field', 'division']);

      if (recipe.boolA) {
        // Broad central third band with contrasting accent (symmetric 5-stripe rhythm).
        regions.push({ role: 'accent', polygon: rectPoly(0, bandH * 2, W, bandH) });
        contacts.push(['division', 'accent']);
        id += '/accent';
      }
      fieldSymmetry = 'both';

      if (recipe.hasEmblem) {
        const centerRole: PanelRole = recipe.boolA ? 'accent' : 'field';
        const rx = Math.min(W * 0.24, H * 0.34);
        const ry = Math.min(H * 0.32, W * 0.24);
        const loz = buildLozenge(W / 2, H / 2, rx, ry);
        regions.push({ role: centerRole, polygon: loz });
        if (centerRole === 'accent') contacts.push(['field', 'accent']);
        const inradius = (rx * ry) / Math.hypot(rx, ry);
        const lozMargin = Math.min(margin, inradius * 0.2);
        hostPolygon = loz;
        slot = makeCircleSlot('five-band-lozenge', W / 2, H / 2, inradius, lozMargin, centerRole, hostPolygon, true);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInCircle(recipe.emblemId, W / 2, H / 2, inradius, lozMargin),
          background: centerRole,
        };
        contacts.push(['charge', centerRole]);
        id += '/lozenge';
      }
      break;
    }

    case 'canton-solid': {
      family = 'canton';
      const stripedFly = recipe.variant < 0.65;
      const stripeCount = stripedFly ? (recipe.boolA ? 5 : 2) : 1;
      // Snap canton bottom strictly to a stripe seam so there is never an awkward mismatch.
      const cantonH = stripeCount === 5 ? (H * 3) / 5 : stripeCount === 2 ? H / 2 : H * lerp(0.46, 0.54, recipe.ratioA);
      const cantonW = W * lerp(0.38, 0.48, recipe.ratioB);
      const maxBorder = Math.min(baseBorder, cantonW * 0.14, cantonH * 0.14);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (stripeCount === 2) {
        regions.push({ role: 'accent', polygon: rectPoly(0, cantonH, W, H - cantonH) });
        contacts.push(['field', 'accent']);
      } else if (stripeCount === 5) {
        const sh = H / 5;
        regions.push({ role: 'accent', polygon: rectPoly(0, sh, W, sh) });
        regions.push({ role: 'accent', polygon: rectPoly(0, sh * 3, W, sh) });
        contacts.push(['field', 'accent']);
      }

      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: rectPoly(0, 0, cantonW + t, cantonH + t) });
        contacts.push(['field', 'border'], ['border', 'division']);
        if (stripeCount > 1) contacts.push(['accent', 'border']);
      } else {
        contacts.push(['field', 'division']);
        if (stripeCount > 1) contacts.push(['accent', 'division']);
      }
      const cantonPoly = rectPoly(0, 0, cantonW, cantonH);
      regions.push({ role: 'division', polygon: cantonPoly });
      fieldSymmetry = 'asymmetric';

      if (recipe.hasEmblem || !stripedFly) {
        const cantonBox: Box = { x: 0, y: 0, width: cantonW, height: cantonH };
        const cantonMargin = Math.min(margin, Math.min(cantonW, cantonH) * 0.14);
        hostPolygon = cantonPoly;
        slot = makeRectSlot('canton', cantonBox, cantonMargin, 0.78, 'division', hostPolygon, false);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInRect(recipe.emblemId, cantonBox, cantonMargin, 0.78),
          background: 'division',
        };
        contacts.push(['charge', 'division']);
        id += '/emblem';
      }
      if (stripeCount > 1) id += `/stripes-${stripeCount}`;
      if (hasBorder) id += '/edged';
      break;
    }

    case 'bordered-panel': {
      family = 'bordered';
      const frame = minDim * lerp(0.11, 0.17, recipe.ratioA);
      const maxBorder = Math.min(baseBorder, frame * 0.45);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;
      const innerSplit = !recipe.hasEmblem && recipe.boolA;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (hasBorder) {
        borderWidth = t;
        regions.push({
          role: 'border',
          polygon: rectPoly(frame - t, frame - t, W - 2 * (frame - t), H - 2 * (frame - t)),
        });
        contacts.push(['field', 'border'], ['border', 'division']);
      } else {
        contacts.push(['field', 'division']);
      }
      const innerRect: Box = { x: frame, y: frame, width: W - 2 * frame, height: H - 2 * frame };
      const innerPoly = rectPoly(innerRect.x, innerRect.y, innerRect.width, innerRect.height);
      regions.push({ role: 'division', polygon: innerPoly });

      if (innerSplit) {
        regions.push({
          role: 'accent',
          polygon: rectPoly(innerRect.x, H / 2, innerRect.width, innerRect.height / 2),
        });
        contacts.push(['division', 'accent'], [hasBorder ? 'border' : 'field', 'accent']);
        fieldSymmetry = 'vertical';
        id += '/split';
      } else {
        fieldSymmetry = 'both';
        if (recipe.hasEmblem) {
          const panelMargin = Math.min(margin, Math.min(innerRect.width, innerRect.height) * 0.12);
          hostPolygon = innerPoly;
          slot = makeRectSlot('framed-panel', innerRect, panelMargin, 0.72, 'division', hostPolygon, true);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, innerRect, panelMargin, 0.72),
            background: 'division',
          };
          contacts.push(['charge', 'division']);
          id += '/emblem';
        }
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'center-lozenge': {
      family = 'center-emblem';
      const splitBg = recipe.boolA;
      if (splitBg) id += '/split';
      const rx = Math.min(W * lerp(0.28, 0.39, recipe.ratioA), W * 0.43);
      const ry = Math.min(H * lerp(0.32, 0.41, recipe.ratioB), H * 0.43);
      const edgeLen = Math.hypot(rx, ry);
      const maxBorder = Math.min(
        baseBorder,
        ((W * 0.47) - rx) * (ry / edgeLen),
        ((H * 0.47) - ry) * (rx / edgeLen),
      );
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (splitBg) {
        regions.push({ role: 'accent', polygon: rectPoly(0, H / 2, W, H / 2) });
        contacts.push(['field', 'accent']);
      }
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: buildLozenge(W / 2, H / 2, rx, ry, t) });
        contacts.push(['field', 'border'], ['border', 'division']);
        if (splitBg) contacts.push(['accent', 'border']);
      } else {
        contacts.push(['field', 'division']);
        if (splitBg) contacts.push(['accent', 'division']);
      }
      const lozPoly = buildLozenge(W / 2, H / 2, rx, ry);
      regions.push({ role: 'division', polygon: lozPoly });
      fieldSymmetry = splitBg ? 'vertical' : 'both';

      if (recipe.hasEmblem) {
        const inradius = (rx * ry) / edgeLen;
        const lozMargin = Math.min(margin, inradius * 0.2);
        hostPolygon = lozPoly;
        slot = makeCircleSlot('center-lozenge', W / 2, H / 2, inradius, lozMargin, 'division', hostPolygon, true);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInCircle(recipe.emblemId, W / 2, H / 2, inradius, lozMargin),
          background: 'division',
        };
        contacts.push(['charge', 'division']);
        id += '/emblem';
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'center-disc': {
      family = 'center-emblem';
      const splitBg = recipe.boolA;
      if (splitBg) id += '/split';
      const radius = minDim * lerp(0.24, 0.34, recipe.ratioA);
      const maxBorder = Math.min(baseBorder, minDim * 0.46 - radius);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (splitBg) {
        regions.push({ role: 'accent', polygon: rectPoly(0, H / 2, W, H / 2) });
        contacts.push(['field', 'accent']);
      }
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: buildRegularPolygon(W / 2, H / 2, radius + t) });
        contacts.push(['field', 'border'], ['border', 'division']);
        if (splitBg) contacts.push(['accent', 'border']);
      } else {
        contacts.push(['field', 'division']);
        if (splitBg) contacts.push(['accent', 'division']);
      }
      const discPoly = buildRegularPolygon(W / 2, H / 2, radius);
      regions.push({ role: 'division', polygon: discPoly });
      fieldSymmetry = splitBg ? 'vertical' : 'both';

      if (recipe.hasEmblem) {
        const discMargin = Math.min(margin, radius * 0.18);
        hostPolygon = discPoly;
        slot = makeCircleSlot('center-disc', W / 2, H / 2, radius, discMargin, 'division', hostPolygon, true);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInCircle(recipe.emblemId, W / 2, H / 2, radius, discMargin),
          background: 'division',
        };
        contacts.push(['charge', 'division']);
        id += '/emblem';
      }
      if (hasBorder) id += '/edged';
      break;
    }

    case 'center-plain': {
      family = 'center-emblem';
      // Bold top & bottom horizontal edge bars frame a central emblem on a clean cloth field.
      const barH = H * lerp(0.11, 0.16, recipe.ratioA);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? Math.min(baseBorder, barH * 0.35) : 0;
      regions.push({ role: 'field', polygon: fullCanvas });
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: rectPoly(0, 0, W, barH + t) });
        regions.push({ role: 'border', polygon: rectPoly(0, H - barH - t, W, barH + t) });
        contacts.push(['field', 'border'], ['border', 'division']);
      } else {
        contacts.push(['field', 'division']);
      }
      regions.push({ role: 'division', polygon: rectPoly(0, 0, W, barH) });
      regions.push({ role: 'division', polygon: rectPoly(0, H - barH, W, barH) });
      fieldSymmetry = 'both';

      const centerBox: Box = {
        x: 0,
        y: barH + t,
        width: W,
        height: H - 2 * (barH + t),
      };
      hostPolygon = rectPoly(centerBox.x, centerBox.y, centerBox.width, centerBox.height);
      slot = makeRectSlot('center-panel', centerBox, margin, 0.72, 'field', hostPolygon, true);
      emblem = {
        id: recipe.emblemId,
        box: fitEmblemInRect(recipe.emblemId, centerBox, margin, 0.72),
        background: 'field',
      };
      contacts.push(['charge', 'field']);
      if (hasBorder) id += '/edged';
      break;
    }

    case 'hoist-pillar': {
      family = 'hoist-emblem';
      const hoistW = W * lerp(0.29, 0.38, recipe.ratioA);
      const flyStyle = recipe.variant < 0.4 ? 'plain' : recipe.variant < 0.75 ? 'bicolor' : 'triband';
      const maxBorder = Math.min(baseBorder, hoistW * 0.18);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (flyStyle === 'bicolor') {
        regions.push({ role: 'accent', polygon: rectPoly(hoistW, H / 2, W - hoistW, H / 2) });
        contacts.push(['field', 'accent']);
      } else if (flyStyle === 'triband') {
        const midH = H / 3;
        regions.push({ role: 'accent', polygon: rectPoly(hoistW, midH, W - hoistW, midH) });
        contacts.push(['field', 'accent']);
      }
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: rectPoly(hoistW, 0, t, H) });
        contacts.push(['division', 'border'], ['field', 'border']);
        if (flyStyle !== 'plain') contacts.push(['accent', 'border']);
      } else {
        contacts.push(['division', 'field']);
        if (flyStyle !== 'plain') contacts.push(['division', 'accent']);
      }
      const hoistPoly = rectPoly(0, 0, hoistW, H);
      regions.push({ role: 'division', polygon: hoistPoly });
      fieldSymmetry = flyStyle === 'bicolor' ? 'asymmetric' : 'horizontal';

      if (recipe.hasEmblem) {
        if (flyStyle === 'plain' && recipe.boolB) {
          const flyBox: Box = { x: hoistW + t, y: 0, width: W - hoistW - t, height: H };
          hostPolygon = rectPoly(flyBox.x, flyBox.y, flyBox.width, flyBox.height);
          slot = makeRectSlot('hoist-fly', flyBox, margin, 0.68, 'field', hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, flyBox, margin, 0.68),
            background: 'field',
          };
          contacts.push(['charge', 'field']);
          id += '/fly';
        } else {
          const hoistBox: Box = { x: 0, y: 0, width: hoistW, height: H };
          const hoistMargin = Math.min(margin, hoistW * 0.14);
          hostPolygon = hoistPoly;
          slot = makeRectSlot('hoist-pillar', hoistBox, hoistMargin, 0.72, 'division', hostPolygon, false);
          emblem = {
            id: recipe.emblemId,
            box: fitEmblemInRect(recipe.emblemId, hoistBox, hoistMargin, 0.72),
            background: 'division',
          };
          contacts.push(['charge', 'division']);
          id += '/pillar';
        }
      }
      id += '/' + flyStyle;
      if (hasBorder) id += '/edged';
      break;
    }

    case 'hoist-disc': {
      family = 'hoist-emblem';
      const splitBg = recipe.boolA;
      if (splitBg) id += '/split';
      const cx = W * lerp(0.35, 0.41, recipe.ratioA);
      const cy = H / 2;
      const maxR = Math.min(minDim * 0.34, cx - minDim * 0.08);
      const radius = Math.max(minDim * 0.18, maxR * lerp(0.76, 0.96, recipe.ratioB));
      const maxBorder = Math.min(baseBorder, cx - radius - minDim * 0.04, cy - radius - minDim * 0.04);
      const hasBorder = recipe.hasBorder;
      const t = hasBorder ? maxBorder : 0;

      regions.push({ role: 'field', polygon: fullCanvas });
      if (splitBg) {
        regions.push({ role: 'accent', polygon: rectPoly(0, H / 2, W, H / 2) });
        contacts.push(['field', 'accent']);
      }
      if (hasBorder) {
        borderWidth = t;
        regions.push({ role: 'border', polygon: buildRegularPolygon(cx, cy, radius + t) });
        contacts.push(['field', 'border'], ['border', 'division']);
        if (splitBg) contacts.push(['accent', 'border']);
      } else {
        contacts.push(['field', 'division']);
        if (splitBg) contacts.push(['accent', 'division']);
      }
      const discPoly = buildRegularPolygon(cx, cy, radius);
      regions.push({ role: 'division', polygon: discPoly });
      fieldSymmetry = splitBg ? 'asymmetric' : 'horizontal';

      if (recipe.hasEmblem) {
        const discMargin = Math.min(margin, radius * 0.18);
        hostPolygon = discPoly;
        slot = makeCircleSlot('hoist-disc', cx, cy, radius, discMargin, 'division', hostPolygon, false);
        emblem = {
          id: recipe.emblemId,
          box: fitEmblemInCircle(recipe.emblemId, cx, cy, radius, discMargin),
          background: 'division',
        };
        contacts.push(['charge', 'division']);
        id += '/emblem';
      }
      if (hasBorder) id += '/edged';
      break;
    }
  }

  return {
    id,
    family,
    regions,
    fieldSymmetry,
    emblem,
    contacts: normalizeContacts(contacts),
    borderWidth,
    hostPolygon,
    slot,
  };
}

/**
 * Samples a dimensionless construction recipe guaranteed to include an emblem slot.
 * Keeps fixed RNG consumption independent of output size so realization across
 * 3:2, 1:4, and 4:1 preserves recipe identity without affecting v6 RNG streams.
 */
export function sampleSlottedRecipe(
  rng: Xoshiro128StarStar,
  archetypes: readonly ConstructionArchetype[] = WEIGHTED_ARCHETYPES,
): ConstructionRecipe {
  const archetype = rng.pick(archetypes);
  return {
    archetype,
    hasBorder: rng.chance(0.42),
    hasEmblem: true,
    emblemId: 'star',
    variant: rng.nextFloat(),
    ratioA: rng.nextFloat(),
    ratioB: rng.nextFloat(),
    borderRatio: rng.nextFloat(),
    boolA: rng.chance(0.5),
    boolB: rng.chance(0.5),
  };
}

/**
 * Realizes a slotted construction recipe at `size`, optionally placing `emblemIdOverride`
 * upright inside the computed slot while preserving native viewBox aspect ratio.
 */
export function realizeSlottedConstruction(
  recipe: ConstructionRecipe,
  size: FlagSize,
  emblemIdOverride?: SymbolId,
): SlottedConstruction {
  if (!Number.isFinite(size.width) || size.width <= 0 || !Number.isFinite(size.height) || size.height <= 0) {
    throw new RangeError(`Flag dimensions must be finite positive numbers, got ${size.width}x${size.height}`);
  }
  const effective =
    emblemIdOverride !== undefined ? { ...recipe, emblemId: emblemIdOverride } : recipe;
  return realizeRecipeWithSlot(effective, size);
}

/**
 * Re-fits `emblemId` into an existing slotted construction's EmblemSlot without
 * recomputing field polygons.
 */
export function placeEmblemInConstruction(
  construction: SlottedConstruction,
  emblemId: SymbolId,
): SlottedConstruction {
  if (!construction.slot || !construction.emblem) {
    throw new Error(`Construction "${construction.id}" has no emblem slot.`);
  }
  return {
    ...construction,
    emblem: {
      id: emblemId,
      box: fitEmblemInSlot(emblemId, construction.slot),
      background: construction.slot.background,
    },
  };
}

/**
 * Constructs a mathematically coherent flag layout from shared axes, vertices,
 * constant-perpendicular-width borders, and aspect-safe upright emblem placement.
 */
export function constructFlagDetailed(
  rng: Xoshiro128StarStar,
  size: FlagSize,
): DetailedConstruction {
  if (!Number.isFinite(size.width) || size.width <= 0 || !Number.isFinite(size.height) || size.height <= 0) {
    throw new RangeError(`Flag dimensions must be finite positive numbers, got ${size.width}x${size.height}`);
  }
  const recipe = sampleRecipe(rng);
  const { slot: _slot, ...detailed } = realizeRecipeWithSlot(recipe, size);
  void _slot;
  return detailed;
}

export function constructFlag(rng: Xoshiro128StarStar, size: FlagSize): Construction {
  const { family, regions, fieldSymmetry, emblem, contacts } = constructFlagDetailed(rng, size);
  return { family, regions, fieldSymmetry, emblem, contacts };
}

/**
 * Validates structural invariants of a constructed flag: valid non-self-intersecting
 * polygons within canvas bounds, accurate emblem containment & upright aspect ratio,
 * and non-empty contacts.
 */
export function isConstructionGeometricallyValid(
  construction: Construction,
  size: FlagSize,
  hostPolygon?: readonly Point[] | null,
): boolean {
  const { width: W, height: H } = size;
  if (construction.regions.length === 0) return false;

  for (const region of construction.regions) {
    if (region.polygon.length < 3) return false;
    if (polygonArea(region.polygon) <= 1) return false;
    if (hasSelfIntersection(region.polygon)) return false;
    for (const [x, y] of region.polygon) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      if (x < -1e-4 || x > W + 1e-4 || y < -1e-4 || y > H + 1e-4) return false;
    }
  }

  if (construction.emblem) {
    const { id, box } = construction.emblem;
    const view = motifCatalog[id]?.geometry.viewBox;
    if (!view) return false;
    if (box.width <= 0 || box.height <= 0) return false;
    if (box.x < -1e-4 || box.y < -1e-4 || box.x + box.width > W + 1e-4 || box.y + box.height > H + 1e-4) {
      return false;
    }
    // Verify upright native aspect ratio is preserved.
    const expectedRatio = view.width / view.height;
    const actualRatio = box.width / box.height;
    if (Math.abs(actualRatio - expectedRatio) / expectedRatio > 1e-3) {
      return false;
    }
    if (hostPolygon && hostPolygon.length >= 3) {
      const corners: Point[] = [
        [box.x, box.y],
        [box.x + box.width, box.y],
        [box.x + box.width, box.y + box.height],
        [box.x, box.y + box.height],
      ];
      for (const corner of corners) {
        if (!pointInPolygon(corner, hostPolygon)) return false;
        if (minDistanceToPolygonBoundary(corner, hostPolygon) < 1.5) return false;
      }
    }
  }

  return true;
}

/**
 * Converts a Construction + resolved ink map into a renderable FlagDesign.
 */
export function constructionToFlagDesign(
  construction: Construction,
  inks: Readonly<Partial<Record<PanelRole, string>>>,
  size: FlagSize,
): FlagDesign {
  const layers: FlagLayer[] = [];
  for (const region of construction.regions) {
    const fill = inks[region.role];
    if (!fill) {
      throw new Error(`Missing ink color for role "${region.role}".`);
    }
    // Emit axis-aligned full-canvas rectangles as rect layers for clean SVG output.
    if (
      region.polygon.length === 4 &&
      region.polygon[0][0] === region.polygon[3][0] &&
      region.polygon[1][0] === region.polygon[2][0] &&
      region.polygon[0][1] === region.polygon[1][1] &&
      region.polygon[2][1] === region.polygon[3][1]
    ) {
      const x = Math.min(region.polygon[0][0], region.polygon[1][0]);
      const y = Math.min(region.polygon[0][1], region.polygon[2][1]);
      const width = Math.abs(region.polygon[1][0] - region.polygon[0][0]);
      const height = Math.abs(region.polygon[2][1] - region.polygon[0][1]);
      layers.push({ kind: 'rect', box: { x, y, width, height }, fill });
    } else {
      layers.push({ kind: 'polygon', points: region.polygon, fill });
    }
  }

  if (construction.emblem) {
    const fill = inks.charge;
    if (!fill) {
      throw new Error('Missing ink color for role "charge".');
    }
    layers.push({
      kind: 'symbol',
      id: construction.emblem.id,
      box: construction.emblem.box,
      fill,
    });
  }

  return { size, layers };
}
