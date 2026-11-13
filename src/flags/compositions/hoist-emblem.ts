import type { FlagLayer } from '../types.ts';
import { buildVerticalStripes, makeRect, makeSlotBox } from './geometry.ts';
import type { CompositionDefinition } from './types.ts';

export const hoistEmblemCompositions: readonly CompositionDefinition[] = [
  {
    id: 'hoist-pillar-tall',
    family: 'hoist-emblem',
    slotType: 'tall',
    requiredColorCount: 2,
    directBgRole: 'primary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hoistW = w * 0.34;
      const layers: FlagLayer[] = [makeRect(0, 0, hoistW, h, colors.primary)];

      const borderW =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? w * 0.04
          : 0;
      if (borderW > 0) {
        layers.push(makeRect(hoistW, 0, borderW, h, colors.accent));
      }
      const flyStart = hoistW + borderW;
      layers.push(makeRect(flyStart, 0, w - flyStart, h, colors.secondary));

      layers.push(
        ...makeSlotBox(motifId, hoistW * 0.5, h * 0.5, hoistW * 0.72, h * 0.72, 'tall', colors.motif),
      );
      return layers;
    },
  },
  {
    id: 'hoist-bicolor-fly-tall',
    family: 'hoist-emblem',
    slotType: 'tall',
    requiredColorCount: 3,
    directBgRole: 'secondary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hoistW = w * 0.36;
      const flyW = w - hoistW;
      const layers: FlagLayer[] = [
        makeRect(0, 0, hoistW, h, colors.secondary),
        makeRect(hoistW, 0, flyW, h * 0.5, colors.primary),
        makeRect(hoistW, h * 0.5, flyW, h - h * 0.5, colors.accent),
      ];

      layers.push(
        ...makeSlotBox(motifId, hoistW * 0.5, h * 0.5, hoistW * 0.72, h * 0.72, 'tall', colors.motif),
      );
      return layers;
    },
  },
  {
    id: 'hoist-pale-center',
    family: 'hoist-emblem',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const thirdBand =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? colors.accent
          : colors.primary;
      const layers: FlagLayer[] = buildVerticalStripes(
        w,
        h,
        [0.24, 0.52, 0.24],
        [colors.primary, colors.secondary, thirdBand],
      );

      const side = Math.min(w * 0.52, h) * 0.72;
      layers.push(...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'hoist-fly-wide',
    family: 'hoist-emblem',
    slotType: 'wide',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const hoistW = w * 0.26;
      const layers: FlagLayer[] = [makeRect(0, 0, hoistW, h, colors.primary)];

      const borderW =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? w * 0.035
          : 0;
      if (borderW > 0) {
        layers.push(makeRect(hoistW, 0, borderW, h, colors.accent));
      }

      const flyStart = hoistW + borderW;
      const flyW = w - flyStart;
      layers.push(makeRect(flyStart, 0, flyW, h, colors.secondary));

      layers.push(
        ...makeSlotBox(
          motifId,
          flyStart + flyW * 0.5,
          h * 0.5,
          flyW * 0.72,
          h * 0.68,
          'wide',
          colors.motif,
        ),
      );
      return layers;
    },
  },
];
