import type { FlagDesign, FlagLayer, FlagSize, Point, SymbolId } from '../types.ts';
import type { V2CompositionKind, V2ResolvedColors } from './colors.ts';

export type V2DesignSpec = Readonly<{
  composition: V2CompositionKind;
  motif: SymbolId;
  starGroupCount: 1 | 3 | 5;
  variant: number;
  colors: V2ResolvedColors;
}>;

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

function makeStarGroup(
  cx: number,
  cy: number,
  slotWidth: number,
  slotHeight: number,
  count: 1 | 3 | 5,
  fill: string,
  horizontalOrientation: boolean,
): FlagLayer[] {
  const minSlot = Math.min(slotWidth, slotHeight);

  if (count === 1) {
    const side = roundCoord(minSlot);
    return [
      {
        kind: 'symbol',
        id: 'star',
        box: {
          x: roundCoord(cx - side / 2),
          y: roundCoord(cy - side / 2),
          width: side,
          height: side,
        },
        fill,
      },
    ];
  }

  if (count === 3) {
    const longSpan = horizontalOrientation ? slotWidth : slotHeight;
    const starSize = roundCoord(Math.min(minSlot * 0.62, longSpan * 0.28));
    const step = starSize * 1.25;
    const layers: FlagLayer[] = [];

    for (let i = -1; i <= 1; i++) {
      const sx = horizontalOrientation ? cx + i * step : cx;
      const sy = horizontalOrientation ? cy : cy + i * step;
      layers.push({
        kind: 'symbol',
        id: 'star',
        box: {
          x: roundCoord(sx - starSize / 2),
          y: roundCoord(sy - starSize / 2),
          width: starSize,
          height: starSize,
        },
        fill,
      });
    }
    return layers;
  }

  // 5 stars arranged in a balanced ring inside the slot.
  const ringRadius = minSlot * 0.34;
  const starSize = roundCoord(minSlot * 0.27);
  const layers: FlagLayer[] = [];
  for (let i = 0; i < 5; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const sx = cx + Math.cos(angle) * ringRadius;
    const sy = cy + Math.sin(angle) * ringRadius;
    layers.push({
      kind: 'symbol',
      id: 'star',
      box: {
        x: roundCoord(sx - starSize / 2),
        y: roundCoord(sy - starSize / 2),
        width: starSize,
        height: starSize,
      },
      fill,
    });
  }
  return layers;
}

function makeMotifLayers(
  spec: V2DesignSpec,
  cx: number,
  cy: number,
  slotWidth: number,
  slotHeight: number,
  horizontalStarBias: boolean,
): FlagLayer[] {
  if (spec.motif === 'star' && spec.starGroupCount > 1) {
    return makeStarGroup(
      cx,
      cy,
      slotWidth,
      slotHeight,
      spec.starGroupCount,
      spec.colors.motif,
      horizontalStarBias,
    );
  }

  const side = roundCoord(Math.min(slotWidth, slotHeight));
  return [
    {
      kind: 'symbol',
      id: spec.motif,
      box: {
        x: roundCoord(cx - side / 2),
        y: roundCoord(cy - side / 2),
        width: side,
        height: side,
      },
      fill: spec.colors.motif,
    },
  ];
}

function buildTribandRects(
  w: number,
  h: number,
  horizontal: boolean,
  fractions: readonly [number, number, number],
  colors: readonly [string, string, string],
): FlagLayer[] {
  const layers: FlagLayer[] = [];
  let cursor = 0;

  for (let i = 0; i < 3; i++) {
    const total = horizontal ? h : w;
    const next = i === 2 ? total : roundCoord(cursor + total * fractions[i]);
    const span = roundCoord(next - cursor);
    layers.push({
      kind: 'rect',
      box: horizontal
        ? { x: 0, y: cursor, width: roundCoord(w), height: span }
        : { x: cursor, y: 0, width: span, height: roundCoord(h) },
      fill: colors[i],
    });
    cursor = next;
  }

  return layers;
}

