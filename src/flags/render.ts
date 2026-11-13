import type {
  Box,
  FlagDesign,
  FlagLayer,
  FlagSize,
  LegacyLayout,
  Point,
  SymbolCatalog,
} from './types.ts';

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid ${label}: expected finite number, got ${value}`);
  }
}

function assertPositive(value: number, label: string): void {
  assertFinite(value, label);
  if (value <= 0) {
    throw new Error(`Invalid ${label}: expected > 0, got ${value}`);
  }
}

function assertValidSize(size: FlagSize): void {
  assertPositive(size.width, 'flag width');
  assertPositive(size.height, 'flag height');
}

function assertValidBox(box: Box, label: string): void {
  assertFinite(box.x, `${label}.x`);
  assertFinite(box.y, `${label}.y`);
  assertPositive(box.width, `${label}.width`);
  assertPositive(box.height, `${label}.height`);
}

function assertValidFill(fill: string, label: string): void {
  if (typeof fill !== 'string' || fill.trim().length === 0) {
    throw new Error(`Invalid ${label}: expected non-empty color string`);
  }
}

function formatNumber(value: number): string {
  assertFinite(value, 'SVG number');
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function escapeXmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function assertColorCount(colors: readonly string[], required: number, layoutType: string): void {
  if (!Array.isArray(colors as unknown) || colors.length < required) {
    throw new Error(`Layout "${layoutType}" requires at least ${required} colors`);
  }
  for (let i = 0; i < required; i++) {
    assertValidFill(colors[i], `${layoutType}.colors[${i}]`);
  }
}

/**
 * Converts a v1 LegacyLayout descriptor into typed FlagDesign layers in `size` coordinates.
 */
export function renderLegacyDesign(layout: LegacyLayout, size: FlagSize): FlagDesign {
  assertValidSize(size);
  const { width: w, height: h } = size;
  const layers: FlagLayer[] = [];

  switch (layout.type) {
    case 'horizontal_stripes': {
      const n = layout.bands;
      if (!Number.isInteger(n) || n < 1) {
        throw new Error(`Invalid horizontal_stripes band count: ${n}`);
      }
      assertColorCount(layout.colors, n, layout.type);
      if (layout.wideMiddle && n === 3) {
        const splits = [0, 0.25, 0.75, 1.0];
        for (let i = 0; i < 3; i++) {
          const y = Math.round(splits[i] * h);
          const bh = Math.round(splits[i + 1] * h) - y;
          if (bh > 0) {
            layers.push({
              kind: 'rect',
              box: { x: 0, y, width: w, height: bh },
              fill: layout.colors[i],
            });
          }
        }
      } else {
        for (let i = 0; i < n; i++) {
          const y = Math.round((i * h) / n);
          const bh = Math.round(((i + 1) * h) / n) - y;
          if (bh > 0) {
            layers.push({
              kind: 'rect',
              box: { x: 0, y, width: w, height: bh },
              fill: layout.colors[i],
            });
          }
        }
      }
      break;
    }

    case 'vertical_stripes': {
      const n = layout.bands;
      if (!Number.isInteger(n) || n < 1) {
        throw new Error(`Invalid vertical_stripes band count: ${n}`);
      }
      assertColorCount(layout.colors, n, layout.type);
      if (layout.wideMiddle && n === 3) {
        const splits = [0, 0.25, 0.75, 1.0];
        for (let i = 0; i < 3; i++) {
          const x = Math.round(splits[i] * w);
          const bw = Math.round(splits[i + 1] * w) - x;
          if (bw > 0) {
            layers.push({
              kind: 'rect',
              box: { x, y: 0, width: bw, height: h },
              fill: layout.colors[i],
            });
          }
        }
      } else {
        for (let i = 0; i < n; i++) {
          const x = Math.round((i * w) / n);
          const bw = Math.round(((i + 1) * w) / n) - x;
          if (bw > 0) {
            layers.push({
              kind: 'rect',
              box: { x, y: 0, width: bw, height: h },
              fill: layout.colors[i],
            });
          }
        }
      }
      break;
    }

    case 'nordic_cross': {
      assertColorCount(layout.colors, 2, layout.type);
      assertPositive(layout.thicknessFrac, 'nordic_cross.thicknessFrac');
      const [bg, cross] = layout.colors;
      const crossX = w * (5 / 12);
      const crossY = h * 0.5;
      const t = Math.min(w, h) * layout.thicknessFrac;
      layers.push(
        { kind: 'rect', box: { x: 0, y: 0, width: w, height: h }, fill: bg },
        { kind: 'rect', box: { x: crossX - t, y: 0, width: t * 2, height: h }, fill: cross },
        { kind: 'rect', box: { x: 0, y: crossY - t, width: w, height: t * 2 }, fill: cross },
      );
      break;
    }

    case 'canton': {
      assertColorCount(layout.colors, 2, layout.type);
      const [field, canton] = layout.colors;
      layers.push(
        { kind: 'rect', box: { x: 0, y: 0, width: w, height: h }, fill: field },
        {
          kind: 'rect',
          box: { x: 0, y: 0, width: Math.floor(w * 0.4), height: Math.floor(h * 0.5) },
          fill: canton,
        },
      );
      break;
    }

    case 'rising_sun': {
      assertColorCount(layout.colors, 2, layout.type);
      const [c0, c1] = layout.colors;
      const { rays, cxFrac, cyFrac } = layout;
      if (!Number.isInteger(rays) || rays < 1) {
        throw new Error(`Invalid rising_sun ray count: ${rays}`);
      }
      assertFinite(cxFrac, 'rising_sun.cxFrac');
      assertFinite(cyFrac, 'rising_sun.cyFrac');

      const cx = w * cxFrac;
      const cy = h * cyFrac;
      layers.push({ kind: 'rect', box: { x: 0, y: 0, width: w, height: h }, fill: c0 });

      const maxCornerDist = Math.max(
        Math.hypot(cx, cy),
        Math.hypot(w - cx, cy),
        Math.hypot(cx, h - cy),
        Math.hypot(w - cx, h - cy),
      );
      const sector = (2 * Math.PI) / rays;
      // Scale radius past corners by 1/cos(sector/2) so chord edges never clip inside the canvas.
      const chordFactor = sector < Math.PI ? Math.max(0.1, Math.cos(sector / 2)) : 1;
      const maxR = (maxCornerDist / chordFactor) * 1.1 + 1;

      for (let i = 0; i < rays; i += 2) {
        const a0 = i * sector;
        const a1 = (i + 1) * sector;
        if (rays <= 2) {
          const aMid = (a0 + a1) / 2;
          const points: Point[] = [
            [cx, cy],
            [cx + Math.cos(a0) * maxR, cy + Math.sin(a0) * maxR],
            [cx + Math.cos(aMid) * maxR, cy + Math.sin(aMid) * maxR],
            [cx + Math.cos(a1) * maxR, cy + Math.sin(a1) * maxR],
          ];
          layers.push({ kind: 'polygon', points, fill: c1 });
        } else {
          const points: Point[] = [
            [cx, cy],
            [cx + Math.cos(a0) * maxR, cy + Math.sin(a0) * maxR],
            [cx + Math.cos(a1) * maxR, cy + Math.sin(a1) * maxR],
          ];
          layers.push({ kind: 'polygon', points, fill: c1 });
        }
      }
      break;
    }

    case 'nordic_star': {
      assertColorCount(layout.colors, 3, layout.type);
      assertPositive(layout.thicknessFrac, 'nordic_star.thicknessFrac');
      assertPositive(layout.starScale, 'nordic_star.starScale');
      const [bg, cross, star] = layout.colors;
      const crossX = w * (5 / 12);
      const crossY = h * 0.5;
      const t = Math.min(w, h) * layout.thicknessFrac;
      layers.push(
        { kind: 'rect', box: { x: 0, y: 0, width: w, height: h }, fill: bg },
        { kind: 'rect', box: { x: crossX - t, y: 0, width: t * 2, height: h }, fill: cross },
        { kind: 'rect', box: { x: 0, y: crossY - t, width: w, height: t * 2 }, fill: cross },
      );
      const r = Math.min(w, h) * layout.starScale;
      const points: Point[] = [];
      for (let i = 0; i < 5; i++) {
        const outerA = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
        const innerA = outerA + Math.PI / 5;
        points.push([crossX + Math.cos(outerA) * r, crossY + Math.sin(outerA) * r]);
        points.push([crossX + Math.cos(innerA) * r * 0.38, crossY + Math.sin(innerA) * r * 0.38]);
      }
      layers.push({ kind: 'polygon', points, fill: star });
      break;
    }

    case 'chevron': {
      assertColorCount(layout.colors, 2, layout.type);
      const [field, chevron] = layout.colors;
      const apexX = w * 0.4;
      layers.push(
        { kind: 'rect', box: { x: 0, y: 0, width: w, height: h }, fill: field },
        {
          kind: 'polygon',
          points: [
            [0, 0],
            [apexX, h / 2],
            [0, h],
          ],
          fill: chevron,
        },
      );
      break;
    }
  }

  return { size: { width: w, height: h }, layers };
}

/**
 * Serializes a FlagDesign into a standalone SVG string using local symbol paths.
 */
export function renderFlagSvg(design: FlagDesign, symbols?: SymbolCatalog): string {
  assertValidSize(design.size);
  if (!Array.isArray(design.layers as unknown)) {
    throw new Error('Invalid FlagDesign: layers must be an array');
  }

  const wStr = formatNumber(design.size.width);
  const hStr = formatNumber(design.size.height);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wStr} ${hStr}" width="${wStr}" height="${hStr}">`,
  ];

  for (let idx = 0; idx < design.layers.length; idx++) {
    const layer = design.layers[idx];
    assertValidFill(layer.fill, `layers[${idx}].fill`);
    const fill = escapeXmlAttr(layer.fill);

    switch (layer.kind) {
      case 'rect': {
        assertValidBox(layer.box, `layers[${idx}].box`);
        const { x, y, width, height } = layer.box;
        lines.push(
          `  <rect x="${formatNumber(x)}" y="${formatNumber(y)}" width="${formatNumber(width)}" height="${formatNumber(height)}" fill="${fill}"/>`,
        );
        break;
      }

      case 'polygon': {
        if (!Array.isArray(layer.points as unknown) || layer.points.length < 3) {
          throw new Error(`Invalid layers[${idx}].points: polygon requires at least 3 points`);
        }
        const pts = layer.points.map(([px, py], pIdx) => {
          assertFinite(px, `layers[${idx}].points[${pIdx}][0]`);
          assertFinite(py, `layers[${idx}].points[${pIdx}][1]`);
          return `${formatNumber(px)},${formatNumber(py)}`;
        });
        lines.push(`  <polygon points="${pts.join(' ')}" fill="${fill}"/>`);
        break;
      }

      case 'circle': {
        assertFinite(layer.center[0], `layers[${idx}].center[0]`);
        assertFinite(layer.center[1], `layers[${idx}].center[1]`);
        assertPositive(layer.radius, `layers[${idx}].radius`);
        lines.push(
          `  <circle cx="${formatNumber(layer.center[0])}" cy="${formatNumber(layer.center[1])}" r="${formatNumber(layer.radius)}" fill="${fill}"/>`,
        );
        break;
      }

      case 'symbol': {
        assertValidBox(layer.box, `layers[${idx}].box`);
        const geom =
          symbols && Object.prototype.hasOwnProperty.call(symbols, layer.id)
            ? symbols[layer.id]
            : undefined;
        if (!geom) {
          throw new Error(`Missing symbol "${layer.id}" in symbol catalog`);
        }
        assertValidBox(geom.viewBox, `symbol "${layer.id}" viewBox`);
        if (!Array.isArray(geom.paths as unknown) || geom.paths.length === 0) {
          throw new Error(`Invalid geometry for symbol "${layer.id}": paths must be non-empty`);
        }

        const vb = geom.viewBox;
        const scale = Math.min(layer.box.width / vb.width, layer.box.height / vb.height);
        const scaledW = vb.width * scale;
        const scaledH = vb.height * scale;
        const tx = layer.box.x + (layer.box.width - scaledW) / 2 - vb.x * scale;
        const ty = layer.box.y + (layer.box.height - scaledH) / 2 - vb.y * scale;

        lines.push(
          `  <g transform="translate(${formatNumber(tx)} ${formatNumber(ty)}) scale(${formatNumber(scale)})" fill="${fill}">`,
        );
        for (let pIdx = 0; pIdx < geom.paths.length; pIdx++) {
          const path = geom.paths[pIdx];
          if (typeof path.d !== 'string' || path.d.trim().length === 0) {
            throw new Error(
              `Invalid geometry for symbol "${layer.id}": paths[${pIdx}].d must be non-empty`,
            );
          }
          if (path.fillRule !== 'nonzero' && path.fillRule !== 'evenodd') {
            throw new Error(
              `Invalid geometry for symbol "${layer.id}": paths[${pIdx}].fillRule must be "nonzero" or "evenodd"`,
            );
          }
          lines.push(
            `    <path d="${escapeXmlAttr(path.d)}" fill-rule="${path.fillRule}"/>`,
          );
        }
        lines.push('  </g>');
        break;
      }
    }
  }

  lines.push('</svg>');
  return lines.join('\n');
}

