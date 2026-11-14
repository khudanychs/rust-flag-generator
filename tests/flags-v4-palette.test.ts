import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createV4Palette,
  hexToOklab,
  isValidV4Palette,
  oklabDistance,
  oklchToHex,
  type V4ColorCount,
  type V4PaletteRequest,
} from '../src/flags/v4/palette.ts';
import { contrastRatio } from '../src/flags/compositions/colors.ts';
import { createRng, seedState, Xoshiro128StarStar } from '../src/flags/seed.ts';

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/;

const REQUESTS_BY_COUNT: Readonly<Record<V4ColorCount, V4PaletteRequest>> = {
  2: {
    roles: ['field', 'secondary'],
    neighbors: [['field', 'secondary']],
    focalPairs: [['secondary', 'field']],
  },
  3: {
    roles: ['field', 'secondary', 'motif'],
    neighbors: [
      ['field', 'secondary'],
      ['secondary', 'motif'],
      ['field', 'motif'],
    ],
    focalPairs: [
      ['motif', 'field'],
      ['motif', 'secondary'],
    ],
  },
  4: {
    roles: ['field', 'secondary', 'motif', 'accent'],
    neighbors: [
      ['field', 'secondary'],
      ['field', 'accent'],
      ['accent', 'motif'],
      ['secondary', 'accent'],
    ],
    focalPairs: [
      ['motif', 'accent'],
      ['accent', 'field'],
    ],
  },
  5: {
    roles: ['field', 'secondary', 'motif', 'accent', 'trim'],
    neighbors: [
      ['field', 'trim'],
      ['trim', 'secondary'],
      ['field', 'accent'],
      ['accent', 'motif'],
      ['secondary', 'motif'],
    ],
    focalPairs: [
      ['motif', 'accent'],
      ['motif', 'secondary'],
      ['trim', 'field'],
    ],
  },
};

test('oklchToHex follows deterministic CSS Color 4 conversion, gamut mapping, and rounding', () => {
  assert.equal(oklchToHex({ l: 0, c: 0, h: 0 }), '#000000');
  assert.equal(oklchToHex({ l: -0.2, c: 0.2, h: 120 }), '#000000');
  assert.equal(oklchToHex({ l: 1, c: 0, h: 0 }), '#ffffff');
  assert.equal(oklchToHex({ l: 1.4, c: 0.3, h: 240 }), '#ffffff');

  // Hue wraparound and negative chroma clamping are deterministic.
  assert.equal(
    oklchToHex({ l: 0.55, c: 0.16, h: 385 }),
    oklchToHex({ l: 0.55, c: 0.16, h: 25 }),
  );
  assert.equal(
    oklchToHex({ l: 0.55, c: 0.16, h: -40 }),
    oklchToHex({ l: 0.55, c: 0.16, h: 320 }),
  );
  assert.equal(
    oklchToHex({ l: 0.5, c: -0.1, h: 90 }),
    oklchToHex({ l: 0.5, c: 0, h: 90 }),
  );

  // Pinned conversion fingerprints (in-gamut & gamut-mapped high chroma).
  assert.equal(oklchToHex({ l: 0.5, c: 0, h: 0 }), '#636363');
  assert.equal(oklchToHex({ l: 0.45, c: 0.14, h: 255 }), '#0c54a0');
  assert.equal(oklchToHex({ l: 0.72, c: 0.4, h: 145 }), '#00cb00');
  assert.equal(oklchToHex({ l: 0.65, c: 0.38, h: 28 }), '#ff101a');

  const roundtrip = hexToOklab('#0c54a0');
  assert.ok(Math.abs(roundtrip.l - 0.45) < 0.005);
  assert.ok(Math.abs(Math.hypot(roundtrip.a, roundtrip.b) - 0.14) < 0.005);

  assert.throws(() => oklchToHex({ l: Number.NaN, c: 0.1, h: 100 }), RangeError);
  assert.throws(() => oklchToHex({ l: 0.5, c: Number.POSITIVE_INFINITY, h: 100 }), RangeError);
});

test('createV4Palette is strictly deterministic for identical RNG state and seed', async () => {
  const stateA = await seedState({ version: 'v3', value: 'v3:palette-determinism-a' });
  const stateB = await seedState({ version: 'v3', value: 'v3:palette-determinism-b' });

  for (const count of [2, 3, 4, 5] as const) {
    const request = REQUESTS_BY_COUNT[count];
    const first = createV4Palette(request, createRng(stateA));
    const second = createV4Palette(request, createRng(stateA));
    const other = createV4Palette(request, createRng(stateB));

    assert.deepEqual(first, second, `count=${count} should match for identical RNG state`);
    assert.notDeepEqual(first, other, `count=${count} should vary across distinct seeds`);
  }
});

