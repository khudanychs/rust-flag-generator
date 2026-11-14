import test from 'node:test';
import assert from 'node:assert/strict';

import type { FlagDesign, FlagLayer, SymbolId } from '../src/flags/types.ts';
import { generateFlagV3 } from '../src/flags/generate-v3.ts';
import { parseSeed } from '../src/flags/seed.ts';
import {
  V4_SIGNATURE_GRID_COLS,
  V4_SIGNATURE_GRID_ROWS,
  areV4VisualsSimilar,
  compareV4Visuals,
  createVisualSignature,
} from '../src/flags/v4/quality.ts';
import { matchesNationalPattern } from '../src/flags/v4/national-patterns.ts';

const CANONICAL_SIZE = { width: 768, height: 512 } as const;

function makeDesign(
  layers: readonly FlagLayer[],
  size: { width: number; height: number } = CANONICAL_SIZE,
): FlagDesign {
  return { size, layers };
}

function makeHBicolor(top: string, bottom: string, split = 0.5): FlagDesign {
  const { width: w, height: h } = CANONICAL_SIZE;
  const y = h * split;
  return makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: w, height: y }, fill: top },
    { kind: 'rect', box: { x: 0, y, width: w, height: h - y }, fill: bottom },
  ]);
}

function makeHBands(
  colors: readonly string[],
  fractions: readonly number[],
): FlagDesign {
  const { width: w, height: h } = CANONICAL_SIZE;
  const layers: FlagLayer[] = [];
  let y = 0;
  for (let i = 0; i < colors.length; i++) {
    const bh = i === colors.length - 1 ? h - y : h * fractions[i];
    layers.push({ kind: 'rect', box: { x: 0, y, width: w, height: bh }, fill: colors[i] });
    y += bh;
  }
  return makeDesign(layers);
}

function makeVBands(
  colors: readonly string[],
  fractions: readonly number[],
): FlagDesign {
  const { width: w, height: h } = CANONICAL_SIZE;
  const layers: FlagLayer[] = [];
  let x = 0;
  for (let i = 0; i < colors.length; i++) {
    const bw = i === colors.length - 1 ? w - x : w * fractions[i];
    layers.push({ kind: 'rect', box: { x, y: 0, width: bw, height: h }, fill: colors[i] });
    x += bw;
  }
  return makeDesign(layers);
}

function makeCross(options: {
  field: string;
  cross: string;
  fimbriation?: string;
  xCenterFrac?: number;
  yCenterFrac?: number;
  armFrac?: number;
  fimbFrac?: number;
}): FlagDesign {
  const { width: w, height: h } = CANONICAL_SIZE;
  const cx = w * (options.xCenterFrac ?? 0.36);
  const cy = h * (options.yCenterFrac ?? 0.5);
  const armT = h * (options.armFrac ?? 0.16);
  const layers: FlagLayer[] = [
    { kind: 'rect', box: { x: 0, y: 0, width: w, height: h }, fill: options.field },
  ];
  if (options.fimbriation) {
    const fimbT = h * (options.fimbFrac ?? 0.28);
    layers.push(
      { kind: 'rect', box: { x: cx - fimbT * 0.5, y: 0, width: fimbT, height: h }, fill: options.fimbriation },
      { kind: 'rect', box: { x: 0, y: cy - fimbT * 0.5, width: w, height: fimbT }, fill: options.fimbriation },
    );
  }
  layers.push(
    { kind: 'rect', box: { x: cx - armT * 0.5, y: 0, width: armT, height: h }, fill: options.cross },
    { kind: 'rect', box: { x: 0, y: cy - armT * 0.5, width: w, height: armT }, fill: options.cross },
  );
  return makeDesign(layers);
}

