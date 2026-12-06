import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderFlagSvg } from '../src/flags/render.ts';
import { createRng } from '../src/flags/seed.ts';
import {
  flagSymbols,
  historicMotifs,
  legacyMotifIds,
  motifCatalog,
  type HistoricMotifId,
} from '../src/flags/symbols.ts';
import type { Box, FlagDesign, FlagLayer, FlagSize, Point, SymbolId } from '../src/flags/types.ts';
import {
  V4_COMPOSITIONS,
  type V4Composition,
  type V4Layout,
  type V4Shape,
} from '../src/flags/v4/compositions.ts';
import { createV4Palette, type V4ColorCount, type V4ColorRole } from '../src/flags/v4/palette.ts';

const testsDir = path.dirname(fileURLToPath(import.meta.url));

const MOCK_ROLE_COLORS: Readonly<Record<V4ColorRole, string>> = {
  field: '#0f2d5e',
  secondary: '#f8fafc',
  accent: '#b91c1c',
  trim: '#facc15',
  motif: '#111827',
};

const TEST_SIZES: readonly FlagSize[] = [
  { width: 768, height: 512 }, // canonical 3:2
  { width: 160, height: 640 }, // extreme 1:4 portrait
  { width: 640, height: 160 }, // extreme 4:1 panoramic
];

function makeTestRng(seedNum: number) {
  return createRng([
    (0x9e3779b9 ^ Math.imul(seedNum, 0x85ebca6b)) >>> 0,
    (0x243f6a88 ^ Math.imul(seedNum + 17, 0xc2b2ae35)) >>> 0,
    (0xb7e15162 ^ Math.imul(seedNum + 53, 0x27d4eb2f)) >>> 0,
    (0x8aed2a6b ^ Math.imul(seedNum + 97, 0x165667b1)) >>> 0,
  ]);
}

function layoutToFlagDesign(layout: V4Layout): FlagDesign {
  return {
    size: layout.size,
    layers: layout.shapes.map((shape): FlagLayer => {
      const fill = MOCK_ROLE_COLORS[shape.role];
      switch (shape.kind) {
        case 'rect':
          return { kind: 'rect', box: shape.box, fill };
        case 'polygon':
          return { kind: 'polygon', points: shape.points, fill };
        case 'circle':
          return { kind: 'circle', center: shape.center, radius: shape.radius, fill };
        case 'symbol':
          return { kind: 'symbol', id: shape.id, box: shape.box, fill };
      }
    }),
  };
}

