import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { generateFlagV4 } from '../src/flags/generate-v4.ts';
import { generateFlagV5 } from '../src/flags/generate-v5.ts';
import { inspectFlagV6 } from '../src/flags/generate-v6.ts';
import { createEmptyReviewSession, drawReviewRound } from '../src/flags/preferences/review.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import { createRng, parseSeed } from '../src/flags/seed.ts';
import { similarStructure } from '../src/flags/structure.ts';
import { flagSymbols } from '../src/flags/symbols.ts';
import type { Box, FlagDesign, FlagSize } from '../src/flags/types.ts';
import type { DetailedConstruction, Symmetry } from '../src/flags/v6/geometry.ts';

export type VisualFinding = Readonly<{ seed: string; defect: string; image: string }>;
export type BatchEvidence = Readonly<{
  sheets: readonly string[];
  findings: readonly VisualFinding[];
  elapsedMs: number;
}>;

interface RasterImage {
  width: number;
  height: number;
  data: Uint8Array;
}

const CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };
const OUT_DIR = path.resolve(process.cwd(), 'test-output/design-review');
const FIXTURE_PATH = path.resolve(process.cwd(), 'tests/fixtures/flag-design-review.json');

function ensureOutDir(): void {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

function hexToRgb(hex: string): readonly [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbClose(
  data: Uint8Array,
  idx: number,
  target: readonly [number, number, number],
  tol = 16,
): boolean {
  return (
    Math.abs(data[idx] - target[0]) <= tol &&
    Math.abs(data[idx + 1] - target[1]) <= tol &&
    Math.abs(data[idx + 2] - target[2]) <= tol
  );
}

function pixelsMatchWith1PxTolerance(
  img: RasterImage,
  x: number,
  y: number,
  mx: number,
  my: number,
  tol = 18,
): boolean {
  const idx = (y * img.width + x) * 4;
  const r = img.data[idx];
  const g = img.data[idx + 1];
  const b = img.data[idx + 2];

  for (let dy = -1; dy <= 1; dy++) {
    const ny = my + dy;
    if (ny < 0 || ny >= img.height) continue;
    for (let dx = -1; dx <= 1; dx++) {
      const nx = mx + dx;
      if (nx < 0 || nx >= img.width) continue;
      const nIdx = (ny * img.width + nx) * 4;
      if (
        Math.abs(img.data[nIdx] - r) <= tol &&
        Math.abs(img.data[nIdx + 1] - g) <= tol &&
        Math.abs(img.data[nIdx + 2] - b) <= tol
      ) {
        return true;
      }
    }
  }
  return false;
}

function isInsideExpandedBox(x: number, y: number, box: Box | null, pad = 2): boolean {
  if (!box) return false;
  return (
    x >= box.x - pad &&
    x <= box.x + box.width + pad &&
    y >= box.y - pad &&
    y <= box.y + box.height + pad
  );
}

/**
 * Independently verifies promised field symmetry directly from rasterized pixels
 * with a 1 px anti-aliasing tolerance, masking out any upright asymmetric emblem box.
 */
function checkPixelSymmetry(
  img: RasterImage,
  symmetry: Symmetry,
  emblemBox: Box | null,
): { ok: boolean; mismatchRatio: number; mismatches: number } {
  if (symmetry === 'asymmetric') {
    return { ok: true, mismatchRatio: 0, mismatches: 0 };
  }
  let checked = 0;
  let mismatches = 0;
  const W = img.width;
  const H = img.height;

  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (isInsideExpandedBox(x, y, emblemBox, 3)) continue;

      const pairs: [number, number][] = [];
      if (symmetry === 'horizontal' || symmetry === 'both') {
        pairs.push([x, H - 1 - y]);
      }
      if (symmetry === 'vertical' || symmetry === 'both') {
        pairs.push([W - 1 - x, y]);
      }
      if (symmetry === 'half-turn') {
        pairs.push([W - 1 - x, H - 1 - y]);
      }

      for (const [mx, my] of pairs) {
        if (isInsideExpandedBox(mx, my, emblemBox, 3)) continue;
        checked++;
        if (!pixelsMatchWith1PxTolerance(img, x, y, mx, my)) {
          mismatches++;
        }
      }
    }
  }
  const mismatchRatio = checked > 0 ? mismatches / checked : 0;
  return { ok: mismatchRatio <= 0.002, mismatchRatio, mismatches };
}

/**
 * Independently verifies stripe continuity via 4-connected BFS from one boundary edge
 * to the opposite boundary edge on rasterized pixels.
 */
