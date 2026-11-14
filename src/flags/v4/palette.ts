import type { Xoshiro128StarStar } from '../seed.ts';
import { contrastRatio } from '../compositions/colors.ts';

export type V4ColorCount = 2 | 3 | 4 | 5;
export type V4ColorRole = 'field' | 'secondary' | 'motif' | 'accent' | 'trim';
export type V4ColorPair = readonly [V4ColorRole, V4ColorRole];
export type V4Palette = Readonly<Partial<Record<V4ColorRole, string>>>;
export type V4PaletteRequest = Readonly<{
  roles: readonly V4ColorRole[];
  neighbors: readonly V4ColorPair[];
  focalPairs: readonly V4ColorPair[];
}>;

export type OklchColor = Readonly<{
  l: number;
  c: number;
  h: number;
}>;

export type OklabColor = Readonly<{
  l: number;
  a: number;
  b: number;
}>;

type LinearRgb = readonly [number, number, number];
type LightnessBand = 'veryDark' | 'deep' | 'darkMid' | 'mid' | 'lightMid' | 'veryLight';
type HarmonyKind = 'analogous' | 'complementary' | 'split-complementary' | 'triadic';

// CSS Color 4 local-MINDE gamut mapping constants.
const GAMUT_JND = 0.02;
const GAMUT_EPSILON = 0.0001;
const GAMUT_MAX_ITERATIONS = 32;

// Post-conversion validation thresholds (evaluated on rounded #rrggbb hex).
const MIN_FOCAL_CONTRAST = 3.0;
const MIN_NEIGHBOR_CONTRAST = 1.65;
const MIN_NEIGHBOR_OKLAB_DISTANCE = 0.18;
const SOFT_PAIR_OKLAB_DISTANCE = 0.09;

const MAX_SAMPLING_ATTEMPTS = 48;
const STRICT_SOFT_ATTEMPTS = 32;

const ALL_BANDS: readonly LightnessBand[] = [
  'veryDark',
  'deep',
  'darkMid',
  'mid',
  'lightMid',
  'veryLight',
];

const BAND_RANGES: Readonly<Record<LightnessBand, readonly [number, number]>> = {
  veryDark: [0.13, 0.19],
  deep: [0.24, 0.34],
  darkMid: [0.35, 0.44],
  mid: [0.52, 0.61],
  lightMid: [0.74, 0.86],
  veryLight: [0.95, 0.99],
};

// Band pairs that reliably achieve >= 3.0:1 WCAG contrast across hues (note: deep vs mid
// separates cleanly as a neighbor pair, not as a 3:1 focal pair).
const FOCAL_COMPATIBLE_BANDS: Readonly<Record<LightnessBand, readonly LightnessBand[]>> = {
  veryDark: ['veryLight', 'lightMid', 'mid'],
  deep: ['veryLight', 'lightMid'],
  darkMid: ['veryLight', 'lightMid'],
  mid: ['veryLight', 'veryDark'],
  lightMid: ['veryDark', 'deep', 'darkMid'],
  veryLight: ['veryDark', 'deep', 'darkMid', 'mid'],
};

const CHROMATIC_BANDS: ReadonlySet<LightnessBand> = new Set([
  'deep',
  'darkMid',
  'mid',
  'lightMid',
]);