function polygonArea(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

function pointInPolygon(px: number, py: number, pts: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInBox(px: number, py: number, box: Box, tol = 0): boolean {
  return (
    px >= box.x - tol &&
    px <= box.x + box.width + tol &&
    py >= box.y - tol &&
    py <= box.y + box.height + tol
  );
}

function pointInShape(px: number, py: number, shape: V4Shape): boolean {
  switch (shape.kind) {
    case 'rect':
      return pointInBox(px, py, shape.box, 1e-6);
    case 'circle':
      return Math.hypot(px - shape.center[0], py - shape.center[1]) <= shape.radius + 1e-6;
    case 'polygon':
      return pointInPolygon(px, py, shape.points);
    case 'symbol':
      return pointInBox(px, py, shape.box, 1e-6);
  }
}

function findDirectBackgroundRole(shapes: readonly V4Shape[], symbolIndex: number): V4ColorRole {
  const sym = shapes[symbolIndex];
  assert.equal(sym.kind, 'symbol');
  const cx = sym.box.x + sym.box.width * 0.5;
  const cy = sym.box.y + sym.box.height * 0.5;

  for (let i = symbolIndex - 1; i >= 0; i--) {
    const bg = shapes[i];
    if (bg.kind === 'symbol') continue;
    if (pointInShape(cx, cy, bg)) {
      return bg.role;
    }
  }
  assert.fail(`Symbol ${sym.id} at (${cx}, ${cy}) had no underlying background shape`);
}

function assertLayoutValid(layout: V4Layout, expectedColorCount: V4ColorCount, label: string): void {
  const { width: w, height: h } = layout.size;
  const tol = 0.05;

  assert.ok(layout.shapes.length >= 2, `${label}: expected >= 2 shapes`);
  assert.equal(layout.shapes[0].kind, 'rect', `${label}: base layer must be full-bleed rect`);
  assert.equal(layout.shapes[0].role, 'field', `${label}: base layer must have role "field"`);
  assert.ok(
    Math.abs(layout.shapes[0].box.x) <= tol &&
      Math.abs(layout.shapes[0].box.y) <= tol &&
      Math.abs(layout.shapes[0].box.width - w) <= tol &&
      Math.abs(layout.shapes[0].box.height - h) <= tol,
    `${label}: base layer must cover full canvas ${w}x${h}`,
  );

  // Validate bounds of every shape.
  const symbolShapes: Array<{ shape: Extract<V4Shape, { kind: 'symbol' }>; index: number }> = [];
  for (let i = 0; i < layout.shapes.length; i++) {
    const shape = layout.shapes[i];
    if (shape.kind === 'rect') {
      assert.ok(shape.box.width > 0 && shape.box.height > 0, `${label}: rect non-positive size`);
      assert.ok(
        shape.box.x >= -tol &&
          shape.box.y >= -tol &&
          shape.box.x + shape.box.width <= w + tol &&
          shape.box.y + shape.box.height <= h + tol,
        `${label}: rect out of bounds`,
      );
    } else if (shape.kind === 'circle') {
      assert.ok(shape.radius > 0, `${label}: circle non-positive radius`);
      assert.ok(
        shape.center[0] - shape.radius >= -tol &&
          shape.center[1] - shape.radius >= -tol &&
          shape.center[0] + shape.radius <= w + tol &&
          shape.center[1] + shape.radius <= h + tol,
        `${label}: circle out of bounds`,
      );
    } else if (shape.kind === 'polygon') {
      assert.ok(shape.points.length >= 3, `${label}: polygon needs >= 3 vertices`);
      assert.ok(polygonArea(shape.points) > 1, `${label}: degenerate polygon area`);
      for (const [px, py] of shape.points) {
        assert.ok(
          px >= -tol && px <= w + tol && py >= -tol && py <= h + tol,
          `${label}: polygon point (${px}, ${py}) out of ${w}x${h}`,
        );
      }
    } else if (shape.kind === 'symbol') {
      assert.ok(shape.id in motifCatalog, `${label}: unknown symbol "${shape.id}"`);
      assert.ok(shape.box.width > 0 && shape.box.height > 0, `${label}: symbol non-positive box`);
      assert.ok(
        shape.box.x >= 2 - tol &&
          shape.box.y >= 2 - tol &&
          shape.box.x + shape.box.width <= w - 2 + tol &&
          shape.box.y + shape.box.height <= h - 2 + tol,
        `${label}: symbol ${shape.id} lacks visible edge margin in ${w}x${h}`,
      );
      if (w === 768 && h === 512) {
        assert.ok(
          Math.max(shape.box.width, shape.box.height) >= 32,
          `${label}: symbol ${shape.id} smaller than 32px at 768x512 (${shape.box.width}x${shape.box.height})`,
        );
        assert.ok(
          Math.min(shape.box.width, shape.box.height) >= 18,
          `${label}: symbol ${shape.id} minor dimension too thin at 768x512 (${shape.box.width}x${shape.box.height})`,
        );
      }
      symbolShapes.push({ shape, index: i });
    }
  }

  // Check pairwise disjointness & visible gap between repeated symbols, plus single-field containment.
  for (let i = 0; i < symbolShapes.length; i++) {
    const { shape: sA, index: idxA } = symbolShapes[i];
    const bgRole = findDirectBackgroundRole(layout.shapes, idxA);
    const pad = Math.min(sA.box.width, sA.box.height) * 0.02;
    const samplePts: Point[] = [
      [sA.box.x + pad, sA.box.y + pad],
      [sA.box.x + sA.box.width - pad, sA.box.y + pad],
      [sA.box.x + pad, sA.box.y + sA.box.height - pad],
      [sA.box.x + sA.box.width - pad, sA.box.y + sA.box.height - pad],
      [sA.box.x + sA.box.width * 0.5, sA.box.y + sA.box.height * 0.5],
    ];
    for (const [px, py] of samplePts) {
      let topRole: V4ColorRole = 'field';
      for (let k = idxA - 1; k >= 0; k--) {
        if (layout.shapes[k].kind === 'symbol') continue;
        if (pointInShape(px, py, layout.shapes[k])) {
          topRole = layout.shapes[k].role;
          break;
        }
      }
      assert.equal(
        topRole,
        bgRole,
        `${label}: symbol ${sA.id} straddles background border (${topRole} vs ${bgRole})`,
      );
    }

    for (let j = i + 1; j < symbolShapes.length; j++) {
      const sB = symbolShapes[j].shape;
      const gapX = Math.max(sA.box.x - (sB.box.x + sB.box.width), sB.box.x - (sA.box.x + sA.box.width));
      const gapY = Math.max(sA.box.y - (sB.box.y + sB.box.height), sB.box.y - (sA.box.y + sA.box.height));
      const gap = Math.max(gapX, gapY);
      assert.ok(gap >= 2, `${label}: repeated motifs overlap or lack spacing (gap=${gap.toFixed(2)})`);
    }
  }

  // Grid coverage + exact visible role verification.
  const cols = w >= h ? 72 : 36;
  const rows = w >= h ? 48 : 96;
  const visibleRoles = new Set<V4ColorRole>();

  for (let r = 0; r < rows; r++) {
    const py = ((r + 0.5) / rows) * h;
    for (let c = 0; c < cols; c++) {
      const px = ((c + 0.5) / cols) * w;
      let hitRole: V4ColorRole | null = null;
      for (let k = layout.shapes.length - 1; k >= 0; k--) {
        if (pointInShape(px, py, layout.shapes[k])) {
          hitRole = layout.shapes[k].role;
          break;
        }
      }
      assert.ok(hitRole !== null, `${label}: uncovered pixel at (${px.toFixed(1)}, ${py.toFixed(1)})`);
      visibleRoles.add(hitRole);
    }
  }

  const shapeRoles = new Set(layout.shapes.map((s) => s.role));
  const paletteRoles = new Set(layout.palette.roles);

  assert.equal(
    layout.palette.roles.length,
    expectedColorCount,
    `${label}: expected ${expectedColorCount} roles, got [${layout.palette.roles.join(', ')}]`,
  );
  assert.deepEqual(
    paletteRoles,
    shapeRoles,
    `${label}: palette.roles does not match emitted shape roles`,
  );
  assert.deepEqual(
    visibleRoles,
    paletteRoles,
    `${label}: visible rendered roles [${[...visibleRoles].join(', ')}] differ from palette.roles [${layout.palette.roles.join(', ')}]`,
  );

  for (const [a, b] of [...layout.palette.neighbors, ...layout.palette.focalPairs]) {
    assert.notEqual(a, b, `${label}: self-pair [${a}, ${b}] in palette`);
    assert.ok(paletteRoles.has(a) && paletteRoles.has(b), `${label}: pair [${a}, ${b}] references hidden role`);
  }

  for (const { shape, index } of symbolShapes) {
    const bgRole = findDirectBackgroundRole(layout.shapes, index);
    const hasPair = layout.palette.focalPairs.some(
      ([a, b]) => (a === shape.role && b === bgRole) || (a === bgRole && b === shape.role),
    );
    assert.ok(hasPair, `${label}: missing focalPair for motif (${shape.role} on ${bgRole})`);
  }
}

// ============================================================================
// Pure-TS SVG Path Flattener & 32px Rasterizer for Slot Legibility Verification
// ============================================================================

function flattenSvgPathToSubpaths(d: string): Point[][] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const subpaths: Point[][] = [];
  let cur: Point[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCmd = '';
  let lastCtrlX = 0;
  let lastCtrlY = 0;
  let idx = 0;

  const num = () => Number(tokens[idx++]);
  const isNum = () => idx < tokens.length && !/^[a-zA-Z]$/.test(tokens[idx]);

  const cubicAt = (p0: number, p1: number, p2: number, p3: number, t: number) => {
    const mt = 1 - t;
    return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
  };
  const quadAt = (p0: number, p1: number, p2: number, t: number) => {
    const mt = 1 - t;
    return mt * mt * p0 + 2 * mt * t * p1 + t * t * p2;
  };

  const arcToSubpath = (
    x1: number,
    y1: number,
    rxRaw: number,
    ryRaw: number,
    phiDeg: number,
    largeArc: number,
    sweep: number,
    x2: number,
    y2: number,
  ) => {
    if (x1 === x2 && y1 === y2) return;
    let rx = Math.abs(rxRaw);
    let ry = Math.abs(ryRaw);
    if (rx === 0 || ry === 0) {
      cur.push([x2, y2]);
      return;
    }
    const phi = (phiDeg * Math.PI) / 180;
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);
    const dx2 = (x1 - x2) / 2;
    const dy2 = (y1 - y2) / 2;
    const x1p = cosPhi * dx2 + sinPhi * dy2;
    const y1p = -sinPhi * dx2 + cosPhi * dy2;

    const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lambda > 1) {
      const s = Math.sqrt(lambda);
      rx *= s;
      ry *= s;
    }

    const numTerm = Math.max(
      0,
      rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p,
    );
    const denTerm = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    const factor = (largeArc === sweep ? -1 : 1) * Math.sqrt(denTerm === 0 ? 0 : numTerm / denTerm);
    const cxp = (factor * rx * y1p) / ry;
    const cyp = (-factor * ry * x1p) / rx;

    const centerX = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
    const centerY = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

    const vecAngle = (ux: number, uy: number, vx: number, vy: number) => {
      const sign = ux * vy - uy * vx < 0 ? -1 : 1;
      const dot = ux * vx + uy * vy;
      const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
      return sign * Math.acos(Math.max(-1, Math.min(1, len === 0 ? 1 : dot / len)));
    };

    const theta1 = vecAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dTheta = vecAngle(
      (x1p - cxp) / rx,
      (y1p - cyp) / ry,
      (-x1p - cxp) / rx,
      (-y1p - cyp) / ry,
    );
    if (sweep === 0 && dTheta > 0) dTheta -= 2 * Math.PI;
    if (sweep === 1 && dTheta < 0) dTheta += 2 * Math.PI;

    const steps = Math.max(8, Math.ceil((Math.abs(dTheta) / (Math.PI / 2)) * 8));
    for (let i = 1; i <= steps; i++) {
      const t = theta1 + (dTheta * i) / steps;
      const ex = rx * Math.cos(t);
      const ey = ry * Math.sin(t);
      cur.push([centerX + cosPhi * ex - sinPhi * ey, centerY + sinPhi * ex + cosPhi * ey]);
    }
  };

  while (idx < tokens.length) {
    let cmd = tokens[idx];
    if (/^[a-zA-Z]$/.test(cmd)) {
      idx++;
    } else {
      cmd = lastCmd === 'M' ? 'L' : lastCmd === 'm' ? 'l' : lastCmd;
    }

    const rel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'Z') {
      if (cur.length > 0) {
        subpaths.push(cur);
        cur = [];
      }
      cx = sx;
      cy = sy;
      lastCmd = cmd;
      continue;
    }

    do {
      if (upper === 'M') {
        if (cur.length > 0) {
          subpaths.push(cur);
        }
        const nx = num() + (rel ? cx : 0);
        const ny = num() + (rel ? cy : 0);
        cx = nx;
        cy = ny;
        sx = nx;
        sy = ny;
        cur = [[cx, cy]];
        lastCmd = cmd;
        break;
      } else if (upper === 'L') {
        cx = num() + (rel ? cx : 0);
        cy = num() + (rel ? cy : 0);
        cur.push([cx, cy]);
      } else if (upper === 'H') {
        cx = num() + (rel ? cx : 0);
        cur.push([cx, cy]);
      } else if (upper === 'V') {
        cy = num() + (rel ? cy : 0);
        cur.push([cx, cy]);
      } else if (upper === 'C') {
        const x1 = num() + (rel ? cx : 0);
        const y1 = num() + (rel ? cy : 0);
        const x2 = num() + (rel ? cx : 0);
        const y2 = num() + (rel ? cy : 0);
        const x = num() + (rel ? cx : 0);
        const y = num() + (rel ? cy : 0);
        for (let s = 1; s <= 10; s++) {
          const t = s / 10;
          cur.push([cubicAt(cx, x1, x2, x, t), cubicAt(cy, y1, y2, y, t)]);
        }
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x;
        cy = y;
      } else if (upper === 'S') {
        const prevUpper = lastCmd.toUpperCase();
        const x1 = prevUpper === 'C' || prevUpper === 'S' ? 2 * cx - lastCtrlX : cx;
        const y1 = prevUpper === 'C' || prevUpper === 'S' ? 2 * cy - lastCtrlY : cy;
        const x2 = num() + (rel ? cx : 0);
        const y2 = num() + (rel ? cy : 0);
        const x = num() + (rel ? cx : 0);
        const y = num() + (rel ? cy : 0);
        for (let s = 1; s <= 10; s++) {
          const t = s / 10;
          cur.push([cubicAt(cx, x1, x2, x, t), cubicAt(cy, y1, y2, y, t)]);
        }
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x;
        cy = y;
      } else if (upper === 'Q') {
        const x1 = num() + (rel ? cx : 0);
        const y1 = num() + (rel ? cy : 0);
        const x = num() + (rel ? cx : 0);
        const y = num() + (rel ? cy : 0);
        for (let s = 1; s <= 8; s++) {
          const t = s / 8;
          cur.push([quadAt(cx, x1, x, t), quadAt(cy, y1, y, t)]);
        }
        lastCtrlX = x1;
        lastCtrlY = y1;
        cx = x;
        cy = y;
      } else if (upper === 'T') {
        const prevUpper = lastCmd.toUpperCase();
        const x1 = prevUpper === 'Q' || prevUpper === 'T' ? 2 * cx - lastCtrlX : cx;
        const y1 = prevUpper === 'Q' || prevUpper === 'T' ? 2 * cy - lastCtrlY : cy;
        const x = num() + (rel ? cx : 0);
        const y = num() + (rel ? cy : 0);
        for (let s = 1; s <= 8; s++) {
          const t = s / 8;
          cur.push([quadAt(cx, x1, x, t), quadAt(cy, y1, y, t)]);
        }
        lastCtrlX = x1;
        lastCtrlY = y1;
        cx = x;
        cy = y;
      } else if (upper === 'A') {
        const rx = num();
        const ry = num();
        const rot = num();
        const largeArc = num();
        const sweep = num();
        const x = num() + (rel ? cx : 0);
        const y = num() + (rel ? cy : 0);
        arcToSubpath(cx, cy, rx, ry, rot, largeArc, sweep, x, y);
        cx = x;
        cy = y;
      } else {
        break;
      }
      lastCmd = cmd;
    } while (isNum());
  }

  if (cur.length > 0) subpaths.push(cur);
  return subpaths;
}

