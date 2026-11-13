import { contrastRatio } from '../compositions/colors.ts';

export type V2CompositionKind =
  | 'center_disc'
  | 'canton'
  | 'chevron'
  | 'nordic_cross'
  | 'diagonal_split'
  | 'triband'
  | 'hoist_pillar'
  | 'diamond_center';

export type V2ResolvedColors = Readonly<{
  primary: string;
  secondary: string;
  accent: string;
  motif: string;
  directBg: string;
}>;

// Harmonious 2- and 3-color vexillological palettes (high-saturation tinctures + metals).
export const V2_PALETTES: readonly (readonly string[])[] = [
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
export function resolveV2Colors(
  paletteIndex: number,
  permOffset: number,
  composition: V2CompositionKind,
  variant: number,
): V2ResolvedColors {
  const motifSitsOnPrimary =
    composition === 'diagonal_split' ||
    (composition === 'hoist_pillar' && variant === 2);

  for (let pOffset = 0; pOffset < V2_PALETTES.length; pOffset++) {
    const palette = V2_PALETTES[(paletteIndex + pOffset) % V2_PALETTES.length];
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

  // Unreachable with the curated V2_PALETTES above, kept as an explicit total fallback.
  return {
    primary: '#002868',
    secondary: '#ffffff',
    accent: '#bf0a30',
    motif: '#bf0a30',
    directBg: '#ffffff',
  };
}