test('createV4Palette satisfies post-rounding contrast, neighbor separation, and distinctness for counts 2..5', async () => {
  const sampleCount = 150;
  const states = await Promise.all(
    Array.from({ length: sampleCount }, (_, i) =>
      seedState({ version: 'v3', value: `v3:palette-suite-${i}` }),
    ),
  );

  for (const count of [2, 3, 4, 5] as const) {
    const request = REQUESTS_BY_COUNT[count];
    let darkFields = 0;
    let lightFields = 0;

    for (const state of states) {
      const palette = createV4Palette(request, createRng(state));
      const keys = Object.keys(palette);
      assert.equal(keys.length, count, `expected ${count} roles in palette`);

      const hexValues = request.roles.map((role) => {
        const hex = palette[role];
        assert.ok(hex && HEX_COLOR_RE.test(hex), `expected #rrggbb for role ${role}, got ${hex}`);
        return hex;
      });

      // All visible roles must receive distinct #rrggbb colors.
      assert.equal(new Set(hexValues).size, count, `expected distinct colors for count=${count}`);

      // Focal pairs must meet >= 3:1 WCAG contrast post-rounding.
      for (const [a, b] of request.focalPairs) {
        const ratio = contrastRatio(palette[a]!, palette[b]!);
        assert.ok(
          ratio >= 3.0,
          `focal pair (${a}=${palette[a]}, ${b}=${palette[b]}) contrast ${ratio} < 3.0`,
        );
      }

      // Neighbor pairs must meet both perceptual OKLab distance and luminance contrast separation.
      for (const [a, b] of request.neighbors) {
        const ratio = contrastRatio(palette[a]!, palette[b]!);
        const distance = oklabDistance(hexToOklab(palette[a]!), hexToOklab(palette[b]!));
        assert.ok(
          ratio >= 1.65 && distance >= 0.18,
          `neighbor pair (${a}=${palette[a]}, ${b}=${palette[b]}) failed separation: CR=${ratio}, dE=${distance}`,
        );
      }

      assert.equal(isValidV4Palette(palette, request), true);

      if (hexToOklab(palette.field!).l < 0.55) {
        darkFields++;
      } else {
        lightFields++;
      }
    }

    assert.ok(darkFields > 20, `expected dark fields across count=${count}, got ${darkFields}`);
    assert.ok(lightFields > 20, `expected light fields across count=${count}, got ${lightFields}`);
  }
});

test('createV4Palette activates verified fallback palette for tight adversarial constraints and RNG exhaustion', async () => {
  // 1. Adversarial K5 + 4-way focal star forces fallback even with a healthy seeded Xoshiro128StarStar.
  const k5StarRequest: V4PaletteRequest = {
    roles: ['field', 'secondary', 'motif', 'accent', 'trim'],
    neighbors: [
      ['field', 'secondary'],
      ['field', 'motif'],
      ['field', 'accent'],
      ['field', 'trim'],
      ['secondary', 'motif'],
      ['secondary', 'accent'],
      ['secondary', 'trim'],
      ['motif', 'accent'],
      ['motif', 'trim'],
      ['accent', 'trim'],
    ],
    focalPairs: [
      ['motif', 'field'],
      ['motif', 'secondary'],
      ['motif', 'accent'],
      ['motif', 'trim'],
    ],
  };

  const state = await seedState({ version: 'v3', value: 'v3:adversarial-k5' });
  const k5Palette = createV4Palette(k5StarRequest, createRng(state));
  assert.equal(Object.keys(k5Palette).length, 5);
  assert.equal(isValidV4Palette(k5Palette, k5StarRequest), true);

  // 2. Degenerate/constant RNG causes all sampling retries to fail for tight requests,
  // verifying deterministic fallback tailored to each exact role count (2 | 3 | 4 | 5).
  const constantZeroRng = Object.assign(new Xoshiro128StarStar([1, 2, 3, 4]), {
    nextU32: () => 0,
    nextFloat: () => 0.5,
    nextInt: () => 0,
    pick: <T>(items: readonly T[]): T => items[0],
    chance: () => false,
  });

  for (const count of [2, 3, 4, 5] as const) {
    const request = REQUESTS_BY_COUNT[count];
    const fallbackA = createV4Palette(request, constantZeroRng);
    const fallbackB = createV4Palette(request, constantZeroRng);
    assert.deepEqual(fallbackA, fallbackB, `fallback for count=${count} must be deterministic`);
    assert.equal(Object.keys(fallbackA).length, count);
    assert.equal(
      isValidV4Palette(fallbackA, request),
      true,
      `fallback for count=${count} must satisfy all constraints`,
    );
  }

  // 3. Adversarial swapped focal hub on 'trim' with K5 and degenerate RNG.
  const swappedK5Request: V4PaletteRequest = {
    roles: ['field', 'secondary', 'motif', 'accent', 'trim'],
    neighbors: k5StarRequest.neighbors,
    focalPairs: [
      ['trim', 'field'],
      ['trim', 'secondary'],
      ['trim', 'motif'],
      ['trim', 'accent'],
    ],
  };
  const swappedPalette = createV4Palette(swappedK5Request, constantZeroRng);
  assert.equal(Object.keys(swappedPalette).length, 5);
  assert.equal(isValidV4Palette(swappedPalette, swappedK5Request), true);
});

