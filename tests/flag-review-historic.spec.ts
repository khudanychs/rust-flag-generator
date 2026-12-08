import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { generateModernFlag } from '../src/flags/generate-v6.ts';
import {
  HISTORIC_MOTIF_IDS,
  inspectHistoricFlag,
  type InspectedHistoricFlag,
} from '../src/flags/generate-v7.ts';
import { generateFlagV8 } from '../src/flags/generate-v8.ts';
import {
  createEmptyReviewSession,
  drawReviewRound,
  type ReviewCard,
  type ReviewSession,
} from '../src/flags/preferences/review.ts';
import { renderFlagSvg } from '../src/flags/render.ts';
import { createRng, type V7Seed, type V8Seed } from '../src/flags/seed.ts';
import { flagSymbols, historicMotifs, type HistoricMotifId } from '../src/flags/symbols.ts';
import type { FlagDesign, FlagLayer, FlagSize, SymbolId } from '../src/flags/types.ts';
import {
  APPROVED_HISTORIC_SYMBOL_IDS,
  APPROVED_SYMBOL_ID_SET,
} from '../src/flags/v8/catalog.ts';

const CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };
const CARD_CELL_SIZE: FlagSize = { width: 300, height: 200 };
const THUMB_32_SIZE: FlagSize = { width: 48, height: 32 };
const OUT_DIR = path.resolve(process.cwd(), 'test-output/historic-review');
const ARTIFACT_DIR =
  '/home/sergio/.gemini/antigravity-cli/brain/e1328203-64b8-497c-918b-405ead12fc51';

interface RasterImage {
  width: number;
  height: number;
  data: Uint8Array;
}

interface HistoricSample {
  seed: string;
  motifId: HistoricMotifId;
  svg: string;
  bgHex: string;
  chargeHex: string;
  luminance: number;
  slotKind: string;
  compositionId: string;
}

interface HistoricReviewSummary {
  roundCount: number;
  shown: Record<HistoricMotifId, number>;
  historicPerRound: { zero: number; one: number; two: number; more: number };
  positionCounts: number[];
  totalHistoricCards: number;
  totalNormalCards: number;
  reproductionSeeds: Record<
    HistoricMotifId,
    { light: string; dark: string; roundSamples: string[] }
  >;
  sampleRoundSeeds: Array<{ round: number; seeds: string[] }>;
  sheets: string[];
}

function isHistoricMotif(id: SymbolId): id is HistoricMotifId {
  return Object.prototype.hasOwnProperty.call(historicMotifs, id);
}

function relativeLuminance(hex: string): number {
  const clean = hex.trim().replace(/^#/, '');
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function inspectToSample(seedValue: string, inspected: InspectedHistoricFlag): HistoricSample {
  const bgRole = inspected.construction.emblem!.background;
  const bgHex = inspected.inks[bgRole]!;
  const chargeHex = inspected.inks.charge!;
  return {
    seed: seedValue,
    motifId: inspected.motifId,
    svg: renderFlagSvg(inspected.design.flag, flagSymbols),
    bgHex,
    chargeHex,
    luminance: relativeLuminance(bgHex),
    slotKind: inspected.slot.kind,
    compositionId: inspected.design.compositionId,
  };
}

/**
 * Renders a 3x3 contact sheet of up to 9 SVGs with caption labels in a single
 * Chromium pass and writes it to `outPath`.
 */
async function renderContactSheetPng(
  page: Page,
  cards: readonly Readonly<{ svg: string; label: string; sublabel?: string }>[],
  title: string,
  cellSize: FlagSize,
  outPath: string,
): Promise<void> {
  const dataUrl = await page.evaluate(
    async ({ items, header, size }) => {
      const cols = 3;
      const rows = Math.ceil(items.length / cols);
      const compact = size.height <= 40;
      const pad = compact ? 16 : 20;
      const labelH = compact ? 28 : 36;
      const headerH = compact ? 30 : 38;
      const cellW = Math.max(size.width, compact ? 260 : size.width);
      const totalW = pad + cols * (cellW + pad);
      const totalH = headerH + pad + rows * (size.height + labelH + pad);

      const canvas = document.createElement('canvas');
      canvas.width = totalW;
      canvas.height = totalH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D context unavailable');

      ctx.fillStyle = '#181a1f';
      ctx.fillRect(0, 0, totalW, totalH);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = compact ? 'bold 13px monospace' : 'bold 16px monospace';
      ctx.fillText(header, pad, headerH - 10);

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

        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, size.width - 1, size.height - 1);

        ctx.fillStyle = '#e2e8f0';
        ctx.font = compact ? '10px monospace' : '12px monospace';
        ctx.fillText(items[i].label, x, y + size.height + (compact ? 12 : 16), cellW - 4);
        if (items[i].sublabel) {
          ctx.fillStyle = '#94a3b8';
          ctx.font = compact ? '9px monospace' : '11px monospace';
          ctx.fillText(items[i].sublabel!, x, y + size.height + (compact ? 23 : 31), cellW - 4);
        }
      }

      return canvas.toDataURL('image/png');
    },
    { items: cards, header: title, size: cellSize },
  );

  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(outPath, Buffer.from(base64, 'base64'));
}