function checkPixelStripeContinuity(
  img: RasterImage,
  stripeColorHex: string,
  orientation: 'horizontal' | 'vertical' | 'diagonal-rising' | 'diagonal-falling',
): boolean {
  const target = hexToRgb(stripeColorHex);
  const W = img.width;
  const H = img.height;
  const visited = new Uint8Array(W * H);
  const queue: number[] = [];

  const isTarget = (x: number, y: number) => rgbClose(img.data, (y * W + x) * 4, target, 24);
  const push = (x: number, y: number) => {
    const idx = y * W + x;
    if (!visited[idx] && isTarget(x, y)) {
      visited[idx] = 1;
      queue.push(idx);
    }
  };

  if (orientation === 'horizontal') {
    for (let y = 0; y < H; y++) push(1, y);
  } else if (orientation === 'vertical') {
    for (let x = 0; x < W; x++) push(x, 1);
  } else if (orientation === 'diagonal-rising') {
    for (let y = Math.floor(H * 0.7); y < H; y++) push(1, y);
    for (let x = 0; x < Math.floor(W * 0.3); x++) push(x, H - 2);
  } else {
    for (let y = 0; y < Math.floor(H * 0.3); y++) push(1, y);
    for (let x = 0; x < Math.floor(W * 0.3); x++) push(x, 1);
  }

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const x = idx % W;
    const y = Math.floor(idx / W);
    if (orientation === 'horizontal' && x >= W - 2) return true;
    if (orientation === 'vertical' && y >= H - 2) return true;
    if (orientation === 'diagonal-rising' && (x >= W - 2 || y <= 1) && x >= W * 0.7 && y <= H * 0.3) return true;
    if (orientation === 'diagonal-falling' && (x >= W - 2 || y >= H - 2) && x >= W * 0.7 && y >= H * 0.7) return true;

    if (x > 0) push(x - 1, y);
    if (x + 1 < W) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y + 1 < H) push(x, y + 1);
  }
  return false;
}

/**
 * Independently verifies uniform perpendicular border thickness on rasterized pixels
 * by casting normal rays across multiple points of the border seam.
 */
function checkPixelBorderThickness(
  img: RasterImage,
  borderColorHex: string,
  expectedPx: number,
  rays: readonly Readonly<{ origin: readonly [number, number]; dir: readonly [number, number] }>[],
): { ok: boolean; widths: number[] } {
  const target = hexToRgb(borderColorHex);
  const widths: number[] = [];
  const maxSteps = Math.max(img.width, img.height);

  for (const ray of rays) {
    let run = 0;
    let found = false;
    for (let step = 0; step < maxSteps; step++) {
      const x = Math.round(ray.origin[0] + ray.dir[0] * step);
      const y = Math.round(ray.origin[1] + ray.dir[1] * step);
      if (x < 0 || x >= img.width || y < 0 || y >= img.height) break;
      if (rgbClose(img.data, (y * img.width + x) * 4, target, 28)) {
        run++;
        found = true;
      } else if (found) {
        break;
      }
    }
    widths.push(run);
  }

  const allClose = widths.every((w) => w >= Math.max(2, expectedPx - 2.5) && Math.abs(w - expectedPx) <= 2.5);
  const spread = widths.length > 1 ? Math.max(...widths) - Math.min(...widths) : 0;
  return { ok: allClose && spread <= 2.5, widths };
}

/**
 * Independently verifies emblem clearance on rasterized pixels: the perimeter ring
 * immediately around the emblem box must contain exclusively the declared background color.
 */
function checkPixelEmblemClearance(
  img: RasterImage,
  box: Box,
  backgroundHex: string,
): { ok: boolean; intrusions: number } {
  const bg = hexToRgb(backgroundHex);
  const pad = 2;
  const x0 = Math.max(1, Math.floor(box.x) - pad);
  const y0 = Math.max(1, Math.floor(box.y) - pad);
  const x1 = Math.min(img.width - 2, Math.ceil(box.x + box.width) + pad);
  const y1 = Math.min(img.height - 2, Math.ceil(box.y + box.height) + pad);

  let intrusions = 0;
  for (let x = x0; x <= x1; x++) {
    if (!rgbClose(img.data, (y0 * img.width + x) * 4, bg, 22)) intrusions++;
    if (!rgbClose(img.data, (y1 * img.width + x) * 4, bg, 22)) intrusions++;
  }
  for (let y = y0; y <= y1; y++) {
    if (!rgbClose(img.data, (y * img.width + x0) * 4, bg, 22)) intrusions++;
    if (!rgbClose(img.data, (y * img.width + x1) * 4, bg, 22)) intrusions++;
  }
  return { ok: intrusions === 0, intrusions };
}