test('createVisualSignature supports rect, polygon, circle, and symbol with topmost opaque layer wins', () => {
  const design = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#0038A8' },
    {
      kind: 'polygon',
      points: [
        [0, 0],
        [384, 256],
        [0, 512],
      ],
      fill: '#FFD100',
    },
    { kind: 'circle', center: [576, 256], radius: 120, fill: '#FFFFFF' },
    // Semi-transparent overlay over bottom-right corner
    { kind: 'rect', box: { x: 576, y: 384, width: 192, height: 128 }, fill: 'rgba(0, 0, 0, 0.5)' },
    // Fully transparent layer must not occlude what is underneath
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: 'transparent' },
    {
      kind: 'symbol',
      id: 'star',
      box: { x: 528, y: 208, width: 96, height: 96 },
      fill: 'rgb(185, 28, 28)',
    },
  ]);

  const sig = createVisualSignature(design);
  assert.equal(sig.fieldSamples.length, V4_SIGNATURE_GRID_COLS * V4_SIGNATURE_GRID_ROWS);
  assert.equal(sig.motifs.length, 1);
  assert.equal(sig.motifs[0].id, 'star');
  assert.equal(sig.motifs[0].fill, '#b91c1c');
  assert.deepEqual(sig.motifs[0].box, {
    x: 0.6875,
    y: 0.4063,
    width: 0.125,
    height: 0.1875,
  });

  // Top-right corner is base field (#0038a8)
  assert.equal(sig.fieldSamples[0 * V4_SIGNATURE_GRID_COLS + (V4_SIGNATURE_GRID_COLS - 1)], '#0038a8');
  // Mid-left inside hoist triangle is yellow (#ffd100)
  assert.equal(sig.fieldSamples[8 * V4_SIGNATURE_GRID_COLS + 1], '#ffd100');
  // Center of circle at (576, 256) is white (#ffffff)
  assert.equal(sig.fieldSamples[8 * V4_SIGNATURE_GRID_COLS + 18], '#ffffff');
  // Bottom-right corner blends rgba(0,0,0,0.5) over #0038a8 -> #001c54
  assert.equal(sig.fieldSamples[(V4_SIGNATURE_GRID_ROWS - 1) * V4_SIGNATURE_GRID_COLS + (V4_SIGNATURE_GRID_COLS - 1)], '#001c54');
});

test('createVisualSignature produces identical canonical signatures across 3:2 resolutions and color notations', () => {
  const large = makeDesign(
    [
      { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 256 }, fill: '#0038a8' },
      { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#ffffff' },
      { kind: 'circle', center: [384, 256], radius: 102.4, fill: '#ffd100' },
      { kind: 'symbol', id: 'compass-rose', box: { x: 332.8, y: 204.8, width: 102.4, height: 102.4 }, fill: '#0b2545' },
    ],
    { width: 768, height: 512 },
  );

  const small = makeDesign(
    [
      { kind: 'rect', box: { x: 0, y: 0, width: 300, height: 100 }, fill: 'rgb(0, 56, 168)' },
      { kind: 'rect', box: { x: 0, y: 100, width: 300, height: 100 }, fill: '#fff' },
      { kind: 'circle', center: [150, 100], radius: 40, fill: '#FFD100' },
      { kind: 'symbol', id: 'compass-rose', box: { x: 130, y: 80, width: 40, height: 40 }, fill: '#0B2545' },
    ],
    { width: 300, height: 200 },
  );

  const sigLarge = createVisualSignature(large);
  const sigSmall = createVisualSignature(small);
  assert.deepEqual(sigLarge, sigSmall);
  assert.equal(compareV4Visuals(sigLarge, sigSmall), 0);
});

