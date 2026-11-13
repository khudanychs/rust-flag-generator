import type { FlagLayer } from '../types.ts';
import {
  buildHorizontalStripes,
  buildVerticalStripes,
  makeRect,
} from './geometry.ts';
import type { CompositionDefinition } from './types.ts';

export const dividedCompositions: readonly CompositionDefinition[] = [
  {
    id: 'divided-bicolor-horizontal',
    family: 'divided',
    slotType: null,
    requiredColorCount: 2,
    directBgRole: null,
    render: ({ size, variant, colors }) => {
      const { width: w, height: h } = size;
      const layers: FlagLayer[] = buildHorizontalStripes(
        w,
        h,
        [0.5, 0.5],
        [colors.primary, colors.secondary],
      );
      if (variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const fimbH = Math.min(h * 0.10, Math.min(w, h) * 0.10);
        layers.push(makeRect(0, h * 0.5 - fimbH * 0.5, w, fimbH, colors.accent));
      }
      return layers;
    },
  },
  {
    id: 'divided-tricolor-horizontal',
    family: 'divided',
    slotType: null,
    requiredColorCount: 3,
    directBgRole: null,
    render: ({ size, variant, colors }) => {
      const { width: w, height: h } = size;
      const fractions = variant % 2 === 0 ? [1 / 3, 1 / 3, 1 / 3] : [0.25, 0.5, 0.25];
      return buildHorizontalStripes(w, h, fractions, [
        colors.primary,
        colors.secondary,
        colors.accent,
      ]);
    },
  },
  {
    id: 'divided-tricolor-vertical',
    family: 'divided',
    slotType: null,
    requiredColorCount: 3,
    directBgRole: null,
    render: ({ size, variant, colors }) => {
      const { width: w, height: h } = size;
      const fractions = variant % 2 === 0 ? [1 / 3, 1 / 3, 1 / 3] : [0.24, 0.52, 0.24];
      return buildVerticalStripes(w, h, fractions, [
        colors.primary,
        colors.secondary,
        colors.accent,
      ]);
    },
  },
  {
    id: 'divided-quartered',
    family: 'divided',
    slotType: null,
    requiredColorCount: 2,
    directBgRole: null,
    render: ({ size, variant, colors }) => {
      const { width: w, height: h } = size;
      const hw = w * 0.5;
      const hh = h * 0.5;
      const blFill =
        variant % 2 === 1 && colors.accent !== colors.primary && colors.accent !== colors.secondary
          ? colors.accent
          : colors.secondary;
      const brFill =
        variant % 2 === 1 && colors.detail !== colors.primary && colors.detail !== colors.secondary
          ? colors.detail
          : colors.primary;
      const layers: FlagLayer[] = [
        makeRect(0, 0, hw, hh, colors.primary),
        makeRect(hw, 0, w - hw, hh, colors.secondary),
        makeRect(0, hh, hw, h - hh, blFill),
        makeRect(hw, hh, w - hw, h - hh, brFill),
      ];
      if (variant >= 2 && colors.accent !== colors.primary && colors.accent !== colors.secondary) {
        const t = Math.min(w, h) * 0.08;
        layers.push(
          makeRect(hw - t * 0.5, 0, t, h, colors.accent),
          makeRect(0, hh - t * 0.5, w, t, colors.accent),
        );
      }
      return layers;
    },
  },
];