// Curated OKLCH fallback palettes per role count, converted deterministically via oklchToHex
// so fallback outputs share the exact same CSS Color 4 pipeline and pass K5/focal constraints.
const FALLBACK_OKLCH_SETS: Readonly<Record<V4ColorCount, readonly (readonly OklchColor[])[]>> = {
  2: [
    [
      { l: 0.25, c: 0.11, h: 256 },
      { l: 0.99, c: 0.004, h: 90 },
    ],
    [
      { l: 0.99, c: 0.004, h: 90 },
      { l: 0.44, c: 0.18, h: 26 },
    ],
    [
      { l: 0.34, c: 0.11, h: 150 },
      { l: 0.86, c: 0.17, h: 94 },
    ],
  ],
  3: [
    // Every pair exceeds 3.0:1 contrast (supports any 3-node focal or neighbor graph).
    [
      { l: 0.24, c: 0.10, h: 256 },
      { l: 0.65, c: 0.15, h: 68 },
      { l: 0.995, c: 0.002, h: 90 },
    ],
    [
      { l: 0.12, c: 0.02, h: 250 },
      { l: 0.50, c: 0.19, h: 27 },
      { l: 0.995, c: 0.002, h: 90 },
    ],
    [
      { l: 0.995, c: 0.002, h: 90 },
      { l: 0.14, c: 0.02, h: 255 },
      { l: 0.56, c: 0.14, h: 178 },
    ],
  ],
  4: [
    // All 6 pairs pass neighbor separation; extreme endpoints achieve >= 3:1 against all others.
    [
      { l: 0.12, c: 0.02, h: 250 },
      { l: 0.42, c: 0.16, h: 258 },
      { l: 0.995, c: 0.002, h: 90 },
      { l: 0.64, c: 0.12, h: 178 },
    ],
    [
      { l: 0.995, c: 0.002, h: 90 },
      { l: 0.65, c: 0.15, h: 68 },
      { l: 0.05, c: 0.01, h: 250 },
      { l: 0.44, c: 0.17, h: 26 },
    ],
  ],
  5: [
    // White-star K5: all 10 pairs >= 1.72:1 contrast & dE >= 0.24; light endpoint >= 3:1 vs all 4.
    [
      { l: 0.12, c: 0.02, h: 250 },
      { l: 0.34, c: 0.13, h: 255 },
      { l: 0.995, c: 0.002, h: 90 },
      { l: 0.50, c: 0.19, h: 27 },
      { l: 0.64, c: 0.12, h: 180 },
    ],
    // Black-star K5: all 10 pairs >= 1.75:1 contrast & dE >= 0.23; dark endpoint >= 3:1 vs all 4.
    [
      { l: 0.995, c: 0.002, h: 90 },
      { l: 0.49, c: 0.16, h: 258 },
      { l: 0.05, c: 0.01, h: 250 },
      { l: 0.66, c: 0.17, h: 42 },
      { l: 0.79, c: 0.15, h: 142 },
    ],
    // Mid-anchor K5: supports multi-polarity focal graphs with dark/mid/light separation.
    [
      { l: 0.12, c: 0.02, h: 250 },
      { l: 0.36, c: 0.14, h: 258 },
      { l: 0.995, c: 0.002, h: 90 },
      { l: 0.55, c: 0.18, h: 28 },
      { l: 0.76, c: 0.14, h: 155 },
    ],
  ],
};

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function quantize(value: number, scale: number): number {
  return Math.round(value * scale) / scale;
}

