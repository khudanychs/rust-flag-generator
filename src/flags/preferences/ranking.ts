import { contrastRatio } from '../v1/contrast.ts';
import type { GeneratedFlag } from '../generate.ts';
import { motifCatalog } from '../symbols.ts';
import type { SymbolFamily } from '../types.ts';
import { hexToOklab } from '../v1/palette.ts';
import type { ReviewRound, ReviewSession } from './review.ts';

export const PREFERENCE_FEATURE_VERSION = 1 as const;

const COMPOSITION_FAMILIES = [
  'divided',
  'wedge',
  'cross',
  'diagonal',
  'saltire',
  'canton',
  'bordered',
  'center-emblem',
  'hoist-emblem',
] as const;

const MOTIF_COUNT_BUCKETS = ['none', 'single', 'repeated'] as const;

const SYMBOL_FAMILIES: readonly SymbolFamily[] = [
  'celestial',
  'crosses',
  'weather',
  'land-water',
  'plants',
  'birds',
  'land-animals',
  'sea-life',
  'tools',
  'navigation',
  'architecture',
  'heraldry',
] as const;

const CONTINUOUS_FEATURE_KEYS = [
  'colorCountNorm',
  'dominantAreaShare',
  'secondaryAreaShare',
  'areaBalance',
  'motifAreaShare',
  'meanLightness',
  'dominantLightness',
  'meanChroma',
  'maxChroma',
  'majorFieldContrast',
  'meanFieldContrast',
] as const;

export const PREFERENCE_FEATURE_KEYS: readonly string[] = Object.freeze([
  ...COMPOSITION_FAMILIES.map((family) => `compFamily:${family}`),
  ...MOTIF_COUNT_BUCKETS.map((bucket) => `motifCount:${bucket}`),
  ...SYMBOL_FAMILIES.map((family) => `motifFamily:${family}`),
  ...CONTINUOUS_FEATURE_KEYS,
]);

export type PreferenceFeatures = Readonly<Record<string, number>>;

export type PreferenceProfile = Readonly<{
  featureVersion: 1;
  weights: PreferenceFeatures;
}>;

export type PreferenceResult = Readonly<{
  profile: PreferenceProfile | null;
  comparableRounds: number;
  heldOutPairAccuracy: number | null;
}>;

const HEX_6_RE = /^#[0-9a-f]{6}$/i;
const MAX_SRGB_OKLCH_CHROMA = 0.33;
const LOG_MAX_WCAG_CONTRAST = Math.log(21);

// L2 penalty keeps weights well-conditioned on small round counts and pins
// collinear one-hot groups (composition family, motif count) to zero mean.
const L2_REGULARIZATION = 1.0;
const NEWTON_MAX_ITERATIONS = 50;
const NEWTON_GRAD_TOL = 1e-10;
const ARMIJO_C1 = 1e-4;
const TIE_EPSILON = 1e-12;
const MAX_CV_FOLDS = 5;