/**
 * Renders all 6 historic symbols directly on both light and dark fields at exact 32px
 * symbol height, paired with a 4x pixel-exact nearest-neighbor magnification of the 32px
 * Chromium raster and a 96px reference tile for unambiguous visual legibility inspection.
 */
async function renderSymbolLegibilitySheetPng(
  page: Page,
  outPath: string,
): Promise<void> {
  const specs = HISTORIC_MOTIF_IDS.map((motifId) => {
    const geom = historicMotifs[motifId].geometry;
    const vb = geom.viewBox;
    const makeSvg = (bg: string, fg: string): string => {
      const pathTags = geom.paths
        .map((p) => `<path d="${p.d}" fill="${fg}" fill-rule="${p.fillRule ?? 'nonzero'}"/>`)
        .join('');
      const padX = vb.width * 0.14;
      const padY = vb.height * 0.14;
      const totalW = vb.width + padX * 2;
      const totalH = vb.height + padY * 2;
      return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW.toFixed(2)} ${totalH.toFixed(2)}">` +
        `<rect x="0" y="0" width="${totalW.toFixed(2)}" height="${totalH.toFixed(2)}" fill="${bg}"/>` +
        `<g transform="translate(${padX.toFixed(2)},${padY.toFixed(2)})">${pathTags}</g>` +
        `</svg>`
      );
    };
    const aspect = vb.width / vb.height;
    return {
      motifId,
      aspect,
      lightSvg: makeSvg('#f4f1ea', '#14213d'),
      darkSvg: makeSvg('#14213d', '#f4f1ea'),
    };
  });

  const dataUrl = await page.evaluate(async (items) => {
    const rowH = 164;
    const headerH = 44;
    const pad = 20;
    const totalW = 1120;
    const totalH = headerH + pad + items.length * (rowH + 12) + pad;

    const canvas = document.createElement('canvas');
    canvas.width = totalW;
    canvas.height = totalH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');

    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, totalW, totalH);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(
      'All 6 Historic Symbols — 32px Raster (1:1 + 3x Pixel Zoom) & 96px Reference on Light / Dark Fields',
      pad,
      28,
    );

    const loadSvgImg = async (svg: string): Promise<HTMLImageElement> => {
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('SVG load failed'));
          img.src = url;
        });
        return img;
      } finally {
        URL.revokeObjectURL(url);
      }
    };

    const rasterize32 = (img: HTMLImageElement, aspect: number): HTMLCanvasElement => {
      // Exact 32px symbol height with 14% padding on all sides, preserving native aspect ratio.
      const glyphH = 32;
      const tileH = Math.round(glyphH * 1.28);
      const tileW = Math.max(16, Math.round(tileH * aspect));
      const c = document.createElement('canvas');
      c.width = tileW;
      c.height = tileH;
      const cctx = c.getContext('2d')!;
      cctx.drawImage(img, 0, 0, tileW, tileH);
      return c;
    };

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const y = headerH + pad + i * (rowH + 12);

      ctx.fillStyle = '#22262e';
      ctx.fillRect(pad, y, totalW - pad * 2, rowH);

      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(item.motifId, pad + 12, y + 22);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px monospace';
      ctx.fillText(`aspect ${item.aspect.toFixed(2)}`, pad + 12, y + 40);

      const lightImg = await loadSvgImg(item.lightSvg);
      const darkImg = await loadSvgImg(item.darkSvg);

      const light32 = rasterize32(lightImg, item.aspect);
      const dark32 = rasterize32(darkImg, item.aspect);

      const zoom = item.aspect > 1.8 ? 2 : 3;
      const refH = item.aspect > 1.8 ? 86 : 96;
      const refW = Math.round(refH * item.aspect);

      // Light column: 1:1 32px + integer pixel zoom of 32px
      let cx = pad + 170;
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10px monospace';
      ctx.fillText('LIGHT 32px 1:1', cx, y + 18);
      ctx.drawImage(light32, cx, y + 28);

      cx += Math.max(light32.width, 96) + 16;
      ctx.fillText(`LIGHT 32px (${zoom}x pixels)`, cx, y + 18);
      ctx.imageSmoothingEnabled = false;
      const zW = light32.width * zoom;
      const zH = light32.height * zoom;
      ctx.drawImage(light32, cx, y + 24, zW, zH);
      ctx.imageSmoothingEnabled = true;

      // Dark column: 1:1 32px + integer pixel zoom of 32px
      cx = pad + 540;
      ctx.fillText('DARK 32px 1:1', cx, y + 18);
      ctx.drawImage(dark32, cx, y + 28);

      cx += Math.max(dark32.width, 96) + 16;
      ctx.fillText(`DARK 32px (${zoom}x pixels)`, cx, y + 18);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(dark32, cx, y + 24, zW, zH);
      ctx.imageSmoothingEnabled = true;

      // Reference render on dark field (exact native aspect ratio)
      cx = totalW - pad - refW - 14;
      ctx.fillText(`${refH}px ref`, cx, y + 18);
      ctx.drawImage(darkImg, cx, y + 28, refW, refH);
    }

    return canvas.toDataURL('image/png');
  }, specs);

  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(outPath, Buffer.from(base64, 'base64'));
}

