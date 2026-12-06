import assert from 'node:assert/strict';
import test from 'node:test';
import { contrastRatio } from '../src/flags/compositions/colors.ts';
import { createRng } from '../src/flags/seed.ts';
import { hexToOklab } from '../src/flags/v4/palette.ts';
import {
  areCompetingSaturatedFields,
  auditConstructionInks,
  auditFlagDesignColors,
  chooseInks,
  MIN_DETAIL_CONTRAST,
  MIN_FIELD_CONTRAST,
} from '../src/flags/v6/colors.ts';
import {
  constructFlag,
  constructionToFlagDesign,
  type Construction,
} from '../src/flags/v6/geometry.ts';

const SIZE = { width: 768, height: 512 };

function seedRng(index: number) {
  return createRng([
    (0x9e3779b9 ^ Math.imul(index + 11, 0x85ebca6b)) >>> 0,
    (0x243f6a88 ^ Math.imul(index + 37, 0xc2b2ae35)) >>> 0,
    (0xb7e15162 + Math.imul(index + 7, 0x27d4eb2f)) >>> 0,
    (0x8aed2a6b ^ Math.imul(index + 53, 0x165667b1)) >>> 0,
  ]);
}

function makeEdgedWedgeConstruction(borderThickness: number): Construction {
  const W = SIZE.width;
  const H = SIZE.height;
  const apexX = W * 0.45;
  const halfH = H / 2;
  const edgeLen = Math.hypot(apexX, halfH);
  const dx = borderThickness * (edgeLen / halfH);
  return {
    family: 'wedge',
    fieldSymmetry: 'horizontal',
    regions: [
      { role: 'field', polygon: [[0, 0], [W, 0], [W, H], [0, H]] },
      { role: 'border', polygon: [[0, 0], [dx, 0], [apexX + dx, halfH], [dx, H], [0, H]] },
      { role: 'division', polygon: [[0, 0], [apexX, halfH], [0, H]] },
    ],
    emblem: {
      id: 'anchor',
      box: { x: 80, y: 200, width: 90, height: 112 },
      background: 'division',
    },
    contacts: [
      ['field', 'border'],
      ['border', 'division'],
      ['charge', 'division'],
    ],
  };
}

function makeBicolorConstruction(): Construction {
  const W = SIZE.width;
  const H = SIZE.height;
  return {
    family: 'divided',
    fieldSymmetry: 'vertical',
    regions: [
      { role: 'field', polygon: [[0, 0], [W, 0], [W, H], [0, H]] },
      { role: 'division', polygon: [[0, H / 2], [W, H / 2], [W, H], [0, H]] },
    ],
    emblem: null,
    contacts: [['field', 'division']],
  };
}

test('rejects vanished border, white-on-white, and near-black on dark navy', () => {
  const wedge = makeEdgedWedgeConstruction(22);

  // Classic reference passes: deep forest field + gold border + navy wedge + white anchor.
  const classicGood = {
    field: '#0f4c3a',
    border: '#eab308',
    division: '#102a5c',
    charge: '#fff9e8',
  } as const;
  assert.equal(auditConstructionInks(wedge, classicGood).ok, true);
  assert.equal(auditFlagDesignColors(constructionToFlagDesign(wedge, classicGood, SIZE)).ok, true);

  // Vanished border (same ink as neighbor or low contrast against division).
  const vanishedBorderSame = auditConstructionInks(wedge, {
    field: '#0f4c3a',
    border: '#0f4c3a',
    division: '#fff9e8',
    charge: '#102a5c',
  });
  assert.equal(vanishedBorderSame.ok, false);

  const vanishedBorderWeak = auditConstructionInks(wedge, {
    field: '#102a5c',
    border: '#254a8a', // low contrast vs navy field (< 3:1)
    division: '#fff9e8',
    charge: '#102a5c',
  });
  assert.equal(vanishedBorderWeak.ok, false);

  // Sub-pixel / geometrically vanished border.
  const subPixelWedge = makeEdgedWedgeConstruction(0.5);
  assert.equal(auditConstructionInks(subPixelWedge, classicGood).ok, false);

  // White on white (field & division identical, or white charge on ivory).
  const whiteOnWhite = auditConstructionInks(makeBicolorConstruction(), {
    field: '#ffffff',
    division: '#f8fafc',
  });
  assert.equal(whiteOnWhite.ok, false);

  const whiteChargeOnWhite = auditConstructionInks(wedge, {
    field: '#102a5c',
    border: '#eab308',
    division: '#fff9e8',
    charge: '#ffffff',
  });
  assert.equal(whiteChargeOnWhite.ok, false);

  // Near-black on dark navy (low contrast & muddy OKLab distance).
  const blackOnNavy = auditConstructionInks(makeBicolorConstruction(), {
    field: '#102145',
    division: '#14171f',
  });
  assert.equal(blackOnNavy.ok, false);

  // Same checks enforced through auditFlagDesignColors (shared with classic & reserve paths).
  assert.equal(
    auditFlagDesignColors(
      constructionToFlagDesign(makeBicolorConstruction(), { field: '#102145', division: '#14171f' }, SIZE),
    ).ok,
    false,
  );
  assert.equal(
    auditFlagDesignColors(
      constructionToFlagDesign(makeBicolorConstruction(), { field: '#ffffff', division: '#f8fafc' }, SIZE),
    ).ok,
    false,
  );
});

