import assert from 'node:assert/strict';
import test from 'node:test';
import { generateFlagV5 } from '../src/flags/generate-v5.ts';
import { createRng } from '../src/flags/seed.ts';
import { motifCatalog } from '../src/flags/symbols.ts';
import type { FlagSize, Point } from '../src/flags/types.ts';
import {
  constructFlag,
  constructFlagDetailed,
  hasSelfIntersection,
  isConstructionGeometricallyValid,
  minDistanceToPolygonBoundary,
  pointInPolygon,
  pointToSegmentDistance,
  polygonArea,
  type Construction,
  type PanelRole,
} from '../src/flags/v6/geometry.ts';

const SIZES: readonly FlagSize[] = [
  { width: 768, height: 512 }, // 3:2
  { width: 192, height: 768 }, // 1:4
  { width: 768, height: 192 }, // 4:1
];

function seedRng(index: number) {
  return createRng([
    (0x9e3779b9 ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0,
    (0x243f6a88 ^ Math.imul(index + 17, 0xc2b2ae35)) >>> 0,
    (0xb7e15162 + Math.imul(index + 3, 0x27d4eb2f)) >>> 0,
    (0x8aed2a6b ^ Math.imul(index + 91, 0x165667b1)) >>> 0,
  ]);
}

function sampleRoleAt(construction: Construction, pt: Point): PanelRole | null {
  for (let i = construction.regions.length - 1; i >= 0; i--) {
    if (pointInPolygon(pt, construction.regions[i].polygon)) {
      return construction.regions[i].role;
    }
  }
  return null;
}

test('reproduces legacy v5 defects on study seeds 0, 2, and 5', async () => {
  const size = SIZES[0];
  const s0 = await generateFlagV5({ version: 'v5', value: 'v5:review-study-0' }, size);
  const s2 = await generateFlagV5({ version: 'v5', value: 'v5:review-study-2' }, size);
  const s5 = await generateFlagV5({ version: 'v5', value: 'v5:review-study-5' }, size);

  assert.equal(s0.compositionId, 'pale/step/paired/horizontal/plain');
  assert.equal(s2.compositionId, 'pale/peak/band/horizontal/plain');
  assert.equal(s5.compositionId, 'halves/peak/band/horizontal/plain');
});

test('constructFlag covers all 9 families with valid non-self-intersecting geometry across 3:2, 1:4, and 4:1', () => {
  const families = new Set<string>();
  const borderedFamilies = new Set<string>();
  let emblemCount = 0;
  let plainCount = 0;

  for (let i = 0; i < 300; i++) {
    const canon = constructFlagDetailed(seedRng(i), SIZES[0]);
    families.add(canon.family);
    if (canon.borderWidth !== null) borderedFamilies.add(canon.family);
    if (canon.emblem) emblemCount++;
    else plainCount++;

    for (const size of SIZES) {
      const detailed = constructFlagDetailed(seedRng(i), size);
      const plain = constructFlag(seedRng(i), size);

      assert.equal(plain.family, detailed.family);
      assert.equal(detailed.id, canon.id, `id must be invariant across sizes for seed ${i}`);
      assert.equal(detailed.family, canon.family);
      assert.equal(detailed.fieldSymmetry, canon.fieldSymmetry);
      assert.equal(detailed.emblem?.id ?? null, canon.emblem?.id ?? null);

      assert.ok(
        isConstructionGeometricallyValid(detailed, size, detailed.hostPolygon),
        `Invalid geometry for seed ${i} (${detailed.id}) at ${size.width}x${size.height}`,
      );

      for (const region of detailed.regions) {
        assert.ok(region.polygon.length >= 3);
        assert.ok(polygonArea(region.polygon) > 1);
        assert.equal(hasSelfIntersection(region.polygon), false);
      }

      // Emblem must remain upright, strictly inside its host panel, and sit exclusively
      // over its declared background role at every sample point of its bounding box.
      if (detailed.emblem) {
        const { id, box, background } = detailed.emblem;
        const view = motifCatalog[id].geometry.viewBox;
        const expectedRatio = view.width / view.height;
        const actualRatio = box.width / box.height;
        assert.ok(Math.abs(actualRatio - expectedRatio) / expectedRatio < 1e-3);

        const probePoints: Point[] = [
          [box.x + 0.5, box.y + 0.5],
          [box.x + box.width - 0.5, box.y + 0.5],
          [box.x + box.width - 0.5, box.y + box.height - 0.5],
          [box.x + 0.5, box.y + box.height - 0.5],
          [box.x + box.width / 2, box.y + box.height / 2],
        ];
        for (const pt of probePoints) {
          assert.equal(
            sampleRoleAt(detailed, pt),
            background,
            `Emblem box point (${pt[0].toFixed(1)}, ${pt[1].toFixed(1)}) straddled seam in ${detailed.id} at ${size.width}x${size.height}`,
          );
        }
        if (detailed.hostPolygon) {
          for (const corner of probePoints.slice(0, 4)) {
            assert.ok(
              minDistanceToPolygonBoundary(corner, detailed.hostPolygon) >= 1.5,
              `Emblem clearance too tight in ${detailed.id} at ${size.width}x${size.height}`,
            );
          }
        }
      }
    }
  }

  for (const expectedFamily of [
    'cross',
    'wedge',
    'diagonal',
    'saltire',
    'divided',
    'canton',
    'bordered',
    'center-emblem',
    'hoist-emblem',
  ]) {
    assert.ok(families.has(expectedFamily), `Missing family ${expectedFamily}`);
  }
  assert.ok(emblemCount >= 100 && plainCount >= 60, `Expected balanced emblem/plain mix (${emblemCount}/${plainCount})`);
  assert.ok(borderedFamilies.size >= 7, `Expected bordered variants across families, got ${borderedFamilies.size}`);
});

test('declared fieldSymmetry matches sampled field roles and paired nodes across 3:2, 1:4, and 4:1', () => {
  const GRID_X = 36;
  const GRID_Y = 24;

  for (let i = 0; i < 180; i++) {
    for (const size of SIZES) {
      const c = constructFlagDetailed(seedRng(i), size);
      const { width: W, height: H } = size;

      // Verify Nordic cross has intentional hoist shift while horizontal axis stays centered.
      if (c.id.startsWith('cross-nordic')) {
        assert.equal(c.fieldSymmetry, 'horizontal');
        const vBar = c.regions.find(
          (r) => r.role === 'division' && Math.abs(r.polygon[0][1]) < 1e-4 && Math.abs(r.polygon[2][1] - H) < 1e-4,
        );
        assert.ok(vBar, 'Nordic cross must have vertical division bar');
        const barCenterX = (vBar.polygon[0][0] + vBar.polygon[1][0]) / 2;
        assert.ok(barCenterX < W * 0.44, `Nordic cross must be shifted toward hoist, got ${barCenterX / W}`);
      }

      // Verify symmetric hoist wedge/chevron/pall has its apex strictly on y = H / 2.
      if (c.family === 'wedge' && !c.id.startsWith('wedge-double')) {
        const div = c.regions.find((r) => r.role === 'division');
        assert.ok(div);
        const onMidline = div.polygon.some(([, y]) => Math.abs(y - H / 2) < 1e-4);
        if (c.id.startsWith('wedge-hoist') || c.id.startsWith('wedge-chevron')) {
          assert.ok(onMidline, `${c.id} apex must lie strictly on y = H/2`);
        }
      }

      if (c.fieldSymmetry === 'asymmetric') continue;

      let checked = 0;
      let mismatches = 0;
      for (let gy = 0; gy < GRID_Y; gy++) {
        const y = ((gy + 0.5) / GRID_Y) * H;
        for (let gx = 0; gx < GRID_X; gx++) {
          const x = ((gx + 0.5) / GRID_X) * W;
          const r0 = sampleRoleAt(c, [x, y]);
          const checks: Point[] = [];
          if (c.fieldSymmetry === 'horizontal' || c.fieldSymmetry === 'both') {
            checks.push([x, H - y]);
          }
          if (c.fieldSymmetry === 'vertical' || c.fieldSymmetry === 'both') {
            checks.push([W - x, y]);
          }
          if (c.fieldSymmetry === 'half-turn') {
            checks.push([W - x, H - y]);
          }
          for (const mirror of checks) {
            checked++;
            if (sampleRoleAt(c, mirror) !== r0) mismatches++;
          }
        }
      }
      assert.equal(
        mismatches,
        0,
        `Symmetry ${c.fieldSymmetry} violated (${mismatches}/${checked}) for ${c.id} at ${W}x${H}`,
      );
    }
  }
});

test('bordered constructions preserve constant perpendicular border width at 3:2, 1:4, and 4:1', () => {
  let checkedWedges = 0;
  let checkedBends = 0;
  let checkedCrosses = 0;
  let checkedLozenges = 0;
  let checkedDiscs = 0;

  for (let i = 0; i < 240; i++) {
    for (const size of SIZES) {
      const c = constructFlagDetailed(seedRng(i), size);
      if (c.borderWidth === null) continue;
      const t = c.borderWidth;

      if (c.id.startsWith('wedge-hoist')) {
        const borderPoly = c.regions.find((r) => r.role === 'border')!.polygon;
        const divPoly = c.regions.find((r) => r.role === 'division')!.polygon;
        // Top-right diagonal of border is borderPoly[1] -> borderPoly[2]; inner is divPoly[0] -> divPoly[1].
        const d1 = pointToSegmentDistance(borderPoly[1], divPoly[0], divPoly[1]);
        const d2 = pointToSegmentDistance(borderPoly[2], divPoly[0], divPoly[1]);
        // Wait: borderPoly[2] is the miter apex; its perpendicular distance to the infinite line divPoly[0]->divPoly[1] equals t.
        const [ax, ay] = divPoly[0];
        const [bx, by] = divPoly[1];
        const len = Math.hypot(bx - ax, by - ay);
        const perpApex = Math.abs((by - ay) * borderPoly[2][0] - (bx - ax) * borderPoly[2][1] + bx * ay - by * ax) / len;
        const perpTop = Math.abs((by - ay) * borderPoly[1][0] - (bx - ax) * borderPoly[1][1] + bx * ay - by * ax) / len;
        assert.ok(Math.abs(perpTop - t) < 1e-3, `wedge top perp ${perpTop} != ${t}`);
        assert.ok(Math.abs(perpApex - t) < 1e-3, `wedge apex perp ${perpApex} != ${t}`);
        assert.ok(d1 > 0 && d2 > 0);
        checkedWedges++;
      }

      if (c.id.startsWith('diagonal-bend')) {
        const borderPoly = c.regions.find((r) => r.role === 'border')!.polygon;
        const divPoly = c.regions.find((r) => r.role === 'division')!.polygon;
        // Verify perpendicular distance from every interior border vertex to nearest division edge equals t.
        const interiorDivEdges: [Point, Point][] = [];
        for (let k = 0; k < divPoly.length; k++) {
          const a = divPoly[k];
          const b = divPoly[(k + 1) % divPoly.length];
          const onCanvasEdge =
            (Math.abs(a[0]) < 1e-3 && Math.abs(b[0]) < 1e-3) ||
            (Math.abs(a[0] - size.width) < 1e-3 && Math.abs(b[0] - size.width) < 1e-3) ||
            (Math.abs(a[1]) < 1e-3 && Math.abs(b[1]) < 1e-3) ||
            (Math.abs(a[1] - size.height) < 1e-3 && Math.abs(b[1] - size.height) < 1e-3);
          if (!onCanvasEdge) interiorDivEdges.push([a, b]);
        }
        assert.equal(interiorDivEdges.length, 2, 'diagonal bend must have exactly 2 interior parallel edges');
        // Check midpoints of the 2 interior border edges have exact perpendicular distance t to the parallel division edges.
        for (let k = 0; k < borderPoly.length; k++) {
          const a = borderPoly[k];
          const b = borderPoly[(k + 1) % borderPoly.length];
          const onCanvasEdge =
            (Math.abs(a[0]) < 1e-3 && Math.abs(b[0]) < 1e-3) ||
            (Math.abs(a[0] - size.width) < 1e-3 && Math.abs(b[0] - size.width) < 1e-3) ||
            (Math.abs(a[1]) < 1e-3 && Math.abs(b[1]) < 1e-3) ||
            (Math.abs(a[1] - size.height) < 1e-3 && Math.abs(b[1] - size.height) < 1e-3);
          if (onCanvasEdge) continue;
          const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          const dist = Math.min(...interiorDivEdges.map(([p, q]) => pointToSegmentDistance(mid, p, q)));
          assert.ok(Math.abs(dist - t) < 1e-2, `diagonal border width ${dist} != ${t}`);
        }
        checkedBends++;
      }

      if (c.id.startsWith('cross-nordic') || c.id.startsWith('cross-symmetric')) {
        const borders = c.regions.filter((r) => r.role === 'border');
        const divs = c.regions.filter((r) => r.role === 'division');
        const bVertW = borders[0].polygon[1][0] - borders[0].polygon[0][0];
        const dVertW = divs[0].polygon[1][0] - divs[0].polygon[0][0];
        const bHorzH = borders[1].polygon[2][1] - borders[1].polygon[1][1];
        const dHorzH = divs[1].polygon[2][1] - divs[1].polygon[1][1];
        assert.ok(Math.abs((bVertW - dVertW) / 2 - t) < 1e-3);
        assert.ok(Math.abs((bHorzH - dHorzH) / 2 - t) < 1e-3);
        checkedCrosses++;
      }

      if (c.id.startsWith('center-lozenge')) {
        const borderPoly = c.regions.find((r) => r.role === 'border')!.polygon;
        const divPoly = c.regions.find((r) => r.role === 'division')!.polygon;
        for (let k = 0; k < 4; k++) {
          const mid: Point = [
            (borderPoly[k][0] + borderPoly[(k + 1) % 4][0]) / 2,
            (borderPoly[k][1] + borderPoly[(k + 1) % 4][1]) / 2,
          ];
          const dist = pointToSegmentDistance(mid, divPoly[k], divPoly[(k + 1) % 4]);
          assert.ok(Math.abs(dist - t) < 1e-2, `lozenge border width ${dist} != ${t}`);
        }
        checkedLozenges++;
      }

      if (c.id.startsWith('center-disc') || c.id.startsWith('hoist-disc')) {
        const borderPoly = c.regions.find((r) => r.role === 'border')!.polygon;
        const divPoly = c.regions.find((r) => r.role === 'division')!.polygon;
        const cx = (divPoly[0][0] + divPoly[divPoly.length / 2][0]) / 2;
        const cy = (divPoly[0][1] + divPoly[divPoly.length / 2][1]) / 2;
        const rOut = Math.hypot(borderPoly[0][0] - cx, borderPoly[0][1] - cy);
        const rIn = Math.hypot(divPoly[0][0] - cx, divPoly[0][1] - cy);
        assert.ok(Math.abs(rOut - rIn - t) < 1e-3);
        checkedDiscs++;
      }
    }
  }

  assert.ok(checkedWedges > 0 && checkedBends > 0 && checkedCrosses > 0 && checkedLozenges > 0 && checkedDiscs > 0);
});
