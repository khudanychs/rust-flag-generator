import type { FlagLayer } from '../types.ts';
import {
  buildDiagonalBandPoints,
  makeCenteredSymbol,
  makeSlotBox,
  roundCoord,
} from './geometry.ts';
import type { CompositionDefinition } from './types.ts';

export const diagonalCompositions: readonly CompositionDefinition[] = [
  {
    id: 'diagonal-bend-small',
    family: 'diagonal',
    slotType: 'small',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const rising = variant % 2 === 0;
      const hasThird = colors.accent !== colors.primary && colors.accent !== colors.secondary;
      const otherFill = hasThird ? colors.accent : colors.primary;

      const layers: FlagLayer[] = rising
        ? [
            { kind: 'polygon', points: [[0, 0], [roundCoord(w), 0], [0, roundCoord(h)]], fill: colors.primary },
            { kind: 'polygon', points: [[roundCoord(w), 0], [roundCoord(w), roundCoord(h)], [0, roundCoord(h)]], fill: otherFill },
          ]
        : [
            { kind: 'polygon', points: [[0, 0], [roundCoord(w), 0], [roundCoord(w), roundCoord(h)]], fill: colors.primary },
            { kind: 'polygon', points: [[0, 0], [roundCoord(w), roundCoord(h)], [0, roundCoord(h)]], fill: otherFill },
          ];

      const ht = minDim * 0.16;
      if (variant >= 2 && colors.detail !== colors.secondary) {
        layers.push({
          kind: 'polygon',
          points: buildDiagonalBandPoints(w, h, ht * 1.24, rising),
          fill: colors.detail,
        });
      }

      layers.push({
        kind: 'polygon',
        points: buildDiagonalBandPoints(w, h, ht, rising),
        fill: colors.secondary,
      });

      if (motifId) {
        const len = Math.hypot(w, h);
        const frac = Math.min(0.45, (len * ht) / (w * h));
        const maxSidePerp = ((frac * 2 * w * h) / (w + h)) * 0.80;
        const maxSideSpacing = 0.22 * len * 0.68;
        const side = Math.min(maxSidePerp, maxSideSpacing);

        for (const t of [0.28, 0.5, 0.72]) {
          const mx = t * w;
          const my = rising ? (1 - t) * h : t * h;
          layers.push(...makeCenteredSymbol(motifId, mx, my, side, side, colors.motif));
        }
      }
      return layers;
    },
  },
  {
    id: 'diagonal-split-center',
    family: 'diagonal',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'primary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const layers: FlagLayer[] = [
        { kind: 'polygon', points: [[0, 0], [roundCoord(w), 0], [0, roundCoord(h)]], fill: colors.primary },
        { kind: 'polygon', points: [[roundCoord(w), 0], [roundCoord(w), roundCoord(h)], [0, roundCoord(h)]], fill: colors.secondary },
      ];

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        layers.push({
          kind: 'polygon',
          points: buildDiagonalBandPoints(w, h, minDim * 0.035, true),
          fill: colors.accent,
        });
      }

      const inradius = (w * h) / (w + h + Math.hypot(w, h));
      const side = inradius * 0.98;
      layers.push(
        ...makeSlotBox(motifId, inradius, inradius, side, side, 'center', colors.motif),
      );
      return layers;
    },
  },
];
