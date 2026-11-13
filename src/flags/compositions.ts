import type { Box, FlagLayer, FlagSize, Point, SymbolId } from './types.ts';

export type SlotType = 'small' | 'wide' | 'tall' | 'center';

export type CompositionPalette = Readonly<{
  primary: string;
  secondary: string;
  accent: string;
  detail: string;
  motif: string;
  directBg: string;
}>;

export type CompositionRenderParams = Readonly<{
  size: FlagSize;
  variant: number;
  colors: CompositionPalette;
  motifId: SymbolId | null;
}>;

export type CompositionDefinition = Readonly<{
  id: string;
  family: string;
  slotType: SlotType | null;
  requiredColorCount: 2 | 3 | 4;
  directBgRole: 'primary' | 'secondary' | 'accent' | 'detail' | null;
  render: (params: CompositionRenderParams) => readonly FlagLayer[];
}>;

// Harmonious 2-, 3-, and 4-color vexillological palettes (high-saturation tinctures + metals).
export const V3_PALETTES: readonly (readonly string[])[] = [
  // 2-color palettes
  ['#0038a8', '#ffffff'],
  ['#b91c1c', '#ffffff'],
  ['#0b2545', '#ffd100'],
  ['#14532d', '#ffffff'],
  ['#14532d', '#ffd100'],
  ['#111827', '#ffd100'],
  ['#7f1d1d', '#f8fafc'],
  ['#0284c7', '#ffffff'],
  // 3-color palettes
  ['#002868', '#ffffff', '#bf0a30'],
  ['#006847', '#ffffff', '#ce1126'],
  ['#0b2545', '#ffd100', '#bf0a30'],
  ['#111827', '#ffd100', '#dc2626'],
  ['#14532d', '#ffd100', '#dc2626'],
  ['#003580', '#ffffff', '#ffd100'],
  ['#0f766e', '#f8fafc', '#f59e0b'],
  ['#1e3a8a', '#f8fafc', '#f97316'],
  ['#4c1d95', '#f8fafc', '#fbbf24'],
  ['#111827', '#ffffff', '#059669'],
  // 4-color palettes
  ['#007749', '#ffb81c', '#de3831', '#ffffff'],
  ['#002868', '#ffd100', '#ce1126', '#ffffff'],
  ['#0f172a', '#e11d48', '#fbbf24', '#f8fafc'],
  ['#14532d', '#f59e0b', '#1d4ed8', '#ffffff'],
  ['#1e293b', '#0ea5e9', '#f97316', '#f8fafc'],
  ['#7f1d1d', '#047857', '#fde047', '#ffffff'],
  ['#312e81', '#be123c', '#facc15', '#f8fafc'],
  ['#064e3b', '#111827', '#ef4444', '#ffffff'],
];

const MOTIF_FALLBACK_COLORS: readonly string[] = [
  '#ffffff',
  '#ffd100',
  '#111827',
  '#002868',
  '#b91c1c',
];

const MIN_MOTIF_CONTRAST = 3.2;
const MIN_PRIMARY_SECONDARY_CONTRAST = 2.2;
const MIN_ACCENT_SECONDARY_CONTRAST = 2.0;