function pointInSubpaths(
  px: number,
  py: number,
  subpaths: readonly (readonly Point[])[],
  fillRule: 'nonzero' | 'evenodd',
): boolean {
  if (fillRule === 'evenodd') {
    let inside = false;
    for (const poly of subpaths) {
      if (pointInPolygon(px, py, poly)) inside = !inside;
    }
    return inside;
  }
  let winding = 0;
  for (const poly of subpaths) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      if (y1 <= py) {
        if (y2 > py && (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1) > 0) {
          winding++;
        }
      } else if (y2 <= py && (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1) < 0) {
        winding--;
      }
    }
  }
  return winding !== 0;
}

function rasterizeSymbol32px(id: SymbolId): {
  readonly filledPixels: number;
  readonly totalPixels: number;
  readonly spanX: number;
  readonly spanY: number;
} {
  const geom = motifCatalog[id].geometry;
  const vb = geom.viewBox;
  const slotPx = 32;
  const scale = Math.min(slotPx / vb.width, slotPx / vb.height);
  const scaledW = vb.width * scale;
  const scaledH = vb.height * scale;
  const offX = (slotPx - scaledW) / 2;
  const offY = (slotPx - scaledH) / 2;

  const parsedPaths = geom.paths.map((p) => ({
    fillRule: p.fillRule,
    subpaths: flattenSvgPathToSubpaths(p.d),
  }));

  let filledPixels = 0;
  let minX = slotPx;
  let maxX = -1;
  let minY = slotPx;
  let maxY = -1;

  for (let py = 0; py < slotPx; py++) {
    for (let px = 0; px < slotPx; px++) {
      const vx = vb.x + (px + 0.5 - offX) / scale;
      const vy = vb.y + (py + 0.5 - offY) / scale;
      let hit = false;
      for (const pathItem of parsedPaths) {
        if (pointInSubpaths(vx, vy, pathItem.subpaths, pathItem.fillRule)) {
          hit = true;
          break;
        }
      }
      if (hit) {
        filledPixels++;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
  }

  return {
    filledPixels,
    totalPixels: slotPx * slotPx,
    spanX: maxX >= minX ? maxX - minX + 1 : 0,
    spanY: maxY >= minY ? maxY - minY + 1 : 0,
  };
}

function buildCoverageGapSummary(): {
  readonly plainCompositions: readonly V4Composition[];
  readonly plainFamilies: readonly string[];
  readonly htmlPath: string;
  readonly summaryLines: readonly string[];
} {
  const plainCompositions: V4Composition[] = [];
  const plainFamiliesSet = new Set<string>();
  const sampleTiles: string[] = [];

  for (let idx = 0; idx < V4_COMPOSITIONS.length; idx++) {
    const comp = V4_COMPOSITIONS[idx];
    const cc = comp.colorCounts.includes(3) ? 3 : comp.colorCounts[0];
    const layout = comp.sample(cc, makeTestRng(idx + 100))({ width: 240, height: 160 });
    const hasMotif = layout.shapes.some((s) => s.kind === 'symbol');
    if (!hasMotif) {
      plainCompositions.push(comp);
      plainFamiliesSet.add(comp.family);
    }
    const svg = renderFlagSvg(layoutToFlagDesign(layout), flagSymbols);
    sampleTiles.push(`
      <div class="card">
        <div class="thumb">${svg}</div>
        <div class="meta"><strong>${comp.id}</strong><span>${comp.family} (${hasMotif ? 'motif' : 'plain'})</span></div>
      </div>`);
  }

  // Analyze motif catalog slot & aspect coverage gaps.
  const gaps: string[] = [];
  const families = new Set(Object.values(motifCatalog).map((e) => e.family));
  for (const fam of [...families].sort()) {
    const entries = Object.entries(motifCatalog).filter(([, e]) => e.family === fam);
    const smallCount = entries.filter(([, e]) => (e.slots as readonly string[]).includes('small')).length;
    const wideCount = entries.filter(([, e]) => (e.slots as readonly string[]).includes('wide')).length;
    const tallCount = entries.filter(([, e]) => (e.slots as readonly string[]).includes('tall')).length;
    if (smallCount < 3) {
      gaps.push(`[motif-gap] family="${fam}" has only ${smallCount} 'small'-slot motifs (limits rhythmic repetition)`);
    }
    if (wideCount === 0) {
      gaps.push(`[motif-gap] family="${fam}" has 0 'wide'-slot motifs (cannot appear in horizontal fess/fly wide slots)`);
    }
    if (tallCount === 0) {
      gaps.push(`[motif-gap] family="${fam}" has 0 'tall'-slot motifs (cannot appear in vertical hoist pillar slots)`);
    }
  }

  const extremeAspectMotifs = Object.entries(motifCatalog)
    .filter(([, e]) => {
      const ar = e.geometry.viewBox.width / e.geometry.viewBox.height;
      return ar < 0.45 || ar > 2.0;
    })
    .map(([id, e]) => `${id} (${(e.geometry.viewBox.width / e.geometry.viewBox.height).toFixed(2)}:1)`);
  if (extremeAspectMotifs.length > 0) {
    gaps.push(
      `[aspect-gap] ${extremeAspectMotifs.length} extreme-aspect motifs (${extremeAspectMotifs.join(', ')}) shrink on minor axis in square slots`,
    );
  }

  const outDir = path.resolve(testsDir, '../test-output');
  fs.mkdirSync(outDir, { recursive: true });
  const htmlPath = path.join(outDir, 'v4-compositions-contact-sheet.html');
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>v4 Compositions Contact Sheet &amp; Coverage Gaps</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 20px; background: #f8fafc; color: #0f172a; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; margin-bottom: 24px; }
    .card { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; }
    .thumb svg { width: 100%; height: auto; display: block; border: 1px solid #e2e8f0; }
    .meta { margin-top: 8px; display: flex; flex-direction: column; font-size: 12px; }
    .meta span { color: #475569; }
    ul { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px 28px; font-size: 13px; }
  </style>
</head>
<body>
  <h1>v4 Compositions Contact Sheet (${V4_COMPOSITIONS.length} compositions, ${plainCompositions.length} motif-free across ${plainFamiliesSet.size} families)</h1>
  <div class="grid">${sampleTiles.join('\n')}</div>
  <h2>Motif Catalog Coverage Gaps</h2>
  <ul>${gaps.map((g) => `<li>${g}</li>`).join('\n')}</ul>
</body>
</html>
`;
  fs.writeFileSync(htmlPath, html, 'utf8');

  return {
    plainCompositions,
    plainFamilies: [...plainFamiliesSet].sort(),
    htmlPath,
    summaryLines: gaps,
  };
}

test('V4_COMPOSITIONS structure, motif-free coverage, and family breadth', () => {
  const ids = new Set<string>();
  const families = new Set<string>();

  for (const comp of V4_COMPOSITIONS) {
    assert.ok(comp.id.length > 0, 'Composition id must be non-empty');
    assert.equal(ids.has(comp.id), false, `Duplicate composition id "${comp.id}"`);
    ids.add(comp.id);
    families.add(comp.family);
    assert.ok(comp.colorCounts.length >= 1, `${comp.id}: must support at least one colorCount`);
  }

  assert.ok(families.size >= 8, `Expected >= 8 families, got ${families.size}`);

  const summary = buildCoverageGapSummary();
  assert.ok(
    summary.plainCompositions.length >= 8,
    `Expected >= 8 motif-free compositions, got ${summary.plainCompositions.length}`,
  );
  assert.ok(
    summary.plainFamilies.length >= 4,
    `Expected >= 4 motif-free families, got ${summary.plainFamilies.length}`,
  );
  assert.ok(fs.existsSync(summary.htmlPath), 'Contact sheet HTML should be written');
  assert.ok(summary.summaryLines.length > 0, 'Coverage gap summary should identify catalog gaps');
  console.info(
    `v4 compositions summary: ${V4_COMPOSITIONS.length} compositions, ${summary.plainCompositions.length} plain across ${summary.plainFamilies.length} families; contact sheet: ${summary.htmlPath}`,
  );
  for (const line of summary.summaryLines) {
    console.info(`  ${line}`);
  }
});

test('all V4_COMPOSITIONS produce 100% canvas coverage, exact visible roles, valid bounds across 1:4..4:1, and distinguishable variants', () => {
  const colorCountsSupported: Record<V4ColorCount, number> = { 2: 0, 3: 0, 4: 0, 5: 0 };

  for (let compIdx = 0; compIdx < V4_COMPOSITIONS.length; compIdx++) {
    const comp = V4_COMPOSITIONS[compIdx];

    for (const colorCount of comp.colorCounts) {
      colorCountsSupported[colorCount]++;
      const variantSignatures = new Set<string>();

      // Sample 10 variants per (composition, colorCount) across 3:2, 1:4, and 4:1.
      for (let sampleIdx = 0; sampleIdx < 10; sampleIdx++) {
        const rng = makeTestRng(compIdx * 1009 + colorCount * 101 + sampleIdx);
        const recipe = comp.sample(colorCount, rng);

        const baseLayout = recipe(TEST_SIZES[0]);
        assert.equal(baseLayout.compositionId, comp.id);
        assert.equal(baseLayout.family, comp.family);

        const baseSvg = renderFlagSvg(layoutToFlagDesign(baseLayout), flagSymbols);
        assert.ok(baseSvg.includes('<svg'), `${comp.id}: invalid SVG output`);
        variantSignatures.add(baseSvg);

        for (const size of TEST_SIZES) {
          const layout = recipe(size);
          assertLayoutValid(
            layout,
            colorCount,
            `${comp.id}#c${colorCount}#s${sampleIdx}@${size.width}x${size.height}`,
          );
          assert.deepEqual(
            layout.palette.roles,
            baseLayout.palette.roles,
            `${comp.id}: palette.roles changed across aspect ratio ${size.width}x${size.height}`,
          );

          const baseMotifs = baseLayout.shapes
            .filter((s): s is Extract<V4Shape, { kind: 'symbol' }> => s.kind === 'symbol')
            .map((s) => s.id);
          const resizedMotifs = layout.shapes
            .filter((s): s is Extract<V4Shape, { kind: 'symbol' }> => s.kind === 'symbol')
            .map((s) => s.id);
          assert.deepEqual(
            resizedMotifs,
            baseMotifs,
            `${comp.id}: motif IDs changed across aspect ratio ${size.width}x${size.height}`,
          );
        }
      }

      // Parameterized compositions must yield distinct variants across random draws (except deterministic single-mode cases).
      assert.ok(
        variantSignatures.size >= 2,
        `${comp.id} (colorCount=${colorCount}): expected >= 2 distinct variants, got ${variantSignatures.size}`,
      );
    }
  }

  for (const count of [2, 3, 4, 5] as const) {
    assert.ok(
      colorCountsSupported[count] >= 12,
      `Expected >= 12 compositions supporting colorCount=${count}, got ${colorCountsSupported[count]}`,
    );
  }

  // Every structural family must have at least one 2-color motif-bearing composition.
  const twoColorMotifFamilies = new Set<string>();
  for (let compIdx = 0; compIdx < V4_COMPOSITIONS.length; compIdx++) {
    const comp = V4_COMPOSITIONS[compIdx];
    if (!comp.colorCounts.includes(2)) continue;
    const layout = comp.sample(2, makeTestRng(compIdx + 777))(TEST_SIZES[0]);
    if (layout.shapes.some((s) => s.kind === 'symbol')) {
      twoColorMotifFamilies.add(comp.family);
    }
  }
  assert.equal(
    twoColorMotifFamilies.size,
    9,
    `Expected all 9 families to support 2-color motif-bearing compositions, got ${twoColorMotifFamilies.size}`,
  );
});