test('isValidV4Palette rejects duplicate colors, low focal contrast, and muddy neighbors', () => {
  const req: V4PaletteRequest = {
    roles: ['field', 'secondary', 'motif'],
    neighbors: [['field', 'secondary']],
    focalPairs: [['motif', 'field']],
  };

  assert.equal(
    isValidV4Palette({ field: '#0b2545', secondary: '#ffffff', motif: '#ffd100' }, req),
    true,
  );
  // Duplicate visible role color
  assert.equal(
    isValidV4Palette({ field: '#0b2545', secondary: '#ffffff', motif: '#ffffff' }, req),
    false,
  );
  // Insufficient focal contrast (< 3:1)
  assert.equal(
    isValidV4Palette({ field: '#1e3a8a', secondary: '#ffffff', motif: '#4f46e5' }, req),
    false,
  );
  // Iso-luminant / low-contrast neighbor pair (#006847 vs #ce1126 ~ 1.22:1)
  assert.equal(
    isValidV4Palette({ field: '#006847', secondary: '#ce1126', motif: '#ffffff' }, req),
    false,
  );
});

test('createV4Palette keeps dominant field across rich chromatic bands instead of neutral endpoints', async () => {
  const sampleCount = 240;
  const states = await Promise.all(
    Array.from({ length: sampleCount }, (_, i) =>
      seedState({ version: 'v4', value: `v4:palette-chromatic-${i}` }),
    ),
  );

  // Check both non-hub (count=2) and focal-hub (count=3: motif focal vs field & secondary).
  for (const count of [2, 3, 4, 5] as const) {
    const request = REQUESTS_BY_COUNT[count];
    const fieldLabs: ReturnType<typeof hexToOklab>[] = [];
    let chromaticFields = 0;
    let deepOrDarkMid = 0;
    let midBand = 0;
    let lightMidBand = 0;
    let endpointFields = 0;

    for (const state of states) {
      const palette = createV4Palette(request, createRng(state));
      const lab = hexToOklab(palette.field!);
      const chroma = Math.hypot(lab.a, lab.b);
      fieldLabs.push(lab);

      if (lab.l < 0.22 || lab.l > 0.92) {
        endpointFields++;
      } else {
        if (lab.l < 0.48) deepOrDarkMid++;
        else if (lab.l < 0.68) midBand++;
        else lightMidBand++;
      }
      if (lab.l >= 0.22 && lab.l <= 0.92 && chroma >= 0.05) {
        chromaticFields++;
      }
    }

    assert.ok(
      chromaticFields / sampleCount >= 0.8,
      `count=${count}: expected >= 80% chromatic fields, got ${chromaticFields}/${sampleCount}`,
    );
    assert.ok(
      endpointFields / sampleCount <= 0.15,
      `count=${count}: expected <= 15% endpoint fields, got ${endpointFields}/${sampleCount}`,
    );
    assert.ok(deepOrDarkMid >= 40, `count=${count}: expected deep/darkMid fields, got ${deepOrDarkMid}`);
    assert.ok(midBand >= 30, `count=${count}: expected mid-band fields, got ${midBand}`);
    assert.ok(lightMidBand >= 15, `count=${count}: expected lightMid fields, got ${lightMidBand}`);

    let closePairs = 0;
    const totalPairs = (sampleCount * (sampleCount - 1)) / 2;
    for (let i = 0; i < sampleCount; i++) {
      for (let j = i + 1; j < sampleCount; j++) {
        if (oklabDistance(fieldLabs[i], fieldLabs[j]) < 0.05) {
          closePairs++;
        }
      }
    }
    assert.ok(
      closePairs / totalPairs < 0.05,
      `count=${count}: expected < 5% field OKLab collisions (<0.05), got ${((closePairs / totalPairs) * 100).toFixed(2)}%`,
    );
  }
});
