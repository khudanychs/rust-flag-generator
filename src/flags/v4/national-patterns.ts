import type { SymbolId } from '../types.ts';
import {
  V4_SIGNATURE_GRID_COLS,
  V4_SIGNATURE_GRID_ROWS,
  oklabDistance,
  type V4VisualSignature,
} from './quality.ts';

// Perceptual OKLab tolerance for matching documented national flag colors.
// Small enough to separate distinct hues (e.g. navy vs sky blue, red vs orange)
// while catching close vexillological shade variants.
const NATIONAL_COLOR_TOLERANCE = 0.11;

// Maximum OKLab spread allowed within a single uniform stripe/band row or column.
const BAND_UNIFORMITY_TOLERANCE = 0.05;

function matchesNationalColor(sample: string, expected: string): boolean {
  if (oklabDistance(sample, expected) <= NATIONAL_COLOR_TOLERANCE) {
    return true;
  }
  // Near-black shades (e.g. #111111, #111827) read visually as black despite OKLab's
  // steep cube-root L slope near zero.
  if (expected === '#000000' && oklabDistance(sample, '#111111') <= 0.06) {
    return true;
  }
  return false;
}

type NationalPattern =
  | Readonly<{
      kind: 'h-bands';
      name: string;
      colors: readonly string[];
      splits: readonly number[];
      splitTolerance: number;
    }>
  | Readonly<{
      kind: 'v-bands';
      name: string;
      colors: readonly string[];
      splits: readonly number[];
      splitTolerance: number;
    }>
  | Readonly<{
      kind: 'cross';
      name: string;
      field: string;
      cross: string;
      fimbriation?: string;
      xCenterRange: readonly [min: number, max: number];
      yCenterRange: readonly [min: number, max: number];
      armWidthRange: readonly [min: number, max: number];
    }>
  | Readonly<{
      kind: 'disc';
      name: string;
      field: string;
      disc: string;
      xCenterRange: readonly [min: number, max: number];
      yCenterRange: readonly [min: number, max: number];
      areaFractionRange: readonly [min: number, max: number];
    }>
  | Readonly<{
      kind: 'saltire';
      name: string;
      topBottom: string;
      hoistFly: string;
      saltire: string;
    }>
  | Readonly<{
      kind: 'hoist-triangle';
      name: string;
      top: string;
      bottom: string;
      triangle: string;
      depthRange: readonly [min: number, max: number];
    }>
  | Readonly<{
      kind: 'center-motif';
      name: string;
      field: string;
      motifId: SymbolId;
      motifColor: string;
    }>;

const EQUAL_2: readonly [number, number] = [0.5, 0.5];
const EQUAL_3: readonly [number, number, number] = [1 / 3, 1 / 3, 1 / 3];
const THAI_5: readonly [number, number, number, number, number] = [
  1 / 6,
  1 / 6,
  2 / 6,
  1 / 6,
  1 / 6,
];
const BOTSWANA_5: readonly [number, number, number, number, number] = [
  9 / 24,
  1 / 24,
  4 / 24,
  1 / 24,
  9 / 24,
];

/**
 * Documented sovereign national flag pattern catalog covering bicolors, tricolors,
 * 5-band flags, Nordic and centered crosses, discs, saltires, hoist triangles, and
 * single-emblem solid-field flags with structural proportion tolerances.
 */
