import type { FlagDesign, FlagLayer, FlagSize, Point, SymbolId } from './types.ts';
import { Xoshiro128StarStar, seedState, type Seed } from './seed.ts';

const MOTIFS: readonly SymbolId[] = [
  'star',
  'crescent',
  'sun',
  'mountain',
  'fleur-de-lis',
  'rose',
  'eagle',
];

type CompositionKind =
  | 'center_disc'
  | 'canton'
  | 'chevron'
  | 'nordic_cross'
  | 'diagonal_split'
  | 'triband'
  | 'hoist_pillar'
  | 'diamond_center';

const COMPOSITIONS: readonly CompositionKind[] = [
  'center_disc',
  'canton',
  'chevron',
  'nordic_cross',
  'diagonal_split',
  'triband',
  'hoist_pillar',
  'diamond_center',
];

// Harmonious 2- and 3-color vexillological palettes (high-saturation tinctures + metals).
const PALETTES: readonly (readonly string[])[] = [
  ['#0038a8', '#ffffff'],
  ['#b91c1c', '#ffffff'],
  ['#0b2545', '#ffd100'],
  ['#14532d', '#ffffff'],
  ['#14532d', '#ffd100'],
  ['#111827', '#ffd100'],
  ['#7f1d1d', '#f8fafc'],
  ['#0284c7', '#ffffff'],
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
];

const MOTIF_FALLBACK_COLORS: readonly string[] = [
  '#ffffff',
  '#ffd100',
  '#111827',
  '#002868',
  '#b91c1c',
];

const MIN_MOTIF_CONTRAST = 3.2;
const MIN_REGION_CONTRAST = 2.5;

type ResolvedColors = Readonly<{
  primary: string;
  secondary: string;
  accent: string;
  motif: string;
  directBg: string;
}>;

type DesignSpec = Readonly<{
  composition: CompositionKind;
  motif: SymbolId;
  starGroupCount: 1 | 3 | 5;
  variant: number;
  colors: ResolvedColors;
}>;

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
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

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  );
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function buildPermutations(palette: readonly string[], startOffset: number): string[][] {
  if (palette.length === 2) {
    const perms: string[][] = [
      [palette[0], palette[1]],
      [palette[1], palette[0]],
    ];
    return startOffset % 2 === 0 ? perms : [perms[1], perms[0]];
  }

  const [a, b, c] = palette;
  const all: string[][] = [
    [a, b, c],
    [a, c, b],
    [b, a, c],
    [b, c, a],
    [c, a, b],
    [c, b, a],
  ];
  const idx = startOffset % all.length;
  return [...all.slice(idx), ...all.slice(0, idx)];
}

/**
 * Resolves palette colors deterministically so that adjacent structural layers
 * stay distinct and the motif always achieves >= 3:1 contrast against its direct background.
 */
function resolveColors(
  paletteIndex: number,
  permOffset: number,
  composition: CompositionKind,
  variant: number,
): ResolvedColors {
  const motifSitsOnPrimary =
    composition === 'diagonal_split' ||
    (composition === 'hoist_pillar' && variant === 2);

  for (let pOffset = 0; pOffset < PALETTES.length; pOffset++) {
    const palette = PALETTES[(paletteIndex + pOffset) % PALETTES.length];
    const perms = buildPermutations(palette, permOffset);

    for (const perm of perms) {
      const primary = perm[0];
      const secondary = perm[1];
      const accent = perm.length >= 3 ? perm[2] : perm[0];

      if (primary === secondary) continue;
      if (contrastRatio(primary, secondary) < MIN_REGION_CONTRAST) continue;

      const directBg = motifSitsOnPrimary ? primary : secondary;

      // For compositions with a third visible stripe/band adjacent to secondary/primary,
      // prefer accents that also separate cleanly from their neighbor.
      if (perm.length >= 3) {
        if (composition === 'canton' && variant === 1 && contrastRatio(secondary, accent) < MIN_REGION_CONTRAST) {
          continue;
        }
        if (composition === 'hoist_pillar' && variant === 2 && contrastRatio(secondary, accent) < MIN_REGION_CONTRAST) {
          continue;
        }
      }

      const candidateMotifs: string[] = [];
      if (perm.length >= 3 && accent !== directBg) {
        candidateMotifs.push(accent);
      }
      if (motifSitsOnPrimary) {
        candidateMotifs.push(secondary);
      } else {
        candidateMotifs.push(primary);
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
            motif,
            directBg,
          };
        }
      }
    }
  }

  // Unreachable with the curated PALETTES above, kept as an explicit total fallback.
  return {
    primary: '#002868',
    secondary: '#ffffff',
    accent: '#bf0a30',
    motif: '#bf0a30',
    directBg: '#ffffff',
  };
}