async function batchRasterizeSvgs(
  page: Page,
  items: readonly Readonly<{ svg: string; width: number; height: number }>[],
): Promise<RasterImage[]> {
  const results = await page.evaluate(async (batch) => {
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
  }, items);

  return results.map((r) => ({
    width: r.width,
    height: r.height,
    data: new Uint8Array(Buffer.from(r.b64, 'base64')),
  }));
}

function maxChannelDiff(a: RasterImage, b: RasterImage): number {
  expect(a.width).toBe(b.width);
  expect(a.height).toBe(b.height);
  let worst = 0;
  for (let i = 0; i < a.data.length; i++) {
    const diff = Math.abs(a.data[i] - b.data[i]);
    if (diff > worst) worst = diff;
  }
  return worst;
}

/**
 * Contract function: runs `roundCount` reproducible 9-card rounds through the real
 * `Rate Flags` (`drawReviewRound`) selection in Chromium, verifies per-motif counts,
 * 0/1/2 historic round distribution, emblem uniqueness, and shuffling, and captures
 * card-size and 32px contact sheets covering all 6 historic figures on light & dark fields.
 */
export async function inspectHistoricReview(
  page: Page,
  roundCount: number,
): Promise<
  Readonly<{
    shown: Readonly<Record<HistoricMotifId, number>>;
    sheets: readonly string[];
  }>
