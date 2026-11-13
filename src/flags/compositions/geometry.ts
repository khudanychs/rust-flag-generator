import type { Box, FlagLayer, Point, SymbolId } from '../types.ts';
import type { SlotType } from './types.ts';

export function roundCoord(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function makeRect(
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
): FlagLayer {
  return {
    kind: 'rect',
    box: {
      x: roundCoord(x),
      y: roundCoord(y),
      width: roundCoord(width),
      height: roundCoord(height),
    },
    fill,
  };
}

export function makeCenteredSymbol(
  id: SymbolId | null,
  cx: number,
  cy: number,
  width: number,
  height: number,
  fill: string,
): FlagLayer[] {
  if (!id) return [];
  const bw = roundCoord(Math.max(1, width));
  const bh = roundCoord(Math.max(1, height));
  const box: Box = {
    x: roundCoord(cx - bw / 2),
    y: roundCoord(cy - bh / 2),
    width: bw,
    height: bh,
  };
  return [{ kind: 'symbol', id, box, fill }];
}

export function makeSlotBox(
  id: SymbolId | null,
  cx: number,
  cy: number,
  availW: number,
  availH: number,
  slotType: SlotType,
  fill: string,
): FlagLayer[] {
  if (!id) return [];
  if (slotType === 'wide') {
    const bw = availW;
    const bh = Math.min(availH, availW * 0.72);
    return makeCenteredSymbol(id, cx, cy, bw, bh, fill);
  }
  if (slotType === 'tall') {
    const bh = availH;
    const bw = Math.min(availW, availH * 0.72);
    return makeCenteredSymbol(id, cx, cy, bw, bh, fill);
  }
  const side = Math.min(availW, availH);
  return makeCenteredSymbol(id, cx, cy, side, side, fill);
}

export function buildHorizontalStripes(
  w: number,
  h: number,
  fractions: readonly number[],
  fills: readonly string[],
  originX = 0,
  originY = 0,
): FlagLayer[] {
  const layers: FlagLayer[] = [];
  let cursor = originY;
  const endY = originY + h;

  for (let i = 0; i < fractions.length; i++) {
    const next = i === fractions.length - 1 ? endY : cursor + h * fractions[i];
    layers.push(makeRect(originX, cursor, w, next - cursor, fills[i]));
    cursor = next;
  }
  return layers;
}

export function buildVerticalStripes(
  w: number,
  h: number,
  fractions: readonly number[],
  fills: readonly string[],
): FlagLayer[] {
  const layers: FlagLayer[] = [];
  let cursor = 0;

  for (let i = 0; i < fractions.length; i++) {
    const next = i === fractions.length - 1 ? w : cursor + w * fractions[i];
    layers.push(makeRect(cursor, 0, next - cursor, h, fills[i]));
    cursor = next;
  }
  return layers;
}

/**
 * Builds a clipped diagonal band polygon inside [0, w] x [0, h]
 * along either the rising diagonal (0,h)->(w,0) or falling diagonal (0,0)->(w,h).
 * Returns exact parallel offsets with fraction `frac = min(0.45, len * halfThickness / (w * h))`.
 */
export function buildDiagonalBandPoints(
  w: number,
  h: number,
  halfThickness: number,
  rising: boolean,
): readonly Point[] {
  const len = Math.hypot(w, h);
  const frac = Math.min(0.45, (len * halfThickness) / (w * h));
  const dx = w * frac;
  const dy = h * frac;

  if (rising) {
    return [
      [0, roundCoord(h)],
      [0, roundCoord(h - dy)],
      [roundCoord(w - dx), 0],
      [roundCoord(w), 0],
      [roundCoord(w), roundCoord(dy)],
      [roundCoord(dx), roundCoord(h)],
    ];
  }
  return [
    [0, 0],
    [roundCoord(dx), 0],
    [roundCoord(w), roundCoord(h - dy)],
    [roundCoord(w), roundCoord(h)],
    [roundCoord(w - dx), roundCoord(h)],
    [0, roundCoord(dy)],
  ];
}