function makeStarGroup(
  cx: number,
  cy: number,
  slotWidth: number,
  slotHeight: number,
  count: 1 | 3 | 5,
  fill: string,
  horizontalOrientation: boolean,
): FlagLayer[] {
  const minSlot = Math.min(slotWidth, slotHeight);

  if (count === 1) {
    const side = roundCoord(minSlot);
    return [
      {
        kind: 'symbol',
        id: 'star',
        box: {
          x: roundCoord(cx - side / 2),
          y: roundCoord(cy - side / 2),
          width: side,
          height: side,
        },
        fill,
      },
    ];
  }

  if (count === 3) {
    const longSpan = horizontalOrientation ? slotWidth : slotHeight;
    const starSize = roundCoord(Math.min(minSlot * 0.62, longSpan * 0.28));
    const step = starSize * 1.25;
    const layers: FlagLayer[] = [];

    for (let i = -1; i <= 1; i++) {
      const sx = horizontalOrientation ? cx + i * step : cx;
      const sy = horizontalOrientation ? cy : cy + i * step;
      layers.push({
        kind: 'symbol',
        id: 'star',
        box: {
          x: roundCoord(sx - starSize / 2),
          y: roundCoord(sy - starSize / 2),
          width: starSize,
          height: starSize,
        },
        fill,
      });
    }
    return layers;
  }

  // 5 stars arranged in a balanced ring inside the slot.
  const ringRadius = minSlot * 0.34;
  const starSize = roundCoord(minSlot * 0.27);
  const layers: FlagLayer[] = [];
  for (let i = 0; i < 5; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const sx = cx + Math.cos(angle) * ringRadius;
    const sy = cy + Math.sin(angle) * ringRadius;
    layers.push({
      kind: 'symbol',
      id: 'star',
      box: {
        x: roundCoord(sx - starSize / 2),
        y: roundCoord(sy - starSize / 2),
        width: starSize,
        height: starSize,
      },
      fill,
    });
  }
  return layers;
}

function makeMotifLayers(
  spec: DesignSpec,
  cx: number,
  cy: number,
  slotWidth: number,
  slotHeight: number,
  horizontalStarBias: boolean,
): FlagLayer[] {
  if (spec.motif === 'star' && spec.starGroupCount > 1) {
    return makeStarGroup(
      cx,
      cy,
      slotWidth,
      slotHeight,
      spec.starGroupCount,
      spec.colors.motif,
      horizontalStarBias,
    );
  }

  const side = roundCoord(Math.min(slotWidth, slotHeight));
  return [
    {
      kind: 'symbol',
      id: spec.motif,
      box: {
        x: roundCoord(cx - side / 2),
        y: roundCoord(cy - side / 2),
        width: side,
        height: side,
      },
      fill: spec.colors.motif,
    },
  ];
}

function buildTribandRects(
  w: number,
  h: number,
  horizontal: boolean,
  fractions: readonly [number, number, number],
  colors: readonly [string, string, string],
): FlagLayer[] {
  const layers: FlagLayer[] = [];
  let cursor = 0;

  for (let i = 0; i < 3; i++) {
    const total = horizontal ? h : w;
    const next = i === 2 ? total : roundCoord(cursor + total * fractions[i]);
    const span = roundCoord(next - cursor);
    layers.push({
      kind: 'rect',
      box: horizontal
        ? { x: 0, y: cursor, width: roundCoord(w), height: span }
        : { x: cursor, y: 0, width: span, height: roundCoord(h) },
      fill: colors[i],
    });
    cursor = next;
  }

  return layers;
}