> {
  if (!Number.isInteger(roundCount) || roundCount <= 0) {
    throw new RangeError(`roundCount must be a positive integer, got ${roundCount}`);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  if (page.url() === 'about:blank') {
    await page.setContent('<!doctype html><html><body></body></html>');
  }

  const rng = createRng([0x7a4d91c3, 0x2f6b18e5, 0x91c047ab, 0x5e38d219]);
  const signal = new AbortController().signal;
  let v6Counter = 0;
  let v7Counter = 0;
  let session: ReviewSession = createEmptyReviewSession();

  const shown: Record<HistoricMotifId, number> = {
    millrind: 0,
    cinquefoil: 0,
    'chess-rook': 0,
    'gothic-quatrefoil': 0,
    plowshare: 0,
    'bar-knot': 0,
  };
  const historicPerRound = { zero: 0, one: 0, two: 0, more: 0 };
  const positionCounts = Array.from({ length: 9 }, () => 0);
  let totalHistoricCards = 0;
  let totalNormalCards = 0;

  const seenSessionSeeds = new Set<string>();
  const seenSessionHashes = new Set<string>();

  const lightSamples = new Map<HistoricMotifId, HistoricSample>();
  const darkSamples = new Map<HistoricMotifId, HistoricSample>();
  const allHistoricSamples = new Map<HistoricMotifId, HistoricSample[]>();
  for (const id of HISTORIC_MOTIF_IDS) {
    allHistoricSamples.set(id, []);
  }

  const drawnRounds: Array<{
    roundIndex: number;
    cards: readonly ReviewCard[];
  }> = [];

  for (let r = 0; r < roundCount; r++) {
    const round = await drawReviewRound(session, signal, {
      maxCandidates: 360,
      createSeed: () => ({
        version: 'v6',
        value: `v6:historic-review-${String(v6Counter++).padStart(4, '0')}`,
      }),
      createHistoricSeed: (): V7Seed => ({
        version: 'v7',
        value: `v7:historic-review-${String(v7Counter++).padStart(4, '0')}`,
      }),
      random: () => rng.nextFloat(),
    });

    expect(round.cards).toHaveLength(9);

    const roundMotifs = new Set<SymbolId>();
    let roundHistoricCount = 0;

    for (let idx = 0; idx < round.cards.length; idx++) {
      const card = round.cards[idx];
      expect(seenSessionSeeds.has(card.seed.value), `duplicate seed ${card.seed.value}`).toBe(
        false,
      );
      expect(seenSessionHashes.has(card.svgHash), `duplicate svgHash ${card.svgHash}`).toBe(false);
      seenSessionSeeds.add(card.seed.value);
      seenSessionHashes.add(card.svgHash);

      for (const motif of card.motifIds) {
        expect(roundMotifs.has(motif), `duplicate emblem ${motif} in round ${r + 1}`).toBe(false);
        roundMotifs.add(motif);
      }

      if (card.seed.version === 'v7') {
        roundHistoricCount++;
        totalHistoricCards++;
        positionCounts[idx]++;
        expect(card.motifIds).toHaveLength(1);
        const motifId = card.motifIds[0];
        expect(isHistoricMotif(motifId)).toBe(true);
        if (isHistoricMotif(motifId)) {
          shown[motifId]++;
          const inspected = await inspectHistoricFlag(card.seed, CANONICAL_SIZE);
          expect(inspected.motifId).toBe(motifId);
          const sample = inspectToSample(card.seed.value, inspected);
          allHistoricSamples.get(motifId)!.push(sample);
          if (sample.luminance >= 0.45 && !lightSamples.has(motifId)) {
            lightSamples.set(motifId, sample);
          }
          if (sample.luminance <= 0.25 && !darkSamples.has(motifId)) {
            darkSamples.set(motifId, sample);
          }
        }
      } else {
        expect(card.seed.version).toBe('v6');
        totalNormalCards++;
      }
    }

    if (roundHistoricCount === 0) historicPerRound.zero++;
    else if (roundHistoricCount === 1) historicPerRound.one++;
    else if (roundHistoricCount === 2) historicPerRound.two++;
    else historicPerRound.more++;

    drawnRounds.push({ roundIndex: r + 1, cards: round.cards });
    session = {
      ...session,
      rounds: [...session.rounds, { ...round, status: 'confirmed' }],
    };
  }

  // Ensure every single one of the 6 historic motifs has BOTH a light-field AND a dark-field
  // real v7 flag sample for visual legibility verification.
  for (const motifId of HISTORIC_MOTIF_IDS) {
    let probeIdx = 0;
    while ((!lightSamples.has(motifId) || !darkSamples.has(motifId)) && probeIdx < 600) {
      const probeSeed: V7Seed = {
        version: 'v7',
        value: `v7:field-probe-${motifId}-${probeIdx++}`,
      };
      const inspected = await inspectHistoricFlag(probeSeed, CANONICAL_SIZE);
      if (inspected.motifId !== motifId) continue;
      const sample = inspectToSample(probeSeed.value, inspected);
      if (sample.luminance >= 0.45 && !lightSamples.has(motifId)) {
        lightSamples.set(motifId, sample);
      }
      if (sample.luminance <= 0.25 && !darkSamples.has(motifId)) {
        darkSamples.set(motifId, sample);
      }
    }
    expect(lightSamples.has(motifId), `missing light-field sample for ${motifId}`).toBe(true);
    expect(darkSamples.has(motifId), `missing dark-field sample for ${motifId}`).toBe(true);
  }

  const sheets: string[] = [];

  // 1. Real 3x3 review round contact sheets covering all 6 historic motifs in live review grids
  //    (at BOTH card size 300x200 AND 32px height 48x32).
  const coveredInRounds = new Set<HistoricMotifId>();
  const selectedRounds: typeof drawnRounds = [];
  for (const round of drawnRounds) {
    const roundHistorics = round.cards
      .filter((c) => c.seed.version === 'v7')
      .map((c) => c.motifIds[0])
      .filter((m): m is HistoricMotifId => m !== undefined && isHistoricMotif(m));
    const addsNew = roundHistorics.some((m) => !coveredInRounds.has(m));
    if (selectedRounds.length < 2 || addsNew) {
      selectedRounds.push(round);
      for (const m of roundHistorics) coveredInRounds.add(m);
    }
    if (coveredInRounds.size === HISTORIC_MOTIF_IDS.length && selectedRounds.length >= 2) {
      break;
    }
  }

  for (const round of selectedRounds) {
    const renderedCards = await Promise.all(
      round.cards.map(async (card, idx) => {
        const design = await generateModernFlag(card.seed, CANONICAL_SIZE);
        const svg = renderFlagSvg(design.flag, flagSymbols);
        const tag =
          card.seed.version === 'v7' ? `v7:${card.motifIds[0]}` : `v6:${card.compositionId}`;
        return {
          svg,
          label: `#${idx + 1} ${tag}`,
          sublabel: card.seed.value,
        };
      }),
    );

    const tag = String(round.roundIndex).padStart(2, '0');
    const cardPath = path.join(OUT_DIR, `review-round-${tag}-card.png`);
    const thumbPath = path.join(OUT_DIR, `review-round-${tag}-32px.png`);

    await renderContactSheetPng(
      page,
      renderedCards,
      `Rate Flags Round #${round.roundIndex} (3x3 Card Size 300x200)`,
      CARD_CELL_SIZE,
      cardPath,
    );
    await renderContactSheetPng(
      page,
      renderedCards,
      `Rate Flags Round #${round.roundIndex} (3x3 32px Height 48x32)`,
      THUMB_32_SIZE,
      thumbPath,
    );
    sheets.push(cardPath, thumbPath);
  }

  // 2. Two full 3x3 historic showcase sheets containing ALL 6 historic motifs on BOTH
  //    light fields and dark fields, plus 6 varied-slot flags from the 30 rounds.
  const lightAll6 = HISTORIC_MOTIF_IDS.map((m) => lightSamples.get(m)!);
  const darkAll6 = HISTORIC_MOTIF_IDS.map((m) => darkSamples.get(m)!);
  const extraAll6 = HISTORIC_MOTIF_IDS.map((m) => {
    const list = allHistoricSamples.get(m)!;
    const picked =
      list.find((s) => s.seed !== lightSamples.get(m)!.seed && s.seed !== darkSamples.get(m)!.seed) ??
      list[0] ??
      lightSamples.get(m)!;
    return picked;
  });

  const showcase1 = [...lightAll6, ...darkAll6.slice(0, 3)];
  const showcase2 = [...darkAll6.slice(3, 6), ...extraAll6];

  const formatShowcaseCard = (sample: HistoricSample) => {
    const tone = sample.luminance >= 0.45 ? 'LIGHT' : sample.luminance <= 0.25 ? 'DARK' : 'MID';
    return {
      svg: sample.svg,
      label: `${sample.motifId} [${tone}] (${sample.slotKind})`,
      sublabel: `${sample.seed} bg=${sample.bgHex}`,
    };
  };

  const showcase1Card = path.join(OUT_DIR, 'historic-all6-light-dark-1-card.png');
  const showcase1Thumb = path.join(OUT_DIR, 'historic-all6-light-dark-1-32px.png');
  const showcase2Card = path.join(OUT_DIR, 'historic-all6-light-dark-2-card.png');
  const showcase2Thumb = path.join(OUT_DIR, 'historic-all6-light-dark-2-32px.png');

  await renderContactSheetPng(
    page,
    showcase1.map(formatShowcaseCard),
    'All 6 Historic Figures — Light Fields (1-6) & Dark Fields (7-9) [Card Size]',
    CARD_CELL_SIZE,
    showcase1Card,
  );
  await renderContactSheetPng(
    page,
    showcase1.map(formatShowcaseCard),
    'All 6 Historic Figures — Light Fields (1-6) & Dark Fields (7-9) [32px Height]',
    THUMB_32_SIZE,
    showcase1Thumb,
  );
  await renderContactSheetPng(
    page,
    showcase2.map(formatShowcaseCard),
    'All 6 Historic Figures — Dark Fields (1-3) & Varied Round Slots (4-9) [Card Size]',
    CARD_CELL_SIZE,
    showcase2Card,
  );
  await renderContactSheetPng(
    page,
    showcase2.map(formatShowcaseCard),
    'All 6 Historic Figures — Dark Fields (1-3) & Varied Round Slots (4-9) [32px Height]',
    THUMB_32_SIZE,
    showcase2Thumb,
  );
  sheets.push(showcase1Card, showcase1Thumb, showcase2Card, showcase2Thumb);

  // 3. Dedicated 32px symbol legibility sheet (1:1 32px + 3x pixel zoom + 96px ref on light & dark).
  const symbolSheet = path.join(OUT_DIR, 'historic-symbols-32px-light-dark.png');
  await renderSymbolLegibilitySheetPng(page, symbolSheet);
  sheets.push(symbolSheet);

  // Copy key visual evidence sheets into the conversation artifact directory.
  const keyEvidenceSheets = [
    sheets[0],
    sheets[1],
    showcase1Card,
    showcase1Thumb,
    showcase2Card,
    showcase2Thumb,
    symbolSheet,
  ];
  for (const srcPath of keyEvidenceSheets) {
    if (srcPath && fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, path.join(ARTIFACT_DIR, path.basename(srcPath)));
    }
  }

  const reproductionSeeds = Object.fromEntries(
    HISTORIC_MOTIF_IDS.map((motifId) => [
      motifId,
      {
        light: lightSamples.get(motifId)!.seed,
        dark: darkSamples.get(motifId)!.seed,
        roundSamples: (allHistoricSamples.get(motifId) ?? []).slice(0, 3).map((s) => s.seed),
      },
    ]),
  ) as HistoricReviewSummary['reproductionSeeds'];

  const summary: HistoricReviewSummary = {
    roundCount,
    shown,
    historicPerRound,
    positionCounts,
    totalHistoricCards,
    totalNormalCards,
    reproductionSeeds,
    sampleRoundSeeds: selectedRounds.map((r) => ({
      round: r.roundIndex,
      seeds: r.cards.map((c) => c.seed.value),
    })),
    sheets,
  };
  fs.writeFileSync(
    path.join(OUT_DIR, 'summary.json'),
    JSON.stringify(summary, null, 2) + '\n',
  );

  return { shown, sheets };
}

