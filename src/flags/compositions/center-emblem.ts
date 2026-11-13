import type { FlagLayer } from '../types.ts';
import {
  buildHorizontalStripes,
  makeRect,
  makeSlotBox,
  roundCoord,
} from './geometry.ts';
import type { CompositionDefinition } from './types.ts';

export const centerEmblemCompositions: readonly CompositionDefinition[] = [
  {
    id: 'center-disc',
    family: 'center-emblem',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const layers: FlagLayer[] =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? buildHorizontalStripes(w, h, [0.5, 0.5], [colors.primary, colors.accent])
          : [makeRect(0, 0, w, h, colors.primary)];

      const radius = roundCoord(minDim * 0.34);
      layers.push({
        kind: 'circle',
        center: [roundCoord(w * 0.5), roundCoord(h * 0.5)],
        radius,
        fill: colors.secondary,
      });

      const side = radius * 1.18;
      layers.push(...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'center-lozenge',
    family: 'center-emblem',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hasThird = colors.accent !== colors.primary && colors.accent !== colors.secondary;
      const layers: FlagLayer[] =
        variant % 2 === 1 && hasThird
          ? [
              makeRect(0, 0, w * 0.5, h * 0.5, colors.primary),
              makeRect(w * 0.5, 0, w * 0.5, h * 0.5, colors.accent),
              makeRect(0, h * 0.5, w * 0.5, h * 0.5, colors.accent),
              makeRect(w * 0.5, h * 0.5, w * 0.5, h * 0.5, colors.primary),
            ]
          : [makeRect(0, 0, w, h, colors.primary)];

      const mx = w * 0.11;
      const my = h * 0.11;
      layers.push({
        kind: 'polygon',
        points: [
          [roundCoord(w * 0.5), roundCoord(my)],
          [roundCoord(w - mx), roundCoord(h * 0.5)],
          [roundCoord(w * 0.5), roundCoord(h - my)],
          [roundCoord(mx), roundCoord(h * 0.5)],
        ],
        fill: colors.secondary,
      });

      const dx = w * 0.39;
      const dy = h * 0.39;
      const side = ((2 * dx * dy) / (dx + dy)) * 0.84;
      layers.push(...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'center-fess-wide',
    family: 'center-emblem',
    slotType: 'wide',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const thirdBand =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? colors.accent
          : colors.primary;
      const layers: FlagLayer[] = buildHorizontalStripes(
        w,
        h,
        [0.24, 0.52, 0.24],
        [colors.primary, colors.secondary, thirdBand],
      );

      layers.push(
        ...makeSlotBox(motifId, w * 0.5, h * 0.5, w * 0.66, h * 0.52 * 0.76, 'wide', colors.motif),
      );
      return layers;
    },
  },
];
