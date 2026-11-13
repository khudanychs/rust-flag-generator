import type { FlagLayer } from '../types.ts';
import {
  buildHorizontalStripes,
  makeCenteredSymbol,
  makeRect,
  makeSlotBox,
} from './geometry.ts';
import type { CompositionDefinition } from './types.ts';

export const cantonCompositions: readonly CompositionDefinition[] = [
  {
    id: 'canton-grid-small',
    family: 'canton',
    slotType: 'small',
    requiredColorCount: 3,
    directBgRole: 'secondary',
    render: ({ size, colors, motifId }) => {
      const { width: w, height: h } = size;
      const stripeCount = 5;
      const stripeFills = Array.from({ length: stripeCount }, (_, i) =>
        i % 2 === 0 ? colors.primary : colors.accent,
      );
      const layers: FlagLayer[] = buildHorizontalStripes(
        w,
        h,
        Array(stripeCount).fill(1 / stripeCount),
        stripeFills,
      );

      const cantonW = w * 0.44;
      const cantonH = (3 * h) / stripeCount;
      layers.push(makeRect(0, 0, cantonW, cantonH, colors.secondary));

      if (motifId) {
        const cols = 2;
        const rows = 2;
        const padX = cantonW * 0.14;
        const padY = cantonH * 0.14;
        const cellW = (cantonW - 2 * padX) / cols;
        const cellH = (cantonH - 2 * padY) / rows;
        const side = Math.min(cellW, cellH) * 0.74;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const mx = padX + (c + 0.5) * cellW;
            const my = padY + (r + 0.5) * cellH;
            layers.push(...makeCenteredSymbol(motifId, mx, my, side, side, colors.motif));
          }
        }
      }
      return layers;
    },
  },
  {
    id: 'canton-ring-small',
    family: 'canton',
    slotType: 'small',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const layers: FlagLayer[] =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? buildHorizontalStripes(w, h, [0.5, 0.5], [colors.primary, colors.accent])
          : [makeRect(0, 0, w, h, colors.primary)];

      const cantonW = w * 0.45;
      const cantonH = h * 0.54;
      layers.push(makeRect(0, 0, cantonW, cantonH, colors.secondary));

      if (motifId) {
        const minC = Math.min(cantonW, cantonH);
        const cx = cantonW * 0.5;
        const cy = cantonH * 0.5;
        const ringRadius = minC * 0.30;
        const side = minC * 0.24;

        for (let i = 0; i < 5; i++) {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
          const mx = cx + Math.cos(angle) * ringRadius;
          const my = cy + Math.sin(angle) * ringRadius;
          layers.push(...makeCenteredSymbol(motifId, mx, my, side, side, colors.motif));
        }
      }
      return layers;
    },
  },
  {
    id: 'canton-emblem-center',
    family: 'canton',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const layers: FlagLayer[] =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? buildHorizontalStripes(
              w,
              h,
              [1 / 3, 1 / 3, 1 / 3],
              [colors.primary, colors.accent, colors.primary],
            )
          : [makeRect(0, 0, w, h, colors.primary)];

      const cantonW = w * 0.45;
      const cantonH = h * 0.54;
      layers.push(makeRect(0, 0, cantonW, cantonH, colors.secondary));

      const side = Math.min(cantonW, cantonH) * 0.68;
      layers.push(
        ...makeSlotBox(motifId, cantonW * 0.5, cantonH * 0.5, side, side, 'center', colors.motif),
      );
      return layers;
    },
  },
];
