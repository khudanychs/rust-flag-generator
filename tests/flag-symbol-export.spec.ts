import { Buffer } from "node:buffer";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { generateFlag } from "../src/flags/generate.ts";
import { PREFERENCE_FEATURE_KEYS } from "../src/flags/preferences/ranking.ts";
import {
  hashSvg,
  verifyDraftRound,
  type ReviewCard,
  type ReviewRound,
  type ReviewSession,
} from "../src/flags/preferences/review.ts";
import { renderFlagSvg } from "../src/flags/render.ts";
import { parseSeed, type Seed } from "../src/flags/seed.ts";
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

const COMPASS_SEED = "v1:probe-190";
const SEXTANT_SEED = "v1:probe-21";
const UNTOUCHED_MOTIF_SEED = "v1:probe-172"; // crescent

const STALE_COMPASS_SVG_HASH = "0".repeat(64);
const CURRENT_UNTOUCHED_CRESCENT_SVG_HASH =
  "e632e72b869e08967d27c3ca08aa59f6e8fd1e275adfbd3889f7df1e5e0e2980";

const V1_GEOMETRIC_FILLERS: ReadonlyArray<{
  seed: string;
  compositionId: string;
  structure: string;
  svgHash: string;
}> = [
  {
    seed: "v1:draft-filler-0",
    compositionId: "divided-quartered",
    structure:
      "000000111111000000111111000000111111000000111111111111000000111111000000111111000000111111000000/",
    svgHash: "f4f026b9c3afff4dfe66404945d27ec737423f1cc7a8676701c4b07ef6175c98",
  },
  {
    seed: "v1:draft-filler-1",
    compositionId: "diagonal-bend/falling/split",
    structure:
      "000111111111000011111111220000111111222000011111222220000111222222000011222222220000222222222000/",
    svgHash: "489edd53dfd04381cb8b7b84f0ea9ddae45d73517004d66df59e3307010614cd",
  },
  {
    seed: "v1:draft-filler-3",
    compositionId: "wedge-pall/bicolor",
    structure:
      "001111111111100111111111110001111111111000000000111000000000100022222222000222222222022222222222/",
    svgHash: "10b99ae3299ee9d76e9ef7e6dff0a3565aad7da05c8e768ade15e50199ff8d1f",
  },
  {
    seed: "v1:draft-filler-5",
    compositionId: "cross-symmetric",
    structure:
      "000001100000000001100000000001100000111111111111111111111111000001100000000001100000000001100000/",
    svgHash: "61b5a6a9d12c2230ea18963ffd399824f929a31114692e37b5262f5fccf59c74",
  },
  {
    seed: "v1:draft-filler-6",
    compositionId: "bordered-panel/split",
    structure:
      "000000000000011111111110011111111110011111111110022222222220022222222220022222222220000000000000/",
    svgHash: "d92b6f6c061edae932024f596e39192385e143936beb3cbfdf40cd9d88ce933f",
  },
  {
    seed: "v1:draft-filler-9",
    compositionId: "wedge-double",
    structure:
      "000000000001100000000011110000000011111000000111110000000111100000000011100000000001000000000000/",
    svgHash: "d5bed525f85836faf477ec33c58c219b85069cebdf1c89344651b4ea78355a6f",
  },
  {
    seed: "v1:draft-filler-10",
    compositionId: "cross-quartered/nordic",
    structure:
      "000012222222000012222222000012222222111111111111111111111111222210000000222210000000222210000000/",
    svgHash: "371eafe501bec688ce593c7c7cea71a3cbbf58c67b9d6d8664f2d764c0d84242",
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
  await page.getByLabel(/batch/i).fill("1");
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
  if (!parsed.ok) {
    throw new Error(`verifySymbolExports expects a v1 seed, got "${seed}"`);
  }

  const design = await generateFlag(parsed.seed, CANONICAL_SIZE);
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
    const seedValue = `v1:${prefix}-${i}`;
    cards.push({
      seed: { version: "v1", value: seedValue },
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

function buildDraftWithStaleCompassSession(): ReviewSession {
  const confirmedRound1 = buildConfirmedRound("round-confirmed-01", "prior-r1", 3);
  const confirmedRound2 = buildConfirmedRound("round-confirmed-02", "prior-r2", 2);

  const compassCard: ReviewCard = {
    seed: { version: "v1", value: COMPASS_SEED },
    compositionId: "bordered-panel/emblem",
    svgHash: STALE_COMPASS_SVG_HASH,
    motifIds: ["compass-rose"],
    features: emptyFeatures(),
  };

  const untouchedCard: ReviewCard = {
    seed: { version: "v1", value: UNTOUCHED_MOTIF_SEED },
    compositionId: "cross-symmetric/hub/edged",
    svgHash: CURRENT_UNTOUCHED_CRESCENT_SVG_HASH,
    motifIds: ["crescent"],
    features: emptyFeatures(),
  };

  const fillerCards: ReviewCard[] = V1_GEOMETRIC_FILLERS.map((entry) => ({
    seed: { version: "v1", value: entry.seed },
    compositionId: entry.compositionId,
    structure: entry.structure,
    svgHash: entry.svgHash,
    motifIds: [],
    features: emptyFeatures(),
  }));

  const draftRound: ReviewRound = {
    id: "round-draft-stale-compass",
    cards: [compassCard, untouchedCard, ...fillerCards],
    selected: [COMPASS_SEED, UNTOUCHED_MOTIF_SEED],
    status: "draft",
  };

  return {
    schema: 1,
    generatorRevision: "v1-1",
    featureVersion: 1,
    target: 100,
    rounds: [confirmedRound1, confirmedRound2, draftRound],
  };
}

test.describe("symbol export parity and draft restoration", () => {
  test("verifies compass-rose and sextant via UI Apply across preview, flat SVG, and original PNG", async ({
    page,
  }, testInfo) => {
    const compassProbes = ALL_FILL_PROBES["compass-rose"];
    const sextantProbes = ALL_FILL_PROBES.sextant;
    expect(compassProbes?.length).toBeGreaterThan(0);
    expect(sextantProbes?.length).toBeGreaterThan(0);

    await page.goto("/");
    await expect(galleryCards(page).first()).toHaveAttribute("data-status", "ready");

    await verifySymbolExports(page, COMPASS_SEED, compassProbes!);
    if (testInfo.project.name === "chromium") {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, "app-verify-compass-export.png"),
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

  test("announces drawing change on stale draft card while preserving selections, votes, stored hashes, and untouched motif hashes", async ({
    page,
  }, testInfo) => {
    const untouchedParsed = parseSeed(UNTOUCHED_MOTIF_SEED);
    expect(untouchedParsed.ok).toBe(true);
    const untouchedDesign = await generateFlag(
      (untouchedParsed as { ok: true; seed: Seed }).seed,
      CANONICAL_SIZE,
    );
    const currentUntouchedHash = await hashSvg(renderFlagSvg(untouchedDesign.flag, flagSymbols));
    expect(currentUntouchedHash).toBe(CURRENT_UNTOUCHED_CRESCENT_SVG_HASH);

    const session = buildDraftWithStaleCompassSession();
    const draftRound = session.rounds[2];
    const verification = await verifyDraftRound(draftRound);
    expect(verification.ok).toBe(false);
    if (!verification.ok) {
      expect(verification.mismatches).toEqual([COMPASS_SEED]);
    }

    // 2. Seed isolated IndexedDB session and open Rate Flags in the real app.
    await page.goto("/");
    await clearReviewStorage(page);
    await seedReviewSessionInIndexedDB(page, session);
    await page.reload();

    await page.getByRole("link", { name: /rate flags/i }).click();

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
    await expect(cards.nth(0)).toHaveAttribute("data-seed", COMPASS_SEED);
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
    expect(storedAfterOpen!.rounds[2].selected).toEqual([COMPASS_SEED, UNTOUCHED_MOTIF_SEED]);
    expect(storedAfterOpen!.rounds[2].cards[0].svgHash).toBe(STALE_COMPASS_SVG_HASH);
    expect(storedAfterOpen!.rounds[2].cards[1].svgHash).toBe(
      CURRENT_UNTOUCHED_CRESCENT_SVG_HASH,
    );
  });
});