const NATIONAL_PATTERNS: readonly NationalPattern[] = [
  // Horizontal bicolors (1:1)
  { kind: 'h-bands', name: 'Poland', colors: ['#ffffff', '#dc143c'], splits: EQUAL_2, splitTolerance: 0.09 },
  { kind: 'h-bands', name: 'Indonesia/Monaco', colors: ['#ce1126', '#ffffff'], splits: EQUAL_2, splitTolerance: 0.09 },
  { kind: 'h-bands', name: 'Ukraine', colors: ['#0057b7', '#ffd700'], splits: EQUAL_2, splitTolerance: 0.09 },

  // Horizontal tricolors (1:1:1)
  { kind: 'h-bands', name: 'Germany', colors: ['#000000', '#dd0000', '#ffce00'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Netherlands', colors: ['#ae1c28', '#ffffff', '#21468b'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Luxembourg', colors: ['#ef3340', '#ffffff', '#00a3e0'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Russia', colors: ['#ffffff', '#0039a6', '#d52b1e'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Bulgaria', colors: ['#ffffff', '#00966e', '#d62612'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Hungary', colors: ['#ce2939', '#ffffff', '#477050'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Austria', colors: ['#ed2939', '#ffffff', '#ed2939'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Estonia', colors: ['#0072ce', '#000000', '#ffffff'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Lithuania', colors: ['#fdb913', '#006a44', '#c1272d'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Armenia', colors: ['#d90012', '#0033a0', '#f2a800'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Gabon', colors: ['#009e60', '#fcd116', '#3a75c4'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Sierra Leone', colors: ['#1eb53a', '#ffffff', '#0072c6'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Yemen', colors: ['#ce1126', '#ffffff', '#000000'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Bolivia', colors: ['#d52b1e', '#f9e300', '#007934'], splits: EQUAL_3, splitTolerance: 0.08 },

  // Unequal horizontal tricolors
  { kind: 'h-bands', name: 'Colombia', colors: ['#fcd116', '#003893', '#ce1126'], splits: [0.5, 0.25, 0.25], splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Latvia', colors: ['#9e3039', '#ffffff', '#9e3039'], splits: [0.4, 0.2, 0.4], splitTolerance: 0.07 },
  { kind: 'h-bands', name: 'Spain (civil)', colors: ['#aa151b', '#f1bf00', '#aa151b'], splits: [0.25, 0.5, 0.25], splitTolerance: 0.08 },

  // Horizontal 5-band patterns
  { kind: 'h-bands', name: 'Thailand', colors: ['#a51931', '#f4f5f8', '#2d2a4a', '#f4f5f8', '#a51931'], splits: THAI_5, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Costa Rica', colors: ['#002b7f', '#ffffff', '#ce1126', '#ffffff', '#002b7f'], splits: THAI_5, splitTolerance: 0.08 },
  { kind: 'h-bands', name: 'Botswana', colors: ['#6da9d2', '#ffffff', '#000000', '#ffffff', '#6da9d2'], splits: BOTSWANA_5, splitTolerance: 0.09 },

  // Vertical tricolors (1:1:1)
  { kind: 'v-bands', name: 'France', colors: ['#002395', '#ffffff', '#ed2939'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'v-bands', name: 'Italy', colors: ['#009246', '#ffffff', '#ce2b37'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'v-bands', name: 'Belgium', colors: ['#000000', '#fae042', '#ed2939'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'v-bands', name: 'Ireland', colors: ['#169b62', '#ffffff', '#ff883e'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'v-bands', name: 'Ivory Coast', colors: ['#f77f00', '#ffffff', '#009e60'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'v-bands', name: 'Romania/Chad', colors: ['#002b7f', '#fcd116', '#ce1126'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'v-bands', name: 'Mali', colors: ['#14b53a', '#fcd116', '#ce1126'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'v-bands', name: 'Guinea', colors: ['#ce1126', '#fcd116', '#009460'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'v-bands', name: 'Nigeria', colors: ['#008751', '#ffffff', '#008751'], splits: EQUAL_3, splitTolerance: 0.08 },
  { kind: 'v-bands', name: 'Peru', colors: ['#d91023', '#ffffff', '#d91023'], splits: EQUAL_3, splitTolerance: 0.08 },

  // Nordic crosses (hoist-offset vertical arm)
  {
    kind: 'cross',
    name: 'Denmark',
    field: '#c8102e',
    cross: '#ffffff',
    xCenterRange: [0.25, 0.44],
    yCenterRange: [0.4, 0.6],
    armWidthRange: [0.1, 0.34],
  },
  {
    kind: 'cross',
    name: 'Sweden',
    field: '#006aa7',
    cross: '#fecc02',
    xCenterRange: [0.25, 0.44],
    yCenterRange: [0.4, 0.6],
    armWidthRange: [0.1, 0.34],
  },
  {
    kind: 'cross',
    name: 'Finland',
    field: '#ffffff',
    cross: '#002f6c',
    xCenterRange: [0.25, 0.44],
    yCenterRange: [0.4, 0.6],
    armWidthRange: [0.12, 0.36],
  },
  {
    kind: 'cross',
    name: 'Norway',
    field: '#ba0c2f',
    fimbriation: '#ffffff',
    cross: '#00205b',
    xCenterRange: [0.25, 0.44],
    yCenterRange: [0.4, 0.6],
    armWidthRange: [0.06, 0.28],
  },
  {
    kind: 'cross',
    name: 'Iceland',
    field: '#02529c',
    fimbriation: '#ffffff',
    cross: '#dc1e35',
    xCenterRange: [0.25, 0.44],
    yCenterRange: [0.4, 0.6],
    armWidthRange: [0.06, 0.28],
  },

  // Centered crosses
  {
    kind: 'cross',
    name: 'England',
    field: '#ffffff',
    cross: '#ce1124',
    xCenterRange: [0.42, 0.58],
    yCenterRange: [0.4, 0.6],
    armWidthRange: [0.1, 0.34],
  },
  {
    kind: 'cross',
    name: 'Switzerland (full cross)',
    field: '#da291c',
    cross: '#ffffff',
    xCenterRange: [0.42, 0.58],
    yCenterRange: [0.4, 0.6],
    armWidthRange: [0.12, 0.36],
  },
  {
    kind: 'center-motif',
    name: 'Switzerland',
    field: '#da291c',
    motifId: 'greek-cross',
    motifColor: '#ffffff',
  },

  // Discs
  {
    kind: 'disc',
    name: 'Japan',
    field: '#ffffff',
    disc: '#bc002d',
    xCenterRange: [0.42, 0.58],
    yCenterRange: [0.42, 0.58],
    areaFractionRange: [0.08, 0.34],
  },
  {
    kind: 'disc',
    name: 'Bangladesh',
    field: '#006a4e',
    disc: '#f42a41',
    xCenterRange: [0.36, 0.54],
    yCenterRange: [0.42, 0.58],
    areaFractionRange: [0.08, 0.34],
  },
  {
    kind: 'disc',
    name: 'Palau',
    field: '#0085ca',
    disc: '#ffd100',
    xCenterRange: [0.36, 0.54],
    yCenterRange: [0.42, 0.58],
    areaFractionRange: [0.08, 0.34],
  },

  // Saltires
  {
    kind: 'saltire',
    name: 'Scotland',
    topBottom: '#005eb8',
    hoistFly: '#005eb8',
    saltire: '#ffffff',
  },
  {
    kind: 'saltire',
    name: 'Jamaica',
    topBottom: '#009b3a',
    hoistFly: '#000000',
    saltire: '#fed100',
  },

  // Hoist triangle
  {
    kind: 'hoist-triangle',
    name: 'Czechia',
    top: '#ffffff',
    bottom: '#d7141a',
    triangle: '#11457e',
    depthRange: [0.34, 0.62],
  },

  // Solid field + center star
  { kind: 'center-motif', name: 'Somalia', field: '#4189dd', motifId: 'star', motifColor: '#ffffff' },
  { kind: 'center-motif', name: 'Vietnam', field: '#da251d', motifId: 'star', motifColor: '#ffff00' },
  { kind: 'center-motif', name: 'Morocco', field: '#c1272d', motifId: 'star', motifColor: '#006233' },
];

function extractHorizontalRowColors(samples: readonly string[]): string[] | null {
  const cols = V4_SIGNATURE_GRID_COLS;
  const rows = V4_SIGNATURE_GRID_ROWS;
  const result = new Array<string>(rows);
  const minUniform = Math.ceil(cols * 0.9);

  for (let r = 0; r < rows; r++) {
    const offset = r * cols;
    const rep = samples[offset + Math.floor(cols / 2)];
    let matches = 0;
    for (let c = 0; c < cols; c++) {
      if (oklabDistance(samples[offset + c], rep) <= BAND_UNIFORMITY_TOLERANCE) {
        matches++;
      }
    }
    if (matches < minUniform) return null;
    result[r] = rep;
  }
  return result;
}

function extractVerticalColColors(samples: readonly string[]): string[] | null {
  const cols = V4_SIGNATURE_GRID_COLS;
  const rows = V4_SIGNATURE_GRID_ROWS;
  const result = new Array<string>(cols);
  const minUniform = Math.ceil(rows * 0.875);

  for (let c = 0; c < cols; c++) {
    const rep = samples[Math.floor(rows / 2) * cols + c];
    let matches = 0;
    for (let r = 0; r < rows; r++) {
      if (oklabDistance(samples[r * cols + c], rep) <= BAND_UNIFORMITY_TOLERANCE) {
        matches++;
      }
    }
    if (matches < minUniform) return null;
    result[c] = rep;
  }
  return result;
}

function matchesBandSequence(
  lineColors: readonly string[],
  expectedColors: readonly string[],
  expectedSplits: readonly number[],
  splitTolerance: number,
): boolean {
  const total = lineColors.length;
  const bandCount = expectedColors.length;
  const counts = new Array<number>(bandCount).fill(0);

  let bandIdx = 0;
  for (let i = 0; i < total; i++) {
    const sample = lineColors[i];
    const matchesCurr = matchesNationalColor(sample, expectedColors[bandIdx]);

    if (bandIdx + 1 < bandCount) {
      const matchesNext = matchesNationalColor(sample, expectedColors[bandIdx + 1]);
      if (
        counts[bandIdx] > 0 &&
        matchesNext &&
        (!matchesCurr ||
          oklabDistance(sample, expectedColors[bandIdx + 1]) <
            oklabDistance(sample, expectedColors[bandIdx]))
      ) {
        bandIdx++;
        counts[bandIdx]++;
        continue;
      }
    }

    if (matchesCurr) {
      counts[bandIdx]++;
    } else {
      return false;
    }
  }

  if (bandIdx !== bandCount - 1) return false;
  for (let k = 0; k < bandCount; k++) {
    if (counts[k] === 0) return false;
    const fraction = counts[k] / total;
    if (Math.abs(fraction - expectedSplits[k]) > splitTolerance) {
      return false;
    }
  }
  return true;
}

function matchesCrossPattern(
  samples: readonly string[],
  pattern: Extract<NationalPattern, { kind: 'cross' }>,
): boolean {
  const cols = V4_SIGNATURE_GRID_COLS;
  const rows = V4_SIGNATURE_GRID_ROWS;

  // Identify columns belonging to the full-height vertical cross arm.
  const vArmCols: number[] = [];
  for (let c = 0; c < cols; c++) {
    let crossMatches = 0;
    for (let r = 0; r < rows; r++) {
      if (matchesNationalColor(samples[r * cols + c], pattern.cross)) {
        crossMatches++;
      }
    }
    if (crossMatches >= rows - 1) {
      vArmCols.push(c);
    }
  }
  if (vArmCols.length === 0) return false;

  // Identify rows belonging to the full-width horizontal cross arm.
  const hArmRows: number[] = [];
  for (let r = 0; r < rows; r++) {
    let crossMatches = 0;
    for (let c = 0; c < cols; c++) {
      if (matchesNationalColor(samples[r * cols + c], pattern.cross)) {
        crossMatches++;
      }
    }
    if (crossMatches >= cols - 1) {
      hArmRows.push(r);
    }
  }
  if (hArmRows.length === 0) return false;

  // Arms must each form one contiguous band.
  const cStart = vArmCols[0];
  const cEnd = vArmCols[vArmCols.length - 1];
  if (cEnd - cStart + 1 !== vArmCols.length) return false;

  const rStart = hArmRows[0];
  const rEnd = hArmRows[hArmRows.length - 1];
  if (rEnd - rStart + 1 !== hArmRows.length) return false;

  const xCenter = (cStart + cEnd + 1) / (2 * cols);
  const yCenter = (rStart + rEnd + 1) / (2 * rows);
  if (xCenter < pattern.xCenterRange[0] || xCenter > pattern.xCenterRange[1]) return false;
  if (yCenter < pattern.yCenterRange[0] || yCenter > pattern.yCenterRange[1]) return false;

  // Express both arm thicknesses as fractions of flag height (cols = 1.5 * rows).
  const vArmWidthFrac = (vArmCols.length / cols) * 1.5;
  const hArmWidthFrac = hArmRows.length / rows;
  if (
    vArmWidthFrac < pattern.armWidthRange[0] ||
    vArmWidthFrac > pattern.armWidthRange[1] ||
    hArmWidthFrac < pattern.armWidthRange[0] ||
    hArmWidthFrac > pattern.armWidthRange[1]
  ) {
    return false;
  }

  // Collect outer arms (cross + fimbriation) when fimbriation is specified.
  let outerCStart = cStart;
  let outerCEnd = cEnd;
  let outerRStart = rStart;
  let outerREnd = rEnd;

  if (pattern.fimbriation !== undefined) {
    const fimb = pattern.fimbriation;
    const isCrossOrFimb = (sample: string): boolean =>
      matchesNationalColor(sample, pattern.cross) || matchesNationalColor(sample, fimb);

    const vOuterCols: number[] = [];
    for (let c = 0; c < cols; c++) {
      let matches = 0;
      for (let r = 0; r < rows; r++) {
        if (isCrossOrFimb(samples[r * cols + c])) matches++;
      }
      if (matches >= rows - 1) vOuterCols.push(c);
    }
    if (vOuterCols.length === 0) return false;
    outerCStart = vOuterCols[0];
    outerCEnd = vOuterCols[vOuterCols.length - 1];
    if (outerCEnd - outerCStart + 1 !== vOuterCols.length) return false;
    if (outerCStart >= cStart || outerCEnd <= cEnd) return false;

    const hOuterRows: number[] = [];
    for (let r = 0; r < rows; r++) {
      let matches = 0;
      for (let c = 0; c < cols; c++) {
        if (isCrossOrFimb(samples[r * cols + c])) matches++;
      }
      if (matches >= cols - 1) hOuterRows.push(r);
    }
    if (hOuterRows.length === 0) return false;
    outerRStart = hOuterRows[0];
    outerREnd = hOuterRows[hOuterRows.length - 1];
    if (outerREnd - outerRStart + 1 !== hOuterRows.length) return false;
    if (outerRStart >= rStart || outerREnd <= rEnd) return false;
  }

  let fieldCount = 0;
  let fieldMatches = 0;
  let fimbExpectedCount = 0;
  let fimbMatches = 0;
  let adjacentFieldCount = 0;
  let adjacentFieldMatches = 0;

  for (let r = 0; r < rows; r++) {
    const inInnerH = r >= rStart && r <= rEnd;
    const inOuterH = r >= outerRStart && r <= outerREnd;
    const adjH = r === rStart - 1 || r === rEnd + 1;
    for (let c = 0; c < cols; c++) {
      const inInnerV = c >= cStart && c <= cEnd;
      if (inInnerH || inInnerV) continue;

      const inOuterV = c >= outerCStart && c <= outerCEnd;
      const adjV = c === cStart - 1 || c === cEnd + 1;
      const sample = samples[r * cols + c];

      if (pattern.fimbriation !== undefined && (inOuterH || inOuterV)) {
        fimbExpectedCount++;
        if (matchesNationalColor(sample, pattern.fimbriation)) {
          fimbMatches++;
        }
      } else {
        fieldCount++;
        const isField = matchesNationalColor(sample, pattern.field);
        if (isField) {
          fieldMatches++;
        }
        if (pattern.fimbriation === undefined && (adjH || adjV)) {
          adjacentFieldCount++;
          if (isField) adjacentFieldMatches++;
        }
      }
    }
  }

  if (pattern.fimbriation !== undefined) {
    if (fimbExpectedCount === 0 || fimbMatches / fimbExpectedCount < 0.85) {
      return false;
    }
  } else if (adjacentFieldCount > 0 && adjacentFieldMatches / adjacentFieldCount < 0.85) {
    return false;
  }
  return fieldCount > 0 && fieldMatches / fieldCount >= 0.9;
}

function matchesDiscPattern(
  samples: readonly string[],
  pattern: Extract<NationalPattern, { kind: 'disc' }>,
): boolean {
  const cols = V4_SIGNATURE_GRID_COLS;
  const rows = V4_SIGNATURE_GRID_ROWS;
  const total = cols * rows;

  let discCount = 0;
  let fieldCount = 0;
  let sumX = 0;
  let sumY = 0;
  let minC = cols;
  let maxC = -1;
  let minR = rows;
  let maxR = -1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sample = samples[r * cols + c];
      if (matchesNationalColor(sample, pattern.disc)) {
        discCount++;
        sumX += (c + 0.5) / cols;
        sumY += (r + 0.5) / rows;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      } else if (matchesNationalColor(sample, pattern.field)) {
        fieldCount++;
      } else {
        return false;
      }
    }
  }

  if (discCount === 0 || fieldCount + discCount !== total) return false;
  const areaFraction = discCount / total;
  if (
    areaFraction < pattern.areaFractionRange[0] ||
    areaFraction > pattern.areaFractionRange[1]
  ) {
    return false;
  }

  const cx = sumX / discCount;
  const cy = sumY / discCount;
  if (cx < pattern.xCenterRange[0] || cx > pattern.xCenterRange[1]) return false;
  if (cy < pattern.yCenterRange[0] || cy > pattern.yCenterRange[1]) return false;

  // Reject shapes that touch the edges or span like a band rather than a compact disc.
  if (minC === 0 || maxC === cols - 1 || minR === 0 || maxR === rows - 1) {
    return false;
  }
  const bboxArea = (maxC - minC + 1) * (maxR - minR + 1);
  return discCount / bboxArea >= 0.55;
}

function matchesSaltirePattern(
  samples: readonly string[],
  pattern: Extract<NationalPattern, { kind: 'saltire' }>,
): boolean {
  const cols = V4_SIGNATURE_GRID_COLS;
  const rows = V4_SIGNATURE_GRID_ROWS;

  let mainDiagMatches = 0;
  let mainDiagTotal = 0;
  let antiDiagMatches = 0;
  let antiDiagTotal = 0;
  let topBotMatches = 0;
  let topBotTotal = 0;
  let hoistFlyMatches = 0;
  let hoistFlyTotal = 0;

  for (let r = 0; r < rows; r++) {
    const v = (r + 0.5) / rows;
    for (let c = 0; c < cols; c++) {
      const u = (c + 0.5) / cols;
      const sample = samples[r * cols + c];
      const dMain = Math.abs(u - v);
      const dAnti = Math.abs(u + v - 1);
      const dMin = Math.min(dMain, dAnti);

      if (dMain <= 0.06) {
        mainDiagTotal++;
        if (matchesNationalColor(sample, pattern.saltire)) {
          mainDiagMatches++;
        }
      }
      if (dAnti <= 0.06) {
        antiDiagTotal++;
        if (matchesNationalColor(sample, pattern.saltire)) {
          antiDiagMatches++;
        }
      }
      if (dMin >= 0.14) {
        const isTopOrBottom = Math.abs(v - 0.5) > Math.abs(u - 0.5);
        if (isTopOrBottom) {
          topBotTotal++;
          if (matchesNationalColor(sample, pattern.topBottom)) {
            topBotMatches++;
          }
        } else {
          hoistFlyTotal++;
          if (matchesNationalColor(sample, pattern.hoistFly)) {
            hoistFlyMatches++;
          }
        }
      }
    }
  }

  return (
    mainDiagTotal > 0 &&
    antiDiagTotal > 0 &&
    topBotTotal > 0 &&
    hoistFlyTotal > 0 &&
    mainDiagMatches / mainDiagTotal >= 0.85 &&
    antiDiagMatches / antiDiagTotal >= 0.85 &&
    topBotMatches / topBotTotal >= 0.9 &&
    hoistFlyMatches / hoistFlyTotal >= 0.9
  );
}

function matchesHoistTrianglePattern(
  samples: readonly string[],
  pattern: Extract<NationalPattern, { kind: 'hoist-triangle' }>,
): boolean {
  const cols = V4_SIGNATURE_GRID_COLS;
  const rows = V4_SIGNATURE_GRID_ROWS;

  // Estimate triangle depth along the horizontal midline rows.
  const midRows = [Math.floor(rows / 2) - 1, Math.floor(rows / 2)];
  let depthCols = 0;
  for (let c = 0; c < cols; c++) {
    const matchesMid = midRows.every((r) =>
      matchesNationalColor(samples[r * cols + c], pattern.triangle),
    );
    if (matchesMid) {
      depthCols = c + 1;
    } else {
      break;
    }
  }
  const depthFrac = depthCols / cols;
  if (depthFrac < pattern.depthRange[0] || depthFrac > pattern.depthRange[1]) {
    return false;
  }

  let triTotal = 0;
  let triMatches = 0;
  let topTotal = 0;
  let topMatches = 0;
  let botTotal = 0;
  let botMatches = 0;

  for (let r = 0; r < rows; r++) {
    const v = (r + 0.5) / rows;
    const triBoundaryU = depthFrac * (1 - 2 * Math.abs(v - 0.5));
    for (let c = 0; c < cols; c++) {
      const u = (c + 0.5) / cols;
      const sample = samples[r * cols + c];
      if (u < triBoundaryU - 0.04) {
        triTotal++;
        if (matchesNationalColor(sample, pattern.triangle)) {
          triMatches++;
        }
      } else if (u > triBoundaryU + 0.04) {
        if (v < 0.48) {
          topTotal++;
          if (matchesNationalColor(sample, pattern.top)) {
            topMatches++;
          }
        } else if (v > 0.52) {
          botTotal++;
          if (matchesNationalColor(sample, pattern.bottom)) {
            botMatches++;
          }
        }
      }
    }
  }

  return (
    triTotal > 0 &&
    topTotal > 0 &&
    botTotal > 0 &&
    triMatches / triTotal >= 0.85 &&
    topMatches / topTotal >= 0.9 &&
    botMatches / botTotal >= 0.9
  );
}

function matchesCenterMotifPattern(
  signature: V4VisualSignature,
  pattern: Extract<NationalPattern, { kind: 'center-motif' }>,
): boolean {
  if (signature.motifs.length !== 1) return false;
  const motif = signature.motifs[0];
  if (motif.id !== pattern.motifId) return false;
  if (!matchesNationalColor(motif.fill, pattern.motifColor)) {
    return false;
  }

  const cx = motif.box.x + motif.box.width * 0.5;
  const cy = motif.box.y + motif.box.height * 0.5;
  if (Math.abs(cx - 0.5) > 0.1 || Math.abs(cy - 0.5) > 0.1) {
    return false;
  }
  if (motif.box.height < 0.18 || motif.box.height > 0.75) {
    return false;
  }

  let fieldMatches = 0;
  for (const sample of signature.fieldSamples) {
    if (matchesNationalColor(sample, pattern.field)) {
      fieldMatches++;
    }
  }
  return fieldMatches / signature.fieldSamples.length >= 0.92;
}

/**
 * Returns true if the given V4VisualSignature tightly matches a documented
 * sovereign national flag pattern in colors, structure, and proportions.
 */
export function matchesNationalPattern(signature: V4VisualSignature): boolean {
  const expectedLength = V4_SIGNATURE_GRID_COLS * V4_SIGNATURE_GRID_ROWS;
  if (signature.fieldSamples.length !== expectedLength) {
    throw new RangeError(
      `Expected ${expectedLength} field samples (${V4_SIGNATURE_GRID_COLS}x${V4_SIGNATURE_GRID_ROWS}), got ${signature.fieldSamples.length}`,
    );
  }

  if (signature.motifs.length > 0) {
    for (const pattern of NATIONAL_PATTERNS) {
      if (pattern.kind === 'center-motif' && matchesCenterMotifPattern(signature, pattern)) {
        return true;
      }
    }
    return false;
  }

  const rowColors = extractHorizontalRowColors(signature.fieldSamples);
  const colColors = extractVerticalColColors(signature.fieldSamples);

  for (const pattern of NATIONAL_PATTERNS) {
    switch (pattern.kind) {
      case 'h-bands':
        if (
          rowColors !== null &&
          matchesBandSequence(rowColors, pattern.colors, pattern.splits, pattern.splitTolerance)
        ) {
          return true;
        }
        break;
      case 'v-bands':
        if (
          colColors !== null &&
          matchesBandSequence(colColors, pattern.colors, pattern.splits, pattern.splitTolerance)
        ) {
          return true;
        }
        break;
      case 'cross':
        if (matchesCrossPattern(signature.fieldSamples, pattern)) {
          return true;
        }
        break;
      case 'disc':
        if (matchesDiscPattern(signature.fieldSamples, pattern)) {
          return true;
        }
        break;
      case 'saltire':
        if (matchesSaltirePattern(signature.fieldSamples, pattern)) {
          return true;
        }
        break;
      case 'hoist-triangle':
        if (matchesHoistTrianglePattern(signature.fieldSamples, pattern)) {
          return true;
        }
        break;
      case 'center-motif':
        break;
    }
  }

  return false;
}
