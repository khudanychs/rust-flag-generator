import test from 'node:test';
import assert from 'node:assert/strict';

import { contrastRatio } from '../src/flags/compositions/colors.ts';
import { generateFlagV4, type V4Design } from '../src/flags/generate-v4.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import { parseSeed, type V4Seed } from '../src/flags/seed.ts';
import { flagSymbols } from '../src/flags/symbols.ts';
import type { FlagDesign, FlagLayer, FlagSize, Point } from '../src/flags/types.ts';
import { matchesNationalPattern } from '../src/flags/v4/national-patterns.ts';
import { createVisualSignature } from '../src/flags/v4/quality.ts';

const SIZE_3_2: FlagSize = { width: 768, height: 512 };
const SIZE_1_4: FlagSize = { width: 160, height: 640 };
const SIZE_4_1: FlagSize = { width: 640, height: 160 };

function makeV4Seed(raw: string): V4Seed {
  const parsed = parseSeed(raw.startsWith('v4:') ? raw : `v4:${raw}`);
  assert.equal(parsed.ok, true, `Failed to parse seed "${raw}"`);
  if (!parsed.ok || parsed.seed.version !== 'v4') {
    assert.fail(`Expected v4 seed for "${raw}"`);
  }
  return parsed.seed;
}

function pointInPolygon(px: number, py: number, pts: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersects =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function hitsLayer(px: number, py: number, layer: FlagLayer, tol = 0): boolean {
  switch (layer.kind) {
    case 'rect':
      return (
        px >= layer.box.x - tol &&
        px <= layer.box.x + layer.box.width + tol &&
        py >= layer.box.y - tol &&
        py <= layer.box.y + layer.box.height + tol
      );
    case 'circle':
      return Math.hypot(px - layer.center[0], py - layer.center[1]) <= layer.radius + tol;
    case 'polygon':
      return pointInPolygon(px, py, layer.points);
    case 'symbol':
      return (
        px >= layer.box.x - tol &&
        px <= layer.box.x + layer.box.width + tol &&
        py >= layer.box.y - tol &&
        py <= layer.box.y + layer.box.height + tol
      );
  }
}

function findDirectBackgroundColor(design: FlagDesign, symbolIndex: number): string {
  const layer = design.layers[symbolIndex];
  assert.equal(layer.kind, 'symbol');
  const cx = layer.box.x + layer.box.width * 0.5;
  const cy = layer.box.y + layer.box.height * 0.5;
  for (let i = symbolIndex - 1; i >= 0; i--) {
    const candidate = design.layers[i];
    if (candidate.kind === 'symbol') continue;
    if (hitsLayer(cx, cy, candidate, 0.01)) {
      return candidate.fill;
    }
  }
  assert.fail(`No background layer found beneath symbol ${layer.id} at (${cx}, ${cy})`);
}

function extractPaletteColors(design: FlagDesign): readonly string[] {
  const colors = new Set<string>();
  for (const layer of design.layers) {
    colors.add(layer.fill.toLowerCase());
  }
  return [...colors].sort();
}

function countVisibleColorsOnGrid(design: FlagDesign): number {
  const { width: w, height: h } = design.size;
  const cols = 96;
  const rows = 64;
  const visible = new Set<string>();

  for (let i = 0; i < design.layers.length; i++) {
    const layer = design.layers[i];
    if (layer.kind === 'symbol') {
      visible.add(layer.fill.toLowerCase());
    }
  }

  for (let r = 0; r < rows; r++) {
    const py = ((r + 0.5) / rows) * h;
    for (let c = 0; c < cols; c++) {
      const px = ((c + 0.5) / cols) * w;
      for (let k = design.layers.length - 1; k >= 0; k--) {
        const layer = design.layers[k];
        if (layer.kind === 'symbol') continue;
        if (hitsLayer(px, py, layer)) {
          visible.add(layer.fill.toLowerCase());
          break;
        }
      }
    }
  }
  return visible.size;
}

function assertV4DesignValid(design: V4Design, label: string): void {
  const { width: w, height: h } = design.flag.size;
  const tol = 0.05;
  assert.ok(w > 0 && h > 0, `${label}: invalid flag dimensions`);
  assert.ok(design.compositionFamily.length > 0, `${label}: empty compositionFamily`);
  assert.ok(design.compositionId.length > 0, `${label}: empty compositionId`);
  assert.equal(
    matchesNationalPattern(design.visualSignature),
    false,
    `${label}: returned design must not match a national pattern`,
  );

  for (let i = 0; i < design.flag.layers.length; i++) {
    const layer = design.flag.layers[i];
    if (layer.kind === 'rect') {
      assert.ok(layer.box.width > 0 && layer.box.height > 0, `${label}: non-positive rect`);
      assert.ok(
        layer.box.x >= -tol &&
          layer.box.y >= -tol &&
          layer.box.x + layer.box.width <= w + tol &&
          layer.box.y + layer.box.height <= h + tol,
        `${label}: rect out of bounds`,
      );
    } else if (layer.kind === 'circle') {
      assert.ok(layer.radius > 0, `${label}: non-positive circle radius`);
      assert.ok(
        layer.center[0] - layer.radius >= -tol &&
          layer.center[1] - layer.radius >= -tol &&
          layer.center[0] + layer.radius <= w + tol &&
          layer.center[1] + layer.radius <= h + tol,
        `${label}: circle out of bounds`,
      );
    } else if (layer.kind === 'polygon') {
      assert.ok(layer.points.length >= 3, `${label}: polygon needs >= 3 points`);
      for (const [px, py] of layer.points) {
        assert.ok(
          px >= -tol && py >= -tol && px <= w + tol && py <= h + tol,
          `${label}: polygon point (${px}, ${py}) out of ${w}x${h}`,
        );
      }
    } else if (layer.kind === 'symbol') {
      assert.ok(layer.box.width > 0 && layer.box.height > 0, `${label}: non-positive symbol box`);
      assert.ok(
        layer.box.x >= -tol &&
          layer.box.y >= -tol &&
          layer.box.x + layer.box.width <= w + tol &&
          layer.box.y + layer.box.height <= h + tol,
        `${label}: symbol ${layer.id} out of bounds`,
      );
      const bg = findDirectBackgroundColor(design.flag, i);
      const cr = contrastRatio(layer.fill, bg);
      assert.ok(
        cr >= 3.0,
        `${label}: symbol ${layer.id} contrast ${cr.toFixed(2)} < 3.0 against ${bg}`,
      );
    }
  }

  const svg = renderFlagSvg(design.flag, flagSymbols);
  assert.ok(svg.includes('<svg'), `${label}: failed to render valid SVG`);
}

test('generateFlagV4 validates seed, FlagSize, and options', async () => {
  const validSeed = makeV4Seed('v4:validate');

  await assert.rejects(
    () => generateFlagV4({ version: 'v3', value: 'v3:1' } as unknown as V4Seed, SIZE_3_2),
    TypeError,
  );
  await assert.rejects(
    () => generateFlagV4(validSeed, { width: 0, height: 512 }),
    RangeError,
  );
  await assert.rejects(
    () => generateFlagV4(validSeed, { width: 768, height: -10 }),
    RangeError,
  );
  await assert.rejects(
    () => generateFlagV4(validSeed, { width: Number.NaN, height: 512 }),
    RangeError,
  );
  await assert.rejects(
    () => generateFlagV4(validSeed, SIZE_3_2, { maxAttempts: -1 }),
    RangeError,
  );
  await assert.rejects(
    () => generateFlagV4(validSeed, SIZE_3_2, { maxAttempts: 1.5 }),
    RangeError,
  );
});

test('generateFlagV4 is deterministic for identical V4Seed and FlagSize', async () => {
  const seeds = ['v4:alpha', 'v4:beta-42', 'v4:unicode-vlajka-čřž', 'v4:0'] as const;
  const sizes = [SIZE_3_2, SIZE_1_4, SIZE_4_1] as const;

  for (const raw of seeds) {
    const seed = makeV4Seed(raw);
    for (const size of sizes) {
      const first = await generateFlagV4(seed, size);
      const second = await generateFlagV4(seed, size);
      assert.deepEqual(first, second, `${raw}@${size.width}x${size.height}: non-deterministic`);
      assert.equal(
        renderFlagSvg(first.flag, flagSymbols),
        renderFlagSvg(second.flag, flagSymbols),
        `${raw}@${size.width}x${size.height}: SVG mismatch`,
      );
    }
  }

  // Unprefixed V4Seed value normalizes identically to prefixed v4: value.
  const prefixed = await generateFlagV4({ version: 'v4', value: 'v4:norm-check' }, SIZE_3_2);
  const unprefixed = await generateFlagV4({ version: 'v4', value: 'norm-check' }, SIZE_3_2);
  assert.deepEqual(prefixed, unprefixed);
});

test('generateFlagV4 preserves compositionId, motifIds, palette colors, and visualSignature across 1:4, 3:2, and 4:1', async () => {
  const seenFamilies = new Set<string>();
  let sawNoMotif = false;
  let sawWithMotif = false;

  for (let i = 1; i <= 60; i++) {
    const seed = makeV4Seed(`v4:aspect-${i}`);
    const base = await generateFlagV4(seed, SIZE_3_2);
    assertV4DesignValid(base, `${seed.value}@3:2`);
    assert.deepEqual(base.visualSignature, createVisualSignature(base.flag));

    seenFamilies.add(base.compositionFamily);
    if (base.motifIds.length === 0) sawNoMotif = true;
    else sawWithMotif = true;

    const baseColors = extractPaletteColors(base.flag);

    for (const size of [SIZE_1_4, SIZE_4_1] as const) {
      const resized = await generateFlagV4(seed, size);
      assertV4DesignValid(resized, `${seed.value}@${size.width}x${size.height}`);
      assert.equal(resized.compositionFamily, base.compositionFamily);
      assert.equal(resized.compositionId, base.compositionId);
      assert.deepEqual(resized.motifIds, base.motifIds);
      assert.equal(resized.motifFamily, base.motifFamily);
      assert.deepEqual(extractPaletteColors(resized.flag), baseColors);
      assert.deepEqual(resized.visualSignature, base.visualSignature);
    }
  }

  assert.equal(seenFamilies.size, 9, `Expected all 9 families across 60 seeds, got ${seenFamilies.size}`);
  assert.ok(sawNoMotif && sawWithMotif, 'Expected both motif-free and motif designs');
});

test('generateFlagV4 approximates 42/45/11/2% visible color distribution, balances families, and limits plain rate', async () => {
  const sampleCount = 2000;
  const colorCounts: Record<number, number> = { 2: 0, 3: 0, 4: 0, 5: 0 };
  const familyCounts = new Map<string, number>();
  let plainCount = 0;
  let color2MotifCount = 0;

  for (let i = 1; i <= sampleCount; i++) {
    const seed = makeV4Seed(`v4:dist-${i}`);
    const design = await generateFlagV4(seed, SIZE_3_2);
    assert.equal(matchesNationalPattern(design.visualSignature), false);

    const visibleCount = countVisibleColorsOnGrid(design.flag);
    assert.ok(
      visibleCount >= 2 && visibleCount <= 5,
      `${seed.value}: expected 2..5 visible colors, got ${visibleCount}`,
    );
    colorCounts[visibleCount] = (colorCounts[visibleCount] ?? 0) + 1;
    if (design.motifIds.length === 0) {
      plainCount++;
    } else if (visibleCount === 2) {
      color2MotifCount++;
    }
    familyCounts.set(
      design.compositionFamily,
      (familyCounts.get(design.compositionFamily) ?? 0) + 1,
    );
  }

  const ratio2 = colorCounts[2] / sampleCount;
  const ratio3 = colorCounts[3] / sampleCount;
  const ratio4 = colorCounts[4] / sampleCount;
  const ratio5 = colorCounts[5] / sampleCount;

  assert.ok(ratio2 >= 0.37 && ratio2 <= 0.47, `2-color ratio ${ratio2.toFixed(3)} out of [0.37, 0.47]`);
  assert.ok(ratio3 >= 0.40 && ratio3 <= 0.50, `3-color ratio ${ratio3.toFixed(3)} out of [0.40, 0.50]`);
  assert.ok(ratio4 >= 0.08 && ratio4 <= 0.14, `4-color ratio ${ratio4.toFixed(3)} out of [0.08, 0.14]`);
  assert.ok(ratio5 >= 0.008 && ratio5 <= 0.035, `5-color ratio ${ratio5.toFixed(3)} out of [0.008, 0.035]`);

  const plainRate = plainCount / sampleCount;
  assert.ok(
    plainRate >= 0.10 && plainRate <= 0.24,
    `Motif-less plain rate ${plainRate.toFixed(3)} out of [0.10, 0.24]`,
  );
  const color2MotifRate = color2MotifCount / colorCounts[2];
  assert.ok(
    color2MotifRate >= 0.75,
    `2-color motif rate ${color2MotifRate.toFixed(3)} should be >= 0.75`,
  );

  assert.equal(familyCounts.size, 9, `Expected all 9 families, got ${familyCounts.size}`);
  for (const [family, count] of familyCounts) {
    const share = count / sampleCount;
    assert.ok(
      share >= 0.07 && share <= 0.16,
      `Family "${family}" share ${share.toFixed(3)} should be balanced near 1/9 (0.111)`,
    );
  }
});

test('generateFlagV4 advances after candidate rejection and enforces all checks on reserve fallback', async () => {
  // 1. Natural national-pattern rejection seed advances past attempt 0 to a compliant candidate.
  const naturalRejectedSeed = makeV4Seed('v4:nat-2843');
  const observedAttempts: number[] = [];
  const naturalDesign = await generateFlagV4(naturalRejectedSeed, SIZE_3_2, {
    isCandidateRejected: (ctx) => {
      observedAttempts.push(ctx.attempt);
      return false;
    },
  });
  assert.ok(
    observedAttempts.length > 0 && observedAttempts[0] >= 1,
    `Expected attempt 0 to be rejected naturally before reaching custom hook, saw ${observedAttempts.join(',')}`,
  );
  assertV4DesignValid(naturalDesign, 'natural-rejection');

  // 2. Explicit rejection of attempt 0 selects attempt 1.
  const seed = makeV4Seed('v4:reject-first');
  const baseline = await generateFlagV4(seed, SIZE_3_2);
  let sawAttempt1 = false;
  const nextCandidate = await generateFlagV4(seed, SIZE_3_2, {
    isCandidateRejected: (ctx) => {
      if (!ctx.isReserve && ctx.attempt === 0) return true;
      if (!ctx.isReserve && ctx.attempt === 1) sawAttempt1 = true;
      return false;
    },
  });
  assert.equal(sawAttempt1, true, 'Expected generator to evaluate attempt 1 after rejecting attempt 0');
  assert.notEqual(
    renderFlagSvg(nextCandidate.flag, flagSymbols),
    renderFlagSvg(baseline.flag, flagSymbols),
  );
  assertV4DesignValid(nextCandidate, 'next-candidate');

  // 3. Reserve fallback via maxAttempts: 0 and via rejecting all primary attempts across color counts 2..5.
  const reserveCountsSeen = new Set<number>();
  for (let i = 1; i <= 400 && reserveCountsSeen.size < 4; i++) {
    const s = makeV4Seed(`v4:reserve-${i}`);
    let usedReserve = false;
    const reserveDesign = await generateFlagV4(s, SIZE_3_2, {
      maxAttempts: 2,
      isCandidateRejected: (ctx) => {
        if (!ctx.isReserve) return true;
        usedReserve = true;
        return false;
      },
    });
    assert.equal(usedReserve, true, 'Expected reserve path to activate after primary attempts rejected');
    assertV4DesignValid(reserveDesign, `reserve-${i}`);
    reserveCountsSeen.add(countVisibleColorsOnGrid(reserveDesign.flag));
  }
  assert.equal(
    reserveCountsSeen.size,
    4,
    `Expected reserve fallback to cover color counts 2..5, saw [${[...reserveCountsSeen].sort().join(',')}]`,
  );

  // 4. Static reserve fallback when both primary attempts and RNG reserve attempts are rejected.
  const staticCountsSeen = new Set<number>();
  for (let i = 1; i <= 400 && staticCountsSeen.size < 4; i++) {
    const s = makeV4Seed(`v4:static-reserve-${i}`);
    const staticDesign = await generateFlagV4(s, SIZE_3_2, {
      maxAttempts: 0,
      isCandidateRejected: (ctx) => ctx.attempt < 32,
    });
    assertV4DesignValid(staticDesign, `static-reserve-${i}`);
    staticCountsSeen.add(countVisibleColorsOnGrid(staticDesign.flag));
  }
  assert.equal(
    staticCountsSeen.size,
    4,
    `Expected static reserve fallback to cover color counts 2..5, saw [${[...staticCountsSeen].sort().join(',')}]`,
  );

  // 5. Rejecting every candidate including all reserves throws rather than returning an unverified design.
  await assert.rejects(
    () =>
      generateFlagV4(seed, SIZE_3_2, {
        maxAttempts: 1,
        isCandidateRejected: () => true,
      }),
    /Failed to generate a valid v4 flag design/,
  );
});
