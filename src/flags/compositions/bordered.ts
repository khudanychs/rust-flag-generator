import type { FlagLayer } from '../types.ts';
import { buildHorizontalStripes, makeRect, makeSlotBox } from './geometry.ts';
import type { CompositionDefinition } from './types.ts';

export const borderedCompositions: readonly CompositionDefinition[] = [
  {
    id: 'bordered-center',
    family: 'bordered',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const t = Math.min(minDim * 0.13, w * 0.18, h * 0.18);
      const iw = w - 2 * t;
      const ih = h - 2 * t;

      const layers: FlagLayer[] = [
        makeRect(0, 0, w, h, colors.primary),
        makeRect(t, t, iw, ih, colors.secondary),
      ];

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const trim = Math.max(2, t * 0.25);
        layers.push(
          makeRect(t, t, iw, trim, colors.accent),
          makeRect(t, t + ih - trim, iw, trim, colors.accent),
          makeRect(t, t, trim, ih, colors.accent),
          makeRect(t + iw - trim, t, trim, ih, colors.accent),
        );
      }

      const side = Math.min(iw, ih) * 0.64;
      layers.push(...makeSlotBox(motifId, w * 0.5, h * 0.5, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'bordered-stripes-wide',
    family: 'bordered',
    slotType: 'wide',
    requiredColorCount: 3,
    directBgRole: 'secondary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const t = Math.min(minDim * 0.11, w * 0.16, h * 0.16);
      const iw = w - 2 * t;
      const ih = h - 2 * t;

      const layers: FlagLayer[] = [
        makeRect(0, 0, w, h, colors.accent),
        ...buildHorizontalStripes(
          iw,
          ih,
          [0.25, 0.5, 0.25],
          [colors.primary, colors.secondary, colors.primary],
          t,
          t,
        ),
      ];

      layers.push(
        ...makeSlotBox(motifId, w * 0.5, h * 0.5, iw * 0.72, ih * 0.5 * 0.76, 'wide', colors.motif),
      );
      return layers;
    },
  },
];