export const MIN_RELIABLE_COMPARABLE_ROUNDS = 5;
const MIN_RELIABLE_HELD_OUT_ACCURACY = 0.6;

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function normalizeContrast(hexA: string, hexB: string): number {
  const ratio = contrastRatio(hexA, hexB);
  if (!Number.isFinite(ratio) || ratio <= 1) return 0;
  return clamp01(Math.log(ratio) / LOG_MAX_WCAG_CONTRAST);
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

/**
 * Extracts a fixed 35-dimensional feature vector in [0, 1] from a GeneratedFlag.
 * Excludes metadata such as seed, card order, and round ID.
 */
export function extractPreferenceFeatures(design: GeneratedFlag): PreferenceFeatures {
  const features: Record<string, number> = {};
  for (const key of PREFERENCE_FEATURE_KEYS) {
    features[key] = 0;
  }

  const compKey = `compFamily:${design.compositionFamily}`;
  if (compKey in features) {
    features[compKey] = 1;
  }

  let symbolLayerCount = 0;
  const presentMotifFamilies = new Set<SymbolFamily>();
  for (const layer of design.flag.layers) {
    if (layer.kind !== 'symbol') continue;
    symbolLayerCount++;
    const entry = motifCatalog[layer.id];
    if (entry) {
      presentMotifFamilies.add(entry.family);
    }
  }
  if (presentMotifFamilies.size === 0 && design.motifFamily !== null) {
    presentMotifFamilies.add(design.motifFamily);
  }

  if (symbolLayerCount === 0) {
    features['motifCount:none'] = 1;
  } else if (symbolLayerCount === 1) {
    features['motifCount:single'] = 1;
  } else {
    features['motifCount:repeated'] = 1;
  }

  for (const family of presentMotifFamilies) {
    const motifKey = `motifFamily:${family}`;
    if (motifKey in features) {
      features[motifKey] = 1;
    }
  }

  const fieldCounts = new Map<string, number>();
  const allVisibleColors = new Set<string>();
  let totalFieldSamples = 0;

  for (const rawSample of design.visualSignature.fieldSamples) {
    const hex = rawSample.trim().toLowerCase();
    if (!HEX_6_RE.test(hex)) continue;
    totalFieldSamples++;
    fieldCounts.set(hex, (fieldCounts.get(hex) ?? 0) + 1);
    allVisibleColors.add(hex);
  }

  let motifAreaSum = 0;
  for (const motif of design.visualSignature.motifs) {
    const area = Math.max(0, motif.box.width) * Math.max(0, motif.box.height);
    if (Number.isFinite(area)) {
      motifAreaSum += area;
    }
    const hex = motif.fill.trim().toLowerCase();
    if (HEX_6_RE.test(hex)) {
      allVisibleColors.add(hex);
    }
  }

  const sortedFields = Array.from(fieldCounts.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
  });

  const shares =
    totalFieldSamples > 0 ? sortedFields.map(([, count]) => count / totalFieldSamples) : [];

  const dominantAreaShare = shares[0] ?? 0;
  const secondaryAreaShare = shares[1] ?? 0;

  let areaBalance = 0;
  if (shares.length > 1) {
    let entropy = 0;
    for (const share of shares) {
      if (share > 0) {
        entropy -= share * Math.log(share);
      }
    }
    areaBalance = clamp01(entropy / Math.log(shares.length));
  }

  let meanLightness = 0;
  let dominantLightness = 0;
  let meanChroma = 0;
  let maxChroma = 0;

  for (let i = 0; i < sortedFields.length; i++) {
    const [hex] = sortedFields[i];
    const share = shares[i];
    const lab = hexToOklab(hex);
    const lightness = clamp01(lab.l);
    const chromaNorm = clamp01(Math.hypot(lab.a, lab.b) / MAX_SRGB_OKLCH_CHROMA);
    if (i === 0) {
      dominantLightness = lightness;
    }
    meanLightness += share * lightness;
    meanChroma += share * chromaNorm;
    if (chromaNorm > maxChroma) {
      maxChroma = chromaNorm;
    }
  }

  for (const hex of allVisibleColors) {
    if (fieldCounts.has(hex)) continue;
    const lab = hexToOklab(hex);
    const chromaNorm = clamp01(Math.hypot(lab.a, lab.b) / MAX_SRGB_OKLCH_CHROMA);
    if (chromaNorm > maxChroma) {
      maxChroma = chromaNorm;
    }
  }

  let majorFieldContrast = 0;
  let meanFieldContrast = 0;
  if (sortedFields.length >= 2) {
    majorFieldContrast = normalizeContrast(sortedFields[0][0], sortedFields[1][0]);
    let weightedContrastSum = 0;
    let pairWeightSum = 0;
    for (let i = 0; i < sortedFields.length; i++) {
      for (let j = i + 1; j < sortedFields.length; j++) {
        const pairWeight = shares[i] * shares[j];
        weightedContrastSum += pairWeight * normalizeContrast(sortedFields[i][0], sortedFields[j][0]);
        pairWeightSum += pairWeight;
      }
    }
    if (pairWeightSum > 0) {
      meanFieldContrast = clamp01(weightedContrastSum / pairWeightSum);
    }
  }

  features.colorCountNorm = clamp01((allVisibleColors.size - 2) / 3);
  features.dominantAreaShare = clamp01(dominantAreaShare);
  features.secondaryAreaShare = clamp01(secondaryAreaShare);
  features.areaBalance = areaBalance;
  features.motifAreaShare = clamp01(motifAreaSum);
  features.meanLightness = clamp01(meanLightness);
  features.dominantLightness = clamp01(dominantLightness);
  features.meanChroma = clamp01(meanChroma);
  features.maxChroma = clamp01(maxChroma);
  features.majorFieldContrast = majorFieldContrast;
  features.meanFieldContrast = meanFieldContrast;

  return Object.freeze(features);
}

