import { Buffer } from "node:buffer";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { generateModernFlag } from "../src/flags/generate-v6.ts";
import { PREFERENCE_FEATURE_KEYS } from "../src/flags/preferences/ranking.ts";
import {
  hashSvg,
  verifyDraftRound,
  type ReviewCard,
  type ReviewRound,
  type ReviewSession,
} from "../src/flags/preferences/review.ts";
import { renderFlagSvg } from "../src/flags/render.ts";
import { parseSeed, type ModernSeed } from "../src/flags/seed.ts";
import { flagSymbols } from "../src/flags/symbols.ts";
import type { Box, FlagDesign, FlagSize, Point, SymbolId } from "../src/flags/types.ts";
import type { FillProbe } from "./flag-symbol-fill.spec.ts";

interface DecodedImage {
  width: number;
  height: number;
  data: Uint8Array;
}

type ProbeMap = Readonly<Partial<Record<SymbolId, readonly FillProbe[]>>>;

const CANONICAL_SIZE: FlagSize = { width: 768, height: 512 };
const ARTIFACT_DIR =
  "/home/sergio/.gemini/antigravity-cli/brain/adc35e79-316e-4022-8828-584d4308c567";

const PROBE_FIXTURE_PATH = new URL("./fixtures/symbol-fill-probes.json", import.meta.url);
const ALL_FILL_PROBES: ProbeMap = JSON.parse(
  fs.readFileSync(PROBE_FIXTURE_PATH, "utf8"),
) as ProbeMap;

const LYRE_SEED = "v6:5ffcf47f6a47b08c55125d74140e10a1";
const SEXTANT_SEED = "v6:e1500c507a6c4092946cc775ceaa4017";
const UNTOUCHED_MOTIF_SEED = "v6:untouched-check-1"; // crescent

// Genuine pre-fix SHA-256 hashes captured from the untouched repository prior to symbol repairs.
const PRE_FIX_LYRE_SVG_HASH =
  "8e819cd488411d66318cfbe6ec1b9c028e4216d67c7bf7faca6310e894a3a4a5";
const PRE_FIX_UNTOUCHED_CRESCENT_SVG_HASH =
  "a2463406f81186d9e86c43765717c26530193c4cabd72f4f0893e87c6224f136";

const PRE_FIX_GEOMETRIC_FILLERS: ReadonlyArray<{
  seed: string;
  compositionId: string;
  structure: string;
  svgHash: string;
}> = [
  {
    seed: "v6:draft-filler-2",
    compositionId: "wedge-pall/bicolor/edged",
    structure:
      "001222222222100022222222210001111111222100000000221000000000200000000000000100000000000000000000/",
    svgHash: "55114912420bff5ee75ab8f0f67d05ae676314867d1349263d23c833d407c6c8",
  },
  {
    seed: "v6:draft-filler-7",
    compositionId: "cross-quartered/nordic",
    structure:
      "000012222222000012222222000012222222111111111111111111111111222210000000222210000000222210000000/",
    svgHash: "096d1e5b70e1c9b84126b0ed22714ad0175b142bb1a7a0af121b7058fdf255cf",
  },
  {
    seed: "v6:draft-filler-12",
    compositionId: "wedge-hoist/edged",
    structure:
      "011111111111002111111111000011111111000001111111000021111111000111111111021111111111211111111111/",
    svgHash: "b000eb97307079d30d5e0f1b37c5cea5c780d9a558e8dc24f305a713d83aab8a",
  },
  {
    seed: "v6:draft-filler-13",
    compositionId: "wedge-hoist",
    structure:
      "011111111111001111111111000011111111000000111111000001111111000111111111001111111111111111111111/",
    svgHash: "8eee463c09a36aa6af033408eeb012685ab6d8f06ced6a9ea6549c513bbb2547",
  },
  {
    seed: "v6:draft-filler-16",
    compositionId: "divided-vertical/tricolor",
    structure:
      "000011112222000011112222000011112222000011112222000011112222000011112222000011112222000011112222/",
    svgHash: "75c4024db7d3f6ca2812c43d8cf50a08322c8d4433f47ebe937e79bfcefe3ec8",
  },
  {
    seed: "v6:draft-filler-17",
    compositionId: "wedge-chevron/contrast",
    structure:
      "001111111111200011111111220001111111222200111111222000111111220011111111000111111111011111111111/",
    svgHash: "c5cd0a0570fb92d5c121cb8fc813bb45e202fad62a7b66a74285d92ea97cd4eb",
  },
  {
    seed: "v6:draft-filler-19",
    compositionId: "bordered-panel/split/edged",
    structure:
      "000000000000011111111120011111111120011111111120033333333320033333333320022222222220000000000000/",
    svgHash: "23b9bde2f98e81afabdd7df9180b419d068dac67d2c70ee4f51d7bf7a9047967",
  },
];

