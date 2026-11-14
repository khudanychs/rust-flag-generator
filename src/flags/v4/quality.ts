import type { Box, FlagDesign, Point, SymbolId } from '../types.ts';

export const V4_SIGNATURE_GRID_COLS = 24;
export const V4_SIGNATURE_GRID_ROWS = 16;

// Canonical 3:2 aspect weighting for motif box geometry comparison.
const CANONICAL_ASPECT_RATIO = 1.5;

// Threshold separating near-duplicate flags (minor color tint / proportion tweaks)
// from genuinely distinct designs (different structure, motif, or distinct palette).
export const V4_VISUAL_SIMILARITY_THRESHOLD = 0.11;

export type V4VisualSignature = Readonly<{
  fieldSamples: readonly string[];
  motifs: readonly Readonly<{ id: SymbolId; box: Box; fill: string }>[];
}>;

type Rgba = readonly [r: number, g: number, b: number, a: number];
type OkLab = readonly [L: number, a: number, b: number];

const NAMED_CSS_COLORS: Readonly<Record<string, Rgba>> = {
  black: [0, 0, 0, 1],
  white: [255, 255, 255, 1],
  red: [255, 0, 0, 1],
  green: [0, 128, 0, 1],
  blue: [0, 0, 255, 1],
  yellow: [255, 255, 0, 1],
  cyan: [0, 255, 255, 1],
  aqua: [0, 255, 255, 1],
  magenta: [255, 0, 255, 1],
  fuchsia: [255, 0, 255, 1],
  silver: [192, 192, 192, 1],
  gray: [128, 128, 128, 1],
  grey: [128, 128, 128, 1],
  maroon: [128, 0, 0, 1],
  olive: [128, 128, 0, 1],
  lime: [0, 255, 0, 1],
  teal: [0, 128, 128, 1],
  navy: [0, 0, 128, 1],
  purple: [128, 0, 128, 1],
  orange: [255, 165, 0, 1],
  gold: [255, 215, 0, 1],
  crimson: [220, 20, 60, 1],
  indigo: [75, 0, 130, 1],
  violet: [238, 130, 238, 1],
  coral: [255, 127, 80, 1],
  salmon: [250, 128, 114, 1],
  ivory: [255, 255, 240, 1],
  beige: [245, 245, 220, 1],
  khaki: [240, 230, 140, 1],
  tan: [210, 180, 140, 1],
  brown: [165, 42, 42, 1],
  pink: [255, 192, 203, 1],
  transparent: [0, 0, 0, 0],
  none: [0, 0, 0, 0],
};

const MAX_COLOR_CACHE_ENTRIES = 4096;
const rgbaCache = new Map<string, Rgba>();
const oklabCache = new Map<string, OkLab>();
const signatureLabCache = new WeakMap<V4VisualSignature, Float64Array>();

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clampByte(value: number): number {
  const rounded = Math.round(value);
  return rounded < 0 ? 0 : rounded > 255 ? 255 : rounded;
}