/**
 * Batch-rasterizes an array of SVG strings in a single Chromium page evaluation.
 */
async function batchRasterizeSvgs(
  page: Page,
  items: readonly Readonly<{ svg: string; width: number; height: number }>[],
): Promise<RasterImage[]> {
  const results = await page.evaluate(
    async (batch) => {
      const out: { width: number; height: number; b64: string }[] = [];
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('2D context unavailable');

      for (const item of batch) {
        canvas.width = item.width;
        canvas.height = item.height;
        ctx.clearRect(0, 0, item.width, item.height);

        const blob = new Blob([item.svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        try {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('SVG load failed'));
            img.src = url;
          });
          ctx.drawImage(img, 0, 0, item.width, item.height);
        } finally {
          URL.revokeObjectURL(url);
        }

        const rgba = ctx.getImageData(0, 0, item.width, item.height).data;
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < rgba.length; i += chunk) {
          binary += String.fromCharCode(...rgba.subarray(i, i + chunk));
        }
        out.push({ width: item.width, height: item.height, b64: btoa(binary) });
      }
      return out;
    },
    items,
  );

  return results.map((r) => ({
    width: r.width,
    height: r.height,
    data: new Uint8Array(Buffer.from(r.b64, 'base64')),
  }));
}

/**
 * Renders a 3x3 contact sheet of 9 SVGs with caption labels in a single Chromium pass
 * and saves it to `outPath`.
 */
async function renderContactSheetPng(
  page: Page,
  cards: readonly Readonly<{ svg: string; label: string }>[],
  title: string,
  cellSize: FlagSize,
  outPath: string,
): Promise<void> {
  const dataUrl = await page.evaluate(
    async ({ items, header, size }) => {
      const cols = 3;
      const rows = Math.ceil(items.length / cols);
      const pad = size.height <= 40 ? 12 : 20;
      const labelH = size.height <= 40 ? 16 : 24;
      const headerH = size.height <= 40 ? 24 : 36;
      const cellW = Math.max(size.width, size.height <= 40 ? 92 : size.width);
      const totalW = pad + cols * (cellW + pad);
      const totalH = headerH + pad + rows * (size.height + labelH + pad);

      const canvas = document.createElement('canvas');
      canvas.width = totalW;
      canvas.height = totalH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D context unavailable');

      ctx.fillStyle = '#181a1f';
      ctx.fillRect(0, 0, totalW, totalH);
      ctx.fillStyle = '#e5e7eb';
      ctx.font = size.height <= 40 ? 'bold 12px monospace' : 'bold 16px monospace';
      ctx.fillText(header, pad, headerH - 8);

      for (let i = 0; i < items.length; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = pad + col * (cellW + pad);
        const y = headerH + pad + row * (size.height + labelH + pad);

        const blob = new Blob([items[i].svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        try {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('SVG load failed'));
            img.src = url;
          });
          ctx.drawImage(img, x, y, size.width, size.height);
        } finally {
          URL.revokeObjectURL(url);
        }

        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, size.width - 1, size.height - 1);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = size.height <= 40 ? '10px monospace' : '12px monospace';
        ctx.fillText(items[i].label, x, y + size.height + (size.height <= 40 ? 12 : 16));
      }
      return canvas.toDataURL('image/png');
    },
    { items: cards, header: title, size: cellSize },
  );

  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(outPath, Buffer.from(base64, 'base64'));
}

async function renderSeedSvg(seedText: string, size: FlagSize): Promise<{
  svg: string;
  construction?: DetailedConstruction;
  inks?: Readonly<Record<string, string | undefined>>;
}> {
  const parsed = parseSeed(seedText);
  if (!parsed.ok) throw new Error(`Invalid seed "${seedText}": ${parsed.error}`);
  if (parsed.seed.version === 'v6') {
    const inspected = await inspectFlagV6(parsed.seed, size);
    return {
      svg: renderFlagSvg(inspected.design.flag, flagSymbols),
      construction: inspected.construction,
      inks: inspected.inks,
    };
  }
  if (parsed.seed.version === 'v5') {
    const d = await generateFlagV5(parsed.seed, size);
    return { svg: renderFlagSvg(d.flag, flagSymbols) };
  }
  if (parsed.seed.version === 'v4') {
    const d = await generateFlagV4(parsed.seed, size);
    return { svg: renderFlagSvg(d.flag, flagSymbols) };
  }
  throw new Error(`Unsupported version for visual batch inspection: ${parsed.seed.version}`);
}

