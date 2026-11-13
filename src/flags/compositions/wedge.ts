import type { FlagLayer } from '../types.ts';
import {
  buildHorizontalStripes,
  makeRect,
  makeSlotBox,
  roundCoord,
} from './geometry.ts';
import type { CompositionDefinition } from './types.ts';

export const wedgeCompositions: readonly CompositionDefinition[] = [
  {
    id: 'wedge-hoist-center',
    family: 'wedge',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hasThird = colors.accent !== colors.primary && colors.accent !== colors.secondary;
      const layers: FlagLayer[] =
        variant % 2 === 0 && hasThird
          ? buildHorizontalStripes(w, h, [0.5, 0.5], [colors.primary, colors.accent])
          : buildHorizontalStripes(
              w,
              h,
              [0.25, 0.5, 0.25],
              [colors.primary, hasThird ? colors.accent : colors.primary, colors.primary],
            );

      const apexX = Math.min(w * 0.54, Math.max(w * 0.42, h * 0.55));
      if (variant >= 2 && hasThird) {
        const fimbApex = Math.min(w * 0.62, apexX * 1.16);
        layers.push({
          kind: 'polygon',
          points: [[0, 0], [roundCoord(fimbApex), roundCoord(h * 0.5)], [0, roundCoord(h)]],
          fill: colors.detail,
        });
      }
      layers.push({
        kind: 'polygon',
        points: [[0, 0], [roundCoord(apexX), roundCoord(h * 0.5)], [0, roundCoord(h)]],
        fill: colors.secondary,
      });

      const cx = apexX * 0.35;
      const cy = h * 0.5;
      const halfW = Math.min(cx * 0.62, (apexX - cx) * 0.45);
      const halfH = 0.78 * (h * 0.5) * (1 - (cx + halfW) / apexX);
      const side = Math.min(halfW, halfH) * 2;
      layers.push(...makeSlotBox(motifId, cx, cy, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'wedge-pall-small',
    family: 'wedge',
    slotType: 'small',
    requiredColorCount: 3,
    directBgRole: 'primary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const ht = minDim * 0.11;
      const layers: FlagLayer[] = buildHorizontalStripes(
        w,
        h,
        [0.5, 0.5],
        [colors.primary, colors.accent],
      );

      if (colors.detail !== colors.secondary && colors.detail !== colors.primary && colors.detail !== colors.accent) {
        layers.push(
          {
            kind: 'polygon',
            points: [[0, 0], [roundCoord(w * 0.52), roundCoord(h * 0.5)], [0, roundCoord(h)]],
            fill: colors.detail,
          },
          makeRect(w * 0.43, h * 0.5 - ht * 1.35, w * 0.57, ht * 2.7, colors.detail),
        );
      }

      layers.push(
        {
          kind: 'polygon',
          points: [[0, 0], [roundCoord(w * 0.46), roundCoord(h * 0.5)], [0, roundCoord(h)]],
          fill: colors.secondary,
        },
        makeRect(w * 0.41, h * 0.5 - ht, w * 0.59, ht * 2, colors.secondary),
      );

      const hoistApexX = w * 0.35;
      layers.push({
        kind: 'polygon',
        points: [[0, 0], [roundCoord(hoistApexX), roundCoord(h * 0.5)], [0, roundCoord(h)]],
        fill: colors.primary,
      });

      const cx = hoistApexX * 0.35;
      const cy = h * 0.5;
      const halfW = Math.min(cx * 0.62, (hoistApexX - cx) * 0.45);
      const halfH = 0.78 * (h * 0.5) * (1 - (cx + halfW) / hoistApexX);
      const side = Math.min(halfW, halfH) * 2;
      layers.push(...makeSlotBox(motifId, cx, cy, side, side, 'small', colors.motif));
      return layers;
    },
  },
  {
    id: 'wedge-fly-wide',
    family: 'wedge',
    slotType: 'wide',
    requiredColorCount: 2,
    directBgRole: 'primary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];
      const apexX = Math.min(w * 0.32, Math.max(w * 0.24, h * 0.45));

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        layers.push({
          kind: 'polygon',
          points: [[0, 0], [roundCoord(apexX * 1.15), roundCoord(h * 0.5)], [0, roundCoord(h)]],
          fill: colors.accent,
        });
      }

      layers.push({
        kind: 'polygon',
        points: [[0, 0], [roundCoord(apexX), roundCoord(h * 0.5)], [0, roundCoord(h)]],
        fill: colors.secondary,
      });

      const fimbEdge =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? apexX * 1.15
          : apexX;
      const flyW = w - fimbEdge;
      const cx = fimbEdge + flyW * 0.52;
      layers.push(
        ...makeSlotBox(motifId, cx, h * 0.5, flyW * 0.72, h * 0.68, 'wide', colors.motif),
      );
      return layers;
    },
  },
];
