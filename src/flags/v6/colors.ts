import { contrastRatio } from '../compositions/colors.ts';
import type { Xoshiro128StarStar } from '../seed.ts';
import type { FlagDesign, Point } from '../types.ts';
import { hexToOklab, oklchToHex, type OklchColor } from '../v4/palette.ts';
import { oklabDistance } from '../v4/quality.ts';
import { pointInPolygon, type Construction, type PanelRole } from './geometry.ts';

export type FlagInks = Readonly<Partial<Record<PanelRole, string>>>;

export type ColorAuditResult =
  | Readonly<{ ok: true; colorCount: number; dominantColor: string; minFieldContrast: number; minAccentContrast: number | null }>
  | Readonly<{ ok: false; reason: string }>;

const HEX_6_RE = /^#[0-9a-f]{6}$/i;

export const MIN_FIELD_CONTRAST = 2.4;
export const MIN_DETAIL_CONTRAST = 3.0;
const MIN_FIELD_OKLAB_DIST = 0.17;
const MIN_DETAIL_OKLAB_DIST = 0.20;
const LARGE_FIELD_SHARE = 0.14;
const NARROW_ROLE_SHARE = 0.09;

// Grid resolution used to measure true visible cloth shares & border survival.
const AUDIT_COLS = 60;
const AUDIT_ROWS = 40;

type TinctureSpec = Readonly<{
  name: string;
  l: readonly [number, number];
  c: readonly [number, number];
  h: readonly [number, number];
}>;

const DARK_TINCTURES: readonly TinctureSpec[] = [
  { name: 'navy', l: [0.24, 0.34], c: [0.085, 0.13], h: [248, 263] },
  { name: 'royal-blue', l: [0.35, 0.44], c: [0.115, 0.155], h: [236, 252] },
  { name: 'crimson', l: [0.37, 0.46], c: [0.145, 0.185], h: [18, 28] },
  { name: 'burgundy', l: [0.28, 0.37], c: [0.115, 0.155], h: [352, 368] },
  { name: 'forest', l: [0.30, 0.40], c: [0.08, 0.12], h: [148, 165] },
  { name: 'teal', l: [0.32, 0.42], c: [0.075, 0.11], h: [186, 206] },
  { name: 'ochre', l: [0.47, 0.56], c: [0.125, 0.16], h: [42, 56] },
  { name: 'charcoal', l: [0.18, 0.23], c: [0.01, 0.024], h: [245, 265] },
  { name: 'plum', l: [0.29, 0.36], c: [0.085, 0.12], h: [308, 330] },
  { name: 'slate', l: [0.37, 0.45], c: [0.055, 0.085], h: [222, 238] },
];

const LIGHT_METALS: readonly TinctureSpec[] = [
  { name: 'white', l: [0.97, 0.995], c: [0.002, 0.012], h: [85, 110] },
  { name: 'ivory', l: [0.94, 0.98], c: [0.016, 0.032], h: [82, 96] },
  { name: 'gold', l: [0.79, 0.855], c: [0.135, 0.168], h: [82, 94] },
  { name: 'sky', l: [0.78, 0.85], c: [0.065, 0.095], h: [228, 244] },
];

const MID_TINCTURES: readonly TinctureSpec[] = [
  { name: 'mid-amber', l: [0.58, 0.65], c: [0.14, 0.17], h: [55, 72] },
  { name: 'mid-crimson', l: [0.47, 0.54], c: [0.16, 0.195], h: [20, 30] },
  { name: 'mid-teal', l: [0.51, 0.58], c: [0.095, 0.125], h: [180, 198] },
  { name: 'mid-emerald', l: [0.52, 0.59], c: [0.115, 0.145], h: [148, 164] },
  { name: 'mid-azure', l: [0.50, 0.57], c: [0.125, 0.155], h: [242, 256] },
];

const TINCTURE_BY_NAME = new Map<string, TinctureSpec>(
  [...DARK_TINCTURES, ...LIGHT_METALS, ...MID_TINCTURES].map((t) => [t.name, t]),
);

type PaletteRecipe = Readonly<{
  primary: string;
  metal: string;
  secondary: string;
  altMetal: string;
  lightGroundChance: number;
}>;

