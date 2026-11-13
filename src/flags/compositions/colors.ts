import type { CompositionDefinition, CompositionPalette, ResolveV3Colors } from './types.ts';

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
export const resolveCompositionColors: ResolveV3Colors = (
  paletteIndex: number,
  permOffset: number,
  comp: CompositionDefinition,
): CompositionPalette => {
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
};