test('rejects numerically passing (>= 2.4:1) large saturated competing fields while allowing classic pairs', () => {
  const bicolor = makeBicolorConstruction();

  // Vivid orange vs vivid cobalt blue: numerically clears 2.4:1 contrast, yet visually competes!
  const orange = '#ea580c';
  const cobalt = '#1e40af';
  assert.ok(contrastRatio(orange, cobalt) >= MIN_FIELD_CONTRAST);
  assert.equal(areCompetingSaturatedFields(orange, cobalt), true);
  assert.equal(auditConstructionInks(bicolor, { field: orange, division: cobalt }).ok, false);
  assert.equal(
    auditFlagDesignColors(constructionToFlagDesign(bicolor, { field: orange, division: cobalt }, SIZE)).ok,
    false,
  );

  // Vivid emerald green vs deep vivid violet: numerically passes 2.4:1 contrast, yet visually vibrates.
  const vividGreen = '#22c55e';
  const vividViolet = '#6d28d9';
  assert.ok(contrastRatio(vividGreen, vividViolet) >= MIN_FIELD_CONTRAST);
  assert.equal(areCompetingSaturatedFields(vividGreen, vividViolet), true);
  assert.equal(auditConstructionInks(bicolor, { field: vividGreen, division: vividViolet }).ok, false);

  // Classic vexillological combinations pass cleanly.
  for (const [field, division] of [
    ['#102a5c', '#f8fafc'], // navy + white
    ['#9e1b32', '#e6b325'], // crimson + gold
    ['#0f4c3a', '#fff9e8'], // forest green + ivory
  ] as const) {
    assert.equal(areCompetingSaturatedFields(field, division), false);
    const res = auditConstructionInks(bicolor, { field, division });
    assert.equal(res.ok, true, `Classic pair ${field}/${division} should pass`);
  }
});

test('chooseInks produces diverse dominant hues, restrained color counts, and 100% sRGB audit compliance', () => {
  const dominantHueBuckets = new Set<string>();
  const colorCountHistogram = new Map<number, number>();
  let lightGroundCount = 0;

  for (let i = 0; i < 240; i++) {
    const construction = constructFlag(seedRng(i), SIZE);
    const inks = chooseInks(construction, seedRng(i + 10_000));
    assert.ok(inks !== null, `chooseInks returned null for seed ${i} (${construction.family})`);

    const audit = auditConstructionInks(construction, inks);
    assert.equal(audit.ok, true, audit.ok ? '' : `Audit failed on seed ${i}: ${audit.reason}`);
    assert.ok(audit.minFieldContrast >= MIN_FIELD_CONTRAST);
    if (audit.minAccentContrast !== null) {
      assert.ok(audit.minAccentContrast >= MIN_DETAIL_CONTRAST);
    }

    const design = constructionToFlagDesign(construction, inks, SIZE);
    const designAudit = auditFlagDesignColors(design);
    assert.equal(designAudit.ok, true, designAudit.ok ? '' : `FlagDesign audit failed on seed ${i}: ${designAudit.reason}`);

    colorCountHistogram.set(audit.colorCount, (colorCountHistogram.get(audit.colorCount) ?? 0) + 1);

    const { l, a, b } = hexToOklab(audit.dominantColor);
    const chroma = Math.hypot(a, b);
    if (l >= 0.85) {
      lightGroundCount++;
      dominantHueBuckets.add('light-neutral');
    } else if (chroma < 0.035) {
      dominantHueBuckets.add('dark-neutral');
    } else {
      const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
      dominantHueBuckets.add(`hue-${Math.floor(hue / 45)}`);
    }
  }

  const twoOrThreeColors = (colorCountHistogram.get(2) ?? 0) + (colorCountHistogram.get(3) ?? 0);
  const share23 = twoOrThreeColors / 240;
  assert.ok(share23 >= 0.65, `Expected mostly 2-3 color flags, got ${(share23 * 100).toFixed(1)}%`);
  assert.ok(dominantHueBuckets.size >= 6, `Expected diverse dominant hues, got ${dominantHueBuckets.size}: ${[...dominantHueBuckets].join(', ')}`);
  assert.ok(lightGroundCount >= 30 && lightGroundCount <= 115, `Expected balanced light-ground share, got ${lightGroundCount}/240`);

  // Verify strict determinism.
  const c0 = constructFlag(seedRng(42), SIZE);
  assert.deepEqual(chooseInks(c0, seedRng(99)), chooseInks(c0, seedRng(99)));
});