type PreparedRound = Readonly<{
  index: number;
  round: ReviewRound;
  pos: readonly Float64Array[];
  neg: readonly Float64Array[];
  pairWeight: number;
}>;

function toFeatureVector(features: PreferenceFeatures): Float64Array {
  const vec = new Float64Array(PREFERENCE_FEATURE_KEYS.length);
  for (let i = 0; i < PREFERENCE_FEATURE_KEYS.length; i++) {
    const val = features[PREFERENCE_FEATURE_KEYS[i]];
    vec[i] = typeof val === 'number' && Number.isFinite(val) ? val : 0;
  }
  return vec;
}

function collectComparableRounds(session: ReviewSession): PreparedRound[] {
  const prepared: PreparedRound[] = [];

  for (const round of session.rounds) {
    if (round.status !== 'confirmed') continue;
    const selectedSet = new Set(round.selected);
    const pos: Float64Array[] = [];
    const neg: Float64Array[] = [];

    for (const card of round.cards) {
      const vec = toFeatureVector(card.features);
      if (selectedSet.has(card.seed.value)) {
        pos.push(vec);
      } else {
        neg.push(vec);
      }
    }

    if (pos.length === 0 || neg.length === 0) continue;
    prepared.push({
      index: prepared.length,
      round,
      pos,
      neg,
      pairWeight: 1 / (pos.length * neg.length),
    });
  }

  return prepared;
}

function logisticLoss(z: number): number {
  if (z >= 0) {
    return Math.log1p(Math.exp(-z));
  }
  return -z + Math.log1p(Math.exp(z));
}

function sigmoid(z: number): number {
  if (z >= 0) {
    return 1 / (1 + Math.exp(-z));
  }
  const ez = Math.exp(z);
  return ez / (1 + ez);
}

function evaluateObjective(
  rounds: readonly PreparedRound[],
  weights: Float64Array,
  lambda: number,
): number {
  const d = weights.length;
  let loss = 0;

  for (let r = 0; r < rounds.length; r++) {
    const { pos, neg, pairWeight } = rounds[r];
    for (let i = 0; i < pos.length; i++) {
      const pVec = pos[i];
      for (let j = 0; j < neg.length; j++) {
        const nVec = neg[j];
        let z = 0;
        for (let k = 0; k < d; k++) {
          z += weights[k] * (pVec[k] - nVec[k]);
        }
        loss += pairWeight * logisticLoss(z);
      }
    }
  }

  let reg = 0;
  for (let k = 0; k < d; k++) {
    reg += weights[k] * weights[k];
  }
  return loss + 0.5 * lambda * reg;
}

/**
 * Solves H * x = b for symmetric positive-definite H via Cholesky decomposition.
 */
function solveSpdCholesky(matrix: Float64Array, rhs: Float64Array, n: number): Float64Array | null {
  const lower = new Float64Array(n * n);

  for (let i = 0; i < n; i++) {
    const rowI = i * n;
    for (let j = 0; j <= i; j++) {
      const rowJ = j * n;
      let sum = matrix[rowI + j];
      for (let k = 0; k < j; k++) {
        sum -= lower[rowI + k] * lower[rowJ + k];
      }
      if (i === j) {
        if (sum <= 1e-15 || !Number.isFinite(sum)) {
          return null;
        }
        lower[rowI + j] = Math.sqrt(sum);
      } else {
        lower[rowI + j] = sum / lower[rowJ + j];
      }
    }
  }

  // Forward substitution: L * y = b
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const rowI = i * n;
    let sum = rhs[i];
    for (let k = 0; k < i; k++) {
      sum -= lower[rowI + k] * y[k];
    }
    y[i] = sum / lower[rowI + i];
  }

  // Backward substitution: L^T * x = y
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = y[i];
    for (let k = i + 1; k < n; k++) {
      sum -= lower[k * n + i] * x[k];
    }
    x[i] = sum / lower[i * n + i];
  }

  return x;
}

/**
 * Fits L2-regularized pairwise logistic ranking weights via damped Newton's method
 * with Armijo backtracking line search.
 */