test('32px motif rasterization legibility and ASSET_CREDITS provenance across all catalog symbols while v4 stays on legacy motifs', () => {
  const reachedSymbols = new Set<SymbolId>();

  for (let compIdx = 0; compIdx < V4_COMPOSITIONS.length; compIdx++) {
    const comp = V4_COMPOSITIONS[compIdx];
    for (const colorCount of comp.colorCounts) {
      for (let sampleIdx = 0; sampleIdx < 48; sampleIdx++) {
        const recipe = comp.sample(colorCount, makeTestRng(compIdx * 9973 + colorCount * 389 + sampleIdx));
        const layout = recipe({ width: 768, height: 512 });
        for (const shape of layout.shapes) {
          if (shape.kind === 'symbol') {
            reachedSymbols.add(shape.id);
          }
        }
      }
    }
  }

  const legacySet = new Set<SymbolId>(legacyMotifIds);
  assert.equal(legacyMotifIds.length, 124, `Expected 124 legacy motifs, got ${legacyMotifIds.length}`);
  for (const id of reachedSymbols) {
    assert.ok(legacySet.has(id), `v4 sampled non-legacy symbol "${id}"`);
  }
  assert.equal(
    reachedSymbols.size,
    legacyMotifIds.length,
    `Expected all ${legacyMotifIds.length} legacy catalog symbols to be reachable by v4, reached ${reachedSymbols.size}`,
  );

  const allCatalogIds = Object.keys(motifCatalog) as SymbolId[];
  const historicIds = Object.keys(historicMotifs) as HistoricMotifId[];
  assert.equal(historicIds.length, 6, `Expected 6 historic motifs, got ${historicIds.length}`);
  assert.equal(
    allCatalogIds.length,
    legacyMotifIds.length + historicIds.length,
    `Expected 130 total catalog symbols, got ${allCatalogIds.length}`,
  );

  const creditsText = fs.readFileSync(path.resolve(testsDir, '../ASSET_CREDITS.md'), 'utf8');

  for (const id of allCatalogIds) {
    const entry = motifCatalog[id];
    if (entry.origin !== 'original') {
      assert.ok(
        entry.origin.license === 'CC0-1.0' || entry.origin.license === 'Public Domain',
        `${id}: unapproved license ${entry.origin.license}`,
      );
      assert.ok(
        creditsText.includes(`### \`${id}\``),
        `${id}: missing section in ASSET_CREDITS.md`,
      );
      assert.ok(
        creditsText.includes(entry.origin.url),
        `${id}: missing source URL ${entry.origin.url} in ASSET_CREDITS.md`,
      );
      assert.ok(
        creditsText.includes(entry.origin.author),
        `${id}: missing author ${entry.origin.author} in ASSET_CREDITS.md`,
      );
    }

    const raster = rasterizeSymbol32px(id);
    const fillRatio = raster.filledPixels / raster.totalPixels;
    assert.ok(
      fillRatio >= 0.08 && fillRatio <= 0.9,
      `${id}: 32px raster fillRatio=${fillRatio.toFixed(3)} out of legible range [0.08, 0.90]`,
    );
    assert.ok(
      raster.spanX >= 5 && raster.spanY >= 5,
      `${id}: 32px raster span ${raster.spanX}x${raster.spanY} too thin`,
    );
  }
});

test('palette requests from all V4 compositions resolve cleanly via createV4Palette', () => {
  for (let compIdx = 0; compIdx < V4_COMPOSITIONS.length; compIdx++) {
    const comp = V4_COMPOSITIONS[compIdx];
    for (const colorCount of comp.colorCounts) {
      const rng = makeTestRng(compIdx * 1009 + colorCount * 97 + 13);
      const recipe = comp.sample(colorCount, rng);
      const layout = recipe({ width: 768, height: 512 });
      const palette = createV4Palette(layout.palette, rng);
      const hexSet = new Set<string>();
      for (const role of layout.palette.roles) {
        const hex = palette[role];
        assert.match(hex ?? '', /^#[0-9a-f]{6}$/i, `${comp.id}: missing/invalid color for role=${role}`);
        hexSet.add(hex!);
      }
      assert.equal(
        hexSet.size,
        layout.palette.roles.length,
        `${comp.id} (colorCount=${colorCount}): expected distinct colors per visible role`,
      );
    }
  }
});