function roundCoord(value: number): number {
  const rounded = Math.round(value * 1e4) / 1e4;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function parsePercentageOrNumber(token: string, maxIfNumber: number): number | null {
  const trimmed = token.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.endsWith('%')) {
    const pct = Number(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? (pct / 100) * maxIfNumber : null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function parseAlphaToken(token: string): number | null {
  const alpha = parsePercentageOrNumber(token, 1);
  return alpha === null ? null : clamp01(alpha);
}

function parseAngleDegrees(token: string): number | null {
  const trimmed = token.trim().toLowerCase();
  if (trimmed.endsWith('deg')) {
    const val = Number(trimmed.slice(0, -3));
    return Number.isFinite(val) ? val : null;
  }
  if (trimmed.endsWith('rad')) {
    const val = Number(trimmed.slice(0, -3));
    return Number.isFinite(val) ? (val * 180) / Math.PI : null;
  }
  if (trimmed.endsWith('grad')) {
    const val = Number(trimmed.slice(0, -4));
    return Number.isFinite(val) ? val * 0.9 : null;
  }
  if (trimmed.endsWith('turn')) {
    const val = Number(trimmed.slice(0, -4));
    return Number.isFinite(val) ? val * 360 : null;
  }
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

function hslToRgb(hDeg: number, sPct: number, lPct: number): readonly [number, number, number] {
  const h = ((hDeg % 360) + 360) % 360;
  const s = clamp01(sPct / 100);
  const l = clamp01(lPct / 100);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (h < 60) {
    r1 = c;
    g1 = x;
  } else if (h < 120) {
    r1 = x;
    g1 = c;
  } else if (h < 180) {
    g1 = c;
    b1 = x;
  } else if (h < 240) {
    g1 = x;
    b1 = c;
  } else if (h < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  return [clampByte((r1 + m) * 255), clampByte((g1 + m) * 255), clampByte((b1 + m) * 255)];
}

function linearToSrgbByte(linear: number): number {
  const clamped = clamp01(linear);
  const srgb =
    clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return clampByte(srgb * 255);
}

function oklabToRgb(L: number, a: number, b: number): readonly [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return [linearToSrgbByte(lr), linearToSrgbByte(lg), linearToSrgbByte(lb)];
}

function parseCssColor(raw: string): Rgba {
  const key = raw.trim().toLowerCase();
  const cached = rgbaCache.get(key);
  if (cached) return cached;

  let parsed: Rgba | null = null;

  if (key in NAMED_CSS_COLORS) {
    parsed = NAMED_CSS_COLORS[key];
  } else if (key.startsWith('#')) {
    if (/^#[0-9a-f]{6}$/.test(key)) {
      parsed = [
        parseInt(key.slice(1, 3), 16),
        parseInt(key.slice(3, 5), 16),
        parseInt(key.slice(5, 7), 16),
        1,
      ];
    } else if (/^#[0-9a-f]{3}$/.test(key)) {
      parsed = [
        parseInt(key[1] + key[1], 16),
        parseInt(key[2] + key[2], 16),
        parseInt(key[3] + key[3], 16),
        1,
      ];
    } else if (/^#[0-9a-f]{8}$/.test(key)) {
      parsed = [
        parseInt(key.slice(1, 3), 16),
        parseInt(key.slice(3, 5), 16),
        parseInt(key.slice(5, 7), 16),
        parseInt(key.slice(7, 9), 16) / 255,
      ];
    } else if (/^#[0-9a-f]{4}$/.test(key)) {
      parsed = [
        parseInt(key[1] + key[1], 16),
        parseInt(key[2] + key[2], 16),
        parseInt(key[3] + key[3], 16),
        parseInt(key[4] + key[4], 16) / 255,
      ];
    }
  } else {
    const fnMatch = /^([a-z-]+)\((.*)\)$/.exec(key);
    if (fnMatch) {
      const fn = fnMatch[1];
      const body = fnMatch[2].trim();
      const slashIdx = body.lastIndexOf('/');
      const mainPart = (slashIdx === -1 ? body : body.slice(0, slashIdx)).trim();
      const alphaPart = slashIdx === -1 ? null : body.slice(slashIdx + 1).trim();
      const parts = mainPart.includes(',')
        ? mainPart.split(',').map((s) => s.trim())
        : mainPart.split(/\s+/);

      if ((fn === 'rgb' || fn === 'rgba') && (parts.length === 3 || parts.length === 4)) {
        const r = parsePercentageOrNumber(parts[0], 255);
        const g = parsePercentageOrNumber(parts[1], 255);
        const b = parsePercentageOrNumber(parts[2], 255);
        const a =
          alphaPart !== null
            ? parseAlphaToken(alphaPart)
            : parts.length === 4
              ? parseAlphaToken(parts[3])
              : 1;
        if (r !== null && g !== null && b !== null && a !== null) {
          parsed = [clampByte(r), clampByte(g), clampByte(b), a];
        }
      } else if ((fn === 'hsl' || fn === 'hsla') && (parts.length === 3 || parts.length === 4)) {
        const h = parseAngleDegrees(parts[0]);
        const s = parsePercentageOrNumber(parts[1], 100);
        const l = parsePercentageOrNumber(parts[2], 100);
        const a =
          alphaPart !== null
            ? parseAlphaToken(alphaPart)
            : parts.length === 4
              ? parseAlphaToken(parts[3])
              : 1;
        if (h !== null && s !== null && l !== null && a !== null) {
          const [r, g, b] = hslToRgb(h, s, l);
          parsed = [r, g, b, a];
        }
      } else if (fn === 'oklab' && parts.length === 3) {
        const L = parsePercentageOrNumber(parts[0], 1);
        const aVal = parsePercentageOrNumber(parts[1], 0.4);
        const bVal = parsePercentageOrNumber(parts[2], 0.4);
        const alpha = alphaPart !== null ? parseAlphaToken(alphaPart) : 1;
        if (L !== null && aVal !== null && bVal !== null && alpha !== null) {
          const [r, g, b] = oklabToRgb(L, aVal, bVal);
          parsed = [r, g, b, alpha];
        }
      } else if (fn === 'oklch' && parts.length === 3) {
        const L = parsePercentageOrNumber(parts[0], 1);
        const C = parsePercentageOrNumber(parts[1], 0.4);
        const hDeg = parseAngleDegrees(parts[2]);
        const alpha = alphaPart !== null ? parseAlphaToken(alphaPart) : 1;
        if (L !== null && C !== null && hDeg !== null && alpha !== null) {
          const hRad = (hDeg * Math.PI) / 180;
          const [r, g, b] = oklabToRgb(L, C * Math.cos(hRad), C * Math.sin(hRad));
          parsed = [r, g, b, alpha];
        }
      }
    }
  }

  if (!parsed) {
    throw new Error(`Unsupported CSS color in FlagDesign: "${raw}"`);
  }

  if (rgbaCache.size >= MAX_COLOR_CACHE_ENTRIES) {
    rgbaCache.clear();
  }
  rgbaCache.set(key, parsed);
  return parsed;
}

function formatHex([r, g, b, a]: Rgba): string {
  if (a <= 0) return 'transparent';
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  if (a >= 1) {
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }
  return `#${toHex(r)}${toHex(g)}${toHex(b)}${toHex(a * 255)}`;
}

function normalizeColorString(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) {
    return trimmed;
  }
  return formatHex(parseCssColor(trimmed));
}

function srgbByteToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function colorToOklab(color: string): OkLab {
  const key = color.trim().toLowerCase();
  const cached = oklabCache.get(key);
  if (cached) return cached;

  const [r, g, b, a] = parseCssColor(key);
  // Premultiply over neutral white if translucent; transparent maps to [0, 0, 0].
  let lab: OkLab;
  if (a <= 0) {
    lab = [0, 0, 0];
  } else {
    const lr = srgbByteToLinear(r);
    const lg = srgbByteToLinear(g);
    const lb = srgbByteToLinear(b);

    const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
    const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
    const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

    const l_ = Math.cbrt(l);
    const m_ = Math.cbrt(m);
    const s_ = Math.cbrt(s);

    lab = [
      0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
      1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
      0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
    ];
  }

  if (oklabCache.size >= MAX_COLOR_CACHE_ENTRIES) {
    oklabCache.clear();
  }
  oklabCache.set(key, lab);
  return lab;
}

/**
 * Computes perceptual Euclidean distance in OKLab color space between two CSS colors.
 */
export function oklabDistance(colorA: string, colorB: string): number {
  if (colorA === colorB) return 0;
  const normA = normalizeColorString(colorA);
  const normB = normalizeColorString(colorB);
  if (normA === normB) return 0;
  if (normA === 'transparent' || normB === 'transparent') {
    return 1;
  }
  const [L1, a1, b1] = colorToOklab(normA);
  const [L2, a2, b2] = colorToOklab(normB);
  const dist = Math.hypot(L1 - L2, a1 - a2, b1 - b2);
  return dist > 0 ? dist : 1e-6;
}

function getSignatureLabBuffer(sig: V4VisualSignature): Float64Array {
  const cached = signatureLabCache.get(sig);
  if (cached && cached.length === sig.fieldSamples.length * 4) {
    return cached;
  }
  const buf = new Float64Array(sig.fieldSamples.length * 4);
  for (let i = 0; i < sig.fieldSamples.length; i++) {
    const norm = normalizeColorString(sig.fieldSamples[i]);
    const offset = i * 4;
    if (norm === 'transparent') {
      buf[offset] = 0;
      buf[offset + 1] = 0;
      buf[offset + 2] = 0;
      buf[offset + 3] = 0;
    } else {
      const [L, a, b] = colorToOklab(norm);
      buf[offset] = L;
      buf[offset + 1] = a;
      buf[offset + 2] = b;
      buf[offset + 3] = 1;
    }
  }
  signatureLabCache.set(sig, buf);
  return buf;
}

function pointInPolygon(px: number, py: number, points: readonly Point[]): boolean {
  if (points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const dx = xj - xi;
    const dy = yj - yi;
    const cross = (px - xi) * dy - (py - yi) * dx;
    if (Math.abs(cross) <= 1e-9) {
      const minX = Math.min(xi, xj) - 1e-9;
      const maxX = Math.max(xi, xj) + 1e-9;
      const minY = Math.min(yi, yj) - 1e-9;
      const maxY = Math.max(yi, yj) + 1e-9;
      if (px >= minX && px <= maxX && py >= minY && py <= maxY) {
        return true;
      }
    }
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

type PreparedFieldLayer =
  | { kind: 'rect'; x0: number; y0: number; x1: number; y1: number; rgba: Rgba; hex: string }
  | {
      kind: 'polygon';
      points: readonly Point[];
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
      rgba: Rgba;
      hex: string;
    }
  | { kind: 'circle'; cx: number; cy: number; rSq: number; rgba: Rgba; hex: string };

function hitsFieldLayer(layer: PreparedFieldLayer, px: number, py: number): boolean {
  switch (layer.kind) {
    case 'rect':
      return px >= layer.x0 && px <= layer.x1 && py >= layer.y0 && py <= layer.y1;
    case 'circle': {
      const dx = px - layer.cx;
      const dy = py - layer.cy;
      return dx * dx + dy * dy <= layer.rSq;
    }
    case 'polygon':
      if (px < layer.minX || px > layer.maxX || py < layer.minY || py > layer.maxY) {
        return false;
      }
      return pointInPolygon(px, py, layer.points);
  }
}

function samplePointColor(
  preparedLayers: readonly PreparedFieldLayer[],
  px: number,
  py: number,
): string {
  // Walk top-to-bottom. Most flag layers are opaque, so the first opaque hit wins immediately.
  let translucent: Rgba[] | null = null;

  for (let i = preparedLayers.length - 1; i >= 0; i--) {
    const layer = preparedLayers[i];
    if (!hitsFieldLayer(layer, px, py)) continue;
    const [, , , alpha] = layer.rgba;
    if (alpha <= 0) continue;

    if (alpha >= 1) {
      if (!translucent) {
        return layer.hex;
      }
      // Composite translucent stack from bottommost (just above this opaque layer) to topmost.
      let [r, g, b] = layer.rgba;
      for (let t = translucent.length - 1; t >= 0; t--) {
        const [tr, tg, tb, ta] = translucent[t];
        r = tr * ta + r * (1 - ta);
        g = tg * ta + g * (1 - ta);
        b = tb * ta + b * (1 - ta);
      }
      return formatHex([r, g, b, 1]);
    }

    if (!translucent) {
      translucent = [layer.rgba];
    } else {
      translucent.push(layer.rgba);
    }
  }

  if (!translucent) {
    return 'transparent';
  }
  let r = 0;
  let g = 0;
  let b = 0;
  let totalAlpha = 0;
  for (let t = translucent.length - 1; t >= 0; t--) {
    const [tr, tg, tb, ta] = translucent[t];
    r = tr * ta + r * (1 - ta);
    g = tg * ta + g * (1 - ta);
    b = tb * ta + b * (1 - ta);
    totalAlpha = ta + totalAlpha * (1 - ta);
  }
  return totalAlpha <= 0
    ? 'transparent'
    : formatHex([r / totalAlpha, g / totalAlpha, b / totalAlpha, totalAlpha]);
}

function prepareFieldLayers(design: FlagDesign): PreparedFieldLayer[] {
  const { width, height } = design.size;
  const prepared: PreparedFieldLayer[] = [];

  for (const layer of design.layers) {
    if (layer.kind === 'symbol') continue;
    const rgba = parseCssColor(layer.fill);
    if (rgba[3] <= 0) continue;
    const hex = formatHex(rgba);

    // If a full-bleed opaque rect completely covers the flag, earlier layers are occluded.
    if (
      layer.kind === 'rect' &&
      rgba[3] >= 1 &&
      layer.box.x <= 0 &&
      layer.box.y <= 0 &&
      layer.box.x + layer.box.width >= width &&
      layer.box.y + layer.box.height >= height
    ) {
      prepared.length = 0;
    }

    switch (layer.kind) {
      case 'rect':
        prepared.push({
          kind: 'rect',
          x0: layer.box.x,
          y0: layer.box.y,
          x1: layer.box.x + layer.box.width,
          y1: layer.box.y + layer.box.height,
          rgba,
          hex,
        });
        break;
      case 'circle':
        prepared.push({
          kind: 'circle',
          cx: layer.center[0],
          cy: layer.center[1],
          rSq: layer.radius * layer.radius,
          rgba,
          hex,
        });
        break;
      case 'polygon': {
        if (layer.points.length < 3) break;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const [x, y] of layer.points) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
        prepared.push({
          kind: 'polygon',
          points: layer.points,
          minX: minX - 1e-9,
          minY: minY - 1e-9,
          maxX: maxX + 1e-9,
          maxY: maxY + 1e-9,
          rgba,
          hex,
        });
        break;
      }
    }
  }

  return prepared;
}

/**
 * Extracts a normalized canonical visual signature for a v3 or v4 FlagDesign.
 * Field layers (`rect`, `polygon`, `circle`) are sampled on a regular 24x16 grid
 * across `design.size`, and `symbol` layers are normalized into `[0, 1]` boxes.
 */
export function createVisualSignature(design: FlagDesign): V4VisualSignature {
  const { width, height } = design.size;
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new RangeError(`FlagDesign size must be positive finite numbers, got ${width}x${height}`);
  }

  const preparedFieldLayers = prepareFieldLayers(design);
  const fieldSamples: string[] = new Array(V4_SIGNATURE_GRID_COLS * V4_SIGNATURE_GRID_ROWS);

  for (let row = 0; row < V4_SIGNATURE_GRID_ROWS; row++) {
    const py = ((row + 0.5) / V4_SIGNATURE_GRID_ROWS) * height;
    const rowOffset = row * V4_SIGNATURE_GRID_COLS;
    for (let col = 0; col < V4_SIGNATURE_GRID_COLS; col++) {
      const px = ((col + 0.5) / V4_SIGNATURE_GRID_COLS) * width;
      fieldSamples[rowOffset + col] = samplePointColor(preparedFieldLayers, px, py);
    }
  }

  const motifs: Readonly<{ id: SymbolId; box: Box; fill: string }>[] = [];
  for (const layer of design.layers) {
    if (layer.kind !== 'symbol') continue;
    motifs.push({
      id: layer.id,
      box: {
        x: roundCoord(layer.box.x / width),
        y: roundCoord(layer.box.y / height),
        width: roundCoord(layer.box.width / width),
        height: roundCoord(layer.box.height / height),
      },
      fill: normalizeColorString(layer.fill),
    });
  }

  return { fieldSamples, motifs };
}

type MotifSignatureEntry = V4VisualSignature['motifs'][number];

function motifPairDistance(a: MotifSignatureEntry, b: MotifSignatureEntry): number {
  const idCost = a.id === b.id ? 0 : 0.25;
  const colorCost = oklabDistance(a.fill, b.fill);

  const cxA = (a.box.x + a.box.width * 0.5) * CANONICAL_ASPECT_RATIO;
  const cyA = a.box.y + a.box.height * 0.5;
  const cxB = (b.box.x + b.box.width * 0.5) * CANONICAL_ASPECT_RATIO;
  const cyB = b.box.y + b.box.height * 0.5;

  const centerDiff = Math.hypot(cxA - cxB, cyA - cyB);
  const sizeDiff = Math.hypot(
    (a.box.width - b.box.width) * CANONICAL_ASPECT_RATIO,
    a.box.height - b.box.height,
  );
  const boxCost = centerDiff + sizeDiff;

  return idCost + 0.6 * colorCost + 0.6 * boxCost;
}

function minCostMotifMatching(
  small: readonly MotifSignatureEntry[],
  large: readonly MotifSignatureEntry[],
): number {
  const k = small.length;
  const n = large.length;
  const used = new Array<boolean>(n).fill(false);
  let best = Infinity;

  function search(idx: number, acc: number): void {
    if (acc >= best) return;
    if (idx === k) {
      best = acc;
      return;
    }
    for (let j = 0; j < n; j++) {
      if (used[j]) continue;
      used[j] = true;
      search(idx + 1, acc + motifPairDistance(small[idx], large[j]));
      used[j] = false;
    }
  }

  search(0, 0);
  return best;
}

function greedyMotifMatching(
  small: readonly MotifSignatureEntry[],
  large: readonly MotifSignatureEntry[],
): number {
  const pairs: { i: number; j: number; cost: number }[] = [];
  for (let i = 0; i < small.length; i++) {
    for (let j = 0; j < large.length; j++) {
      pairs.push({ i, j, cost: motifPairDistance(small[i], large[j]) });
    }
  }
  pairs.sort((p, q) => p.cost - q.cost);
  const usedSmall = new Set<number>();
  const usedLarge = new Set<number>();
  let total = 0;
  for (const pair of pairs) {
    if (usedSmall.has(pair.i) || usedLarge.has(pair.j)) continue;
    usedSmall.add(pair.i);
    usedLarge.add(pair.j);
    total += pair.cost;
    if (usedSmall.size === small.length) break;
  }
  return total;
}

function computeMotifDistance(
  aMotifs: readonly MotifSignatureEntry[],
  bMotifs: readonly MotifSignatureEntry[],
): number {
  const m = aMotifs.length;
  const n = bMotifs.length;
  if (m === 0 && n === 0) return 0;

  const maxCount = Math.max(m, n);
  const unmatchedPenalty = Math.abs(m - n) * 0.35;
  if (m === 0 || n === 0) {
    return unmatchedPenalty / maxCount;
  }

  const small = m <= n ? aMotifs : bMotifs;
  const large = m <= n ? bMotifs : aMotifs;
  const matchedSum =
    large.length <= 5 ? minCostMotifMatching(small, large) : greedyMotifMatching(small, large);

  return (matchedSum + unmatchedPenalty) / maxCount;
}

/**
 * Measures visual distance between two V4VisualSignatures by combining
 * OKLab perceptual color distance over the field grid with normalized motif layout distance.
 * Returns `0` exclusively for identical visual signatures.
 */
export function compareV4Visuals(a: V4VisualSignature, b: V4VisualSignature): number {
  const sampleCount = a.fieldSamples.length;
  if (sampleCount === 0 || sampleCount !== b.fieldSamples.length) {
    throw new RangeError(
      `V4VisualSignature sample lengths must match and be non-empty (${a.fieldSamples.length} vs ${b.fieldSamples.length})`,
    );
  }

  const bufA = getSignatureLabBuffer(a);
  const bufB = getSignatureLabBuffer(b);

  let sumDist = 0;
  let sumDistSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const offset = i * 4;
    const opA = bufA[offset + 3];
    const opB = bufB[offset + 3];
    if (opA !== opB) {
      sumDist += 1;
      sumDistSq += 1;
      continue;
    }
    if (opA === 0) continue;

    const dL = bufA[offset] - bufB[offset];
    const da = bufA[offset + 1] - bufB[offset + 1];
    const db = bufA[offset + 2] - bufB[offset + 2];
    if (dL === 0 && da === 0 && db === 0) continue;

    const distSq = dL * dL + da * da + db * db;
    const d = distSq > 0 ? Math.sqrt(distSq) : 1e-6;
    sumDist += d;
    sumDistSq += distSq;
  }

  const fieldDist =
    sumDist === 0
      ? 0
      : 0.5 * (sumDist / sampleCount) + 0.5 * Math.sqrt(sumDistSq / sampleCount);
  const motifDist = computeMotifDistance(a.motifs, b.motifs);
  return fieldDist + motifDist;
}

/**
 * Returns true when two visual signatures are near-duplicates or close visual matches.
 */
export function areV4VisualsSimilar(a: V4VisualSignature, b: V4VisualSignature): boolean {
  return compareV4Visuals(a, b) < V4_VISUAL_SIMILARITY_THRESHOLD;
}