function fitPairwiseWeights(
  rounds: readonly PreparedRound[],
  lambda: number = L2_REGULARIZATION,
): Float64Array {
  const d = PREFERENCE_FEATURE_KEYS.length;
  const weights = new Float64Array(d);
  const grad = new Float64Array(d);
  const negGrad = new Float64Array(d);
  const hess = new Float64Array(d * d);
  const diff = new Float64Array(d);
  const trial = new Float64Array(d);

  for (let iter = 0; iter < NEWTON_MAX_ITERATIONS; iter++) {
    grad.fill(0);
    hess.fill(0);
    let loss = 0;

    for (let r = 0; r < rounds.length; r++) {
      const { pos, neg, pairWeight } = rounds[r];
      for (let i = 0; i < pos.length; i++) {
        const pVec = pos[i];
        for (let j = 0; j < neg.length; j++) {
          const nVec = neg[j];
          let z = 0;
          for (let k = 0; k < d; k++) {
            const dk = pVec[k] - nVec[k];
            diff[k] = dk;
            z += weights[k] * dk;
          }
          loss += pairWeight * logisticLoss(z);
          const p = sigmoid(z);
          const gCoeff = pairWeight * (1 - p);
          const hCoeff = pairWeight * p * (1 - p);

          for (let k = 0; k < d; k++) {
            const dk = diff[k];
            if (dk === 0) continue;
            grad[k] -= gCoeff * dk;
            const rowOffset = k * d;
            const hRow = hCoeff * dk;
            for (let m = k; m < d; m++) {
              const dm = diff[m];
              if (dm !== 0) {
                hess[rowOffset + m] += hRow * dm;
              }
            }
          }
        }
      }
    }

    let maxAbsGrad = 0;
    let reg = 0;
    for (let k = 0; k < d; k++) {
      const wk = weights[k];
      reg += wk * wk;
      grad[k] += lambda * wk;
      negGrad[k] = -grad[k];
      const absG = Math.abs(grad[k]);
      if (absG > maxAbsGrad) maxAbsGrad = absG;
      hess[k * d + k] += lambda;
      for (let m = k + 1; m < d; m++) {
        hess[m * d + k] = hess[k * d + m];
      }
    }
    loss += 0.5 * lambda * reg;

    if (maxAbsGrad < NEWTON_GRAD_TOL) {
      break;
    }

    let step = solveSpdCholesky(hess, negGrad, d);
    if (!step) {
      // Fallback to steepest descent direction if Hessian is numerically ill-conditioned.
      step = Float64Array.from(negGrad);
    }

    let dirDeriv = 0;
    for (let k = 0; k < d; k++) {
      dirDeriv += grad[k] * step[k];
    }
    if (dirDeriv >= 0) {
      break;
    }

    let alpha = 1;
    let accepted = false;
    for (let ls = 0; ls < 30; ls++) {
      for (let k = 0; k < d; k++) {
        trial[k] = weights[k] + alpha * step[k];
      }
      const trialLoss = evaluateObjective(rounds, trial, lambda);
      if (trialLoss <= loss + ARMIJO_C1 * alpha * dirDeriv) {
        weights.set(trial);
        accepted = true;
        break;
      }
      alpha *= 0.5;
    }

    if (!accepted) {
      break;
    }
  }

  return weights;
}

function buildDesignGroups(rounds: readonly PreparedRound[]): number[][] {
  const n = rounds.length;
  const parent = Array.from({ length: n }, (_, i) => i);

  function find(x: number): number {
    let root = x;
    while (parent[root] !== root) {
      root = parent[root];
    }
    let cur = x;
    while (parent[cur] !== root) {
      const next = parent[cur];
      parent[cur] = root;
      cur = next;
    }
    return root;
  }

  function union(a: number, b: number): void {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    if (ra < rb) {
      parent[rb] = ra;
    } else {
      parent[ra] = rb;
    }
  }

  const firstBySeed = new Map<string, number>();
  const firstByHash = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    for (const card of rounds[i].round.cards) {
      const prevSeed = firstBySeed.get(card.seed.value);
      if (prevSeed !== undefined) {
        union(i, prevSeed);
      } else {
        firstBySeed.set(card.seed.value, i);
      }

      const prevHash = firstByHash.get(card.svgHash);
      if (prevHash !== undefined) {
        union(i, prevHash);
      } else {
        firstByHash.set(card.svgHash, i);
      }
    }
  }

  const groupMap = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    let members = groupMap.get(root);
    if (!members) {
      members = [];
      groupMap.set(root, members);
    }
    members.push(i);
  }

  return Array.from(groupMap.values());
}

function dotProduct(weights: Float64Array, vec: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) {
    sum += weights[i] * vec[i];
  }
  return sum;
}