function normalizeHue(hue: number): number {
  const wrapped = hue % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

function lerpRange(rng: Xoshiro128StarStar, min: number, max: number): number {
  return min + rng.nextFloat() * (max - min);
}

function oklchToOklab(l: number, c: number, h: number): OklabColor {
  if (c <= 1e-7) {
    return { l, a: 0, b: 0 };
  }
  const rad = (normalizeHue(h) * Math.PI) / 180;
  return {
    l,
    a: c * Math.cos(rad),
    b: c * Math.sin(rad),
  };
}

function oklabToLinearSrgb(lab: OklabColor): LinearRgb {
  const lPrime = lab.l + 0.3963377773761749 * lab.a + 0.2158037573099136 * lab.b;
  const mPrime = lab.l - 0.1055613458156586 * lab.a - 0.0638541728258133 * lab.b;
  const sPrime = lab.l - 0.0894841775298119 * lab.a - 1.2914855480194092 * lab.b;

  const l = lPrime * lPrime * lPrime;
  const m = mPrime * mPrime * mPrime;
  const s = sPrime * sPrime * sPrime;

  const x = 1.2268798758459243 * l - 0.5578149944602171 * m + 0.2813910456659647 * s;
  const y = -0.0405757452148008 * l + 1.1122868032803170 * m - 0.0717110580655164 * s;
  const z = -0.0763729366746601 * l - 0.4214933324022432 * m + 1.5869240198367816 * s;

  return [
    3.2409699419045226 * x - 1.537383177570094 * y - 0.4986107602930034 * z,
    -0.9692436362808796 * x + 1.8759675015077204 * y + 0.0415550574071756 * z,
    0.0556300796969936 * x - 0.2039769588889765 * y + 1.0569715142428784 * z,
  ];
}

function linearSrgbToOklab(rgb: LinearRgb): OklabColor {
  const [r, g, b] = rgb;
  const x = 0.4123907992659593 * r + 0.3575843393838780 * g + 0.1804807884018343 * b;
  const y = 0.2126390058715102 * r + 0.7151686787677560 * g + 0.0721923153607337 * b;
  const z = 0.0193308187155918 * r + 0.1191947797946260 * g + 0.9505321522496607 * b;

  const lPrime = Math.cbrt(0.8190224379967030 * x + 0.3619062600528904 * y - 0.1288737815209879 * z);
  const mPrime = Math.cbrt(0.0329836539323885 * x + 0.9292868615863434 * y + 0.0361446663506424 * z);
  const sPrime = Math.cbrt(0.0481771893596242 * x + 0.2642395317527308 * y + 0.6335478284694309 * z);

  return {
    l: 0.2104542683093140 * lPrime + 0.7936177747023054 * mPrime - 0.0040720430116193 * sPrime,
    a: 1.9779985324311684 * lPrime - 2.4285922420485799 * mPrime + 0.4505937096174110 * sPrime,
    b: 0.0259040424655478 * lPrime + 0.7827717124575296 * mPrime - 0.8086757549230774 * sPrime,
  };
}

function inSrgbGamut(rgb: LinearRgb): boolean {
  return (
    rgb[0] >= 0 &&
    rgb[0] <= 1 &&
    rgb[1] >= 0 &&
    rgb[1] <= 1 &&
    rgb[2] >= 0 &&
    rgb[2] <= 1
  );
}

function clipLinearSrgb(rgb: LinearRgb): LinearRgb {
  return [clamp01(rgb[0]), clamp01(rgb[1]), clamp01(rgb[2])];
}

function linearToSrgbChannel(linear: number): number {
  const c = clamp01(linear);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function srgbByteToLinear(byte: number): number {
  const s = byte / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function formatLinearSrgbAsHex(rgb: LinearRgb): string {
  const r = Math.min(255, Math.max(0, Math.round(clamp01(linearToSrgbChannel(rgb[0])) * 255)));
  const g = Math.min(255, Math.max(0, Math.round(clamp01(linearToSrgbChannel(rgb[1])) * 255)));
  const b = Math.min(255, Math.max(0, Math.round(clamp01(linearToSrgbChannel(rgb[2])) * 255)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Euclidean perceptual distance (Delta E OK) in OKLab space.
 */
export function oklabDistance(a: OklabColor, b: OklabColor): number {
  const dl = a.l - b.l;
  const da = a.a - b.a;
  const db = a.b - b.b;
  return Math.sqrt(dl * dl + da * da + db * db);
}

/**
 * Parses a 6-digit `#rrggbb` hex color into OKLab coordinates per CSS Color 4.
 */
export function hexToOklab(hex: string): OklabColor {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Expected 6-digit hex color, got "${hex}"`);
  }
  const r = srgbByteToLinear(Number.parseInt(clean.slice(0, 2), 16));
  const g = srgbByteToLinear(Number.parseInt(clean.slice(2, 4), 16));
  const b = srgbByteToLinear(Number.parseInt(clean.slice(4, 6), 16));
  return linearSrgbToOklab([r, g, b]);
}

/**
 * Deterministically converts an OKLCH color to an sRGB `#rrggbb` string using
 * CSS Color 4 matrices, local-MINDE binary search gamut mapping, and fixed
 * 8-bit nearest-integer rounding.
 */
export function oklchToHex(color: OklchColor): string {
  if (!Number.isFinite(color.l) || !Number.isFinite(color.c) || !Number.isFinite(color.h)) {
    throw new RangeError(
      `OKLCH components must be finite numbers, got (${color.l}, ${color.c}, ${color.h})`,
    );
  }
  const l = quantize(clamp01(color.l), 10_000);
  const c = quantize(Math.max(0, color.c), 10_000);
  const h = quantize(normalizeHue(color.h), 100);

  if (l <= 0) return '#000000';
  if (l >= 1) return '#ffffff';

  const initialLab = oklchToOklab(l, c, h);
  const initialRgb = oklabToLinearSrgb(initialLab);
  if (inSrgbGamut(initialRgb)) {
    return formatLinearSrgbAsHex(initialRgb);
  }

  // CSS Color 4 binary search gamut mapping with local MINDE (JND = 0.02).
  let min = 0;
  let max = c;
  let minInGamut = true;
  let lastClipped = clipLinearSrgb(initialRgb);

  for (let iter = 0; iter < GAMUT_MAX_ITERATIONS && max - min > GAMUT_EPSILON; iter++) {
    const chroma = (min + max) * 0.5;
    const candidateLab = oklchToOklab(l, chroma, h);
    const candidateRgb = oklabToLinearSrgb(candidateLab);

    if (minInGamut && inSrgbGamut(candidateRgb)) {
      min = chroma;
      continue;
    }

    const clipped = clipLinearSrgb(candidateRgb);
    lastClipped = clipped;
    const clippedLab = linearSrgbToOklab(clipped);
    const deltaE = oklabDistance(clippedLab, candidateLab);

    if (deltaE < GAMUT_JND) {
      if (GAMUT_JND - deltaE < GAMUT_EPSILON) {
        return formatLinearSrgbAsHex(clipped);
      }
      minInGamut = false;
      min = chroma;
    } else {
      max = chroma;
    }
  }

  return formatLinearSrgbAsHex(
    minInGamut ? clipLinearSrgb(oklabToLinearSrgb(oklchToOklab(l, min, h))) : lastClipped,
  );
}

function deduplicateRoles(roles: readonly V4ColorRole[]): V4ColorRole[] {
  const seen = new Set<V4ColorRole>();
  const unique: V4ColorRole[] = [];
  for (const role of roles) {
    if (!seen.has(role)) {
      seen.add(role);
      unique.push(role);
    }
  }
  return unique;
}

/**
 * Verifies post-conversion constraints on `#rrggbb` colors:
 * - Every visible role receives a distinct `#rrggbb` color.
 * - Every neighbor pair meets perceptual OKLab distance and WCAG luminance separation.
 * - Every focal pair achieves >= 3:1 WCAG contrast ratio.
 */
export function isValidV4Palette(
  palette: V4Palette,
  request: V4PaletteRequest,
): boolean {
  const roles = deduplicateRoles(request.roles);
  const roleSet = new Set(roles);
  const seenHex = new Set<string>();
  const labs = new Map<V4ColorRole, OklabColor>();

  for (const role of roles) {
    const hex = palette[role];
    if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/.test(hex)) {
      return false;
    }
    if (seenHex.has(hex)) {
      return false;
    }
    seenHex.add(hex);
    labs.set(role, hexToOklab(hex));
  }

  for (const [a, b] of request.focalPairs) {
    if (a === b || !roleSet.has(a) || !roleSet.has(b)) continue;
    if (contrastRatio(palette[a]!, palette[b]!) < MIN_FOCAL_CONTRAST) {
      return false;
    }
  }

  for (const [a, b] of request.neighbors) {
    if (a === b || !roleSet.has(a) || !roleSet.has(b)) continue;
    const hexA = palette[a]!;
    const hexB = palette[b]!;
    if (hexA === hexB) return false;
    if (contrastRatio(hexA, hexB) < MIN_NEIGHBOR_CONTRAST) {
      return false;
    }
    if (oklabDistance(labs.get(a)!, labs.get(b)!) < MIN_NEIGHBOR_OKLAB_DISTANCE) {
      return false;
    }
  }

  return true;
}

function hasStrongBandSeparation(a: LightnessBand, b: LightnessBand): boolean {
  return FOCAL_COMPATIBLE_BANDS[a].includes(b);
}

function chooseContrastingBand(
  anchor: LightnessBand,
  used: ReadonlySet<LightnessBand>,
  preferChromatic: boolean,
): LightnessBand {
  const candidates = FOCAL_COMPATIBLE_BANDS[anchor];
  if (preferChromatic) {
    for (const candidate of candidates) {
      if (CHROMATIC_BANDS.has(candidate) && !used.has(candidate)) {
        return candidate;
      }
    }
    for (const candidate of candidates) {
      if (CHROMATIC_BANDS.has(candidate)) {
        return candidate;
      }
    }
  }
  for (const candidate of candidates) {
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

function pickWeightedBand(
  rng: Xoshiro128StarStar,
  choices: readonly (readonly [LightnessBand, number])[],
): LightnessBand {
  const roll = rng.nextFloat();
  let cumulative = 0;
  for (const [band, weight] of choices) {
    cumulative += weight;
    if (roll < cumulative) {
      return band;
    }
  }
  return choices[choices.length - 1][0];
}

// Keep dominant field colors across rich chromatic bands (~92%) while reserving
// veryDark / veryLight primarily for secondary, motif, accent, and trim roles.
const DARK_FIELD_BANDS: readonly (readonly [LightnessBand, number])[] = [
  ['deep', 0.38],
  ['darkMid', 0.40],
  ['mid', 0.16],
  ['veryDark', 0.06],
];

const LIGHT_FIELD_BANDS: readonly (readonly [LightnessBand, number])[] = [
  ['mid', 0.42],
  ['lightMid', 0.48],
  ['veryLight', 0.10],
];

function pickFieldBand(fieldIsDark: boolean, rng: Xoshiro128StarStar): LightnessBand {
  return pickWeightedBand(rng, fieldIsDark ? DARK_FIELD_BANDS : LIGHT_FIELD_BANDS);
}

// Ordered follow-up bands for additional focal partners so neighbors stay separated
// (avoiding adjacent deep/darkMid pairs that lack 1.65:1 neighbor contrast).
const DARK_PARTNER_FOLLOWUP: Readonly<Record<LightnessBand, readonly LightnessBand[]>> = {
  deep: ['mid', 'veryDark', 'darkMid'],
  darkMid: ['veryDark', 'deep', 'mid'],
  mid: ['deep', 'veryDark', 'darkMid'],
  veryDark: ['mid', 'darkMid', 'deep'],
  lightMid: ['deep', 'darkMid', 'veryDark'],
  veryLight: ['deep', 'darkMid', 'veryDark'],
};

const LIGHT_PARTNER_FOLLOWUP: Readonly<Record<LightnessBand, readonly LightnessBand[]>> = {
  lightMid: ['mid', 'veryLight'],
  mid: ['lightMid', 'veryLight'],
  veryLight: ['mid', 'lightMid'],
  veryDark: ['lightMid', 'mid', 'veryLight'],
  deep: ['lightMid', 'mid', 'veryLight'],
  darkMid: ['lightMid', 'mid', 'veryLight'],
};

function pickInitialBands(
  roles: readonly V4ColorRole[],
  request: V4PaletteRequest,
  fieldIsDark: boolean,
  rng: Xoshiro128StarStar,
): Map<V4ColorRole, LightnessBand> {
  const bands = new Map<V4ColorRole, LightnessBand>();
  const roleCount = roles.length;
  const roleSet = new Set(roles);

  // Count focal degree per role so hub roles (e.g., motif straddling field + secondary)
  // sit at a high-contrast anchor while field still spans chromatic OKLCH bands.
  const focalNeighbors = new Map<V4ColorRole, Set<V4ColorRole>>();
  for (const role of roles) {
    focalNeighbors.set(role, new Set());
  }
  for (const [a, b] of request.focalPairs) {
    if (a === b || !roleSet.has(a) || !roleSet.has(b)) continue;
    focalNeighbors.get(a)!.add(b);
    focalNeighbors.get(b)!.add(a);
  }

  let focalHub: V4ColorRole | null = null;
  let maxFocalDeg = 1;
  for (const role of roles) {
    const deg = focalNeighbors.get(role)!.size;
    if (deg > maxFocalDeg) {
      maxFocalDeg = deg;
      focalHub = role;
    }
  }

  if (focalHub !== null) {
    const hubPartners = focalNeighbors.get(focalHub)!;
    if (focalHub === 'field') {
      const fieldBand: LightnessBand = fieldIsDark
        ? rng.chance(0.5)
          ? 'deep'
          : 'darkMid'
        : rng.chance(0.85)
          ? 'lightMid'
          : 'veryLight';
      bands.set('field', fieldBand);
      const partnerPool = FOCAL_COMPATIBLE_BANDS[fieldBand];
      const nonPartnerPool: readonly LightnessBand[] =
        fieldBand === 'deep' || fieldBand === 'darkMid'
          ? ['mid', 'lightMid', 'veryLight', 'veryDark']
          : ['mid', 'deep', 'darkMid', 'veryDark'];
      let partnerIdx = 0;
      let otherIdx = 0;
      for (const role of roles) {
        if (role === 'field') continue;
        if (hubPartners.has(role)) {
          bands.set(role, partnerPool[partnerIdx % partnerPool.length]);
          partnerIdx++;
        } else {
          bands.set(role, nonPartnerPool[otherIdx % nonPartnerPool.length]);
          otherIdx++;
        }
      }
    } else {
      // Choose whether the hub is veryLight (on dark/mid partners) or veryDark (on light/mid partners).
      const fieldIsPartner = hubPartners.has('field');
      const hubIsLight = fieldIsPartner ? fieldIsDark : rng.chance(0.5);
      bands.set(focalHub, hubIsLight ? 'veryLight' : 'veryDark');

      if (fieldIsPartner) {
        bands.set('field', pickFieldBand(hubIsLight, rng));
      } else if (roleSet.has('field')) {
        bands.set('field', pickFieldBand(fieldIsDark, rng));
      }

      const usedPartnerBands = new Set<LightnessBand>();
      const fieldBand = bands.get('field');
      if (fieldIsPartner && fieldBand) {
        usedPartnerBands.add(fieldBand);
      }

      const partnerOrder: readonly LightnessBand[] = hubIsLight
        ? fieldIsPartner && fieldBand
          ? DARK_PARTNER_FOLLOWUP[fieldBand]
          : rng.chance(0.5)
            ? ['darkMid', 'mid', 'deep', 'veryDark']
            : ['deep', 'mid', 'darkMid', 'veryDark']
        : fieldIsPartner && fieldBand
          ? LIGHT_PARTNER_FOLLOWUP[fieldBand]
          : rng.chance(0.5)
            ? ['lightMid', 'mid', 'veryLight']
            : ['veryLight', 'lightMid', 'mid'];
      const nonPartnerOrder: readonly LightnessBand[] = hubIsLight
        ? rng.chance(0.5)
          ? ['lightMid', 'mid', 'veryDark', 'darkMid', 'deep']
          : ['mid', 'lightMid', 'veryDark', 'darkMid', 'deep']
        : rng.chance(0.5)
          ? ['darkMid', 'deep', 'veryLight', 'mid', 'lightMid']
          : ['mid', 'darkMid', 'deep', 'veryLight', 'lightMid'];

      for (const role of roles) {
        if (role === focalHub || role === 'field') continue;
        if (hubPartners.has(role)) {
          const nextBand =
            partnerOrder.find((band) => !usedPartnerBands.has(band)) ?? partnerOrder[0];
          bands.set(role, nextBand);
          usedPartnerBands.add(nextBand);
        } else {
          const usedAll = new Set(bands.values());
          const nextBand =
            nonPartnerOrder.find((band) => !usedAll.has(band)) ?? nonPartnerOrder[0];
          bands.set(role, nextBand);
        }
      }
    }
  } else {
    if (roleSet.has('field')) {
      bands.set('field', pickFieldBand(fieldIsDark, rng));
    }
    const fieldBand = bands.get('field') ?? (fieldIsDark ? 'darkMid' : 'lightMid');
    const fieldReadsDark =
      fieldBand === 'veryDark' ||
      fieldBand === 'deep' ||
      fieldBand === 'darkMid' ||
      (fieldBand === 'mid' && fieldIsDark);

    for (const role of roles) {
      if (role === 'field') continue;
      if (role === 'secondary') {
        if (fieldBand === 'veryDark' || fieldBand === 'deep' || fieldBand === 'darkMid') {
          bands.set(role, rng.chance(0.45) ? 'veryLight' : rng.chance(0.75) ? 'lightMid' : 'mid');
        } else if (fieldBand === 'mid') {
          bands.set(
            role,
            rng.chance(0.45)
              ? 'veryLight'
              : rng.chance(0.55)
                ? 'veryDark'
                : rng.chance(0.5)
                  ? 'lightMid'
                  : 'deep',
          );
        } else {
          bands.set(role, rng.chance(0.45) ? 'deep' : rng.chance(0.6) ? 'darkMid' : 'veryDark');
        }
      } else if (role === 'motif') {
        bands.set(
          role,
          fieldReadsDark
            ? rng.chance(0.7)
              ? 'veryLight'
              : 'lightMid'
            : rng.chance(0.7)
              ? 'veryDark'
              : 'deep',
        );
      } else if (role === 'accent') {
        bands.set(
          role,
          roleCount >= 4
            ? rng.pick(
                fieldReadsDark
                  ? ['lightMid', 'mid', 'veryLight']
                  : ['darkMid', 'mid', 'deep', 'veryDark'],
              )
            : fieldReadsDark
              ? 'lightMid'
              : 'darkMid',
        );
      } else {
        // 'trim': crisp thin fimbriation or small border role.
        bands.set(
          role,
          rng.pick(
            fieldReadsDark
              ? ['veryLight', 'lightMid', 'veryDark']
              : ['veryDark', 'veryLight', 'deep'],
          ),
        );
      }
    }
  }

  // Repair focal conflicts by steering non-field (or second) role toward high-contrast bands.
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const [a, b] of request.focalPairs) {
      if (a === b || !roleSet.has(a) || !roleSet.has(b)) continue;
      const bandA = bands.get(a)!;
      const bandB = bands.get(b)!;
      if (!hasStrongBandSeparation(bandA, bandB)) {
        const adjust = a === 'field' || a === focalHub ? b : a;
        const anchor = adjust === a ? b : a;
        const otherUsed = new Set<LightnessBand>();
        for (const [r, band] of bands) {
          if (r !== adjust) otherUsed.add(band);
        }
        bands.set(adjust, chooseContrastingBand(bands.get(anchor)!, otherUsed, adjust === 'field'));
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Separate neighbors that landed in the exact same band without breaking focal pairs
  // or pushing 'field' into neutral endpoints when a chromatic band is available.
  for (const [a, b] of request.neighbors) {
    if (a === b || !roleSet.has(a) || !roleSet.has(b)) continue;
    if (bands.get(a) === bands.get(b)) {
      const adjust = b === 'field' || b === focalHub ? a : b;
      const usedBands = new Set(bands.values());
      const freeBand = ALL_BANDS.find(
        (band) => !usedBands.has(band) && (adjust !== 'field' || CHROMATIC_BANDS.has(band)),
      );
      if (freeBand) {
        const current = bands.get(adjust)!;
        bands.set(adjust, freeBand);
        const breaksFocal = request.focalPairs.some(([fa, fb]) => {
          if (!roleSet.has(fa) || !roleSet.has(fb) || fa === fb) return false;
          return !hasStrongBandSeparation(bands.get(fa)!, bands.get(fb)!);
        });
        if (breaksFocal) {
          bands.set(adjust, current);
        }
      }
    }
  }

  return bands;
}

function sampleHarmonyHues(
  harmony: HarmonyKind,
  rng: Xoshiro128StarStar,
): readonly number[] {
  const h0 = rng.nextFloat() * 360;
  const dir = rng.chance(0.5) ? 1 : -1;

  switch (harmony) {
    case 'analogous': {
      const step1 = lerpRange(rng, 22, 46);
      const step2 = step1 + lerpRange(rng, 22, 40);
      return [h0, normalizeHue(h0 + dir * step1), normalizeHue(h0 + dir * step2)];
    }
    case 'complementary': {
      const opp = normalizeHue(h0 + 180 + lerpRange(rng, -18, 18));
      const alt = normalizeHue(h0 + dir * lerpRange(rng, 32, 58));
      return [h0, opp, alt];
    }
    case 'split-complementary': {
      const split1 = normalizeHue(h0 + lerpRange(rng, 145, 165));
      const split2 = normalizeHue(h0 + lerpRange(rng, 195, 215));
      return [h0, split1, split2];
    }
    case 'triadic': {
      const tri1 = normalizeHue(h0 + lerpRange(rng, 110, 130));
      const tri2 = normalizeHue(h0 + lerpRange(rng, 230, 250));
      return [h0, tri1, tri2];
    }
  }
}

function sampleRoleColorInOklch(
  role: V4ColorRole,
  band: LightnessBand,
  harmony: HarmonyKind,
  hues: readonly number[],
  roleIndex: number,
  rng: Xoshiro128StarStar,
): OklchColor {
  const [lMin, lMax] = BAND_RANGES[band];
  const l = lerpRange(rng, lMin, lMax);
  const isSmallArea = role === 'accent' || role === 'trim';
  const baseHue = hues[roleIndex % hues.length];
  const hue = normalizeHue(baseHue + lerpRange(rng, -8, 8));

  if (band === 'veryLight') {
    // Crisp white / warm ivory / cool silver metal.
    const c = rng.chance(0.75) ? lerpRange(rng, 0.002, 0.015) : lerpRange(rng, 0.015, 0.035);
    const metalHue = rng.chance(0.5) ? lerpRange(rng, 75, 100) : hue;
    return { l, c, h: metalHue };
  }

  if (band === 'veryDark') {
    // Give dark field/secondary roles stronger chroma (deep indigo, pine, burgundy) so hues
    // remain distinct in OKLab, reserving near-neutral obsidian/ink for motif/accent/trim.
    if (role === 'field' || role === 'secondary') {
      return {
        l: lerpRange(rng, 0.17, 0.21),
        c: lerpRange(rng, 0.06, 0.13),
        h: hue,
      };
    }
    const c = rng.chance(0.4) ? lerpRange(rng, 0.008, 0.03) : lerpRange(rng, 0.04, 0.10);
    return { l, c, h: hue };
  }

  if (band === 'lightMid') {
    // Golds/ambers reach high saturation around H ~ 78..102; keep field across the full hue wheel
    // while allowing metals/accents to favor heraldic gold more often.
    const isGoldHue = rng.chance(role === 'field' ? 0.18 : 0.38);
    const selectedHue = isGoldHue ? lerpRange(rng, 78, 102) : hue;
    const minC = isSmallArea ? 0.12 : 0.10;
    const maxC = harmony === 'analogous' && !isSmallArea ? 0.16 : isSmallArea ? 0.22 : 0.20;
    return { l, c: lerpRange(rng, minC, maxC), h: selectedHue };
  }

  // deep, darkMid, and mid chromatic tinctures.
  const minC = harmony === 'analogous' && !isSmallArea ? 0.10 : 0.12;
  const maxC = isSmallArea ? 0.23 : harmony === 'analogous' ? 0.17 : 0.21;
  return { l, c: lerpRange(rng, minC, maxC), h: hue };
}

function hasComfortableSpread(
  palette: V4Palette,
  roles: readonly V4ColorRole[],
): boolean {
  const labs = roles.map((r) => hexToOklab(palette[r]!));
  for (let i = 0; i < labs.length; i++) {
    for (let j = i + 1; j < labs.length; j++) {
      if (oklabDistance(labs[i], labs[j]) < SOFT_PAIR_OKLAB_DISTANCE) {
        return false;
      }
    }
  }
  return true;
}

function sampleCandidatePalette(
  roles: readonly V4ColorRole[],
  request: V4PaletteRequest,
  rng: Xoshiro128StarStar,
): V4Palette {
  const harmonyRoll = rng.nextFloat();
  const harmony: HarmonyKind =
    harmonyRoll < 0.28
      ? 'analogous'
      : harmonyRoll < 0.54
        ? 'complementary'
        : harmonyRoll < 0.78
          ? 'split-complementary'
          : 'triadic';

  const fieldIsDark = rng.chance(0.55);
  const hues = sampleHarmonyHues(harmony, rng);
  const bands = pickInitialBands(roles, request, fieldIsDark, rng);

  const mutable: Partial<Record<V4ColorRole, string>> = {};
  for (let i = 0; i < roles.length; i++) {
    const role = roles[i];
    const oklch = sampleRoleColorInOklch(role, bands.get(role)!, harmony, hues, i, rng);
    mutable[role] = oklchToHex(oklch);
  }
  return mutable;
}

function buildPermutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  const result: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const sub of buildPermutations(rest)) {
      result.push([items[i], ...sub]);
    }
  }
  return result;
}

function scoreCandidatePalette(
  palette: V4Palette,
  roles: readonly V4ColorRole[],
  request: V4PaletteRequest,
): number {
  const roleSet = new Set(roles);
  const hexes = new Set(roles.map((r) => palette[r]!));
  let score = hexes.size * 1000;

  for (const [a, b] of request.focalPairs) {
    if (a === b || !roleSet.has(a) || !roleSet.has(b)) continue;
    const cr = contrastRatio(palette[a]!, palette[b]!);
    score += cr >= MIN_FOCAL_CONTRAST ? 100 : cr * 10;
  }

  for (const [a, b] of request.neighbors) {
    if (a === b || !roleSet.has(a) || !roleSet.has(b)) continue;
    const cr = contrastRatio(palette[a]!, palette[b]!);
    const de = oklabDistance(hexToOklab(palette[a]!), hexToOklab(palette[b]!));
    score += cr >= MIN_NEIGHBOR_CONTRAST && de >= MIN_NEIGHBOR_OKLAB_DISTANCE ? 20 : cr + de * 10;
  }

  return score;
}

function resolveVerifiedFallback(
  roles: readonly V4ColorRole[],
  request: V4PaletteRequest,
): V4Palette {
  if (roles.length === 0) return {};
  if (roles.length === 1) {
    return { [roles[0]]: oklchToHex({ l: 0.25, c: 0.11, h: 256 }) };
  }

  const count = Math.min(5, Math.max(2, roles.length)) as V4ColorCount;
  const fallbackSets = FALLBACK_OKLCH_SETS[count];

  let bestPalette: V4Palette | null = null;
  let bestScore = -1;

  for (const oklchList of fallbackSets) {
    const hexList = oklchList.map(oklchToHex);
    const permutations = buildPermutations(hexList);

    for (const perm of permutations) {
      const candidate: Partial<Record<V4ColorRole, string>> = {};
      for (let i = 0; i < roles.length; i++) {
        candidate[roles[i]] = perm[i];
      }

      if (isValidV4Palette(candidate, request)) {
        return candidate;
      }

      const score = scoreCandidatePalette(candidate, roles, request);
      if (score > bestScore) {
        bestScore = score;
        bestPalette = candidate;
      }
    }
  }

  return bestPalette!;
}

/**
 * Generates a deterministic v4 palette in OKLCH, converts each role to sRGB
 * `#rrggbb`, validates post-rounding contrast and neighbor separation, and
 * falls back to a verified role-count-matched palette if retries are exhausted.
 */
export function createV4Palette(
  request: V4PaletteRequest,
  rng: Xoshiro128StarStar,
): V4Palette {
  const roles = deduplicateRoles(request.roles);
  if (roles.length === 0) {
    return {};
  }

  if (roles.length === 1) {
    const h = rng.nextFloat() * 360;
    const isDark = rng.chance(0.55);
    const l = isDark ? lerpRange(rng, 0.24, 0.44) : lerpRange(rng, 0.52, 0.84);
    const c = lerpRange(rng, 0.11, 0.20);
    return { [roles[0]]: oklchToHex({ l, c, h }) };
  }

  for (let attempt = 0; attempt < MAX_SAMPLING_ATTEMPTS; attempt++) {
    const candidate = sampleCandidatePalette(roles, request, rng);
    if (!isValidV4Palette(candidate, request)) {
      continue;
    }
    if (attempt < STRICT_SOFT_ATTEMPTS && !hasComfortableSpread(candidate, roles)) {
      continue;
    }
    return candidate;
  }

  return resolveVerifiedFallback(roles, request);
}