// Classic vexillological color stories inspired by NAVA "Good Flag, Bad Flag" and
// proven high-craft palettes, balanced across hue families for 9-card diversity.
const PALETTE_RECIPES: readonly PaletteRecipe[] = [
  // Navy & White (+ Gold / Crimson)
  { primary: 'navy', metal: 'white', secondary: 'crimson', altMetal: 'gold', lightGroundChance: 0.28 },
  { primary: 'navy', metal: 'gold', secondary: 'crimson', altMetal: 'white', lightGroundChance: 0.22 },
  // Crimson & Gold (+ Ivory / Navy)
  { primary: 'crimson', metal: 'gold', secondary: 'navy', altMetal: 'ivory', lightGroundChance: 0.24 },
  { primary: 'crimson', metal: 'white', secondary: 'charcoal', altMetal: 'gold', lightGroundChance: 0.30 },
  // Forest Green & White / Gold
  { primary: 'forest', metal: 'white', secondary: 'ochre', altMetal: 'gold', lightGroundChance: 0.28 },
  { primary: 'forest', metal: 'gold', secondary: 'burgundy', altMetal: 'ivory', lightGroundChance: 0.22 },
  // Deep Teal & Ivory / Gold
  { primary: 'teal', metal: 'ivory', secondary: 'ochre', altMetal: 'gold', lightGroundChance: 0.28 },
  { primary: 'teal', metal: 'gold', secondary: 'navy', altMetal: 'white', lightGroundChance: 0.20 },
  // Burgundy & Gold / Ivory
  { primary: 'burgundy', metal: 'gold', secondary: 'forest', altMetal: 'ivory', lightGroundChance: 0.25 },
  { primary: 'burgundy', metal: 'ivory', secondary: 'navy', altMetal: 'gold', lightGroundChance: 0.28 },
  // Royal Blue & White / Gold
  { primary: 'royal-blue', metal: 'white', secondary: 'ochre', altMetal: 'gold', lightGroundChance: 0.30 },
  { primary: 'royal-blue', metal: 'gold', secondary: 'crimson', altMetal: 'white', lightGroundChance: 0.22 },
  // Ochre / Terracotta & Ivory / Navy
  { primary: 'ochre', metal: 'ivory', secondary: 'navy', altMetal: 'white', lightGroundChance: 0.32 },
  { primary: 'ochre', metal: 'white', secondary: 'forest', altMetal: 'ivory', lightGroundChance: 0.30 },
  // Charcoal (Sable) & Gold / White
  { primary: 'charcoal', metal: 'gold', secondary: 'crimson', altMetal: 'white', lightGroundChance: 0.26 },
  { primary: 'charcoal', metal: 'white', secondary: 'teal', altMetal: 'gold', lightGroundChance: 0.30 },
  // Imperial Plum & Ivory / Gold
  { primary: 'plum', metal: 'ivory', secondary: 'forest', altMetal: 'gold', lightGroundChance: 0.26 },
  { primary: 'plum', metal: 'gold', secondary: 'navy', altMetal: 'white', lightGroundChance: 0.22 },
  // Nordic Slate & Ivory / Crimson
  { primary: 'slate', metal: 'ivory', secondary: 'crimson', altMetal: 'gold', lightGroundChance: 0.30 },
  { primary: 'slate', metal: 'gold', secondary: 'navy', altMetal: 'white', lightGroundChance: 0.24 },
  // Sky & Navy / Burgundy
  { primary: 'navy', metal: 'sky', secondary: 'burgundy', altMetal: 'white', lightGroundChance: 0.34 },
];

const FALLBACK_INK_SETS: readonly Readonly<{
  darkA: string;
  darkB: string;
  lightA: string;
  lightB: string;
  mid: string;
  charcoal: string;
}>[] = [
  { darkA: '#0d2247', darkB: '#7f1d2d', lightA: '#fff9e8', lightB: '#eab308', mid: '#c26a12', charcoal: '#161b22' },
  { darkA: '#0b3b2c', darkB: '#162d59', lightA: '#f8fafc', lightB: '#e6b325', mid: '#b91c2c', charcoal: '#171c24' },
  { darkA: '#161b22', darkB: '#6e1726', lightA: '#f8fafc', lightB: '#eab308', mid: '#0f766e', charcoal: '#161b22' },
  { darkA: '#103b48', darkB: '#8a2c12', lightA: '#fff9e8', lightB: '#f0c438', mid: '#1d4ed8', charcoal: '#181c22' },
];

function lerp(min: number, max: number, t: number): number {
  return min + (max - min) * t;
}

function sampleTincture(name: string, rng: Xoshiro128StarStar): string {
  const spec = TINCTURE_BY_NAME.get(name)!;
  const color: OklchColor = {
    l: lerp(spec.l[0], spec.l[1], rng.nextFloat()),
    c: lerp(spec.c[0], spec.c[1], rng.nextFloat()),
    h: lerp(spec.h[0], spec.h[1], rng.nextFloat()) % 360,
  };
  return oklchToHex(color);
}

function oklchMetrics(hex: string): { l: number; c: number; h: number } {
  const { l, a, b } = hexToOklab(hex);
  const c = Math.hypot(a, b);
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return { l, c, h };
}