export function roundCoord(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function parseHexRgb(hex: string): readonly [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex color, got "${hex}"`);
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function srgbToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  );
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function permute<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  const result: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const sub of permute(rest)) {
      result.push([items[i], ...sub]);
    }
  }
  return result;
}

function buildRotatedPermutations(palette: readonly string[], startOffset: number): string[][] {
  const all = permute(palette);
  const idx = startOffset % all.length;
  return [...all.slice(idx), ...all.slice(0, idx)];
}

/**
 * Resolves palette colors deterministically so adjacent regions remain distinct
 * and any emblem achieves >= 3.2:1 WCAG contrast against its direct background.
 */
export function resolveCompositionColors(
  paletteIndex: number,
  permOffset: number,
  comp: CompositionDefinition,
): CompositionPalette {
  const eligiblePalettes = V3_PALETTES.filter(
    (p) => p.length >= comp.requiredColorCount,
  );
  const pool = eligiblePalettes.length > 0 ? eligiblePalettes : V3_PALETTES;

  for (let pOffset = 0; pOffset < pool.length; pOffset++) {
    const palette = pool[(paletteIndex + pOffset) % pool.length];
    const perms = buildRotatedPermutations(palette, permOffset);

    for (const perm of perms) {
      const primary = perm[0];
      const secondary = perm[1];
      const accent = perm.length >= 3 ? perm[2] : perm[0];
      const detail = perm.length >= 4 ? perm[3] : accent;

      if (primary === secondary) continue;
      if (contrastRatio(primary, secondary) < MIN_PRIMARY_SECONDARY_CONTRAST) continue;

      if (comp.requiredColorCount >= 3) {
        if (accent === primary || accent === secondary) continue;
        if (contrastRatio(secondary, accent) < MIN_ACCENT_SECONDARY_CONTRAST) continue;
      }

      if (comp.directBgRole === null) {
        return {
          primary,
          secondary,
          accent,
          detail,
          motif: secondary,
          directBg: primary,
        };
      }

      const roles = { primary, secondary, accent, detail };
      const directBg = roles[comp.directBgRole];
      const candidateMotifs: string[] = [];

      if (perm.length >= 4 && detail !== directBg) {
        candidateMotifs.push(detail);
      }
      if (perm.length >= 3 && accent !== directBg) {
        candidateMotifs.push(accent);
      }
      if (primary !== directBg) {
        candidateMotifs.push(primary);
      }
      if (secondary !== directBg) {
        candidateMotifs.push(secondary);
      }
      for (const fallback of MOTIF_FALLBACK_COLORS) {
        candidateMotifs.push(fallback);
      }

      for (const motif of candidateMotifs) {
        if (motif !== directBg && contrastRatio(motif, directBg) >= MIN_MOTIF_CONTRAST) {
          return {
            primary,
            secondary,
            accent,
            detail,
            motif,
            directBg,
          };
        }
      }
    }
  }

  return {
    primary: '#002868',
    secondary: '#ffffff',
    accent: '#bf0a30',
    detail: '#ffd100',
    motif: '#bf0a30',
    directBg: '#ffffff',
  };
}

function makeRect(x: number, y: number, width: number, height: number, fill: string): FlagLayer {
  return {
    kind: 'rect',
    box: {
      x: roundCoord(x),
      y: roundCoord(y),
      width: roundCoord(width),
      height: roundCoord(height),
    },
    fill,
  };
}

function makeCenteredSymbol(
  id: SymbolId | null,
  cx: number,
  cy: number,
  width: number,
  height: number,
  fill: string,
): FlagLayer[] {
  if (!id) return [];
  const bw = roundCoord(Math.max(1, width));
  const bh = roundCoord(Math.max(1, height));
  const box: Box = {
    x: roundCoord(cx - bw / 2),
    y: roundCoord(cy - bh / 2),
    width: bw,
    height: bh,
  };
  return [{ kind: 'symbol', id, box, fill }];
}

function makeSlotBox(
  id: SymbolId | null,
  cx: number,
  cy: number,
  availW: number,
  availH: number,
  slotType: SlotType,
  fill: string,
): FlagLayer[] {
  if (!id) return [];
  if (slotType === 'wide') {
    const bw = availW;
    const bh = Math.min(availH, availW * 0.72);
    return makeCenteredSymbol(id, cx, cy, bw, bh, fill);
  }
  if (slotType === 'tall') {
    const bh = availH;
    const bw = Math.min(availW, availH * 0.72);
    return makeCenteredSymbol(id, cx, cy, bw, bh, fill);
  }
  const side = Math.min(availW, availH);
  return makeCenteredSymbol(id, cx, cy, side, side, fill);
}

function buildHorizontalStripes(
  w: number,
  h: number,
  fractions: readonly number[],
  fills: readonly string[],
  originX = 0,
  originY = 0,
): FlagLayer[] {
  const layers: FlagLayer[] = [];
  let cursor = originY;
  const endY = originY + h;

  for (let i = 0; i < fractions.length; i++) {
    const next = i === fractions.length - 1 ? endY : cursor + h * fractions[i];
    layers.push(makeRect(originX, cursor, w, next - cursor, fills[i]));
    cursor = next;
  }
  return layers;
}

function buildVerticalStripes(
  w: number,
  h: number,
  fractions: readonly number[],
  fills: readonly string[],
): FlagLayer[] {
  const layers: FlagLayer[] = [];
  let cursor = 0;

  for (let i = 0; i < fractions.length; i++) {
    const next = i === fractions.length - 1 ? w : cursor + w * fractions[i];
    layers.push(makeRect(cursor, 0, next - cursor, h, fills[i]));
    cursor = next;
  }
  return layers;
}

/**
 * Builds a clipped diagonal band polygon inside [0, w] x [0, h]
 * along either the rising diagonal (0,h)->(w,0) or falling diagonal (0,0)->(w,h).
 * Returns exact parallel offsets with fraction `frac = min(0.45, len * halfThickness / (w * h))`.
 */
function buildDiagonalBandPoints(
  w: number,
  h: number,
  halfThickness: number,
  rising: boolean,
): readonly Point[] {
  const len = Math.hypot(w, h);
  const frac = Math.min(0.45, (len * halfThickness) / (w * h));
  const dx = w * frac;
  const dy = h * frac;

  if (rising) {
    return [
      [0, roundCoord(h)],
      [0, roundCoord(h - dy)],
      [roundCoord(w - dx), 0],
      [roundCoord(w), 0],
      [roundCoord(w), roundCoord(dy)],
      [roundCoord(dx), roundCoord(h)],
    ];
  }
  return [
    [0, 0],
    [roundCoord(dx), 0],
    [roundCoord(w), roundCoord(h - dy)],
    [roundCoord(w), roundCoord(h)],
    [roundCoord(w - dx), roundCoord(h)],
    [0, roundCoord(dy)],
  ];
}

export const V3_COMPOSITIONS: readonly CompositionDefinition[] = [
  // =========================================================================
  // 1. Family: divided (4 compositions without emblem)
  // =========================================================================
  {
    id: 'divided-bicolor-horizontal',
    family: 'divided',
    slotType: null,
    requiredColorCount: 2,
    directBgRole: null,
    render: ({ size, variant, colors }) => {
      const { width: w, height: h } = size;
      const layers: FlagLayer[] = buildHorizontalStripes(
        w,
        h,
        [0.5, 0.5],
        [colors.primary, colors.secondary],
      );
      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const fimbH = Math.min(h * 0.10, Math.min(w, h) * 0.10);
        layers.push(makeRect(0, h * 0.5 - fimbH * 0.5, w, fimbH, colors.accent));
      }
      return layers;
    },
  },
  {
    id: 'divided-tricolor-horizontal',
    family: 'divided',
    slotType: null,
    requiredColorCount: 3,
    directBgRole: null,
    render: ({ size, variant, colors }) => {
      const { width: w, height: h } = size;
      const fractions = variant % 2 === 0 ? [1 / 3, 1 / 3, 1 / 3] : [0.25, 0.5, 0.25];
      return buildHorizontalStripes(w, h, fractions, [
        colors.primary,
        colors.secondary,
        colors.accent,
      ]);
    },
  },
  {
    id: 'divided-tricolor-vertical',
    family: 'divided',
    slotType: null,
    requiredColorCount: 3,
    directBgRole: null,
    render: ({ size, variant, colors }) => {
      const { width: w, height: h } = size;
      const fractions = variant % 2 === 0 ? [1 / 3, 1 / 3, 1 / 3] : [0.24, 0.52, 0.24];
      return buildVerticalStripes(w, h, fractions, [
        colors.primary,
        colors.secondary,
        colors.accent,
      ]);
    },
  },
  {
    id: 'divided-quartered',
    family: 'divided',
    slotType: null,
    requiredColorCount: 2,
    directBgRole: null,
    render: ({ size, variant, colors }) => {
      const { width: w, height: h } = size;
      const hw = w * 0.5;
      const hh = h * 0.5;
      const blFill =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? colors.accent
          : colors.secondary;
      const brFill =
        variant % 2 === 1 && colors.detail !== colors.primary && colors.detail !== colors.secondary
          ? colors.detail
          : colors.primary;
      const layers: FlagLayer[] = [
        makeRect(0, 0, hw, hh, colors.primary),
        makeRect(hw, 0, w - hw, hh, colors.secondary),
        makeRect(0, hh, hw, h - hh, blFill),
        makeRect(hw, hh, w - hw, h - hh, brFill),
      ];
      if (variant >= 2 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const t = Math.min(w, h) * 0.08;
        layers.push(
          makeRect(hw - t * 0.5, 0, t, h, colors.accent),
          makeRect(0, hh - t * 0.5, w, t, colors.accent),
        );
      }
      return layers;
    },
  },

  // =========================================================================
  // 2. Family: cross (3 compositions)
  // =========================================================================
  {
    id: 'cross-symmetric-center',
    family: 'cross',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const armT = minDim * 0.24;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const borderT = armT * 1.38;
        layers.push(
          makeRect(cx - borderT * 0.5, 0, borderT, h, colors.accent),
          makeRect(0, cy - borderT * 0.5, w, borderT, colors.accent),
        );
      }

      layers.push(
        makeRect(cx - armT * 0.5, 0, armT, h, colors.secondary),
        makeRect(0, cy - armT * 0.5, w, armT, colors.secondary),
      );

      const hubRadius = roundCoord(armT * 0.96);
      layers.push({
        kind: 'circle',
        center: [roundCoord(cx), roundCoord(cy)],
        radius: hubRadius,
        fill: colors.secondary,
      });

      const side = hubRadius * 1.18;
      layers.push(...makeSlotBox(motifId, cx, cy, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'cross-nordic-small',
    family: 'cross',
    slotType: 'small',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const crossX = w * 0.38;
      const crossY = h * 0.5;
      const armT = minDim * 0.22;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const borderT = armT * 1.38;
        layers.push(
          makeRect(crossX - borderT * 0.5, 0, borderT, h, colors.accent),
          makeRect(0, crossY - borderT * 0.5, w, borderT, colors.accent),
        );
      }

      layers.push(
        makeRect(crossX - armT * 0.5, 0, armT, h, colors.secondary),
        makeRect(0, crossY - armT * 0.5, w, armT, colors.secondary),
      );

      const hubRadius = roundCoord(armT * 0.88);
      layers.push({
        kind: 'circle',
        center: [roundCoord(crossX), roundCoord(crossY)],
        radius: hubRadius,
        fill: colors.secondary,
      });

      const side = hubRadius * 1.18;
      layers.push(...makeSlotBox(motifId, crossX, crossY, side, side, 'small', colors.motif));
      return layers;
    },
  },
  {
    id: 'cross-nordic-quarter-small',
    family: 'cross',
    slotType: 'small',
    requiredColorCount: 2,
    directBgRole: 'primary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const crossX = w * 0.38;
      const crossY = h * 0.5;
      const armT = minDim * 0.18;
      const hasFimb =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary;
      const borderT = armT * 1.36;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];

      if (hasFimb) {
        layers.push(
          makeRect(crossX - borderT * 0.5, 0, borderT, h, colors.accent),
          makeRect(0, crossY - borderT * 0.5, w, borderT, colors.accent),
        );
      }

      layers.push(
        makeRect(crossX - armT * 0.5, 0, armT, h, colors.secondary),
        makeRect(0, crossY - armT * 0.5, w, armT, colors.secondary),
      );

      const clearT = hasFimb ? borderT : armT;
      const qxMax = crossX - clearT * 0.5;
      const qyMax = crossY - clearT * 0.5;
      const side = Math.min(qxMax, qyMax) * 0.68;
      layers.push(
        ...makeSlotBox(motifId, qxMax * 0.5, qyMax * 0.5, side, side, 'small', colors.motif),
      );
      return layers;
    },
  },

  // =========================================================================
  // 3. Family: saltire (2 compositions)
  // =========================================================================
  {
    id: 'saltire-medallion-center',
    family: 'saltire',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const ht = minDim * 0.11;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];

      const hasFimb =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary;
      if (hasFimb) {
        const fht = ht * 1.4;
        layers.push(
          { kind: 'polygon', points: buildDiagonalBandPoints(w, h, fht, false), fill: colors.accent },
          { kind: 'polygon', points: buildDiagonalBandPoints(w, h, fht, true), fill: colors.accent },
        );
      }

      layers.push(
        { kind: 'polygon', points: buildDiagonalBandPoints(w, h, ht, false), fill: colors.secondary },
        { kind: 'polygon', points: buildDiagonalBandPoints(w, h, ht, true), fill: colors.secondary },
      );

      const radius = roundCoord(minDim * 0.27);
      if (hasFimb) {
        layers.push({
          kind: 'circle',
          center: [roundCoord(w * 0.5), roundCoord(h * 0.5)],
          radius: roundCoord(radius * 1.15),
          fill: colors.accent,
        });
      }
      layers.push({
        kind: 'circle',
        center: [roundCoord(w * 0.5), roundCoord(h * 0.5)],
        radius,
        fill: colors.secondary,
      });

      const side = radius * 1.18;
      layers.push(
        ...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif),
      );
      return layers;
    },
  },
  {
    id: 'saltire-lozenge-small',
    family: 'saltire',
    slotType: 'small',
    requiredColorCount: 3,
    directBgRole: 'secondary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = roundCoord(w * 0.5);
      const cy = roundCoord(h * 0.5);
      const ht = minDim * 0.085;

      const layers: FlagLayer[] = [
        { kind: 'polygon', points: [[0, 0], [roundCoord(w), 0], [cx, cy]], fill: colors.primary },
        { kind: 'polygon', points: [[0, roundCoord(h)], [roundCoord(w), roundCoord(h)], [cx, cy]], fill: colors.primary },
        { kind: 'polygon', points: [[0, 0], [cx, cy], [0, roundCoord(h)]], fill: colors.accent },
        { kind: 'polygon', points: [[roundCoord(w), 0], [roundCoord(w), roundCoord(h)], [cx, cy]], fill: colors.accent },
        { kind: 'polygon', points: buildDiagonalBandPoints(w, h, ht, false), fill: colors.secondary },
        { kind: 'polygon', points: buildDiagonalBandPoints(w, h, ht, true), fill: colors.secondary },
      ];

      const dx = Math.min(w * 0.22, minDim * 0.34);
      const dy = Math.min(h * 0.26, minDim * 0.34);
      const odx = dx * 1.18;
      const ody = dy * 1.18;

      layers.push(
        {
          kind: 'polygon',
          points: [
            [cx, roundCoord(cy - ody)],
            [roundCoord(cx + odx), cy],
            [cx, roundCoord(cy + ody)],
            [roundCoord(cx - odx), cy],
          ],
          fill: colors.primary,
        },
        {
          kind: 'polygon',
          points: [
            [cx, roundCoord(cy - dy)],
            [roundCoord(cx + dx), cy],
            [cx, roundCoord(cy + dy)],
            [roundCoord(cx - dx), cy],
          ],
          fill: colors.secondary,
        },
      );

      const side = ((2 * dx * dy) / (dx + dy)) * 0.84;
      layers.push(...makeSlotBox(motifId, cx, cy, side, side, 'small', colors.motif));
      return layers;
    },
  },

  // =========================================================================
  // 4. Family: canton (3 compositions, including repetition)
  // =========================================================================
  {
    id: 'canton-grid-small',
    family: 'canton',
    slotType: 'small',
    requiredColorCount: 3,
    directBgRole: 'secondary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const stripeCount = 5;
      const stripeFills = Array.from({ length: stripeCount }, (_, i) =>
        i % 2 === 0 ? colors.primary : colors.accent,
      );
      const layers: FlagLayer[] = buildHorizontalStripes(
        w,
        h,
        Array(stripeCount).fill(1 / stripeCount),
        stripeFills,
      );

      const cantonW = w * 0.44;
      const cantonH = (3 * h) / stripeCount;
      layers.push(makeRect(0, 0, cantonW, cantonH, colors.secondary));

      if (motifId) {
        const cols = 2;
        const rows = 2;
        const padX = cantonW * 0.14;
        const padY = cantonH * 0.14;
        const cellW = (cantonW - 2 * padX) / cols;
        const cellH = (cantonH - 2 * padY) / rows;
        const side = Math.min(cellW, cellH) * 0.74;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const mx = padX + (c + 0.5) * cellW;
            const my = padY + (r + 0.5) * cellH;
            layers.push(...makeCenteredSymbol(motifId, mx, my, side, side, colors.motif));
          }
        }
      }
      return layers;
    },
  },
  {
    id: 'canton-ring-small',
    family: 'canton',
    slotType: 'small',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const layers: FlagLayer[] =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? buildHorizontalStripes(w, h, [0.5, 0.5], [colors.primary, colors.accent])
          : [makeRect(0, 0, w, h, colors.primary)];

      const cantonW = w * 0.45;
      const cantonH = h * 0.54;
      layers.push(makeRect(0, 0, cantonW, cantonH, colors.secondary));

      if (motifId) {
        const minC = Math.min(cantonW, cantonH);
        const cx = cantonW * 0.5;
        const cy = cantonH * 0.5;
        const ringRadius = minC * 0.30;
        const side = minC * 0.24;

        for (let i = 0; i < 5; i++) {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
          const mx = cx + Math.cos(angle) * ringRadius;
          const my = cy + Math.sin(angle) * ringRadius;
          layers.push(...makeCenteredSymbol(motifId, mx, my, side, side, colors.motif));
        }
      }
      return layers;
    },
  },
  {
    id: 'canton-emblem-center',
    family: 'canton',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const layers: FlagLayer[] =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? buildHorizontalStripes(
              w,
              h,
              [1 / 3, 1 / 3, 1 / 3],
              [colors.primary, colors.accent, colors.primary],
            )
          : [makeRect(0, 0, w, h, colors.primary)];

      const cantonW = w * 0.45;
      const cantonH = h * 0.54;
      layers.push(makeRect(0, 0, cantonW, cantonH, colors.secondary));

      const side = Math.min(cantonW, cantonH) * 0.68;
      layers.push(
        ...makeSlotBox(motifId, cantonW * 0.5, cantonH * 0.5, side, side, 'center', colors.motif),
      );
      return layers;
    },
  },

  // =========================================================================
  // 5. Family: wedge (3 compositions)
  // =========================================================================
  {
    id: 'wedge-hoist-center',
    family: 'wedge',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hasThird = colors.accent !== colors.primary && colors.accent !== colors.secondary;
      const layers: FlagLayer[] =
        variant % 2 === 0 && hasThird
          ? buildHorizontalStripes(w, h, [0.5, 0.5], [colors.primary, colors.accent])
          : buildHorizontalStripes(
              w,
              h,
              [0.25, 0.5, 0.25],
              [colors.primary, hasThird ? colors.accent : colors.primary, colors.primary],
            );

      const apexX = Math.min(w * 0.54, Math.max(w * 0.42, h * 0.55));
      if (variant >= 2 && hasThird) {
        const fimbApex = Math.min(w * 0.62, apexX * 1.16);
        layers.push({
          kind: 'polygon',
          points: [[0, 0], [roundCoord(fimbApex), roundCoord(h * 0.5)], [0, roundCoord(h)]],
          fill: colors.detail,
        });
      }
      layers.push({
        kind: 'polygon',
        points: [[0, 0], [roundCoord(apexX), roundCoord(h * 0.5)], [0, roundCoord(h)]],
        fill: colors.secondary,
      });

      const cx = apexX * 0.35;
      const cy = h * 0.5;
      const halfW = Math.min(cx * 0.62, (apexX - cx) * 0.45);
      const halfH = 0.78 * (h * 0.5) * (1 - (cx + halfW) / apexX);
      const side = Math.min(halfW, halfH) * 2;
      layers.push(...makeSlotBox(motifId, cx, cy, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'wedge-pall-small',
    family: 'wedge',
    slotType: 'small',
    requiredColorCount: 3,
    directBgRole: 'primary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const ht = minDim * 0.11;
      const layers: FlagLayer[] = buildHorizontalStripes(
        w,
        h,
        [0.5, 0.5],
        [colors.primary, colors.accent],
      );

      if (colors.detail !== colors.secondary && colors.detail !== colors.primary && colors.detail !== colors.accent) {
        layers.push(
          {
            kind: 'polygon',
            points: [[0, 0], [roundCoord(w * 0.52), roundCoord(h * 0.5)], [0, roundCoord(h)]],
            fill: colors.detail,
          },
          makeRect(w * 0.43, h * 0.5 - ht * 1.35, w * 0.57, ht * 2.7, colors.detail),
        );
      }

      layers.push(
        {
          kind: 'polygon',
          points: [[0, 0], [roundCoord(w * 0.46), roundCoord(h * 0.5)], [0, roundCoord(h)]],
          fill: colors.secondary,
        },
        makeRect(w * 0.41, h * 0.5 - ht, w * 0.59, ht * 2, colors.secondary),
      );

      const hoistApexX = w * 0.35;
      layers.push({
        kind: 'polygon',
        points: [[0, 0], [roundCoord(hoistApexX), roundCoord(h * 0.5)], [0, roundCoord(h)]],
        fill: colors.primary,
      });

      const cx = hoistApexX * 0.35;
      const cy = h * 0.5;
      const halfW = Math.min(cx * 0.62, (hoistApexX - cx) * 0.45);
      const halfH = 0.78 * (h * 0.5) * (1 - (cx + halfW) / hoistApexX);
      const side = Math.min(halfW, halfH) * 2;
      layers.push(...makeSlotBox(motifId, cx, cy, side, side, 'small', colors.motif));
      return layers;
    },
  },
  {
    id: 'wedge-fly-wide',
    family: 'wedge',
    slotType: 'wide',
    requiredColorCount: 2,
    directBgRole: 'primary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];
      const apexX = Math.min(w * 0.32, Math.max(w * 0.24, h * 0.45));

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        layers.push({
          kind: 'polygon',
          points: [[0, 0], [roundCoord(apexX * 1.15), roundCoord(h * 0.5)], [0, roundCoord(h)]],
          fill: colors.accent,
        });
      }

      layers.push({
        kind: 'polygon',
        points: [[0, 0], [roundCoord(apexX), roundCoord(h * 0.5)], [0, roundCoord(h)]],
        fill: colors.secondary,
      });

      const fimbEdge =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? apexX * 1.15
          : apexX;
      const flyW = w - fimbEdge;
      const cx = fimbEdge + flyW * 0.52;
      layers.push(
        ...makeSlotBox(motifId, cx, h * 0.5, flyW * 0.72, h * 0.68, 'wide', colors.motif),
      );
      return layers;
    },
  },

  // =========================================================================
  // 6. Family: diagonal (2 compositions)
  // =========================================================================
  {
    id: 'diagonal-bend-small',
    family: 'diagonal',
    slotType: 'small',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const rising = variant % 2 === 0;
      const hasThird = colors.accent !== colors.primary && colors.accent !== colors.secondary;
      const otherFill = hasThird ? colors.accent : colors.primary;

      const layers: FlagLayer[] = rising
        ? [
            { kind: 'polygon', points: [[0, 0], [roundCoord(w), 0], [0, roundCoord(h)]], fill: colors.primary },
            { kind: 'polygon', points: [[roundCoord(w), 0], [roundCoord(w), roundCoord(h)], [0, roundCoord(h)]], fill: otherFill },
          ]
        : [
            { kind: 'polygon', points: [[0, 0], [roundCoord(w), 0], [roundCoord(w), roundCoord(h)]], fill: colors.primary },
            { kind: 'polygon', points: [[0, 0], [roundCoord(w), roundCoord(h)], [0, roundCoord(h)]], fill: otherFill },
          ];

      const ht = minDim * 0.16;
      if (variant >= 2 && colors.detail !== colors.secondary) {
        layers.push({
          kind: 'polygon',
          points: buildDiagonalBandPoints(w, h, ht * 1.24, rising),
          fill: colors.detail,
        });
      }

      layers.push({
        kind: 'polygon',
        points: buildDiagonalBandPoints(w, h, ht, rising),
        fill: colors.secondary,
      });

      if (motifId) {
        const len = Math.hypot(w, h);
        const frac = Math.min(0.45, (len * ht) / (w * h));
        const maxSidePerp = ((frac * 2 * w * h) / (w + h)) * 0.80;
        const maxSideSpacing = 0.22 * len * 0.68;
        const side = Math.min(maxSidePerp, maxSideSpacing);

        for (const t of [0.28, 0.5, 0.72]) {
          const mx = t * w;
          const my = rising ? (1 - t) * h : t * h;
          layers.push(...makeCenteredSymbol(motifId, mx, my, side, side, colors.motif));
        }
      }
      return layers;
    },
  },
  {
    id: 'diagonal-split-center',
    family: 'diagonal',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'primary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const layers: FlagLayer[] = [
        { kind: 'polygon', points: [[0, 0], [roundCoord(w), 0], [0, roundCoord(h)]], fill: colors.primary },
        { kind: 'polygon', points: [[roundCoord(w), 0], [roundCoord(w), roundCoord(h)], [0, roundCoord(h)]], fill: colors.secondary },
      ];

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        layers.push({
          kind: 'polygon',
          points: buildDiagonalBandPoints(w, h, minDim * 0.035, true),
          fill: colors.accent,
        });
      }

      const inradius = (w * h) / (w + h + Math.hypot(w, h));
      const side = inradius * 0.98;
      layers.push(
        ...makeSlotBox(motifId, inradius, inradius, side, side, 'center', colors.motif),
      );
      return layers;
    },
  },

  // =========================================================================
  // 7. Family: bordered (2 compositions)
  // =========================================================================
  {
    id: 'bordered-center',
    family: 'bordered',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const t = Math.min(minDim * 0.13, w * 0.18, h * 0.18);
      const iw = w - 2 * t;
      const ih = h - 2 * t;

      const layers: FlagLayer[] = [
        makeRect(0, 0, w, h, colors.primary),
        makeRect(t, t, iw, ih, colors.secondary),
      ];

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const trim = Math.max(2, t * 0.25);
        layers.push(
          makeRect(t, t, iw, trim, colors.accent),
          makeRect(t, t + ih - trim, iw, trim, colors.accent),
          makeRect(t, t, trim, ih, colors.accent),
          makeRect(t + iw - trim, t, trim, ih, colors.accent),
        );
      }

      const side = Math.min(iw, ih) * 0.64;
      layers.push(...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'bordered-stripes-wide',
    family: 'bordered',
    slotType: 'wide',
    requiredColorCount: 3,
    directBgRole: 'secondary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const t = Math.min(minDim * 0.11, w * 0.16, h * 0.16);
      const iw = w - 2 * t;
      const ih = h - 2 * t;

      const layers: FlagLayer[] = [
        makeRect(0, 0, w, h, colors.accent),
        ...buildHorizontalStripes(
          iw,
          ih,
          [0.25, 0.5, 0.25],
          [colors.primary, colors.secondary, colors.primary],
          t,
          t,
        ),
      ];

      layers.push(
        ...makeSlotBox(motifId, w * 0.5, h * 0.5, iw * 0.72, ih * 0.5 * 0.76, 'wide', colors.motif),
      );
      return layers;
    },
  },

  // =========================================================================
  // 8. Family: center-emblem (3 compositions)
  // =========================================================================
  {
    id: 'center-disc',
    family: 'center-emblem',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const layers: FlagLayer[] =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? buildHorizontalStripes(w, h, [0.5, 0.5], [colors.primary, colors.accent])
          : [makeRect(0, 0, w, h, colors.primary)];

      const radius = roundCoord(minDim * 0.34);
      layers.push({
        kind: 'circle',
        center: [roundCoord(w * 0.5), roundCoord(h * 0.5)],
        radius,
        fill: colors.secondary,
      });

      const side = radius * 1.18;
      layers.push(...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'center-lozenge',
    family: 'center-emblem',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hasThird = colors.accent !== colors.primary && colors.accent !== colors.secondary;
      const layers: FlagLayer[] =
        variant % 2 === 1 && hasThird
          ? [
              makeRect(0, 0, w * 0.5, h * 0.5, colors.primary),
              makeRect(w * 0.5, 0, w * 0.5, h * 0.5, colors.accent),
              makeRect(0, h * 0.5, w * 0.5, h * 0.5, colors.accent),
              makeRect(w * 0.5, h * 0.5, w * 0.5, h * 0.5, colors.primary),
            ]
          : [makeRect(0, 0, w, h, colors.primary)];

      const mx = w * 0.11;
      const my = h * 0.11;
      layers.push({
        kind: 'polygon',
        points: [
          [roundCoord(w * 0.5), roundCoord(my)],
          [roundCoord(w - mx), roundCoord(h * 0.5)],
          [roundCoord(w * 0.5), roundCoord(h - my)],
          [roundCoord(mx), roundCoord(h * 0.5)],
        ],
        fill: colors.secondary,
      });

      const dx = w * 0.39;
      const dy = h * 0.39;
      const side = ((2 * dx * dy) / (dx + dy)) * 0.84;
      layers.push(...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'center-fess-wide',
    family: 'center-emblem',
    slotType: 'wide',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const thirdBand =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? colors.accent
          : colors.primary;
      const layers: FlagLayer[] = buildHorizontalStripes(
        w,
        h,
        [0.24, 0.52, 0.24],
        [colors.primary, colors.secondary, thirdBand],
      );

      layers.push(
        ...makeSlotBox(motifId, w * 0.5, h * 0.5, w * 0.66, h * 0.52 * 0.76, 'wide', colors.motif),
      );
      return layers;
    },
  },

  // =========================================================================
  // 9. Family: hoist-emblem (4 compositions covering tall, center, wide)
  // =========================================================================
  {
    id: 'hoist-pillar-tall',
    family: 'hoist-emblem',
    slotType: 'tall',
    requiredColorCount: 2,
    directBgRole: 'primary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hoistW = w * 0.34;
      const layers: FlagLayer[] = [makeRect(0, 0, hoistW, h, colors.primary)];

      const borderW =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? w * 0.04
          : 0;
      if (borderW > 0) {
        layers.push(makeRect(hoistW, 0, borderW, h, colors.accent));
      }
      const flyStart = hoistW + borderW;
      layers.push(makeRect(flyStart, 0, w - flyStart, h, colors.secondary));

      layers.push(
        ...makeSlotBox(motifId, hoistW * 0.5, h * 0.5, hoistW * 0.72, h * 0.72, 'tall', colors.motif),
      );
      return layers;
    },
  },
  {
    id: 'hoist-bicolor-fly-tall',
    family: 'hoist-emblem',
    slotType: 'tall',
    requiredColorCount: 3,
    directBgRole: 'secondary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hoistW = w * 0.36;
      const flyW = w - hoistW;
      const layers: FlagLayer[] = [
        makeRect(0, 0, hoistW, h, colors.secondary),
        makeRect(hoistW, 0, flyW, h * 0.5, colors.primary),
        makeRect(hoistW, h * 0.5, flyW, h - h * 0.5, colors.accent),
      ];

      layers.push(
        ...makeSlotBox(motifId, hoistW * 0.5, h * 0.5, hoistW * 0.72, h * 0.72, 'tall', colors.motif),
      );
      return layers;
    },
  },
  {
    id: 'hoist-pale-center',
    family: 'hoist-emblem',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const thirdBand =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? colors.accent
          : colors.primary;
      const layers: FlagLayer[] = buildVerticalStripes(
        w,
        h,
        [0.24, 0.52, 0.24],
        [colors.primary, colors.secondary, thirdBand],
      );

      const side = Math.min(w * 0.52, h) * 0.72;
      layers.push(...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'hoist-fly-wide',
    family: 'hoist-emblem',
    slotType: 'wide',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hoistW = w * 0.26;
      const layers: FlagLayer[] = [makeRect(0, 0, hoistW, h, colors.primary)];

      const borderW =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? w * 0.035
          : 0;
      if (borderW > 0) {
        layers.push(makeRect(hoistW, 0, borderW, h, colors.accent));
      }

      const flyStart = hoistW + borderW;
      const flyW = w - flyStart;
      layers.push(makeRect(flyStart, 0, flyW, h, colors.secondary));

      layers.push(
        ...makeSlotBox(
          motifId,
          flyStart + flyW * 0.5,
          h * 0.5,
          flyW * 0.72,
          h * 0.68,
          'wide',
          colors.motif,
        ),
      );
      return layers;
    },
  },
];