test('compareV4Visuals satisfies identity = 0, symmetry, and perceptual + structural sensitivity', () => {
  const base = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#0038a8' },
    { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#ffffff' },
    { kind: 'symbol', id: 'star', box: { x: 320, y: 192, width: 128, height: 128 }, fill: '#ffd100' },
  ]);
  const slightTint = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#043eb4' },
    { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#fafafa' },
    { kind: 'symbol', id: 'star', box: { x: 320, y: 192, width: 128, height: 128 }, fill: '#ffd41a' },
  ]);
  const swappedPalette = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#14532d' },
    { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#ffd100' },
    { kind: 'symbol', id: 'star', box: { x: 320, y: 192, width: 128, height: 128 }, fill: '#ffffff' },
  ]);
  const differentMotif = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#0038a8' },
    { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#ffffff' },
    { kind: 'symbol', id: 'anchor', box: { x: 320, y: 192, width: 128, height: 128 }, fill: '#ffd100' },
  ]);
  const verticalSplit = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#0038a8' },
    { kind: 'rect', box: { x: 384, y: 0, width: 384, height: 512 }, fill: '#ffffff' },
    { kind: 'symbol', id: 'star', box: { x: 320, y: 192, width: 128, height: 128 }, fill: '#ffd100' },
  ]);

  const sigBase = createVisualSignature(base);
  const sigTint = createVisualSignature(slightTint);
  const sigPalette = createVisualSignature(swappedPalette);
  const sigMotif = createVisualSignature(differentMotif);
  const sigVert = createVisualSignature(verticalSplit);

  assert.equal(compareV4Visuals(sigBase, sigBase), 0);
  assert.ok(compareV4Visuals(sigBase, sigTint) > 0);
  assert.equal(compareV4Visuals(sigBase, sigPalette), compareV4Visuals(sigPalette, sigBase));
  assert.ok(compareV4Visuals(sigBase, sigTint) < compareV4Visuals(sigBase, sigPalette));
  assert.ok(compareV4Visuals(sigBase, sigMotif) > 0);
  assert.ok(compareV4Visuals(sigBase, sigVert) > compareV4Visuals(sigBase, sigTint));

  // Order-invariant motif matching when two motifs appear in swapped layer order
  const twoMotifsA = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#0b2545' },
    { kind: 'symbol', id: 'star', box: { x: 100, y: 100, width: 80, height: 80 }, fill: '#ffd100' },
    { kind: 'symbol', id: 'crescent', box: { x: 500, y: 300, width: 80, height: 80 }, fill: '#ffffff' },
  ]);
  const twoMotifsB = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#0b2545' },
    { kind: 'symbol', id: 'crescent', box: { x: 500, y: 300, width: 80, height: 80 }, fill: '#ffffff' },
    { kind: 'symbol', id: 'star', box: { x: 100, y: 100, width: 80, height: 80 }, fill: '#ffd100' },
  ]);
  assert.equal(
    compareV4Visuals(createVisualSignature(twoMotifsA), createVisualSignature(twoMotifsB)),
    0,
  );
});

test('areV4VisualsSimilar catches near-duplicates and allows clearly distinct variants', () => {
  const base = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 256 }, fill: '#0b2545' },
    { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#ffd100' },
    { kind: 'symbol', id: 'eagle', box: { x: 320, y: 192, width: 128, height: 128 }, fill: '#ffffff' },
  ]);
  const nearColorAndNudge = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 264 }, fill: '#0e2c52' },
    { kind: 'rect', box: { x: 0, y: 264, width: 768, height: 248 }, fill: '#fccb0a' },
    { kind: 'symbol', id: 'eagle', box: { x: 326, y: 196, width: 124, height: 124 }, fill: '#f8fafc' },
  ]);
  const distinctMotif = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 256 }, fill: '#0b2545' },
    { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#ffd100' },
    { kind: 'symbol', id: 'anchor', box: { x: 320, y: 192, width: 128, height: 128 }, fill: '#ffffff' },
  ]);
  const withoutMotif = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 256 }, fill: '#0b2545' },
    { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#ffd100' },
  ]);
  const motifInCanton = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 256 }, fill: '#0b2545' },
    { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#ffd100' },
    { kind: 'symbol', id: 'eagle', box: { x: 64, y: 40, width: 128, height: 128 }, fill: '#ffffff' },
  ]);
  const distinctColors = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 256 }, fill: '#14532d' },
    { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#f8fafc' },
    { kind: 'symbol', id: 'eagle', box: { x: 320, y: 192, width: 128, height: 128 }, fill: '#b91c1c' },
  ]);
  const distinctStructure = makeDesign([
    { kind: 'rect', box: { x: 0, y: 0, width: 384, height: 512 }, fill: '#0b2545' },
    { kind: 'rect', box: { x: 384, y: 0, width: 384, height: 512 }, fill: '#ffd100' },
    { kind: 'symbol', id: 'eagle', box: { x: 320, y: 192, width: 128, height: 128 }, fill: '#ffffff' },
  ]);

  const sigBase = createVisualSignature(base);
  assert.equal(areV4VisualsSimilar(sigBase, sigBase), true);
  assert.equal(areV4VisualsSimilar(sigBase, createVisualSignature(nearColorAndNudge)), true);
  assert.equal(areV4VisualsSimilar(sigBase, createVisualSignature(distinctMotif)), false);
  assert.equal(areV4VisualsSimilar(sigBase, createVisualSignature(withoutMotif)), false);
  assert.equal(areV4VisualsSimilar(sigBase, createVisualSignature(motifInCanton)), false);
  assert.equal(areV4VisualsSimilar(sigBase, createVisualSignature(distinctColors)), false);
  assert.equal(areV4VisualsSimilar(sigBase, createVisualSignature(distinctStructure)), false);
});