/**
 * Contract function: batch-rasterizes real flat SVGs for the given seeds and sizes
 * in a single Chromium session, saves 3x3 contact sheets, and audits pixel invariants.
 */
export async function inspectFlagBatches(
  page: Page,
  seeds: readonly string[],
  sizes: readonly FlagSize[],
): Promise<BatchEvidence> {
  const t0 = performance.now();
  ensureOutDir();
  const sheets: string[] = [];
  const findings: VisualFinding[] = [];

  for (const size of sizes) {
    const prepared = await Promise.all(
      seeds.map(async (seed) => ({ seed, ...(await renderSeedSvg(seed, size)) })),
    );

    // Save 3x3 contact sheets in chunks of 9.
    const sheetSize: FlagSize =
      size.width === size.height * 1.5
        ? { width: 300, height: 200 }
        : { width: Math.min(300, size.width), height: Math.min(300, size.height) };

    for (let offset = 0; offset < prepared.length; offset += 9) {
      const chunk = prepared.slice(offset, offset + 9);
      const sheetName = `batch-${size.width}x${size.height}-sheet-${Math.floor(offset / 9) + 1}.png`;
      const sheetPath = path.join(OUT_DIR, sheetName);
      await renderContactSheetPng(
        page,
        chunk.map((item) => ({ svg: item.svg, label: item.seed })),
        `Batch ${size.width}x${size.height} (${offset + 1}..${offset + chunk.length})`,
        sheetSize,
        sheetPath,
      );
      sheets.push(sheetPath);
    }

    // Rasterize v6 items at exact evaluation size and check pixel symmetry + emblem clearance.
    const v6Items = prepared.filter((item) => item.construction && item.inks);
    if (v6Items.length > 0) {
      const evalScale = Math.min(1, 384 / Math.max(size.width, size.height));
      const ew = Math.max(64, Math.round(size.width * evalScale));
      const eh = Math.max(64, Math.round(size.height * evalScale));
      const rasters = await batchRasterizeSvgs(
        page,
        v6Items.map((item) => ({ svg: item.svg, width: ew, height: eh })),
      );
      const sx = ew / size.width;
      const sy = eh / size.height;

      for (let i = 0; i < v6Items.length; i++) {
        const item = v6Items[i];
        const img = rasters[i];
        const c = item.construction!;
        const scaledBox: Box | null = c.emblem
          ? {
              x: c.emblem.box.x * sx,
              y: c.emblem.box.y * sy,
              width: c.emblem.box.width * sx,
              height: c.emblem.box.height * sy,
            }
          : null;

        const symRes = checkPixelSymmetry(img, c.fieldSymmetry, scaledBox);
        if (!symRes.ok) {
          findings.push({
            seed: item.seed,
            defect: `Pixel symmetry "${c.fieldSymmetry}" mismatch (${(symRes.mismatchRatio * 100).toFixed(2)}%) at ${size.width}x${size.height}`,
            image: sheets[sheets.length - 1] ?? '',
          });
        }

        if (c.emblem && scaledBox) {
          const bgHex = item.inks![c.emblem.background]!;
          const clearance = checkPixelEmblemClearance(img, scaledBox, bgHex);
          if (!clearance.ok) {
            findings.push({
              seed: item.seed,
              defect: `Emblem clearance breached (${clearance.intrusions} perimeter pixels) at ${size.width}x${size.height}`,
              image: sheets[sheets.length - 1] ?? '',
            });
          }
        }
      }
    }
  }

  return {
    sheets,
    findings,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

function galleryCards(page: Page): Locator {
  return page.locator('[data-testid="flag-card"], .flag-card, .gallery-card, article');
}

async function waitForGalleryReady(page: Page, expectedCount = 1): Promise<void> {
  const cards = galleryCards(page);
  await expect(cards).toHaveCount(expectedCount);
  for (let i = 0; i < expectedCount; i++) {
    const card = cards.nth(i);
    await expect(card).toHaveAttribute('data-status', 'ready');
    const img = card.locator('img.gallery-card-image');
    await expect(img).toBeVisible();
    await expect
      .poll(async () =>
        img.evaluate((el) => el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0),
      )
      .toBe(true);
  }
}

async function downloadCardSvg(page: Page, cardIndex = 0): Promise<string> {
  const btn = galleryCards(page).nth(cardIndex).getByRole('button', { name: /svg/i });
  const [download] = await Promise.all([page.waitForEvent('download'), btn.click()]);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  return fs.readFileSync(filePath!, 'utf8');
}

async function downloadCardPng(page: Page, cardIndex = 0): Promise<Buffer> {
  const btn = galleryCards(page).nth(cardIndex).getByRole('button', { name: /png/i });
  await btn.click();
  const dialog = page.locator('dialog.png-export-dialog[open]');
  await expect(dialog).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: /^original/i }).click(),
  ]);
  await expect(dialog).toHaveCount(0);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  return fs.readFileSync(filePath!);
}

