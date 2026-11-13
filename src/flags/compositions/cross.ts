import type { FlagLayer } from '../types.ts';
import { makeRect, makeSlotBox, roundCoord } from './geometry.ts';
import type { CompositionDefinition } from './types.ts';

export const crossCompositions: readonly CompositionDefinition[] = [
  {
    id: 'cross-symmetric-center',
    family: 'cross',
    slotType: 'center',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const armT = minDim * 0.24;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const borderT = armT * 1.38;
        layers.push(
          makeRect(cx - borderT * 0.5, 0, borderT, h, colors.accent),
          makeRect(0, cy - borderT * 0.5, w, borderT, colors.accent),
        );
      }

      layers.push(
        makeRect(cx - armT * 0.5, 0, armT, h, colors.secondary),
        makeRect(0, cy - armT * 0.5, w, armT, colors.secondary),
      );

      const hubRadius = roundCoord(armT * 0.96);
      layers.push({
        kind: 'circle',
        center: [roundCoord(cx), roundCoord(cy)],
        radius: hubRadius,
        fill: colors.secondary,
      });

      const side = hubRadius * 1.18;
      layers.push(...makeSlotBox(motifId, cx, cy, side, side, 'center', colors.motif));
      return layers;
    },
  },
  {
    id: 'cross-nordic-small',
    family: 'cross',
    slotType: 'small',
    requiredColorCount: 2,
    directBgRole: 'secondary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const crossX = w * 0.38;
      const crossY = h * 0.5;
      const armT = minDim * 0.22;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];

      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const borderT = armT * 1.38;
        layers.push(
          makeRect(crossX - borderT * 0.5, 0, borderT, h, colors.accent),
          makeRect(0, crossY - borderT * 0.5, w, borderT, colors.accent),
        );
      }

      layers.push(
        makeRect(crossX - armT * 0.5, 0, armT, h, colors.secondary),
        makeRect(0, crossY - armT * 0.5, w, armT, colors.secondary),
      );

      const hubRadius = roundCoord(armT * 0.88);
      layers.push({
        kind: 'circle',
        center: [roundCoord(crossX), roundCoord(crossY)],
        radius: hubRadius,
        fill: colors.secondary,
      });

      const side = hubRadius * 1.18;
      layers.push(...makeSlotBox(motifId, crossX, crossY, side, side, 'small', colors.motif));
      return layers;
    },
  },
  {
    id: 'cross-nordic-quarter-small',
    family: 'cross',
    slotType: 'small',
    requiredColorCount: 2,
    directBgRole: 'primary',
    render: ({ size, variant, colors, motifId }) => {
      const { width: w, height: h } = size;
      const minDim = Math.min(w, h);
      const crossX = w * 0.38;
      const crossY = h * 0.5;
      const armT = minDim * 0.18;
      const hasFimb =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary;
      const borderT = armT * 1.36;
      const layers: FlagLayer[] = [makeRect(0, 0, w, h, colors.primary)];

      if (hasFimb) {
        layers.push(
          makeRect(crossX - borderT * 0.5, 0, borderT, h, colors.accent),
          makeRect(0, crossY - borderT * 0.5, w, borderT, colors.accent),
        );
      }

      layers.push(
        makeRect(crossX - armT * 0.5, 0, armT, h, colors.secondary),
        makeRect(0, crossY - armT * 0.5, w, armT, colors.secondary),
      );

      const clearT = hasFimb ? borderT : armT;
      const qxMax = crossX - clearT * 0.5;
      const qyMax = crossY - clearT * 0.5;
      const side = Math.min(qxMax, qyMax) * 0.68;
      layers.push(
        ...makeSlotBox(motifId, qxMax * 0.5, qyMax * 0.5, side, side, 'small', colors.motif),
      );
      return layers;
    },
  },
];