async function clearReviewStorage(page: Page): Promise<void> {
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('flag-generator-review');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  });
}

async function waitForReviewCards(page: Page): Promise<string[]> {
  const cards = page.locator('button.flag-review-card');
  await expect(cards).toHaveCount(9, { timeout: 20_000 });
  for (let i = 0; i < 9; i++) {
    const img = cards.nth(i).locator('img.flag-review-card-image');
    await expect(img).toBeVisible();
    await expect
      .poll(async () =>
        img.evaluate((el) => el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0),
      )
      .toBe(true);
  }
  return await cards.evaluateAll((els) => els.map((el) => el.getAttribute('data-seed') ?? ''));
}

function galleryCards(page: Page): Locator {
  return page.locator('[data-testid="flag-card"], .flag-card, .gallery-card, article');
}

async function waitForGalleryReady(page: Page, expectedSeed: string): Promise<void> {
  const card = galleryCards(page).first();
  await expect(card).toHaveAttribute('data-seed', expectedSeed, { timeout: 20_000 });
  await expect(card).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
  const img = card.locator('img.gallery-card-image');
  await expect(img).toBeVisible();
  await expect
    .poll(async () =>
      img.evaluate((el) => el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0),
    )
    .toBe(true);
}

async function readCardSvgText(cardLocator: Locator, imgSelector: string): Promise<string> {
  return await cardLocator.locator(imgSelector).evaluate(async (el) => {
    const img = el as HTMLImageElement;
    const response = await fetch(img.src);
    if (!response.ok) {
      throw new Error(`Failed to fetch SVG blob URL: ${response.status}`);
    }
    return await response.text();
  });
}