export function realizeV2Design(spec: V2DesignSpec, size: FlagSize): FlagDesign {
  const w = size.width;
  const h = size.height;
  const minDim = Math.min(w, h);
  const { primary, secondary, accent } = spec.colors;
  const layers: FlagLayer[] = [];

  switch (spec.composition) {
    case 'center_disc': {
      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const splitY = roundCoord(h * 0.5);
        layers.push(
          { kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: splitY }, fill: primary },
          { kind: 'rect', box: { x: 0, y: splitY, width: roundCoord(w), height: roundCoord(h - splitY) }, fill: accent },
        );
      } else {
        layers.push({ kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: roundCoord(h) }, fill: primary });
      }

      const radius = roundCoord(minDim * 0.34);
      layers.push({
        kind: 'circle',
        center: [roundCoord(w * 0.5), roundCoord(h * 0.5)],
        radius,
        fill: secondary,
      });

      const slotSide = radius * 1.18;
      layers.push(...makeMotifLayers(spec, w * 0.5, h * 0.5, slotSide, slotSide, true));
      break;
    }

    case 'canton': {
      const striped = spec.variant === 1 && accent !== primary && accent !== secondary;
      if (striped) {
        const stripeCount = 5;
        let prevY = 0;
        for (let i = 0; i < stripeCount; i++) {
          const nextY = i === stripeCount - 1 ? roundCoord(h) : roundCoord(((i + 1) * h) / stripeCount);
          layers.push({
            kind: 'rect',
            box: { x: 0, y: prevY, width: roundCoord(w), height: roundCoord(nextY - prevY) },
            fill: i % 2 === 0 ? primary : accent,
          });
          prevY = nextY;
        }
      } else {
        layers.push({ kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: roundCoord(h) }, fill: primary });
      }

      const cantonW = roundCoord(w * 0.45);
      const cantonH = striped ? roundCoord((3 * h) / 5) : roundCoord(h * 0.52);
      layers.push({
        kind: 'rect',
        box: { x: 0, y: 0, width: cantonW, height: cantonH },
        fill: secondary,
      });

      const slotW = cantonW * 0.66;
      const slotH = cantonH * 0.66;
      layers.push(
        ...makeMotifLayers(spec, cantonW * 0.5, cantonH * 0.5, slotW, slotH, cantonW >= cantonH),
      );
      break;
    }

    case 'chevron': {
      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const splitY = roundCoord(h * 0.5);
        layers.push(
          { kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: splitY }, fill: primary },
          { kind: 'rect', box: { x: 0, y: splitY, width: roundCoord(w), height: roundCoord(h - splitY) }, fill: accent },
        );
      } else {
        layers.push(...buildTribandRects(w, h, true, [0.25, 0.5, 0.25], [primary, accent, primary]));
      }

      const apexX = roundCoord(Math.min(w * 0.54, Math.max(w * 0.42, h * 0.55)));
      const chevronPts: readonly Point[] = [
        [0, 0],
        [apexX, roundCoord(h * 0.5)],
        [0, roundCoord(h)],
      ];
      layers.push({ kind: 'polygon', points: chevronPts, fill: secondary });

      const cx = apexX * 0.34;
      const cy = h * 0.5;
      const halfSide = Math.min(
        cx * 0.64,
        ((h * 0.5 * (apexX - cx)) / (apexX + h * 0.5)) * 0.72,
      );
      const slotSide = halfSide * 2;
      layers.push(
        ...makeMotifLayers(
          { ...spec, starGroupCount: 1 },
          cx,
          cy,
          slotSide,
          slotSide,
          true,
        ),
      );
      break;
    }

    case 'nordic_cross': {
      layers.push({ kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: roundCoord(h) }, fill: primary });

      const crossX = roundCoord(w * 0.38);
      const crossY = roundCoord(h * 0.5);
      const armT = minDim * 0.24;

      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const borderT = armT * 1.36;
        layers.push(
          {
            kind: 'rect',
            box: { x: roundCoord(crossX - borderT / 2), y: 0, width: roundCoord(borderT), height: roundCoord(h) },
            fill: accent,
          },
          {
            kind: 'rect',
            box: { x: 0, y: roundCoord(crossY - borderT / 2), width: roundCoord(w), height: roundCoord(borderT) },
            fill: accent,
          },
        );
      }

      layers.push(
        {
          kind: 'rect',
          box: { x: roundCoord(crossX - armT / 2), y: 0, width: roundCoord(armT), height: roundCoord(h) },
          fill: secondary,
        },
        {
          kind: 'rect',
          box: { x: 0, y: roundCoord(crossY - armT / 2), width: roundCoord(w), height: roundCoord(armT) },
          fill: secondary,
        },
      );

      // Expand the cross intersection into a medallion hub so the motif always sits
      // on a single uniform background with clear margins.
      const hubRadius = roundCoord(armT * 0.92);
      layers.push({
        kind: 'circle',
        center: [crossX, crossY],
        radius: hubRadius,
        fill: secondary,
      });

      const slotSide = hubRadius * 1.18;
      layers.push(
        ...makeMotifLayers(
          { ...spec, starGroupCount: 1 },
          crossX,
          crossY,
          slotSide,
          slotSide,
          true,
        ),
      );
      break;
    }

    case 'diagonal_split': {
      const upperHoist: readonly Point[] = [
        [0, 0],
        [roundCoord(w), 0],
        [0, roundCoord(h)],
      ];
      const lowerFly: readonly Point[] = [
        [roundCoord(w), 0],
        [roundCoord(w), roundCoord(h)],
        [0, roundCoord(h)],
      ];
      layers.push(
        { kind: 'polygon', points: upperHoist, fill: primary },
        { kind: 'polygon', points: lowerFly, fill: secondary },
      );

      // Inscribed circle center & radius of right triangle [(0,0), (w,0), (0,h)].
      const inradius = (w * h) / (w + h + Math.hypot(w, h));

      // Optional narrow fimbriation along the diagonal when 3 colors are present.
      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const len = Math.hypot(w, h);
        const nx = (h / len) * (minDim * 0.035);
        const ny = (w / len) * (minDim * 0.035);
        const stripePts: readonly Point[] = [
          [0, roundCoord(h - ny)],
          [roundCoord(w - nx), 0],
          [roundCoord(w), 0],
          [roundCoord(w), roundCoord(ny)],
          [roundCoord(nx), roundCoord(h)],
          [0, roundCoord(h)],
        ];
        layers.push({ kind: 'polygon', points: stripePts, fill: accent });
      }

      const slotSide = inradius * 0.96;
      layers.push(
        ...makeMotifLayers(
          { ...spec, starGroupCount: 1 },
          inradius,
          inradius,
          slotSide,
          slotSide,
          true,
        ),
      );
      break;
    }

    case 'triband': {
      const horizontal = spec.variant % 2 === 0;
      const canadianPale = spec.variant >= 2;
      const fractions: readonly [number, number, number] = canadianPale
        ? [0.24, 0.52, 0.24]
        : [1 / 3, 1 / 3, 1 / 3];
      const thirdBand = accent !== primary && accent !== secondary && !canadianPale ? accent : primary;

      layers.push(...buildTribandRects(w, h, horizontal, fractions, [primary, secondary, thirdBand]));

      const midSpan = (horizontal ? h : w) * fractions[1];
      const otherSpan = horizontal ? w : h;
      const slotW = (horizontal ? otherSpan : midSpan) * 0.68;
      const slotH = (horizontal ? midSpan : otherSpan) * 0.68;

      layers.push(
        ...makeMotifLayers(spec, w * 0.5, h * 0.5, slotW, slotH, horizontal),
      );
      break;
    }

    case 'hoist_pillar': {
      const hoistW = roundCoord(w * 0.34);
      const splitFly = spec.variant === 2 && accent !== primary && accent !== secondary;

      layers.push({ kind: 'rect', box: { x: 0, y: 0, width: hoistW, height: roundCoord(h) }, fill: primary });

      if (splitFly) {
        const splitY = roundCoord(h * 0.5);
        const flyW = roundCoord(w - hoistW);
        layers.push(
          { kind: 'rect', box: { x: hoistW, y: 0, width: flyW, height: splitY }, fill: secondary },
          { kind: 'rect', box: { x: hoistW, y: splitY, width: flyW, height: roundCoord(h - splitY) }, fill: accent },
        );

        const slotW = hoistW * 0.64;
        const slotH = h * 0.64;
        layers.push(...makeMotifLayers(spec, hoistW * 0.5, h * 0.5, slotW, slotH, false));
      } else {
        const borderW =
          spec.variant === 1 && accent !== primary && accent !== secondary
            ? roundCoord(w * 0.04)
            : 0;
        if (borderW > 0) {
          layers.push({
            kind: 'rect',
            box: { x: hoistW, y: 0, width: borderW, height: roundCoord(h) },
            fill: accent,
          });
        }
        const flyStart = hoistW + borderW;
        const flyW = roundCoord(w - flyStart);
        layers.push({
          kind: 'rect',
          box: { x: flyStart, y: 0, width: flyW, height: roundCoord(h) },
          fill: secondary,
        });

        const slotW = flyW * 0.62;
        const slotH = h * 0.62;
        layers.push(
          ...makeMotifLayers(spec, flyStart + flyW * 0.5, h * 0.5, slotW, slotH, flyW >= h),
        );
      }
      break;
    }

    case 'diamond_center': {
      if (spec.variant === 1 && accent !== primary && accent !== secondary) {
        const splitY = roundCoord(h * 0.5);
        layers.push(
          { kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: splitY }, fill: primary },
          { kind: 'rect', box: { x: 0, y: splitY, width: roundCoord(w), height: roundCoord(h - splitY) }, fill: accent },
        );
      } else {
        layers.push({ kind: 'rect', box: { x: 0, y: 0, width: roundCoord(w), height: roundCoord(h) }, fill: primary });
      }

      const mx = w * 0.10;
      const my = h * 0.10;
      const diamondPts: readonly Point[] = [
        [roundCoord(w * 0.5), roundCoord(my)],
        [roundCoord(w - mx), roundCoord(h * 0.5)],
        [roundCoord(w * 0.5), roundCoord(h - my)],
        [roundCoord(mx), roundCoord(h * 0.5)],
      ];
      layers.push({ kind: 'polygon', points: diamondPts, fill: secondary });

      const dx = w * 0.40;
      const dy = h * 0.40;
      const maxInscribedHalfSide = (dx * dy) / (dx + dy);
      const slotSide = maxInscribedHalfSide * 1.16;

      layers.push(
        ...makeMotifLayers(
          { ...spec, starGroupCount: spec.starGroupCount === 5 ? 3 : spec.starGroupCount },
          w * 0.5,
          h * 0.5,
          slotSide,
          slotSide,
          w >= h,
        ),
      );
      break;
    }
  }

  return {
    size: { width: w, height: h },
    layers,
  };
}