function realizeDesign(spec: DesignSpec, size: FlagSize): FlagDesign {
  const w = size.width;
  const h = size.height;
  const minDim = Math.min(w, h);
  const { primary, secondary, accent } = spec.colors;
  const layers: FlagLayer[] = [];

  switch (spec.composition) {
    case 'center_disc': {
      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const splitY = roundCoord(h * 0.5);
        layers.push(
          { kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: splitY }, fill: primary },
          { kind: 'rect', box: { x: 0, y: splitY, width: roundCoord(w), height: roundCoord(h - splitY) }, fill: accent },
        );
      } else {
        layers.push({ kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: roundCoord(h) }, fill: primary });
      }

      const radius = roundCoord(minDim * 0.34);
      layers.push({
        kind: 'circle',
        center: [roundCoord(w * 0.5), roundCoord(h * 0.5)],
        radius,
        fill: secondary,
      });

      const slotSide = radius * 1.18;
      layers.push(...makeMotifLayers(spec, w * 0.5, h * 0.5, slotSide, slotSide, true));
      break;
    }

    case 'canton': {
      const striped = spec.variant === 1 && accent !== primary && accent !== secondary;
      if (striped) {
        const stripeCount = 5;
        let prevY = 0;
        for (let i = 0; i < stripeCount; i++) {
          const nextY = i === stripeCount - 1 ? roundCoord(h) : roundCoord(((i + 1) * h) / stripeCount);
          layers.push({
            kind: 'rect',
            box: { x: 0, y: prevY, width: roundCoord(w), height: roundCoord(nextY - prevY) },
            fill: i % 2 === 0 ? primary : accent,
          });
          prevY = nextY;
        }
      } else {
        layers.push({ kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: roundCoord(h) }, fill: primary });
      }

      const cantonW = roundCoord(w * 0.45);
      const cantonH = striped ? roundCoord((3 * h) / 5) : roundCoord(h * 0.52);
      layers.push({
        kind: 'rect',
        box: { x: 0, y: 0, width: cantonW, height: cantonH },
        fill: secondary,
      });

      const slotW = cantonW * 0.66;
      const slotH = cantonH * 0.66;
      layers.push(
        ...makeMotifLayers(spec, cantonW * 0.5, cantonH * 0.5, slotW, slotH, cantonW >= cantonH),
      );
      break;
    }

    case 'chevron': {
      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const splitY = roundCoord(h * 0.5);
        layers.push(
          { kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: splitY }, fill: primary },
          { kind: 'rect', box: { x: 0, y: splitY, width: roundCoord(w), height: roundCoord(h - splitY) }, fill: accent },
        );
      } else {
        layers.push(...buildTribandRects(w, h, true, [0.25, 0.5, 0.25], [primary, accent, primary]));
      }

      const apexX = roundCoord(Math.min(w * 0.54, Math.max(w * 0.42, h * 0.55)));
      const chevronPts: readonly Point[] = [
        [0, 0],
        [apexX, roundCoord(h * 0.5)],
        [0, roundCoord(h)],
      ];
      layers.push({ kind: 'polygon', points: chevronPts, fill: secondary });

      const cx = apexX * 0.34;
      const cy = h * 0.5;
      const halfSide = Math.min(
        cx * 0.64,
        ((h * 0.5 * (apexX - cx)) / (apexX + h * 0.5)) * 0.72,
      );
      const slotSide = halfSide * 2;
      layers.push(
        ...makeMotifLayers(
          { ...spec, starGroupCount: 1 },
          cx,
          cy,
          slotSide,
          slotSide,
          true,
        ),
      );
      break;
    }

    case 'nordic_cross': {
      layers.push({ kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: roundCoord(h) }, fill: primary });

      const crossX = roundCoord(w * 0.38);
      const crossY = roundCoord(h * 0.5);
      const armT = minDim * 0.24;

      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const borderT = armT * 1.36;
        layers.push(
          {
            kind: 'rect',
            box: { x: roundCoord(crossX - borderT / 2), y: 0, width: roundCoord(borderT), height: roundCoord(h) },
            fill: accent,
          },
          {
            kind: 'rect',
            box: { x: 0, y: roundCoord(crossY - borderT / 2), width: roundCoord(w), height: roundCoord(borderT) },
            fill: accent,
          },
        );
      }

      layers.push(
        {
          kind: 'rect',
          box: { x: roundCoord(crossX - armT / 2), y: 0, width: roundCoord(armT), height: roundCoord(h) },
          fill: secondary,
        },
        {
          kind: 'rect',
          box: { x: 0, y: roundCoord(crossY - armT / 2), width: roundCoord(w), height: roundCoord(armT) },
          fill: secondary,
        },
      );

      // Expand the cross intersection into a medallion hub so the motif always sits
      // on a single uniform background with clear margins.
      const hubRadius = roundCoord(armT * 0.92);
      layers.push({
        kind: 'circle',
        center: [crossX, crossY],
        radius: hubRadius,
        fill: secondary,
      });

      const slotSide = hubRadius * 1.18;
      layers.push(
        ...makeMotifLayers(
          { ...spec, starGroupCount: 1 },
          crossX,
          crossY,
          slotSide,
          slotSide,
          true,
        ),
      );
      break;
    }

    case 'diagonal_split': {
      const upperHoist: readonly Point[] = [
        [0, 0],
        [roundCoord(w), 0],
        [0, roundCoord(h)],
      ];
      const lowerFly: readonly Point[] = [
        [roundCoord(w), 0],
        [roundCoord(w), roundCoord(h)],
        [0, roundCoord(h)],
      ];
      layers.push(
        { kind: 'polygon', points: upperHoist, fill: primary },
        { kind: 'polygon', points: lowerFly, fill: secondary },
      );

      // Inscribed circle center & radius of right triangle [(0,0), (w,0), (0,h)].
      const inradius = (w * h) / (w + h + Math.hypot(w, h));

      // Optional narrow fimbriation along the diagonal when 3 colors are present.
      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const len = Math.hypot(w, h);
        const nx = (h / len) * (minDim * 0.035);
        const ny = (w / len) * (minDim * 0.035);
        const stripePts: readonly Point[] = [
          [0, roundCoord(h - ny)],
          [roundCoord(w - nx), 0],
          [roundCoord(w), 0],
          [roundCoord(w), roundCoord(ny)],
          [roundCoord(nx), roundCoord(h)],
          [0, roundCoord(h)],
        ];
        layers.push({ kind: 'polygon', points: stripePts, fill: accent });
      }

      const slotSide = inradius * 0.96;
      layers.push(
        ...makeMotifLayers(
          { ...spec, starGroupCount: 1 },
          inradius,
          inradius,
          slotSide,
          slotSide,
          true,
        ),
      );
      break;
    }

    case 'triband': {
      const horizontal = spec.variant % 2 === 0;
      const canadianPale = spec.variant >= 2;
      const fractions: readonly [number, number, number] = canadianPale
        ? [0.24, 0.52, 0.24]
        : [1 / 3, 1 / 3, 1 / 3];
      const thirdBand = accent !== primary && accent !== secondary && !canadianPale ? accent : primary;

      layers.push(...buildTribandRects(w, h, horizontal, fractions, [primary, secondary, thirdBand]));

      const midSpan = (horizontal ? h : w) * fractions[1];
      const otherSpan = horizontal ? w : h;
      const slotW = (horizontal ? otherSpan : midSpan) * 0.68;
      const slotH = (horizontal ? midSpan : otherSpan) * 0.68;

      layers.push(
        ...makeMotifLayers(spec, w * 0.5, h * 0.5, slotW, slotH, horizontal),
      );
      break;
    }

    case 'hoist_pillar': {
      const hoistW = roundCoord(w * 0.34);
      const splitFly = spec.variant === 2 && accent !== primary && accent !== secondary;

      layers.push({ kind: 'rect', box: { x: 0, y: 0, width: hoistW, height: roundCoord(h) }, fill: primary });

      if (splitFly) {
        const splitY = roundCoord(h * 0.5);
        const flyW = roundCoord(w - hoistW);
        layers.push(
          { kind: 'rect', box: { x: hoistW, y: 0, width: flyW, height: splitY }, fill: secondary },
          { kind: 'rect', box: { x: hoistW, y: splitY, width: flyW, height: roundCoord(h - splitY) }, fill: accent },
        );

        const slotW = hoistW * 0.64;
        const slotH = h * 0.64;
        layers.push(...makeMotifLayers(spec, hoistW * 0.5, h * 0.5, slotW, slotH, false));
      } else {
        const borderW =
          spec.variant === 1 && accent !== primary && accent !== secondary
            ? roundCoord(w * 0.04)
            : 0;
        if (borderW > 0) {
          layers.push({
            kind: 'rect',
            box: { x: hoistW, y: 0, width: borderW, height: roundCoord(h) },
            fill: accent,
          });
        }
        const flyStart = hoistW + borderW;
        const flyW = roundCoord(w - flyStart);
        layers.push({
          kind: 'rect',
          box: { x: flyStart, y: 0, width: flyW, height: roundCoord(h) },
          fill: secondary,
        });

        const slotW = flyW * 0.62;
        const slotH = h * 0.62;
        layers.push(
          ...makeMotifLayers(spec, flyStart + flyW * 0.5, h * 0.5, slotW, slotH, flyW >= h),
        );
      }
      break;
    }

    case 'diamond_center': {
      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const splitY = roundCoord(h * 0.5);
        layers.push(
          { kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: splitY }, fill: primary },
          { kind: 'rect', box: { x: 0, y: splitY, width: roundCoord(w), height: roundCoord(h - splitY) }, fill: accent },
        );
      } else {
        layers.push({ kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: roundCoord(h) }, fill: primary });
      }

      const mx = w * 0.10;
      const my = h * 0.10;
      const diamondPts: readonly Point[] = [
        [roundCoord(w * 0.5), roundCoord(my)],
        [roundCoord(w - mx), roundCoord(h * 0.5)],
        [roundCoord(w * 0.5), roundCoord(h - my)],
        [roundCoord(mx), roundCoord(h * 0.5)],
      ];
      layers.push({ kind: 'polygon', points: diamondPts, fill: secondary });

      const dx = w * 0.40;
      const dy = h * 0.40;
      const maxInscribedHalfSide = (dx * dy) / (dx + dy);
      const slotSide = maxInscribedHalfSide * 1.16;

      layers.push(
        ...makeMotifLayers(
          { ...spec, starGroupCount: spec.starGroupCount === 5 ? 3 : spec.starGroupCount },
          w * 0.5,
          h * 0.5,
          slotSide,
          slotSide,
          w >= h,
        ),
      );
      break;
    }
  }

  return {
    size: { width: w, height: h },
    layers,
  };
}