async function captureImgPixels(
  cardLocator: Locator,
  imgSelector: string,
  width: number,
  height: number,
): Promise<RasterImage> {
  const b64 = await cardLocator.locator(imgSelector).evaluate(
    (el, dims) => {
      const img = el as HTMLImageElement;
      const canvas = document.createElement('canvas');
      canvas.width = dims.width;
      canvas.height = dims.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, dims.width, dims.height);
      const rgba = ctx.getImageData(0, 0, dims.width, dims.height).data;
      let out = '';
      for (let i = 0; i < rgba.length; i += 0x8000) {
        out += String.fromCharCode(...rgba.subarray(i, i + 0x8000));
      }
      return btoa(out);
    },
    { width, height },
  );
  return { width, height, data: new Uint8Array(Buffer.from(b64, 'base64')) };
}

test.describe('Historic motifs in Rate Flags review & Apply parity', () => {
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'Historic review visual & integration verification runs in Chromium',
  );

  test('steps through 30 reproducible review rounds, verifies historic rotation/shuffling, and captures contact sheets', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const result = await inspectHistoricReview(page, 30);
    const summary = JSON.parse(
      fs.readFileSync(path.join(OUT_DIR, 'summary.json'), 'utf8'),
    ) as HistoricReviewSummary;

    console.log('Historic 30-round summary:', JSON.stringify({
      shown: result.shown,
      historicPerRound: summary.historicPerRound,
      positionCounts: summary.positionCounts,
      sheetCount: result.sheets.length,
    }));

    // 1. All 6 historic motifs reachable with balanced least-shown rotation.
    const counts = HISTORIC_MOTIF_IDS.map((id) => result.shown[id]);
    for (const id of HISTORIC_MOTIF_IDS) {
      expect(result.shown[id], `motif ${id} shown count`).toBeGreaterThanOrEqual(4);
    }
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);

    // 2. Round distribution: every round has 1 or 2 historic cards, both 1 and 2 occur.
    expect(summary.historicPerRound.zero).toBe(0);
    expect(summary.historicPerRound.more).toBe(0);
    expect(summary.historicPerRound.one).toBeGreaterThan(0);
    expect(summary.historicPerRound.two).toBeGreaterThan(0);
    expect(summary.historicPerRound.one + summary.historicPerRound.two).toBe(30);
    expect(summary.totalHistoricCards + summary.totalNormalCards).toBe(270);

    // 3. Proper shuffling/mixing: historic cards appear across varied positions in the 3x3 grid.
    const occupiedPositions = summary.positionCounts.filter((c) => c > 0).length;
    expect(occupiedPositions).toBeGreaterThanOrEqual(6);

    // 4. All generated contact sheets exist and are valid PNGs.
    expect(result.sheets.length).toBeGreaterThanOrEqual(7);
    for (const sheetPath of result.sheets) {
      expect(fs.existsSync(sheetPath), `missing sheet ${sheetPath}`).toBe(true);
      expect(fs.statSync(sheetPath).size).toBeGreaterThan(1024);
    }
  });

  test('draws v8 Rate Flags round with no forced historic quota, persists SVG and selection across reload, matches Apply, and replays legacy v7 historic seed', async ({
    page,
  }) => {
    test.setTimeout(60_000);

    await page.goto('/');
    await clearReviewStorage(page);
    await page.reload();

    await page.getByRole('button', { name: /rate flags/i }).click();
    const initialSeeds = await waitForReviewCards(page);

    // Default Rate Flags rounds are pure v8 with no mandatory v7 historic minimum quota.
    expect(initialSeeds).toHaveLength(9);
    for (const seed of initialSeeds) {
      expect(seed.startsWith('v8:'), `Expected v8 seed in Rate Flags, got ${seed}`).toBe(true);
    }

    const targetIndex = 0;
    const targetSeed = initialSeeds[targetIndex];
    const cards = page.locator('button.flag-review-card');
    const selectedCard = cards.nth(targetIndex);

    // Capture exact SVG and pixels before selecting and reloading.
    const initialReviewSvg = await readCardSvgText(selectedCard, 'img.flag-review-card-image');
    const initialReviewPixels = await captureImgPixels(
      selectedCard,
      'img.flag-review-card-image',
      CANONICAL_SIZE.width,
      CANONICAL_SIZE.height,
    );

    // Select the card and wait until the draft selection is persisted in IndexedDB.
    await selectedCard.click();
    await expect(selectedCard).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.flag-review-selection-summary')).toContainText('1 of 9 selected');
    await expect
      .poll(async () =>
        page.evaluate(async (expectedSeed) => {
          return await new Promise<boolean>((resolve) => {
            const req = indexedDB.open('flag-generator-review', 1);
            req.onerror = () => resolve(false);
            req.onsuccess = () => {
              const db = req.result;
              if (!db.objectStoreNames.contains('sessions')) {
                db.close();
                resolve(false);
                return;
              }
              const tx = db.transaction('sessions', 'readonly');
              const getReq = tx.objectStore('sessions').get('current');
              getReq.onsuccess = () => {
                const session = getReq.result as ReviewSession | undefined;
                const draft = session?.rounds.find((r) => r.status === 'draft');
                db.close();
                resolve(Boolean(draft?.selected.includes(expectedSeed)));
              };
              getReq.onerror = () => {
                db.close();
                resolve(false);
              };
            };
          });
        }, targetSeed),
      )
      .toBe(true);

    // Reload the page and re-enter Rate Flags; confirm exact draft SVG and selection restored.
    await page.reload();
    await page.getByRole('button', { name: /rate flags/i }).click();

    const restoredSeeds = await waitForReviewCards(page);
    expect(restoredSeeds).toEqual(initialSeeds);
    await expect(page.locator('.error-banner[role="alert"]')).toHaveCount(0);

    const restoredCard = cards.nth(targetIndex);
    await expect(restoredCard).toHaveAttribute('aria-pressed', 'true');
    const restoredReviewSvg = await readCardSvgText(
      restoredCard,
      'img.flag-review-card-image',
    );
    const restoredReviewPixels = await captureImgPixels(
      restoredCard,
      'img.flag-review-card-image',
      CANONICAL_SIZE.width,
      CANONICAL_SIZE.height,
    );

    expect(restoredReviewSvg).toBe(initialReviewSvg);
    expect(maxChannelDiff(restoredReviewPixels, initialReviewPixels)).toBe(0);

    // Confirm the round with Save picks and verify progression to a fresh round.
    await page.getByRole('button', { name: /save picks/i }).click();
    await expect(page.getByText(/1 round completed/i)).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () => {
        if ((await cards.count()) !== 9) return '';
        return (await cards.nth(0).getAttribute('data-seed')) ?? '';
      }, { timeout: 20_000 })
      .not.toBe(initialSeeds[0]);

    // Switch back to the generator and apply the exact same v8: seed.
    await page.getByRole('button', { name: /back to generator/i }).click();
    const seedInput = page.getByLabel(/seed/i);
    await seedInput.fill(targetSeed);
    await page.getByRole('button', { name: /^apply$/i }).click();
    await waitForGalleryReady(page, targetSeed);

    const generatorCard = galleryCards(page).first();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      generatorCard.getByRole('button', { name: /svg/i }).click(),
    ]);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const applyFlatSvg = fs.readFileSync(downloadPath!, 'utf8');

    // Exact SVG string parity between restored review card and Apply flat SVG.
    expect(applyFlatSvg).toBe(restoredReviewSvg);

    // Pixel parity between restored review card, Apply flat SVG raster, and generator DOM preview.
    const [restoredRaster, applySvgRaster] = await batchRasterizeSvgs(page, [
      { svg: restoredReviewSvg, width: CANONICAL_SIZE.width, height: CANONICAL_SIZE.height },
      { svg: applyFlatSvg, width: CANONICAL_SIZE.width, height: CANONICAL_SIZE.height },
    ]);
    const generatorPreviewPixels = await captureImgPixels(
      generatorCard,
      'img.gallery-card-image',
      CANONICAL_SIZE.width,
      CANONICAL_SIZE.height,
    );

    expect(maxChannelDiff(restoredRaster, applySvgRaster)).toBe(0);
    expect(maxChannelDiff(restoredReviewPixels, applySvgRaster)).toBeLessThanOrEqual(2);
    expect(maxChannelDiff(generatorPreviewPixels, applySvgRaster)).toBeLessThanOrEqual(2);

    // Also verify legacy v7 historic seed replay via explicit Apply in the browser UI.
    const legacyV7Seed: V7Seed = { version: 'v7', value: 'v7:historic-review-0001' };
    const expectedV7Design = await generateModernFlag(legacyV7Seed, CANONICAL_SIZE);
    const expectedV7Svg = renderFlagSvg(expectedV7Design.flag, flagSymbols);
    await seedInput.fill(legacyV7Seed.value);
    await page.getByRole('button', { name: /^apply$/i }).click();
    await waitForGalleryReady(page, legacyV7Seed.value);
    const [v7Download] = await Promise.all([
      page.waitForEvent('download'),
      generatorCard.getByRole('button', { name: /svg/i }).click(),
    ]);
    const v7DownloadPath = await v7Download.path();
    expect(v7DownloadPath).toBeTruthy();
    expect(fs.readFileSync(v7DownloadPath!, 'utf8')).toBe(expectedV7Svg);
  });

  test('verifies natural occurrence of approved historic trio across 30 v8 rounds with zero forced quota and captures neutral preview PNG sheets', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    if (page.url() === 'about:blank') {
      await page.setContent('<!doctype html><html><body></body></html>');
    }

    const neutralOutDir = path.resolve(process.cwd(), 'test-output/v8-diversity');
    fs.mkdirSync(neutralOutDir, { recursive: true });

    const neutralGrays = ['#e2e8f0', '#94a3b8', '#475569', '#cbd5e1', '#1e293b'] as const;
    const toNeutralSvg = (design: FlagDesign): string => {
      const map = new Map<string, string>();
      const layers: FlagLayer[] = [];
      for (const layer of design.layers) {
        if (layer.kind === 'symbol') continue;
        const key = layer.fill.trim().toLowerCase();
        let fill = map.get(key);
        if (!fill) {
          fill = neutralGrays[map.size % neutralGrays.length];
          map.set(key, fill);
        }
        layers.push({ ...layer, fill });
      }
      return renderFlagSvg({ size: design.size, layers }, flagSymbols);
    };

    const rng = createRng([0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00]);
    let seedCounter = 0;
    let session = createEmptyReviewSession();
    const approvedHistoricCounts = new Map<string, number>(
      APPROVED_HISTORIC_SYMBOL_IDS.map((id) => [id, 0]),
    );
    const removedHistoric = new Set(['millrind', 'chess-rook', 'plowshare']);
    let zeroHistoricRounds = 0;
    const sampleRoundNeutralCards: Array<{ svg: string; label: string; sublabel?: string }> = [];

    for (let r = 0; r < 30; r++) {
      const round = await drawReviewRound(session, undefined, {
        maxCandidates: 180,
        createSeed: (): V8Seed => ({ version: 'v8', value: `v8:e2e-hist-${seedCounter++}` }),
        random: () => rng.nextFloat(),
      });
      let roundHistoric = 0;
      for (let i = 0; i < round.cards.length; i++) {
        const card = round.cards[i];
        expect(card.seed.version).toBe('v8');
        for (const m of card.motifIds) {
          expect(APPROVED_SYMBOL_ID_SET.has(m)).toBe(true);
          expect(removedHistoric.has(m)).toBe(false);
          if (approvedHistoricCounts.has(m)) {
            approvedHistoricCounts.set(m, (approvedHistoricCounts.get(m) ?? 0) + 1);
            roundHistoric++;
          }
        }
        if (r === 0) {
          const design = await generateFlagV8(card.seed as V8Seed, CANONICAL_SIZE, 'candidate');
          sampleRoundNeutralCards.push({
            svg: toNeutralSvg(design.flag),
            label: `#${i + 1} ${card.compositionId}`,
            sublabel: card.seed.value,
          });
        }
      }
      if (roundHistoric === 0) zeroHistoricRounds++;
      session = {
        ...session,
        rounds: [...session.rounds, { ...round, status: 'confirmed', selected: [] }],
      };
    }

    // Natural occurrence: some rounds have 0 historic motifs (no forced minimum),
    // and approved historic motifs still appear naturally across 30 rounds.
    expect(zeroHistoricRounds).toBeGreaterThan(0);
    const totalApprovedHistoric = Array.from(approvedHistoricCounts.values()).reduce(
      (a, b) => a + b,
      0,
    );
    expect(totalApprovedHistoric).toBeGreaterThan(0);

    const neutralSheetPath = path.join(neutralOutDir, 'v8-round-01-neutral-sheet.png');
    await renderContactSheetPng(
      page,
      sampleRoundNeutralCards,
      'v8 Rate Flags Round #1 — Neutral Motif-Free Structural Previews',
      CARD_CELL_SIZE,
      neutralSheetPath,
    );
    expect(fs.existsSync(neutralSheetPath)).toBe(true);
    expect(fs.statSync(neutralSheetPath).size).toBeGreaterThan(1024);
  });
});