function isLightMetal(l: number, c: number, h: number): boolean {
  if (l >= 0.86 && c <= 0.065) return true; // white, ivory, pale silver
  if (l >= 0.76 && h >= 70 && h <= 104) return true; // heraldic gold / yellow
  return false;
}

/**
 * Rejects garish neon / electric hues on large cloth fields (>= 14% area).
 */
export function isGarishLargeFieldColor(hex: string): boolean {
  const { l, c, h } = oklchMetrics(hex);
  if (h >= 165 && h < 238 && l > 0.68 && c > 0.105) return true; // electric cyan
  if (h >= 112 && h < 144 && l > 0.70 && c > 0.155) return true; // neon lime
  if (h >= 278 && h < 342 && c > 0.165) return true; // neon magenta / electric violet
  return false;
}

function isNeutralInk(l: number, c: number): boolean {
  return c <= 0.035 && (l <= 0.26 || l >= 0.86);
}

function circularHueDiff(hA: number, hB: number): number {
  const diff = Math.abs(hA - hB) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Detects visually competing / vibrating pairs of large chromatic non-metal fields
 * even when their nominal WCAG contrast passes 2.4:1 (e.g., vivid orange vs cobalt,
 * bright crimson vs emerald, teal directly bordering plum/forest/navy).
 */
export function areCompetingSaturatedFields(hexA: string, hexB: string): boolean {
  const a = oklchMetrics(hexA);
  const b = oklchMetrics(hexB);

  if (
    isLightMetal(a.l, a.c, a.h) ||
    isLightMetal(b.l, b.c, b.h) ||
    isNeutralInk(a.l, a.c) ||
    isNeutralInk(b.l, b.c)
  ) {
    return false;
  }

  const bothChromatic = a.c >= 0.070 && b.c >= 0.070;
  if (!bothChromatic) return false;

  const dl = Math.abs(a.l - b.l);
  const cr = contrastRatio(hexA, hexB);
  const hDiff = circularHueDiff(a.h, b.h);

  // Two non-metal chromatic large fields touching directly clash unless separated by
  // strong value contrast AND distinct hue (classic rule of tincture).
  if (hDiff < 75 && dl < 0.42) {
    return true;
  }
  if (dl < 0.34 || cr < 4.2) {
    return true;
  }

  // Chromostereopsis guard: warm red/orange directly bordering cool blue/green mid-tones.
  const isWarmMid = (m: { l: number; c: number; h: number }) =>
    (m.h <= 58 || m.h >= 340) && m.c >= 0.12 && m.l >= 0.34 && m.l <= 0.72;
  const isCoolMid = (m: { l: number; c: number; h: number }) =>
    m.h >= 130 && m.h <= 275 && m.c >= 0.11 && m.l >= 0.34 && m.l <= 0.72;
  if ((isWarmMid(a) && isCoolMid(b)) || (isWarmMid(b) && isCoolMid(a))) {
    return cr < 4.6;
  }

  return false;
}

function getConstructionBounds(design: Construction): { width: number; height: number } {
  let maxX = 0;
  let maxY = 0;
  for (const region of design.regions) {
    for (const [x, y] of region.polygon) {
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return { width: maxX || 768, height: maxY || 512 };
}

function sampleConstructionRoles(design: Construction): {
  roleCounts: Map<PanelRole, number>;
  colorCounts: Map<string, number>;
  gridRoles: (PanelRole | null)[];
  total: number;
} {
  const { width: W, height: H } = getConstructionBounds(design);
  const roleCounts = new Map<PanelRole, number>();
  const colorCounts = new Map<string, number>();
  const total = AUDIT_COLS * AUDIT_ROWS;
  const gridRoles = new Array<PanelRole | null>(total);

  for (let row = 0; row < AUDIT_ROWS; row++) {
    const y = ((row + 0.5) / AUDIT_ROWS) * H;
    for (let col = 0; col < AUDIT_COLS; col++) {
      const x = ((col + 0.5) / AUDIT_COLS) * W;
      const pt: Point = [x, y];
      let hit: PanelRole | null = null;
      for (let i = design.regions.length - 1; i >= 0; i--) {
        if (pointInPolygon(pt, design.regions[i].polygon)) {
          hit = design.regions[i].role;
          break;
        }
      }
      gridRoles[row * AUDIT_COLS + col] = hit;
      if (hit !== null) {
        roleCounts.set(hit, (roleCounts.get(hit) ?? 0) + 1);
      }
    }
  }
  return { roleCounts, colorCounts, gridRoles, total };
}

/**
 * A bright outline can pass both edge contrast checks while hiding an identical
 * ink on either side. Trace visible runs across the outline, so unrelated
 * panels sharing an ink elsewhere on the flag still pass.
 */
export function hasRedundantBorder(design: Construction, inks: FlagInks): boolean {
  if (!inks.border) return false;

  const neighbors = new Set<PanelRole>();
  for (const [a, b] of design.contacts) {
    if (a === 'border' && b !== 'charge') neighbors.add(b);
    if (b === 'border' && a !== 'charge') neighbors.add(a);
  }
  const similar = new Map<PanelRole, Set<PanelRole>>();
  for (const a of neighbors) {
    for (const b of neighbors) {
      if (a === b || !inks[a] || !inks[b]) continue;
      if (oklabDistance(inks[a], inks[b]) < 0.075) {
        const matches = similar.get(a) ?? new Set<PanelRole>();
        matches.add(b);
        similar.set(a, matches);
      }
    }
  }
  if (!similar.size) return false;

  const { gridRoles } = sampleConstructionRoles(design);
  function crossesMatchingFields(start: number, stride: number, length: number): boolean {
    let before: PanelRole | null = null;
    let inBorder = false;
    for (let i = 0; i < length; i++) {
      const role = gridRoles[start + i * stride];
      if (role === 'border') {
        inBorder = true;
        continue;
      }
      if (inBorder && before && role && similar.get(before)?.has(role)) return true;
      before = role;
      inBorder = false;
    }
    return false;
  }

  // Multiple parallel scanlines distinguish a visible seam from a single miter tip.
  let rows = 0;
  for (let y = 0; y < AUDIT_ROWS; y++) {
    if (crossesMatchingFields(y * AUDIT_COLS, 1, AUDIT_COLS) && ++rows >= 3) return true;
  }
  let columns = 0;
  for (let x = 0; x < AUDIT_COLS; x++) {
    if (crossesMatchingFields(x, AUDIT_COLS, AUDIT_ROWS) && ++columns >= 3) return true;
  }
  return false;
}

/**
 * Audits a Construction + FlagInks assignment after sRGB hex conversion for contrast,
 * vanished borders, duplicate adjacent inks, true visible cloth shares, and clashing large fields.
 */
export function auditConstructionInks(design: Construction, inks: FlagInks): ColorAuditResult {
  const usedRoles = new Set<PanelRole>();
  for (const r of design.regions) usedRoles.add(r.role);
  if (design.emblem) usedRoles.add('charge');

  const normalizedInks = new Map<PanelRole, string>();
  for (const role of usedRoles) {
    const raw = inks[role];
    if (typeof raw !== 'string' || !HEX_6_RE.test(raw.trim())) {
      return { ok: false, reason: `Missing or invalid hex ink for role "${role}".` };
    }
    normalizedInks.set(role, raw.trim().toLowerCase());
  }

  let minFieldContrast = Infinity;
  let minAccentContrast = Infinity;

  // 1. Validate every declared contact edge (and emblem against its background).
  const allContacts: (readonly [PanelRole, PanelRole])[] = [...design.contacts];
  if (design.emblem) {
    allContacts.push(['charge', design.emblem.background]);
  }

  for (const [roleA, roleB] of allContacts) {
    const hexA = normalizedInks.get(roleA);
    const hexB = normalizedInks.get(roleB);
    if (!hexA || !hexB) continue;
    if (hexA === hexB) {
      return { ok: false, reason: `Adjacent roles ${roleA} and ${roleB} share identical color ${hexA}.` };
    }
    const isDetail = roleA === 'border' || roleB === 'border' || roleA === 'charge' || roleB === 'charge';
    const cr = contrastRatio(hexA, hexB);
    const dist = oklabDistance(hexA, hexB);
    if (isDetail) {
      minAccentContrast = Math.min(minAccentContrast, cr);
      if (cr < MIN_DETAIL_CONTRAST) {
        return {
          ok: false,
          reason: `Detail contrast ${roleA}/${roleB} (${hexA}/${hexB}) is ${cr.toFixed(2)}:1 < ${MIN_DETAIL_CONTRAST}:1.`,
        };
      }
      if (dist < MIN_DETAIL_OKLAB_DIST) {
        return {
          ok: false,
          reason: `Detail OKLab distance ${roleA}/${roleB} is ${dist.toFixed(3)} < ${MIN_DETAIL_OKLAB_DIST}.`,
        };
      }
    } else {
      minFieldContrast = Math.min(minFieldContrast, cr);
      if (cr < MIN_FIELD_CONTRAST) {
        return {
          ok: false,
          reason: `Field contrast ${roleA}/${roleB} (${hexA}/${hexB}) is ${cr.toFixed(2)}:1 < ${MIN_FIELD_CONTRAST}:1.`,
        };
      }
      if (dist < MIN_FIELD_OKLAB_DIST) {
        return {
          ok: false,
          reason: `Field OKLab distance ${roleA}/${roleB} is ${dist.toFixed(3)} < ${MIN_FIELD_OKLAB_DIST}.`,
        };
      }
    }
  }

  // 2. Measure true visible cloth shares & grid adjacency on rendered polygons.
  const { roleCounts, gridRoles, total } = sampleConstructionRoles(design);
  const colorShares = new Map<string, number>();

  for (const role of usedRoles) {
    if (role === 'charge') continue;
    const count = roleCounts.get(role) ?? 0;
    const share = count / total;
    if (role === 'border' && share < 0.012) {
      return { ok: false, reason: `Border role vanished on cloth (share ${(share * 100).toFixed(2)}%).` };
    }
    if (role !== 'border' && share < 0.025) {
      return { ok: false, reason: `Field role "${role}" nearly vanished (share ${(share * 100).toFixed(2)}%).` };
    }
    const hex = normalizedInks.get(role)!;
    colorShares.set(hex, (colorShares.get(hex) ?? 0) + share);
  }

  // Check actual pixel-adjacent color pairs on the sampled cloth grid.
  const adjacentColorPairs = new Set<string>();
  const rolePairSeen = new Set<string>();
  for (let row = 0; row < AUDIT_ROWS; row++) {
    for (let col = 0; col < AUDIT_COLS; col++) {
      const idx = row * AUDIT_COLS + col;
      const rA = gridRoles[idx];
      if (!rA) continue;
      const hexA = normalizedInks.get(rA)!;
      for (const nIdx of [col + 1 < AUDIT_COLS ? idx + 1 : -1, row + 1 < AUDIT_ROWS ? idx + AUDIT_COLS : -1]) {
        if (nIdx < 0) continue;
        const rB = gridRoles[nIdx];
        if (!rB || rA === rB) continue;
        const hexB = normalizedInks.get(rB)!;
        const rk = rA < rB ? `${rA}|${rB}` : `${rB}|${rA}`;
        if (!rolePairSeen.has(rk)) {
          rolePairSeen.add(rk);
          const isDetail = rA === 'border' || rB === 'border';
          const cr = contrastRatio(hexA, hexB);
          const minReq = isDetail ? MIN_DETAIL_CONTRAST : MIN_FIELD_CONTRAST;
          if (hexA === hexB || cr < minReq) {
            return {
              ok: false,
              reason: `Visible seam ${rA}/${rB} (${hexA}/${hexB}) fails contrast (${cr.toFixed(2)}:1 < ${minReq}:1).`,
            };
          }
        }
        if (hexA !== hexB) {
          adjacentColorPairs.add(hexA < hexB ? `${hexA}|${hexB}` : `${hexB}|${hexA}`);
        }
      }
    }
  }

  // 3. Reject garish large fields and competing saturated large-field pairs.
  for (const [hex, share] of colorShares) {
    if (share >= LARGE_FIELD_SHARE && isGarishLargeFieldColor(hex)) {
      return { ok: false, reason: `Large field color ${hex} (${(share * 100).toFixed(1)}%) is overly electric/garish.` };
    }
  }
  for (const pair of adjacentColorPairs) {
    const [hexA, hexB] = pair.split('|');
    const shareA = colorShares.get(hexA) ?? 0;
    const shareB = colorShares.get(hexB) ?? 0;
    if (shareA >= LARGE_FIELD_SHARE && shareB >= LARGE_FIELD_SHARE && areCompetingSaturatedFields(hexA, hexB)) {
      return {
        ok: false,
        reason: `Large adjacent saturated fields ${hexA} and ${hexB} visually compete.`,
      };
    }
  }

  const allVisibleColors = new Set<string>(colorShares.keys());
  if (design.emblem) allVisibleColors.add(normalizedInks.get('charge')!);

  let dominantColor = normalizedInks.get('field')!;
  let bestShare = -1;
  for (const [hex, share] of colorShares) {
    if (share > bestShare) {
      bestShare = share;
      dominantColor = hex;
    }
  }

  return {
    ok: true,
    colorCount: allVisibleColors.size,
    dominantColor,
    minFieldContrast: Number.isFinite(minFieldContrast) ? minFieldContrast : minAccentContrast,
    minAccentContrast: Number.isFinite(minAccentContrast) ? minAccentContrast : null,
  };
}

/**
 * Audits ANY rendered FlagDesign (new v6 construction, classical proposal, or reserve)
 * under the exact same post-sRGB neighborhood, contrast, narrow-border, and clash rules.
 */
export function auditFlagDesignColors(design: FlagDesign): ColorAuditResult {
  const { width: W, height: H } = design.size;
  const fieldLayers = design.layers.filter((l) => l.kind !== 'symbol');
  const symbolLayers = design.layers.filter((l) => l.kind === 'symbol');
  if (fieldLayers.length === 0) {
    return { ok: false, reason: 'Design has no field layers.' };
  }

  const total = AUDIT_COLS * AUDIT_ROWS;
  const gridColors = new Array<string>(total);
  const colorCounts = new Map<string, number>();

  for (let row = 0; row < AUDIT_ROWS; row++) {
    const y = ((row + 0.5) / AUDIT_ROWS) * H;
    for (let col = 0; col < AUDIT_COLS; col++) {
      const x = ((col + 0.5) / AUDIT_COLS) * W;
      let fill = '';
      for (let i = fieldLayers.length - 1; i >= 0; i--) {
        const layer = fieldLayers[i];
        const hit =
          layer.kind === 'rect'
            ? x >= layer.box.x && x <= layer.box.x + layer.box.width && y >= layer.box.y && y <= layer.box.y + layer.box.height
            : layer.kind === 'polygon'
              ? pointInPolygon([x, y], layer.points)
              : layer.kind === 'circle'
                ? Math.hypot(x - layer.center[0], y - layer.center[1]) <= layer.radius
                : false;
        if (hit) {
          fill = layer.fill.trim().toLowerCase();
          break;
        }
      }
      if (!HEX_6_RE.test(fill)) {
        return { ok: false, reason: `Uncovered or non-hex pixel at (${col}, ${row}): "${fill}".` };
      }
      gridColors[row * AUDIT_COLS + col] = fill;
      colorCounts.set(fill, (colorCounts.get(fill) ?? 0) + 1);
    }
  }

  const colorShares = new Map<string, number>();
  for (const [hex, count] of colorCounts) {
    const share = count / total;
    colorShares.set(hex, share);
    if (share < 0.012) {
      return { ok: false, reason: `Color ${hex} has tiny stray share ${(share * 100).toFixed(2)}%.` };
    }
    if (share >= LARGE_FIELD_SHARE && isGarishLargeFieldColor(hex)) {
      return { ok: false, reason: `Large field color ${hex} is overly electric/garish.` };
    }
  }

  if (colorShares.size < 2 && symbolLayers.length === 0) {
    return { ok: false, reason: 'Design collapsed into a single flat color.' };
  }

  // Check every adjacent color pair across the sampled grid.
  const adjacentPairs = new Set<string>();
  let minFieldContrast = Infinity;
  let minAccentContrast = Infinity;

  for (let row = 0; row < AUDIT_ROWS; row++) {
    for (let col = 0; col < AUDIT_COLS; col++) {
      const idx = row * AUDIT_COLS + col;
      const hexA = gridColors[idx];
      for (const nIdx of [col + 1 < AUDIT_COLS ? idx + 1 : -1, row + 1 < AUDIT_ROWS ? idx + AUDIT_COLS : -1]) {
        if (nIdx < 0) continue;
        const hexB = gridColors[nIdx];
        if (hexA === hexB) continue;
        const key = hexA < hexB ? `${hexA}|${hexB}` : `${hexB}|${hexA}`;
        adjacentPairs.add(key);
      }
    }
  }

  for (const pair of adjacentPairs) {
    const [hexA, hexB] = pair.split('|');
    const shareA = colorShares.get(hexA) ?? 0;
    const shareB = colorShares.get(hexB) ?? 0;
    const isNarrow = shareA < NARROW_ROLE_SHARE || shareB < NARROW_ROLE_SHARE;
    const cr = contrastRatio(hexA, hexB);
    const dist = oklabDistance(hexA, hexB);

    if (isNarrow) {
      minAccentContrast = Math.min(minAccentContrast, cr);
      if (cr < MIN_DETAIL_CONTRAST || dist < MIN_DETAIL_OKLAB_DIST) {
        return {
          ok: false,
          reason: `Narrow trim seam ${hexA}/${hexB} contrast ${cr.toFixed(2)}:1 < ${MIN_DETAIL_CONTRAST}:1.`,
        };
      }
    } else {
      minFieldContrast = Math.min(minFieldContrast, cr);
      if (cr < MIN_FIELD_CONTRAST || dist < MIN_FIELD_OKLAB_DIST) {
        return {
          ok: false,
          reason: `Adjacent field seam ${hexA}/${hexB} contrast ${cr.toFixed(2)}:1 < ${MIN_FIELD_CONTRAST}:1.`,
        };
      }
      if (shareA >= LARGE_FIELD_SHARE && shareB >= LARGE_FIELD_SHARE && areCompetingSaturatedFields(hexA, hexB)) {
        return {
          ok: false,
          reason: `Large adjacent saturated fields ${hexA} and ${hexB} visually compete.`,
        };
      }
    }
  }

  // Check every symbol against all cloth samples inside its bounding box.
  const allColors = new Set<string>(colorShares.keys());
  for (const sym of symbolLayers) {
    const symHex = sym.fill.trim().toLowerCase();
    if (!HEX_6_RE.test(symHex)) {
      return { ok: false, reason: `Invalid symbol hex "${sym.fill}".` };
    }
    allColors.add(symHex);
    const c0 = Math.max(0, Math.floor((sym.box.x / W) * AUDIT_COLS));
    const c1 = Math.min(AUDIT_COLS - 1, Math.floor(((sym.box.x + sym.box.width) / W) * AUDIT_COLS));
    const r0 = Math.max(0, Math.floor((sym.box.y / H) * AUDIT_ROWS));
    const r1 = Math.min(AUDIT_ROWS - 1, Math.floor(((sym.box.y + sym.box.height) / H) * AUDIT_ROWS));
    const bgSet = new Set<string>();
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        bgSet.add(gridColors[r * AUDIT_COLS + c]);
      }
    }
    for (const bgHex of bgSet) {
      const cr = contrastRatio(symHex, bgHex);
      const dist = oklabDistance(symHex, bgHex);
      minAccentContrast = Math.min(minAccentContrast, cr);
      if (symHex === bgHex || cr < MIN_DETAIL_CONTRAST || dist < MIN_DETAIL_OKLAB_DIST) {
        return {
          ok: false,
          reason: `Emblem ${symHex} over ${bgHex} fails contrast (${cr.toFixed(2)}:1 < ${MIN_DETAIL_CONTRAST}:1).`,
        };
      }
    }
  }

  let dominantColor = gridColors[0];
  let bestShare = -1;
  for (const [hex, share] of colorShares) {
    if (share > bestShare) {
      bestShare = share;
      dominantColor = hex;
    }
  }

  return {
    ok: true,
    colorCount: allColors.size,
    dominantColor,
    minFieldContrast: Number.isFinite(minFieldContrast) ? minFieldContrast : minAccentContrast,
    minAccentContrast: Number.isFinite(minAccentContrast) ? minAccentContrast : null,
  };
}

function buildRoleAdjacency(design: Construction): Map<PanelRole, Set<PanelRole>> {
  const adj = new Map<PanelRole, Set<PanelRole>>();
  const add = (a: PanelRole, b: PanelRole) => {
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };
  for (const [a, b] of design.contacts) add(a, b);
  if (design.emblem) add('charge', design.emblem.background);
  return adj;
}

function assignInksFromPalette(
  design: Construction,
  darkA: string,
  darkB: string,
  lightA: string,
  lightB: string,
  mid: string,
  charcoal: string,
  lightGround: boolean,
  preferReuseCharge: boolean,
  useThirdField: boolean,
): FlagInks {
  const usedRoles = new Set<PanelRole>(design.regions.map((r) => r.role));
  const hasBorder = usedRoles.has('border');
  const hasAccent = usedRoles.has('accent');
  const adj = buildRoleAdjacency(design);
  const inks: Partial<Record<PanelRole, string>> = {};

  const isFieldTriClique =
    hasAccent &&
    !hasBorder &&
    Boolean(adj.get('field')?.has('division')) &&
    Boolean(adj.get('field')?.has('accent')) &&
    Boolean(adj.get('division')?.has('accent'));

  if (isFieldTriClique) {
    // 3-clique of touching fields uses neutral charcoal + crisp light metal + one rich
    // chromatic tincture so every pair clears >= 3:1 with zero chromatic-vs-chromatic clash.
    const crispLight = contrastRatio(lightA, mid) >= contrastRatio(lightB, mid) ? lightA : lightB;
    if (lightGround) {
      inks.field = crispLight;
      inks.accent = charcoal;
      inks.division = mid;
    } else {
      inks.field = charcoal;
      inks.accent = crispLight;
      inks.division = mid;
    }
  } else if (hasBorder) {
    // Fimbriated layout: a crisp metal border separates rich field and division tinctures.
    if (lightGround) {
      inks.field = lightA;
      inks.border = darkA;
      inks.division = lightB;
      if (contrastRatio(inks.border, inks.division) < MIN_DETAIL_CONTRAST) {
        inks.border = lightB;
        inks.field = darkA;
        inks.division = darkB;
      }
    } else {
      inks.field = darkA;
      inks.border = lightB;
      inks.division = useThirdField ? darkB : darkA === darkB ? lightA : darkB;
      if (contrastRatio(inks.border, inks.field) < MIN_DETAIL_CONTRAST || contrastRatio(inks.border, inks.division) < MIN_DETAIL_CONTRAST) {
        inks.border = lightA;
      }
    }
  } else if (lightGround) {
    inks.field = lightA;
    inks.division = darkA;
  } else {
    inks.field = darkA;
    inks.division = lightA;
  }

  if (hasAccent && !isFieldTriClique) {
    const accentNeighbors = adj.get('accent') ?? new Set<PanelRole>();
    const touchesField = accentNeighbors.has('field');
    const touchesDivision = accentNeighbors.has('division');
    const candidates = [darkB, lightB, lightA, charcoal, mid, darkA];

    let picked: string | null = null;
    for (const candidate of candidates) {
      if (touchesField && candidate === inks.field) continue;
      if (touchesDivision && candidate === inks.division) continue;
      let ok = true;
      for (const nRole of accentNeighbors) {
        const nHex = inks[nRole];
        if (!nHex) continue;
        const minReq = nRole === 'border' ? MIN_DETAIL_CONTRAST : MIN_FIELD_CONTRAST;
        if (candidate === nHex || contrastRatio(candidate, nHex) < minReq) {
          ok = false;
          break;
        }
        if (nRole !== 'border' && areCompetingSaturatedFields(candidate, nHex)) {
          ok = false;
          break;
        }
      }
      if (ok) {
        picked = candidate;
        break;
      }
    }
    inks.accent = picked ?? (inks.field === lightA ? charcoal : lightA);
  }

  if (design.emblem) {
    const bgRole = design.emblem.background;
    const bgHex = inks[bgRole]!;
    const existingColors = Array.from(
      new Set(
        (['field', 'division', 'border', 'accent'] as const)
          .filter((r) => r !== bgRole && inks[r] !== undefined)
          .map((r) => inks[r]!),
      ),
    );
    const pool = preferReuseCharge
      ? [...existingColors, lightA, lightB, darkA, darkB, charcoal]
      : [lightB, lightA, darkA, darkB, charcoal, ...existingColors];

    let bestHex: string | null = null;
    let bestScore = -Infinity;
    for (const candidate of pool) {
      if (candidate === bgHex) continue;
      const cr = contrastRatio(candidate, bgHex);
      const dist = oklabDistance(candidate, bgHex);
      if (cr < MIN_DETAIL_CONTRAST || dist < MIN_DETAIL_OKLAB_DIST) continue;
      const reuseBonus = preferReuseCharge && existingColors.includes(candidate) ? 1.5 : 0;
      const score = Math.min(cr, 8) + reuseBonus;
      if (score > bestScore) {
        bestScore = score;
        bestHex = candidate;
      }
    }
    if (bestHex) {
      inks.charge = bestHex;
    }
  }

  return inks;
}

/**
 * Selects dignified, neighborhood-validated sRGB flag inks for a Construction.
 * Returns null only if no valid assignment can satisfy all contrast, visibility, and
 * non-competing-field rules.
 */
export function chooseInks(design: Construction, rng: Xoshiro128StarStar): FlagInks | null {
  if (design.regions.length === 0) return null;

  const MAX_ATTEMPTS = 36;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const recipe = rng.pick(PALETTE_RECIPES);
    const darkA = sampleTincture(recipe.primary, rng);
    const darkB = sampleTincture(recipe.secondary, rng);
    const lightA = sampleTincture(recipe.metal, rng);
    const lightB = sampleTincture(recipe.altMetal, rng);
    const mid = sampleTincture(rng.pick(MID_TINCTURES).name, rng);
    const charcoal = sampleTincture('charcoal', rng);
    const lightGround = rng.chance(recipe.lightGroundChance);
    const preferReuseCharge = rng.chance(0.62);
    const useThirdField = rng.chance(0.70);

    const primaryLight = rng.chance(0.5) ? lightA : lightB;
    const secondaryLight = primaryLight === lightA ? lightB : lightA;

    const candidate = assignInksFromPalette(
      design,
      darkA,
      darkB,
      primaryLight,
      secondaryLight,
      mid,
      charcoal,
      lightGround,
      preferReuseCharge,
      useThirdField,
    );

    const audit = auditConstructionInks(design, candidate);
    if (audit.ok) {
      return candidate;
    }
  }

  // Deterministic curated fallback through the exact same neighborhood & sRGB audit.
  const startIdx = rng.nextInt(FALLBACK_INK_SETS.length);
  for (let offset = 0; offset < FALLBACK_INK_SETS.length; offset++) {
    const set = FALLBACK_INK_SETS[(startIdx + offset) % FALLBACK_INK_SETS.length];
    for (const lightGround of [false, true]) {
      for (const swapLight of [false, true]) {
        const candidate = assignInksFromPalette(
          design,
          set.darkA,
          set.darkB,
          swapLight ? set.lightB : set.lightA,
          swapLight ? set.lightA : set.lightB,
          set.mid,
          set.charcoal,
          lightGround,
          true,
          true,
        );
        if (auditConstructionInks(design, candidate).ok) {
          return candidate;
        }
      }
    }
  }

  return null;
}