function hexToRgb(hex: string): readonly [number, number, number] {
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex color, got "${hex}"`);
  }
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbDistance(
  actual: readonly [number, number, number, number],
  target: readonly [number, number, number],
): number {
  return Math.hypot(actual[0] - target[0], actual[1] - target[1], actual[2] - target[2]);
}

function projectViewBoxPoint(viewBox: Box, box: Box, [px, py]: Point): Point {
  const scale = Math.min(box.width / viewBox.width, box.height / viewBox.height);
  const scaledW = viewBox.width * scale;
  const scaledH = viewBox.height * scale;
  const tx = box.x + (box.width - scaledW) / 2 - viewBox.x * scale;
  const ty = box.y + (box.height - scaledH) / 2 - viewBox.y * scale;
  return [tx + px * scale, ty + py * scale];
}

function galleryCards(page: Page): Locator {
  return page.locator("article.gallery-card");
}

async function ensureFlat768x512Controls(page: Page): Promise<void> {
  const fabricCheckbox = page.getByLabel(/fabric/i);
  if (await fabricCheckbox.isChecked()) {
    await fabricCheckbox.uncheck();
  }
  await page.getByLabel(/filter/i).selectOption("none");
  await page.getByLabel(/width/i).fill(String(CANONICAL_SIZE.width));
  await page.getByLabel(/height/i).fill(String(CANONICAL_SIZE.height));
  await page.getByLabel(/batch count/i).fill("1");
}

async function applySeedViaUi(page: Page, seed: string): Promise<void> {
  const seedInput = page.getByLabel(/seed/i);
  await seedInput.fill(seed);
  if ((await seedInput.inputValue()) !== seed) {
    await seedInput.fill(seed);
  }
  await expect(seedInput).toHaveValue(seed);
  await page.getByRole("button", { name: /^apply$/i }).click();

  const card = galleryCards(page).first();
  await expect(galleryCards(page)).toHaveCount(1);
  await expect(card).toHaveAttribute("data-seed", seed);
  await expect(card).toHaveAttribute("data-status", "ready");
  await expect(card.getByRole("button", { name: /export svg/i })).toBeEnabled();
  await expect(card.getByRole("button", { name: /export png/i })).toBeEnabled();

  const img = card.locator("img.gallery-card-image");
  await expect(img).toBeVisible();
  await expect
    .poll(async () =>
      img.evaluate(
        (el) => el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0,
      ),
    )
    .toBe(true);
}

async function downloadCardSvg(page: Page, cardIndex = 0): Promise<string> {
  const btn = galleryCards(page).nth(cardIndex).getByRole("button", { name: /export svg/i });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    btn.click(),
  ]);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  return fs.readFileSync(filePath!, "utf8");
}

async function downloadOriginalCardPng(page: Page, cardIndex = 0): Promise<Uint8Array> {
  const card = galleryCards(page).nth(cardIndex);
  await card.getByRole("button", { name: /export png/i }).click();
  const dialog = page.locator("dialog.png-export-dialog[open]");
  await expect(dialog).toBeVisible();
  const optionBtn = dialog.getByRole("button", { name: /^original/i });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    optionBtn.click(),
  ]);
  await expect(dialog).toHaveCount(0);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  return fs.readFileSync(filePath!);
}

async function rasterizeLivePreviewAt(
  page: Page,
  width: number,
  height: number,
): Promise<{ src: string; blobText: string; image: DecodedImage }> {
  const result = await page.evaluate(
    async ({ w, h }) => {
      const img = document.querySelector(".gallery-card img.gallery-card-image");
      if (!(img instanceof HTMLImageElement)) {
        throw new Error("Missing preview img.gallery-card-image");
      }
      if (!img.complete || img.naturalWidth <= 0) {
        throw new Error("Preview img.gallery-card-image is not loaded");
      }
      const response = await fetch(img.src);
      const blobText = await response.text();
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("2d context unavailable");
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      let bin = "";
      for (let i = 0; i < data.length; i += 0x8000) {
        bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
      }
      return { src: img.src, blobText, width: w, height: h, b64: btoa(bin) };
    },
    { w: width, h: height },
  );

  return {
    src: result.src,
    blobText: result.blobText,
    image: {
      width: result.width,
      height: result.height,
      data: new Uint8Array(Buffer.from(result.b64, "base64")),
    },
  };
}

async function rasterizeSvgInBrowser(
  page: Page,
  svgText: string,
  width: number,
  height: number,
): Promise<DecodedImage> {
  const result = await page.evaluate(
    async ({ svg, w, h }) => {
      const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("Failed to rasterize SVG in browser"));
          img.src = url;
        });
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("2d context unavailable");
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        let bin = "";
        for (let i = 0; i < data.length; i += 0x8000) {
          bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
        }
        return { width: w, height: h, b64: btoa(bin) };
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    { svg: svgText, w: width, h: height },
  );

  return {
    width: result.width,
    height: result.height,
    data: new Uint8Array(Buffer.from(result.b64, "base64")),
  };
}

async function decodePngInBrowser(page: Page, pngBytes: Uint8Array): Promise<DecodedImage> {
  const result = await page.evaluate(async (b64) => {
    const raw = atob(b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      bytes[i] = raw.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: "image/png" });
    const imgUrl = URL.createObjectURL(blob);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Failed to decode PNG in browser"));
        img.src = imgUrl;
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("2d context unavailable");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let bin = "";
      for (let i = 0; i < data.length; i += 0x8000) {
        bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
      }
      return { width: canvas.width, height: canvas.height, b64: btoa(bin) };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }, Buffer.from(pngBytes).toString("base64"));

  return {
    width: result.width,
    height: result.height,
    data: new Uint8Array(Buffer.from(result.b64, "base64")),
  };
}

function rgbaAt(
  img: DecodedImage,
  x: number,
  y: number,
): readonly [number, number, number, number] {
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x).toBeLessThan(img.width);
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y).toBeLessThan(img.height);
  const idx = (y * img.width + x) * 4;
  return [img.data[idx], img.data[idx + 1], img.data[idx + 2], img.data[idx + 3]];
}

function assertRgbaMatch(
  actual: readonly [number, number, number, number],
  expected: readonly [number, number, number, number],
  label: string,
  channelTolerance = 2,
): void {
  expect(actual[3], `${label} alpha`).toBe(expected[3]);
  for (let c = 0; c < 3; c++) {
    expect(
      Math.abs(actual[c] - expected[c]),
      `${label} channel ${c}: got [${actual.join(",")}], expected [${expected.join(",")}]`,
    ).toBeLessThanOrEqual(channelTolerance);
  }
}

/**
 * Applies `seed` through the live UI at 768x512 with effects off (`filter=none`,
 * `fabric=off`), projects viewBox `FillProbe` coordinates into flag pixel coordinates,
 * verifies every probe matches its expected `'ink'` or `'background'` color identically
 * across the DOM preview (`img.gallery-card-image`), downloaded flat `.svg`, and
 * downloaded original-size `.png`, and confirms re-applying `Apply` reproduces the exact
 * same result.
 */
export async function verifySymbolExports(
  page: Page,
  seed: string,
  probes: readonly FillProbe[],
): Promise<void> {
  expect(probes.length, `Expected non-empty probes for ${seed}`).toBeGreaterThan(0);

  const parsed = parseSeed(seed);
  expect(parsed.ok, `Invalid seed "${seed}"`).toBe(true);
  if (!parsed.ok || (parsed.seed.version !== "v4" && parsed.seed.version !== "v5" && parsed.seed.version !== "v6" && parsed.seed.version !== "v7")) {
    throw new Error(`verifySymbolExports expects a modern seed (v4-v7), got "${seed}"`);
  }

  const design = await generateModernFlag(parsed.seed, CANONICAL_SIZE);
  const symbolLayer = design.flag.layers.find((layer) => layer.kind === "symbol");
  expect(symbolLayer, `Expected symbol layer in ${seed}`).toBeDefined();
  if (!symbolLayer || symbolLayer.kind !== "symbol") {
    throw new Error(`No symbol layer found for ${seed}`);
  }

  const geom = flagSymbols[symbolLayer.id];
  const inkRgb = hexToRgb(symbolLayer.fill);

  // Render the host background without symbol layers to obtain exact expected background RGB at every probe.
  const backgroundOnlyDesign: FlagDesign = {
    size: design.flag.size,
    layers: design.flag.layers.filter((layer) => layer.kind !== "symbol"),
  };
  const backgroundOnlySvg = renderFlagSvg(backgroundOnlyDesign, flagSymbols);

  await ensureFlat768x512Controls(page);
  await applySeedViaUi(page, seed);

  const backgroundImg = await rasterizeSvgInBrowser(
    page,
    backgroundOnlySvg,
    CANONICAL_SIZE.width,
    CANONICAL_SIZE.height,
  );

  // 1. DOM preview img.gallery-card-image
  const preview = await rasterizeLivePreviewAt(page, CANONICAL_SIZE.width, CANONICAL_SIZE.height);
  expect(preview.src.startsWith("blob:")).toBe(true);
  expect(preview.blobText).toContain("<svg");

  // 2. Downloaded flat .svg rasterized at 768x512
  const flatSvg = await downloadCardSvg(page, 0);
  expect(flatSvg).toBe(preview.blobText);
  const svgImg = await rasterizeSvgInBrowser(
    page,
    flatSvg,
    CANONICAL_SIZE.width,
    CANONICAL_SIZE.height,
  );

  // 3. Downloaded original-size .png (768x512)
  const pngBytes = await downloadOriginalCardPng(page, 0);
  const pngImg = await decodePngInBrowser(page, pngBytes);
  expect({ width: pngImg.width, height: pngImg.height }).toEqual(CANONICAL_SIZE);

  // Verify every probe across all three artifacts at the exact same projected pixel coordinates.
  // Allow modest AA headroom at 768x512 (where fine struts scale to ~0.7px/unit) while strictly
  // requiring pixels to be decisively closer to their expected ink/background side than the opposite.
  for (const probe of probes) {
    const [fx, fy] = projectViewBoxPoint(geom.viewBox, symbolLayer.box, probe.point);
    const x = Math.round(fx);
    const y = Math.round(fy);
    const bgPixel = rgbaAt(backgroundImg, x, y);
    const bgRgb: readonly [number, number, number] = [bgPixel[0], bgPixel[1], bgPixel[2]];
    const expectedRgb = probe.expected === "ink" ? inkRgb : bgRgb;
    const oppositeRgb = probe.expected === "ink" ? bgRgb : inkRgb;

    const previewPx = rgbaAt(preview.image, x, y);
    const svgPx = rgbaAt(svgImg, x, y);
    const pngPx = rgbaAt(pngImg, x, y);

    const tag = `${seed} (${symbolLayer.id}) probe [${probe.point.join(",")}]->(${x},${y}) expected=${probe.expected}`;

    assertRgbaMatch(previewPx, svgPx, `${tag} preview vs SVG`);
    assertRgbaMatch(pngPx, svgPx, `${tag} PNG vs SVG`);
    assertRgbaMatch(previewPx, pngPx, `${tag} preview vs PNG`);

    for (const [artifactLabel, px] of [
      ["preview", previewPx],
      ["SVG", svgPx],
      ["PNG", pngPx],
    ] as const) {
      expect(px[3], `${tag} ${artifactLabel} opaque`).toBe(255);
      const distExpected = rgbDistance(px, expectedRgb);
      const distOpposite = rgbDistance(px, oppositeRgb);
      expect(
        distExpected,
        `${tag} ${artifactLabel} RGB [${px.slice(0, 3).join(",")}] vs expected [${expectedRgb.join(",")}] (dist=${distExpected.toFixed(1)}, opp=${distOpposite.toFixed(1)})`,
      ).toBeLessThan(distOpposite * 0.45);
    }
  }

  // Re-apply Apply on the exact same seed and verify identical SVG and probe pixels.
  await applySeedViaUi(page, seed);
  const reappliedPreview = await rasterizeLivePreviewAt(
    page,
    CANONICAL_SIZE.width,
    CANONICAL_SIZE.height,
  );
  const reappliedSvg = await downloadCardSvg(page, 0);
  expect(reappliedSvg).toBe(flatSvg);
  expect(reappliedPreview.blobText).toBe(flatSvg);

  for (const probe of probes) {
    const [fx, fy] = projectViewBoxPoint(geom.viewBox, symbolLayer.box, probe.point);
    const x = Math.round(fx);
    const y = Math.round(fy);
    assertRgbaMatch(
      rgbaAt(reappliedPreview.image, x, y),
      rgbaAt(preview.image, x, y),
      `${seed} re-applied preview at (${x},${y})`,
    );
  }
}

async function clearReviewStorage(page: Page): Promise<void> {
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase("flag-generator-review");
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  });
}

async function seedReviewSessionInIndexedDB(
  page: Page,
  session: ReviewSession,
): Promise<void> {
  await page.evaluate(async (sessionData) => {
    await new Promise<void>((resolve, reject) => {
      const openReq = indexedDB.open("flag-generator-review", 1);
      openReq.onupgradeneeded = () => {
        const db = openReq.result;
        if (!db.objectStoreNames.contains("sessions")) {
          db.createObjectStore("sessions");
        }
      };
      openReq.onerror = () =>
        reject(openReq.error ?? new Error("Failed to open IndexedDB"));
      openReq.onsuccess = () => {
        const db = openReq.result;
        const tx = db.transaction("sessions", "readwrite");
        tx.objectStore("sessions").put(sessionData, "current");
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error("Failed to write seeded session"));
        };
      };
    });
  }, session);
}

async function readReviewSessionFromIndexedDB(page: Page): Promise<ReviewSession | null> {
  return await page.evaluate(async () => {
    return await new Promise<ReviewSession | null>((resolve, reject) => {
      const openReq = indexedDB.open("flag-generator-review", 1);
      openReq.onerror = () =>
        reject(openReq.error ?? new Error("Failed to open IndexedDB"));
      openReq.onsuccess = () => {
        const db = openReq.result;
        if (!db.objectStoreNames.contains("sessions")) {
          db.close();
          resolve(null);
          return;
        }
        const tx = db.transaction("sessions", "readonly");
        const getReq = tx.objectStore("sessions").get("current");
        getReq.onsuccess = () => {
          const value = (getReq.result as ReviewSession | undefined) ?? null;
          db.close();
          resolve(value);
        };
        getReq.onerror = () => {
          db.close();
          reject(getReq.error ?? new Error("Failed to read review session"));
        };
      };
    });
  });
}

function emptyFeatures(): Record<string, number> {
  const features: Record<string, number> = {};
  for (const key of PREFERENCE_FEATURE_KEYS) {
    features[key] = 0;
  }
  return features;
}

function buildConfirmedRound(roundId: string, prefix: string, approvedCount: number): ReviewRound {
  const cards: ReviewCard[] = [];
  const selected: string[] = [];
  for (let i = 0; i < 9; i++) {
    const seedValue = `v6:${prefix}-${i}`;
    cards.push({
      seed: { version: "v6", value: seedValue },
      svgHash: `confirmed-hash-${prefix}-${i}`,
      compositionId: "divided-horizontal/bicolor",
      motifIds: [],
      features: emptyFeatures(),
    });
    if (i < approvedCount) {
      selected.push(seedValue);
    }
  }
  return {
    id: roundId,
    cards,
    selected,
    status: "confirmed",
  };
}

function buildDraftWithPreFixLyreSession(): ReviewSession {
  const confirmedRound1 = buildConfirmedRound("round-confirmed-01", "prior-r1", 3);
  const confirmedRound2 = buildConfirmedRound("round-confirmed-02", "prior-r2", 2);

  const lyreCard: ReviewCard = {
    seed: { version: "v6", value: LYRE_SEED },
    compositionId: "diagonal-bend/rising/center",
    structure:
      "000000001111000000011111000001111100000011111000001111100000011111000000111100000000111000000000/5",
    svgHash: PRE_FIX_LYRE_SVG_HASH,
    motifIds: ["lyre"],
    features: emptyFeatures(),
  };

  const untouchedCard: ReviewCard = {
    seed: { version: "v6", value: UNTOUCHED_MOTIF_SEED },
    compositionId: "wedge-chevron/contrast/hoist",
    structure:
      "000111111111200011111111220000111111222200011111222000011111220001111111000111111111001111111111/4",
    svgHash: PRE_FIX_UNTOUCHED_CRESCENT_SVG_HASH,
    motifIds: ["crescent"],
    features: emptyFeatures(),
  };

  const fillerCards: ReviewCard[] = PRE_FIX_GEOMETRIC_FILLERS.map((entry) => ({
    seed: { version: "v6", value: entry.seed },
    compositionId: entry.compositionId,
    structure: entry.structure,
    svgHash: entry.svgHash,
    motifIds: [],
    features: emptyFeatures(),
  }));

  const draftRound: ReviewRound = {
    id: "round-draft-prefix-lyre",
    cards: [lyreCard, untouchedCard, ...fillerCards],
    selected: [LYRE_SEED, UNTOUCHED_MOTIF_SEED],
    status: "draft",
  };

  return {
    schema: 1,
    generatorRevision: "v7-1",
    featureVersion: 1,
    target: 100,
    rounds: [confirmedRound1, confirmedRound2, draftRound],
  };
}

test.describe("symbol export parity and draft restoration", () => {
  test("verifies repaired lyre and sextant via UI Apply across preview, flat SVG, and original PNG", async ({
    page,
  }, testInfo) => {
    const lyreProbes = ALL_FILL_PROBES.lyre;
    const sextantProbes = ALL_FILL_PROBES.sextant;
    expect(lyreProbes?.length).toBeGreaterThan(0);
    expect(sextantProbes?.length).toBeGreaterThan(0);

    await page.goto("/");
    await expect(galleryCards(page).first()).toHaveAttribute("data-status", "ready");

    await verifySymbolExports(page, LYRE_SEED, lyreProbes!);
    if (testInfo.project.name === "chromium") {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, "app-verify-lyre-export.png"),
        fullPage: false,
      });
    }

    await verifySymbolExports(page, SEXTANT_SEED, sextantProbes!);
    if (testInfo.project.name === "chromium") {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, "app-verify-sextant-export.png"),
        fullPage: false,
      });
    }
  });

  test("announces drawing change on pre-fix lyre draft while preserving selections, votes, stored hashes, and untouched motif hashes", async ({
    page,
  }, testInfo) => {
    // 1. Programmatically verify untouched crescent motif kept its exact pre-fix svgHash,
    //    while repaired lyre changed and is the sole mismatch in the 9-card draft round.
    const untouchedParsed = parseSeed(UNTOUCHED_MOTIF_SEED);
    expect(untouchedParsed.ok).toBe(true);
    const untouchedDesign = await generateModernFlag(
      (untouchedParsed as { ok: true; seed: ModernSeed }).seed,
      CANONICAL_SIZE,
    );
    const currentUntouchedHash = await hashSvg(renderFlagSvg(untouchedDesign.flag, flagSymbols));
    expect(currentUntouchedHash).toBe(PRE_FIX_UNTOUCHED_CRESCENT_SVG_HASH);

    const session = buildDraftWithPreFixLyreSession();
    const draftRound = session.rounds[2];
    const verification = await verifyDraftRound(draftRound);
    expect(verification.ok).toBe(false);
    if (!verification.ok) {
      expect(verification.mismatches).toEqual([LYRE_SEED]);
    }

    // 2. Seed isolated IndexedDB session and open Rate Flags in the real app.
    await page.goto("/");
    await clearReviewStorage(page);
    await seedReviewSessionInIndexedDB(page, session);
    await page.reload();

    await page.getByRole("button", { name: /rate flags/i }).click();

    // 3. Mismatch notice announces the 1 changed card while restoring all 9 cards.
    const mismatchBanner = page.locator(".error-banner[role='alert']");
    await expect(mismatchBanner).toBeVisible({ timeout: 20_000 });
    await expect(mismatchBanner).toContainText(
      /1 saved card changed after a generator update/i,
    );

    const cards = page.locator("button.flag-review-card");
    await expect(cards).toHaveCount(9);
    for (let i = 0; i < 9; i++) {
      await expect(cards.nth(i).locator("img.flag-review-card-image")).toBeVisible();
    }

    // 4. User's in-progress selection and prior confirmed votes remain strictly preserved.
    await expect(page.getByText("5 / 100")).toBeVisible();
    await expect(page.getByText(/2 rounds completed/i)).toBeVisible();
    await expect(cards.nth(0)).toHaveAttribute("data-seed", LYRE_SEED);
    await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(cards.nth(1)).toHaveAttribute("data-seed", UNTOUCHED_MOTIF_SEED);
    await expect(cards.nth(1)).toHaveAttribute("aria-pressed", "true");
    for (let i = 2; i < 9; i++) {
      await expect(cards.nth(i)).toHaveAttribute("aria-pressed", "false");
    }

    if (testInfo.project.name === "chromium") {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, "app-verify-draft-mismatch-restore.png"),
        fullPage: true,
      });
    }

    // 5. Stored IndexedDB session still retains prior confirmed votes and original stored hashes.
    const storedAfterOpen = await readReviewSessionFromIndexedDB(page);
    expect(storedAfterOpen).not.toBeNull();
    expect(storedAfterOpen!.rounds).toHaveLength(3);
    expect(storedAfterOpen!.rounds[0].status).toBe("confirmed");
    expect(storedAfterOpen!.rounds[0].selected).toEqual(session.rounds[0].selected);
    expect(storedAfterOpen!.rounds[1].status).toBe("confirmed");
    expect(storedAfterOpen!.rounds[1].selected).toEqual(session.rounds[1].selected);
    expect(storedAfterOpen!.rounds[2].status).toBe("draft");
    expect(storedAfterOpen!.rounds[2].selected).toEqual([LYRE_SEED, UNTOUCHED_MOTIF_SEED]);
    expect(storedAfterOpen!.rounds[2].cards[0].svgHash).toBe(PRE_FIX_LYRE_SVG_HASH);
    expect(storedAfterOpen!.rounds[2].cards[1].svgHash).toBe(
      PRE_FIX_UNTOUCHED_CRESCENT_SVG_HASH,
    );
  });
});