function buildDesignSpec(state: readonly [number, number, number, number]): DesignSpec {
  const rng = new Xoshiro128StarStar(state);

  const composition = rng.pick(COMPOSITIONS);
  const motif = rng.pick(MOTIFS);
  const paletteIndex = rng.nextInt(PALETTES.length);
  const permOffset = rng.nextInt(6);
  const variant = rng.nextInt(4);

  let starGroupCount: 1 | 3 | 5 = 1;
  if (motif === 'star') {
    const roll = rng.nextInt(5);
    if (roll === 0 || roll === 1) {
      starGroupCount = 3;
    } else if (roll === 2) {
      starGroupCount = 5;
    }
  }

  const colors = resolveColors(paletteIndex, permOffset, composition, variant);

  return {
    composition,
    motif,
    starGroupCount,
    variant,
    colors,
  };
}

/**
 * Generates a deterministic, aspect-ratio-adaptive v2 FlagDesign from a v2 seed.
 * Same seed preserves motif, composition, and palette across sessions and sizes.
 */
export async function generateFlag(
  seed: Extract<Seed, { version: 'v2' }>,
  size: FlagSize,
): Promise<FlagDesign> {
  if (!Number.isFinite(size.width) || size.width <= 0 || !Number.isFinite(size.height) || size.height <= 0) {
    throw new RangeError(`FlagSize dimensions must be finite positive numbers, got ${size.width}x${size.height}`);
  }

  const state = await seedState(seed);
  const spec = buildDesignSpec(state);
  return realizeDesign(spec, size);
}