test('matchesNationalPattern rejects tight national tricolors, bicolors, crosses, discs, saltires, and stars', () => {
  const nationalCases: ReadonlyArray<[string, FlagDesign]> = [
    ['Poland', makeHBicolor('#ffffff', '#dc143c')],
    ['Indonesia', makeHBicolor('#ce1126', '#ffffff')],
    ['Ukraine', makeHBicolor('#0057b7', '#ffd700')],
    ['Germany (slight shade)', makeHBands(['#111111', '#d60000', '#ffd000'], [1 / 3, 1 / 3, 1 / 3])],
    ['Germany (charcoal #111827)', makeHBands(['#111827', '#dc2626', '#ffd100'], [1 / 3, 1 / 3, 1 / 3])],
    ['Netherlands', makeHBands(['#ae1c28', '#ffffff', '#21468b'], [1 / 3, 1 / 3, 1 / 3])],
    ['Russia', makeHBands(['#ffffff', '#0039a6', '#d52b1e'], [1 / 3, 1 / 3, 1 / 3])],
    ['Estonia', makeHBands(['#0072ce', '#000000', '#ffffff'], [1 / 3, 1 / 3, 1 / 3])],
    ['Colombia (2:1:1)', makeHBands(['#fcd116', '#003893', '#ce1126'], [0.5, 0.25, 0.25])],
    ['Spain civil (1:2:1)', makeHBands(['#aa151b', '#f1bf00', '#aa151b'], [0.25, 0.5, 0.25])],
    ['Thailand', makeHBands(['#a51931', '#f4f5f8', '#2d2a4a', '#f4f5f8', '#a51931'], [1 / 6, 1 / 6, 2 / 6, 1 / 6, 1 / 6])],
    ['Costa Rica', makeHBands(['#002b7f', '#ffffff', '#ce1126', '#ffffff', '#002b7f'], [1 / 6, 1 / 6, 2 / 6, 1 / 6, 1 / 6])],
    ['Botswana', makeHBands(['#6da9d2', '#ffffff', '#000000', '#ffffff', '#6da9d2'], [9 / 24, 1 / 24, 4 / 24, 1 / 24, 9 / 24])],
    ['France', makeVBands(['#002395', '#ffffff', '#ed2939'], [1 / 3, 1 / 3, 1 / 3])],
    ['Italy', makeVBands(['#009246', '#ffffff', '#ce2b37'], [1 / 3, 1 / 3, 1 / 3])],
    ['Ireland', makeVBands(['#169b62', '#ffffff', '#ff883e'], [1 / 3, 1 / 3, 1 / 3])],
    ['Nigeria', makeVBands(['#008751', '#ffffff', '#008751'], [1 / 3, 1 / 3, 1 / 3])],
    ['Denmark', makeCross({ field: '#c8102e', cross: '#ffffff' })],
    ['Sweden', makeCross({ field: '#006aa7', cross: '#fecc02' })],
    ['Finland', makeCross({ field: '#ffffff', cross: '#002f6c', armFrac: 0.2 })],
    ['Norway', makeCross({ field: '#ba0c2f', fimbriation: '#ffffff', cross: '#00205b', armFrac: 0.14, fimbFrac: 0.28 })],
    ['Iceland', makeCross({ field: '#02529c', fimbriation: '#ffffff', cross: '#dc1e35', armFrac: 0.14, fimbFrac: 0.28 })],
    ['England', makeCross({ field: '#ffffff', cross: '#ce1124', xCenterFrac: 0.5, armFrac: 0.18 })],
    [
      'Switzerland (greek-cross motif)',
      makeDesign([
        { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#da291c' },
        { kind: 'symbol', id: 'greek-cross', box: { x: 256, y: 128, width: 256, height: 256 }, fill: '#ffffff' },
      ]),
    ],
    [
      'Japan',
      makeDesign([
        { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#ffffff' },
        { kind: 'circle', center: [384, 256], radius: 150, fill: '#bc002d' },
      ]),
    ],
    [
      'Bangladesh',
      makeDesign([
        { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#006a4e' },
        { kind: 'circle', center: [345, 256], radius: 130, fill: '#f42a41' },
      ]),
    ],
    [
      'Scotland',
      makeDesign([
        { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#005eb8' },
        {
          kind: 'polygon',
          points: [
            [0, 0],
            [60, 0],
            [768, 472],
            [768, 512],
            [708, 512],
            [0, 40],
          ],
          fill: '#ffffff',
        },
        {
          kind: 'polygon',
          points: [
            [708, 0],
            [768, 0],
            [768, 40],
            [60, 512],
            [0, 512],
            [0, 472],
          ],
          fill: '#ffffff',
        },
      ]),
    ],
    [
      'Czechia',
      makeDesign([
        { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 256 }, fill: '#ffffff' },
        { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#d7141a' },
        {
          kind: 'polygon',
          points: [
            [0, 0],
            [384, 256],
            [0, 512],
          ],
          fill: '#11457e',
        },
      ]),
    ],
    [
      'Somalia',
      makeDesign([
        { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#4189dd' },
        { kind: 'symbol', id: 'star', box: { x: 284, y: 156, width: 200, height: 200 }, fill: '#ffffff' },
      ]),
    ],
  ];

  for (const [country, design] of nationalCases) {
    const sig = createVisualSignature(design);
    assert.equal(
      matchesNationalPattern(sig),
      true,
      `Expected matchesNationalPattern to detect tight match for ${country}`,
    );
  }
});

test('matchesNationalPattern allows clearly distinct color, proportion, structural, and motif variants', () => {
  const allowedCases: ReadonlyArray<[string, FlagDesign]> = [
    // Non-national color combinations
    ['Green/white Nordic cross', makeCross({ field: '#14532d', cross: '#ffffff' })],
    ['Purple/gold/teal horizontal tricolor', makeHBands(['#4c1d95', '#ffd100', '#0f766e'], [1 / 3, 1 / 3, 1 / 3])],
    ['Norway cross with gold fimbriation instead of white', makeCross({ field: '#ba0c2f', fimbriation: '#ffd100', cross: '#00205b', armFrac: 0.14, fimbFrac: 0.28 })],
    ['Denmark red/white cross with extra black fimbriation', makeCross({ field: '#c8102e', fimbriation: '#111111', cross: '#ffffff', armFrac: 0.14, fimbFrac: 0.28 })],
    // Distinct proportions
    ['Germany colors with skewed 5:2:1 bands', makeHBands(['#000000', '#dd0000', '#ffce00'], [0.625, 0.25, 0.125])],
    ['Spain colors with wide red bands (3:2:3)', makeHBands(['#aa151b', '#f1bf00', '#aa151b'], [0.375, 0.25, 0.375])],
    ['Sweden colors with centered cross instead of hoist-offset', makeCross({ field: '#006aa7', cross: '#fecc02', xCenterFrac: 0.5 })],
    ['Poland colors with unequal 3:1 split', makeHBicolor('#ffffff', '#dc143c', 0.75)],
    ['Czechia colors with shallow 20% hoist wedge', makeDesign([
      { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 256 }, fill: '#ffffff' },
      { kind: 'rect', box: { x: 0, y: 256, width: 768, height: 256 }, fill: '#d7141a' },
      { kind: 'polygon', points: [[0, 0], [150, 256], [0, 512]], fill: '#11457e' },
    ])],
    // Distinct structures with national colors
    ['Germany colors vertical (not Belgium black-yellow-red)', makeVBands(['#000000', '#dd0000', '#ffce00'], [1 / 3, 1 / 3, 1 / 3])],
    ['France colors horizontal (blue/white/red)', makeHBands(['#002395', '#ffffff', '#ed2939'], [1 / 3, 1 / 3, 1 / 3])],
    // Distinct motifs added onto national fields
    [
      'Germany tricolor with prominent center anchor motif',
      makeDesign([
        ...makeHBands(['#000000', '#dd0000', '#ffce00'], [1 / 3, 1 / 3, 1 / 3]).layers,
        { kind: 'symbol', id: 'anchor', box: { x: 304, y: 176, width: 160, height: 160 }, fill: '#ffffff' },
      ]),
    ],
    [
      'Sweden Nordic cross with crown motif in hub',
      makeDesign([
        ...makeCross({ field: '#006aa7', cross: '#fecc02' }).layers,
        { kind: 'symbol', id: 'crown', box: { x: 224, y: 204, width: 104, height: 104 }, fill: '#006aa7' },
      ]),
    ],
    [
      'Somalia colors with crescent instead of star',
      makeDesign([
        { kind: 'rect', box: { x: 0, y: 0, width: 768, height: 512 }, fill: '#4189dd' },
        { kind: 'symbol', id: 'crescent', box: { x: 284, y: 156, width: 200, height: 200 }, fill: '#ffffff' },
      ]),
    ],
  ];

  for (const [label, design] of allowedCases) {
    const sig = createVisualSignature(design);
    assert.equal(
      matchesNationalPattern(sig),
      false,
      `Expected matchesNationalPattern to allow distinct variant: ${label}`,
    );
  }
});

test('createVisualSignature and compareV4Visuals work consistently across real v3 designs', async () => {
  const sigs = [];
  for (let i = 1; i <= 30; i++) {
    const parsed = parseSeed(`v3:${i}`);
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.seed.version !== 'v3') {
      throw new Error(`Expected valid v3 seed for v3:${i}`);
    }
    const design = await generateFlagV3(parsed.seed, CANONICAL_SIZE);
    const sig = createVisualSignature(design.flag);
    assert.equal(sig.fieldSamples.length, V4_SIGNATURE_GRID_COLS * V4_SIGNATURE_GRID_ROWS);
    assert.equal(compareV4Visuals(sig, sig), 0);
    assert.equal(areV4VisualsSimilar(sig, sig), true);
    // Validate every motif id in sig is typed as SymbolId
    for (const m of sig.motifs) {
      const id: SymbolId = m.id;
      assert.ok(id.length > 0);
      assert.ok(m.box.width > 0 && m.box.height > 0);
    }
    sigs.push(sig);
  }

  // Distinct seeds from v3:1..30 must mostly be visually distinct
  let distinctCount = 0;
  for (let i = 0; i < sigs.length; i++) {
    for (let j = i + 1; j < sigs.length; j++) {
      if (!areV4VisualsSimilar(sigs[i], sigs[j])) {
        distinctCount++;
      }
    }
  }
  const totalPairs = (sigs.length * (sigs.length - 1)) / 2;
  assert.ok(
    distinctCount / totalPairs > 0.9,
    `Expected > 90% distinct pairs across v3:1..30, got ${distinctCount}/${totalPairs}`,
  );
});