/**
 * Rewrites the root `<svg>` element's `width` and `height` attributes to match
 * `size` while preserving `viewBox` and all inner markup so browsers rasterize
 * vector paths natively at the target resolution.
 */
export function rewriteSvgRootDimensions(svg: string, size: FlagSize): string {
  assertValidSize(size);
  const wStr = formatNumber(size.width);
  const hStr = formatNumber(size.height);

  return svg.replace(/<svg\b([^>]*)>/i, (_match, rawAttrs: string) => {
    const isSelfClosing = /\/\s*$/.test(rawAttrs);
    let attrs = isSelfClosing ? rawAttrs.replace(/\/\s*$/, '') : rawAttrs;

    if (/(^|\s)width\s*=\s*(?:"[^"]*"|'[^']*')/i.test(attrs)) {
      attrs = attrs.replace(
        /(^|\s)width\s*=\s*(?:"[^"]*"|'[^']*')/i,
        `$1width="${wStr}"`,
      );
    } else {
      attrs = `${attrs} width="${wStr}"`;
    }

    if (/(^|\s)height\s*=\s*(?:"[^"]*"|'[^']*')/i.test(attrs)) {
      attrs = attrs.replace(
        /(^|\s)height\s*=\s*(?:"[^"]*"|'[^']*')/i,
        `$1height="${hStr}"`,
      );
    } else {
      attrs = `${attrs} height="${hStr}"`;
    }

    return `<svg${attrs}${isSelfClosing ? '/' : ''}>`;
  });
}

/**
 * Rasterizes an SVG string at exact export dimensions via an offscreen HTMLCanvasElement.
 * Always revokes the temporary Blob object URL on both success and failure.
 */
export async function rasterizeFlag(svg: string, size: FlagSize): Promise<ImageData> {
  assertValidSize(size);
  if (!Number.isInteger(size.width) || !Number.isInteger(size.height)) {
    throw new Error(`Invalid rasterize dimensions: ${size.width}x${size.height}`);
  }
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('rasterizeFlag requires a browser environment with DOM and URL APIs');
  }

  const sizedSvg = rewriteSvgRootDimensions(svg, size);
  const blob = new Blob([sizedSvg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.width = size.width;
      image.height = size.height;
      image.decoding = 'sync';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to load SVG into image for rasterization'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to obtain 2D canvas context for rasterization');
    }
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.drawImage(img, 0, 0, size.width, size.height);
    return ctx.getImageData(0, 0, size.width, size.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}
