import type { FlagLayer } from '../types.ts';
import {
  buildDiagonalBandPoints,
  makeRect,
  makeSlotBox,
  roundCoord,
} from './geometry.ts';
import type { CompositionDefinition } from './types.ts';

export const saltireCompositions: readonly CompositionDefinition[] = [
  {
    id: 'saltire-medallion-center',
    family: 'saltire',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const ht = minDim * 0.11;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];

      const hasFimb =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary;
      if (hasFimb) {
        const fht = ht * 1.4;
        layers.push(
          { kind: 'polygon', points: buildDiagonalBandPoints(w, h, fht, false), fill: colors.accent },
          { kind: 'polygon', points: buildDiagonalBandPoints(w, h, fht, true), fill: colors.accent },
        );
      }

      layers.push(
        { kind: 'polygon', points: buildDiagonalBandPoints(w, h, ht, false), fill: colors.secondary },
        { kind: 'polygon', points: buildDiagonalBandPoints(w, h, ht, true), fill: colors.secondary },
      );

      const radius = roundCoord(minDim * 0.27);
      if (hasFimb) {
        layers.push({
          kind: 'circle',
          center: [roundCoord(w * 0.5), roundCoord(h * 0.5)],
          radius: roundCoord(radius * 1.15),
          fill: colors.accent,
        });
      }
      layers.push({
        kind: 'circle',
        center: [roundCoord(w * 0.5), roundCoord(h * 0.5)],
        radius,
        fill: colors.secondary,
      });

      const side = radius * 1.18;
      layers.push(
        ...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif),
      );
      return layers;
    },
  },
  {
    id: 'saltire-lozenge-small',
    family: 'saltire',
    slotType: 'small',
    requiredColorCount: 3,
    directBgRole: 'secondary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = roundCoord(w * 0.5);
      const cy = roundCoord(h * 0.5);
      const ht = minDim * 0.085;

      const layers: FlagLayer[] = [
        { kind: 'polygon', points: [[0, 0], [roundCoord(w), 0], [cx, cy]], fill: colors.primary },
        { kind: 'polygon', points: [[0, roundCoord(h)], [roundCoord(w), roundCoord(h)], [cx, cy]], fill: colors.primary },
        { kind: 'polygon', points: [[0, 0], [cx, cy], [0, roundCoord(h)]], fill: colors.accent },
        { kind: 'polygon', points: [[roundCoord(w), 0], [roundCoord(w), roundCoord(h)], [cx, cy]], fill: colors.accent },
        { kind: 'polygon', points: buildDiagonalBandPoints(w, h, ht, false), fill: colors.secondary },
        { kind: 'polygon', points: buildDiagonalBandPoints(w, h, ht, true), fill: colors.secondary },
      ];

      const dx = Math.min(w * 0.22, minDim * 0.34);
      const dy = Math.min(h * 0.26, minDim * 0.34);
      const odx = dx * 1.18;
      const ody = dy * 1.18;

      layers.push(
        {
          kind: 'polygon',
          points: [
            [cx, roundCoord(cy - ody)],
            [roundCoord(cx + odx), cy],
            [cx, roundCoord(cy + ody)],
            [roundCoord(cx - odx), cy],
          ],
          fill: colors.primary,
        },
        {
          kind: 'polygon',
          points: [
            [cx, roundCoord(cy - dy)],
            [roundCoord(cx + dx), cy],
            [cx, roundCoord(cy + dy)],
            [roundCoord(cx - dx), cy],
          ],
          fill: colors.secondary,
        },
      );

      const side = ((2 * dx * dy) / (dx + dy)) * 0.84;
      layers.push(...makeSlotBox(motifId, cx, cy, side, side, 'small', colors.motif));
      return layers;
    },
  },
];