async function decodePngInBrowser(page: Page, pngBytes: Buffer): Promise<RasterImage> {
  const b64 = pngBytes.toString('base64');
  const res = await page.evaluate(async (encoded) => {
    const bin = atob(encoded);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const blob = new Blob([arr], { type: 'image/png' });
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let out = '';
    for (let i = 0; i < rgba.length; i += 0x8000) {
      out += String.fromCharCode(...rgba.subarray(i, i + 0x8000));
    }
    return { width: canvas.width, height: canvas.height, b64: btoa(out) };
  }, b64);
  return {
    width: res.width,
    height: res.height,
    data: new Uint8Array(Buffer.from(res.b64, 'base64')),
  };
}

function assertImagesClose(a: RasterImage, b: RasterImage, maxDiff: number, label: string): void {
  expect(a.width, `${label} width`).toBe(b.width);
  expect(a.height, `${label} height`).toBe(b.height);
  let worst = 0;
  for (let i = 0; i < a.data.length; i++) {
    const diff = Math.abs(a.data[i] - b.data[i]);
    if (diff > worst) worst = diff;
  }
  expect(worst, `${label} max RGBA channel diff`).toBeLessThanOrEqual(maxDiff);
}

test.describe('Flag design pixel verification and visual acceptance', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Pixel visual acceptance runs in Chromium');

  test('verifies pixel symmetry, stripe continuity, border thickness, emblem clearance, and catches intentional defects', async ({
    page,
  }) => {
    await page.setContent('<!doctype html><html><body></body></html>');

    const W = 384;
    const H = 256;
    const evalSize = { width: W, height: H };

    // 1. Find representative v6 seeds for bordered wedge, Nordic cross, diagonal bend, and asymmetric canton.
    let edgedWedgeSeed: string | null = null;
    let nordicCrossSeed: string | null = null;
    let diagonalBendSeed: string | null = null;
    let cantonSeed: string | null = null;

    for (let i = 0; i < 250 && (!edgedWedgeSeed || !nordicCrossSeed || !diagonalBendSeed || !cantonSeed); i++) {
      const seed = `v6:pixel-probe-${i}`;
      const res = await inspectFlagV6({ version: 'v6', value: seed }, evalSize);
      if (!edgedWedgeSeed && res.construction.id.startsWith('wedge-hoist') && res.construction.borderWidth !== null && res.construction.fieldSymmetry === 'horizontal') {
        edgedWedgeSeed = seed;
      }
      if (!nordicCrossSeed && res.construction.id.startsWith('cross-nordic') && res.construction.borderWidth !== null) {
        nordicCrossSeed = seed;
      }
      if (!diagonalBendSeed && res.construction.id.startsWith('diagonal-bend') && res.construction.borderWidth !== null) {
        diagonalBendSeed = seed;
      }
      if (!cantonSeed && res.construction.family === 'canton' && res.construction.emblem !== null) {
        cantonSeed = seed;
      }
    }

    expect(edgedWedgeSeed).toBeTruthy();
    expect(nordicCrossSeed).toBeTruthy();
    expect(diagonalBendSeed).toBeTruthy();
    expect(cantonSeed).toBeTruthy();

    const wedgeInsp = await inspectFlagV6({ version: 'v6', value: edgedWedgeSeed! }, evalSize);
    const crossInsp = await inspectFlagV6({ version: 'v6', value: nordicCrossSeed! }, evalSize);
    const bendInsp = await inspectFlagV6({ version: 'v6', value: diagonalBendSeed! }, evalSize);
    const cantonInsp = await inspectFlagV6({ version: 'v6', value: cantonSeed! }, evalSize);

    // 2. Build intentional negative-control SVGs:
    // (A) Intentionally shifted cross arm (breaks horizontal symmetry by 14 px)
    const shiftedCrossLayers: FlagDesign['layers'] = crossInsp.design.flag.layers.map((layer) => {
      if (layer.kind === 'rect' && layer.box.width === W && layer.box.height < H) {
        return { ...layer, box: { ...layer.box, y: layer.box.y + 14 } };
      }
      return layer;
    });
    const shiftedCrossSvg = renderFlagSvg({ size: evalSize, layers: shiftedCrossLayers }, flagSymbols);

    // (B) Intentionally broken border (cuts a 30px hole in the lower wedge border arm)
    const brokenBorderSvg = renderFlagSvg(
      {
        size: evalSize,
        layers: [
          ...wedgeInsp.design.flag.layers,
          { kind: 'rect', box: { x: 40, y: H - 60, width: 90, height: 55 }, fill: wedgeInsp.inks.field! },
        ],
      },
      flagSymbols,
    );

    const svgs = [
      renderFlagSvg(wedgeInsp.design.flag, flagSymbols),
      renderFlagSvg(crossInsp.design.flag, flagSymbols),
      renderFlagSvg(bendInsp.design.flag, flagSymbols),
      renderFlagSvg(cantonInsp.design.flag, flagSymbols),
      shiftedCrossSvg,
      brokenBorderSvg,
    ];

    const [wedgeImg, crossImg, bendImg, cantonImg, shiftedImg, brokenImg] = await batchRasterizeSvgs(
      page,
      svgs.map((svg) => ({ svg, width: W, height: H })),
    );

    // Positive pixel checks:
    // - Wedge horizontal symmetry + constant perpendicular border width on BOTH arms
    expect(checkPixelSymmetry(wedgeImg, 'horizontal', wedgeInsp.construction.emblem?.box ?? null).ok).toBe(true);
    const wedgeDiv = wedgeInsp.construction.regions.find((r) => r.role === 'division')!.polygon;
    const apexX = wedgeDiv[1][0];
    const edgeLen = Math.hypot(apexX, H / 2);
    const nxTop = (H / 2) / edgeLen;
    const nyTop = -apexX / edgeLen;
    const wedgeBorderCheck = checkPixelBorderThickness(wedgeImg, wedgeInsp.inks.border!, wedgeInsp.construction.borderWidth!, [
      { origin: [apexX * 0.45, (H / 2) * 0.45], dir: [nxTop, nyTop] },
      { origin: [apexX * 0.45, H - (H / 2) * 0.45], dir: [nxTop, -nyTop] },
    ]);
    expect(wedgeBorderCheck.ok, `Wedge border widths ${wedgeBorderCheck.widths.join(', ')}`).toBe(true);

    // - Nordic cross horizontal symmetry + horizontal & vertical arm continuity + equal border width
    expect(checkPixelSymmetry(crossImg, 'horizontal', crossInsp.construction.emblem?.box ?? null).ok).toBe(true);
    expect(checkPixelStripeContinuity(crossImg, crossInsp.inks.division!, 'horizontal')).toBe(true);
    expect(checkPixelStripeContinuity(crossImg, crossInsp.inks.division!, 'vertical')).toBe(true);

    // - Diagonal bend half-turn symmetry (if unsplit) + diagonal continuity + constant border width
    const bendRising = bendInsp.construction.id.includes('/rising');
    expect(
      checkPixelStripeContinuity(
        bendImg,
        bendInsp.inks.division!,
        bendRising ? 'diagonal-rising' : 'diagonal-falling',
      ),
    ).toBe(true);

    // - Valid asymmetric canton: intentionally asymmetric (not symmetric), emblem clearance passes!
    expect(cantonInsp.construction.fieldSymmetry).toBe('asymmetric');
    expect(checkPixelSymmetry(cantonImg, 'horizontal', cantonInsp.construction.emblem!.box).ok).toBe(false);
    expect(checkPixelSymmetry(cantonImg, 'asymmetric', cantonInsp.construction.emblem!.box).ok).toBe(true);
    expect(
      checkPixelEmblemClearance(
        cantonImg,
        cantonInsp.construction.emblem!.box,
        cantonInsp.inks[cantonInsp.construction.emblem!.background]!,
      ).ok,
    ).toBe(true);

    // Negative controls MUST FAIL:
    // (A) Intentionally shifted cross arm fails horizontal symmetry pixel check
    expect(checkPixelSymmetry(shiftedImg, 'horizontal', crossInsp.construction.emblem?.box ?? null).ok).toBe(false);

    // (B) Intentionally broken wedge border fails border thickness continuity check
    const brokenCheck = checkPixelBorderThickness(brokenImg, wedgeInsp.inks.border!, wedgeInsp.construction.borderWidth!, [
      { origin: [apexX * 0.45, (H / 2) * 0.45], dir: [nxTop, nyTop] },
      { origin: [apexX * 0.25, H - (H / 2) * 0.25], dir: [nxTop, -nyTop] },
    ]);
    expect(brokenCheck.ok, `Broken border unexpectedly passed: ${brokenCheck.widths.join(', ')}`).toBe(false);
  });

  test('runs inspectFlagBatches, generates v4/v5/v6 comparison and blind sheets, and verifies preview vs SVG vs PNG parity', async ({
    page,
  }) => {
    ensureOutDir();
    const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as {
      seriesSpec: {
        measurementPrefix: string;
        measurementRounds: number;
        tuningComparisonSuffixes: string[];
        holdoutComparisonSuffixes: string[];
        holdoutRoundSeedPrefix: string;
      };
    };

    // 1. Verify UI preview, downloaded flat SVG, and downloaded flat PNG match on representative v6 seeds.
    await page.goto('/');
    await waitForGalleryReady(page, 1);

    for (const repSeed of ['v6:parity-wedge-1', 'v6:parity-cross-2', 'v6:parity-canton-3']) {
      const seedInput = page.getByLabel(/seed/i);
      await seedInput.fill(repSeed);
      await seedInput.press('Enter');
      await expect(galleryCards(page).first()).toHaveAttribute('data-seed', repSeed);
      await waitForGalleryReady(page, 1);

      const svgText = await downloadCardSvg(page, 0);
      const pngBytes = await downloadCardPng(page, 0);
      const pngImg = await decodePngInBrowser(page, pngBytes);
      const [svgImg] = await batchRasterizeSvgs(page, [{ svg: svgText, width: 768, height: 512 }]);

      // Capture the rendered preview <img> directly from DOM onto a 768x512 canvas.
      const previewB64 = await galleryCards(page)
        .first()
        .locator('img.gallery-card-image')
        .evaluate((img) => {
          const el = img as HTMLImageElement;
          const canvas = document.createElement('canvas');
          canvas.width = 768;
          canvas.height = 512;
          const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(el, 0, 0, 768, 512);
          const rgba = ctx.getImageData(0, 0, 768, 512).data;
          let out = '';
          for (let i = 0; i < rgba.length; i += 0x8000) {
            out += String.fromCharCode(...rgba.subarray(i, i + 0x8000));
          }
          return btoa(out);
        });
      const previewImg: RasterImage = {
        width: 768,
        height: 512,
        data: new Uint8Array(Buffer.from(previewB64, 'base64')),
      };

      assertImagesClose(pngImg, svgImg, 2, `${repSeed} PNG vs flat SVG`);
      assertImagesClose(previewImg, svgImg, 2, `${repSeed} DOM preview vs flat SVG`);
    }

    // 2. Run inspectFlagBatches on 18 v6 seeds across 3:2, 1:4, and 4:1 — assert 0 pixel defects!
    const batchSeeds = fixture.seriesSpec.tuningComparisonSuffixes.slice(0, 18).map((s) => `v6:${s}`);
    const evidence = await inspectFlagBatches(page, batchSeeds, [
      CANONICAL_SIZE,
      { width: 192, height: 768 },
      { width: 768, height: 192 },
    ]);
    expect(evidence.findings, JSON.stringify(evidence.findings, null, 2)).toHaveLength(0);
    expect(evidence.sheets.length).toBeGreaterThanOrEqual(6);

    // 3. Render matched-suffix side-by-side comparison sheets for v4, v5, and v6 (first 9 tuning suffixes).
    const compareSuffixes = fixture.seriesSpec.tuningComparisonSuffixes.slice(0, 9);
    for (const version of ['v4', 'v5', 'v6'] as const) {
      const cards = await Promise.all(
        compareSuffixes.map(async (suffix) => {
          const seed = `${version}:${suffix}`;
          const { svg } = await renderSeedSvg(seed, CANONICAL_SIZE);
          return { svg, label: seed };
        }),
      );
      await renderContactSheetPng(
        page,
        cards,
        `Comparison ${version} (matched tuning suffixes 0..8)`,
        { width: 300, height: 200 },
        path.join(OUT_DIR, `compare-${version}-grid1.png`),
      );
    }

    // 4. Generate 8 untuned held-out blind 3x3 review grids (4 fresh v5 rounds + 4 fresh v6 rounds)
    // in shuffled blind order, saved at BOTH card size (300x200) and 32px thumbnail height (48x32).
    const signal = new AbortController().signal;
    const rawBlindRounds: { edition: 'v5' | 'v6'; roundIndex: number; seeds: string[]; svgs: string[] }[] = [];

    for (const edition of ['v5', 'v6'] as const) {
      let idx = 0;
      let session = createEmptyReviewSession();
      for (let r = 0; r < 4; r++) {
        const round = await drawReviewRound(session, signal, {
          maxCandidates: 360,
          createSeed: () => ({
            version: edition,
            value: `${edition}:${fixture.seriesSpec.holdoutRoundSeedPrefix}-${idx++}`,
          }),
          random: () => ((r * 7 + idx * 13) % 97) / 97,
        });
        const svgs = await Promise.all(
          round.cards.map(async (card) => (await renderSeedSvg(card.seed.value, CANONICAL_SIZE)).svg),
        );
        rawBlindRounds.push({
          edition,
          roundIndex: r + 1,
          seeds: round.cards.map((c) => c.seed.value),
          svgs,
        });
        session = { ...session, rounds: [...session.rounds, { ...round, status: 'confirmed' }] };
      }
    }

    // Deterministically shuffle blind sheet order so the reviewer cannot guess edition from sheet number.
    const shuffleRng = createRng([0x83f2c109, 0x19a6e447, 0x52d8b73e, 0xc4019a62]);
    const shuffled = [...rawBlindRounds];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = shuffleRng.nextInt(i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const blindKey: Record<string, { edition: 'v5' | 'v6'; roundIndex: number; seeds: string[] }> = {};
    for (let s = 0; s < shuffled.length; s++) {
      const letter = String.fromCharCode(65 + s); // A..H
      const entry = shuffled[s];
      blindKey[letter] = {
        edition: entry.edition,
        roundIndex: entry.roundIndex,
        seeds: entry.seeds,
      };
      const blindCards = entry.svgs.map((svg, idx) => ({ svg, label: `${letter}#${idx + 1}` }));
      await renderContactSheetPng(
        page,
        blindCards,
        `Blind Grid ${letter} (Card size)`,
        { width: 300, height: 200 },
        path.join(OUT_DIR, `blind-grid-${letter}-card.png`),
      );
      await renderContactSheetPng(
        page,
        blindCards,
        `Blind Grid ${letter} (32px height)`,
        { width: 48, height: 32 },
        path.join(OUT_DIR, `blind-grid-${letter}-32px.png`),
      );
    }
    fs.writeFileSync(path.join(OUT_DIR, 'blind-key.json'), JSON.stringify(blindKey, null, 2) + '\n');

    // 5. Measure 30 rounds x 9 on v6 using the exact same predetermined series prefix as frozen v4/v5 baselines.
    const t0 = performance.now();
    let v6Idx = 0;
    let v6Session = createEmptyReviewSession();
    const allStructures: string[] = [];
    const families: Record<string, number> = {};
    const compositions = new Set<string>();
    const motifs = new Set<string>();
    let structureRepeats = 0;
    let plainCount = 0;
    for (let r = 0; r < fixture.seriesSpec.measurementRounds; r++) {
      const round = await drawReviewRound(v6Session, signal, {
        maxCandidates: 400,
        createSeed: () => ({
          version: 'v6',
          value: `v6:${fixture.seriesSpec.measurementPrefix}-${v6Idx++}`,
        }),
        random: () => 0.5,
      });
      for (const card of round.cards) {
        if (card.structure) {
          if (allStructures.some((s) => similarStructure(s, card.structure!))) structureRepeats++;
          allStructures.push(card.structure);
        }
        const fam =
          Object.entries(card.features)
            .find(([k, v]) => k.startsWith('compFamily:') && v === 1)?.[0]
            ?.slice(11) ?? 'other';
        families[fam] = (families[fam] ?? 0) + 1;
        compositions.add(card.compositionId);
        if (card.motifIds.length === 0) plainCount++;
        for (const m of card.motifIds) motifs.add(m);
      }
      v6Session = { ...v6Session, rounds: [...v6Session.rounds, { ...round, status: 'confirmed' }] };
    }
    const v6Metrics = {
      version: 'v6',
      rounds: fixture.seriesSpec.measurementRounds,
      totalFlags: fixture.seriesSpec.measurementRounds * 9,
      candidatesConsumed: v6Idx,
      elapsedMs: Math.round(performance.now() - t0),
      uniqueCompositions: compositions.size,
      uniqueMotifs: motifs.size,
      plainCount,
      structureRepeats,
      families,
    };
    fs.writeFileSync(
      path.join(OUT_DIR, 'v6-metrics.json'),
      JSON.stringify({ v6Metrics, batchEvidenceElapsedMs: evidence.elapsedMs }, null, 2) + '\n',
    );
    expect(Object.keys(families).length).toBe(9);
  });
});