function evaluateRoundPairAccuracy(round: PreparedRound, weights: Float64Array): number {
  let scoreSum = 0;
  for (let i = 0; i < round.pos.length; i++) {
    const sPos = dotProduct(weights, round.pos[i]);
    for (let j = 0; j < round.neg.length; j++) {
      const sNeg = dotProduct(weights, round.neg[j]);
      const delta = sPos - sNeg;
      if (Math.abs(delta) <= TIE_EPSILON) {
        scoreSum += 0.5;
      } else if (delta > 0) {
        scoreSum += 1;
      }
    }
  }
  return scoreSum * round.pairWeight;
}

function computeGroupKFoldAccuracy(rounds: readonly PreparedRound[]): number | null {
  const groups = buildDesignGroups(rounds);
  if (groups.length < 2) {
    return null;
  }

  const numFolds = Math.min(MAX_CV_FOLDS, groups.length);
  // Deterministic largest-group-first assignment matching sklearn GroupKFold.
  const sortedGroups = [...groups].sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    return a[0] - b[0];
  });

  const folds: number[][] = Array.from({ length: numFolds }, () => []);
  const foldSizes = new Array<number>(numFolds).fill(0);

  for (const group of sortedGroups) {
    let targetFold = 0;
    for (let f = 1; f < numFolds; f++) {
      if (foldSizes[f] < foldSizes[targetFold]) {
        targetFold = f;
      }
    }
    folds[targetFold].push(...group);
    foldSizes[targetFold] += group.length;
  }

  let totalRoundAccuracy = 0;

  for (let f = 0; f < numFolds; f++) {
    const testIndexSet = new Set(folds[f]);
    const trainRounds: PreparedRound[] = [];
    const testRounds: PreparedRound[] = [];

    for (let i = 0; i < rounds.length; i++) {
      if (testIndexSet.has(i)) {
        testRounds.push(rounds[i]);
      } else {
        trainRounds.push(rounds[i]);
      }
    }

    const foldWeights = fitPairwiseWeights(trainRounds);
    for (const testRound of testRounds) {
      totalRoundAccuracy += evaluateRoundPairAccuracy(testRound, foldWeights);
    }
  }

  return totalRoundAccuracy / rounds.length;
}

/**
 * Fits a personal pairwise preference profile from confirmed mixed rounds in a ReviewSession
 * and evaluates held-out pairwise accuracy using leakage-free GroupKFold cross-validation.
 */
export function fitPreferences(session: ReviewSession): PreferenceResult {
  const comparable = collectComparableRounds(session);
  if (comparable.length === 0) {
    return {
      profile: null,
      comparableRounds: 0,
      heldOutPairAccuracy: null,
    };
  }

  const fittedWeights = fitPairwiseWeights(comparable);
  const weightRecord: Record<string, number> = {};
  for (let i = 0; i < PREFERENCE_FEATURE_KEYS.length; i++) {
    weightRecord[PREFERENCE_FEATURE_KEYS[i]] = normalizeZero(fittedWeights[i]);
  }

  const profile: PreferenceProfile = Object.freeze({
    featureVersion: PREFERENCE_FEATURE_VERSION,
    weights: Object.freeze(weightRecord),
  });

  const heldOutPairAccuracy = computeGroupKFoldAccuracy(comparable);

  return {
    profile,
    comparableRounds: comparable.length,
    heldOutPairAccuracy,
  };
}

/**
 * Computes the linear preference score for a feature vector under a learned PreferenceProfile.
 */
export function scorePreference(
  profile: PreferenceProfile,
  features: PreferenceFeatures,
): number {
  let score = 0;
  for (const key of PREFERENCE_FEATURE_KEYS) {
    const weight = profile.weights[key];
    const value = features[key];
    if (
      typeof weight === 'number' &&
      Number.isFinite(weight) &&
      typeof value === 'number' &&
      Number.isFinite(value)
    ) {
      score += weight * value;
    }
  }
  return normalizeZero(score);
}

/**
 * Returns true when the preference result lacks enough comparable rounds or
 * held-out pairwise accuracy to be treated as reliable.
 */
export function isExperimentalPreferenceResult(result: PreferenceResult): boolean {
  return (
    result.profile === null ||
    result.heldOutPairAccuracy === null ||
    result.comparableRounds < MIN_RELIABLE_COMPARABLE_ROUNDS ||
    result.heldOutPairAccuracy < MIN_RELIABLE_HELD_OUT_ACCURACY
  );
}
