import { Buffer } from "node:buffer";
import fs from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

interface DecodedImage {
  width: number;
  height: number;
  data: Uint8Array;
}

const REPRO_SEED = "v1:probe-960";
const EXPECTED_FIELD_RGBA = [18, 53, 111, 255] as const;
const EXPECTED_WEDGE_RGBA = [233, 184, 68, 255] as const;
const EXPECTED_MOTIF_RGBA = [247, 247, 243, 255] as const;

function galleryCards(page: Page): Locator {
  return page.locator('[data-testid="flag-card"], .flag-card, .gallery-card, article');
}

async function setSeed(seedInput: Locator, seed: string): Promise<void> {
  await seedInput.fill(seed);
  if ((await seedInput.inputValue()) !== seed) {
    await seedInput.fill(seed);
  }
  await expect(seedInput).toHaveValue(seed);
  await seedInput.press("Enter");
}

async function waitForGalleryReady(page: Page, expectedCount = 1): Promise<void> {
  const cards = galleryCards(page);
  await expect(cards).toHaveCount(expectedCount);
  for (let i = 0; i < expectedCount; i++) {
    const card = cards.nth(i);
    await expect(card).toHaveAttribute("data-status", "ready");
    await expect(card.getByRole("button", { name: /png/i })).toBeEnabled();
    await expect(card.getByRole("button", { name: /svg/i })).toBeEnabled();
    const img = card.locator("img.gallery-card-image");
    await expect(img).toBeVisible();
    await expect
      .poll(async () =>
        img.evaluate(
          (el) =>
            el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0,
        ),
      )
      .toBe(true);
  }
}

async function downloadCardSvg(page: Page, cardIndex = 0): Promise<string> {
  const btn = galleryCards(page).nth(cardIndex).getByRole("button", { name: /svg/i });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    btn.click(),
  ]);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  return fs.readFileSync(filePath!, "utf8");
}

async function downloadCardPng(
  page: Page,
  cardIndex = 0,
  qualityOption: RegExp = /^original/i,
): Promise<Uint8Array> {
  const card = galleryCards(page).nth(cardIndex);
  await card.getByRole("button", { name: /png/i }).click();
  const dialog = page.locator("dialog.png-export-dialog[open]");
  await expect(dialog).toBeVisible();
  const optionBtn = dialog.getByRole("button", { name: qualityOption });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    optionBtn.click(),
  ]);
  await expect(dialog).toHaveCount(0);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  return fs.readFileSync(filePath!);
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
      const ctx = canvas.getContext("2d");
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

async function rasterizeLivePreviewAt(
  page: Page,
  width: number,
  height: number,
): Promise<{ src: string; blobText: string; image: DecodedImage }> {
  const result = await page.evaluate(
    async ({ w, h }) => {
      const img = document.querySelector(".gallery-card img.gallery-card-image");
      if (!(img instanceof HTMLImageElement)) {
        throw new Error("Missing preview <img> element");
      }
      if (!img.complete || img.naturalWidth <= 0) {
        throw new Error("Preview <img> is not loaded");
      }
      const response = await fetch(img.src);
      const blobText = await response.text();
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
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
        const ctx = canvas.getContext("2d");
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

function rgbaAt(img: DecodedImage, x: number, y: number): [number, number, number, number] {
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x).toBeLessThan(img.width);
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y).toBeLessThan(img.height);
  const idx = (y * img.width + x) * 4;
  return [img.data[idx], img.data[idx + 1], img.data[idx + 2], img.data[idx + 3]];
}

function assertRgbaNear(
  img: DecodedImage,
  x: number,
  y: number,
  expected: readonly [number, number, number, number],
  label: string,
  rgbTolerance = 1,
): void {
  const actual = rgbaAt(img, x, y);
  expect(actual[3], `${label} (${x},${y}) alpha`).toBe(expected[3]);
  for (let c = 0; c < 3; c++) {
    expect(
      Math.abs(actual[c] - expected[c]),
      `${label} (${x},${y}) channel ${c}: got [${actual.join(",")}], expected [${expected.join(",")}]`,
    ).toBeLessThanOrEqual(rgbTolerance);
  }
}

function assertNeighborhoodRgba(
  img: DecodedImage,
  cx: number,
  cy: number,
  expected: readonly [number, number, number, number],
  label: string,
): void {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      assertRgbaNear(img, cx + dx, cy + dy, expected, label);
    }
  }
}

function countNonOpaquePixels(img: DecodedImage, borderInset = 0): number {
  let count = 0;
  for (let y = borderInset; y < img.height - borderInset; y++) {
    for (let x = borderInset; x < img.width - borderInset; x++) {
      const idx = (y * img.width + x) * 4;
      if (img.data[idx + 3] !== 255) {
        count++;
      }
    }
  }
  return count;
}

function assertWedgeAndMotifPreserved(img: DecodedImage, label: string): void {
  const sx = img.width / 768;
  const sy = img.height / 512;
  // Gold hoist wedge on the left (apex x=310.67, y=256).
  assertRgbaNear(
    img,
    Math.round(120 * sx),
    Math.round(256 * sy),
    EXPECTED_WEDGE_RGBA,
    `${label} gold wedge`,
  );
  // White lotus center petal inside the field (projected (44, 30) -> (539, 229)).
  assertRgbaNear(
    img,
    Math.round(539 * sx),
    Math.round(229 * sy),
    EXPECTED_MOTIF_RGBA,
    `${label} white lotus motif`,
  );
}

/**
 * Verifies that consecutive same-fill SVG rectangles merge cleanly without
 * anti-aliased alpha seams across direct SVG preview, downloaded flat SVG,
 * upscaled PNG export, and original-size PNG control while preserving distinct
 * colored fields and motifs.
 */
export async function verifySolidSvgField(page: Page): Promise<void> {
  await page.goto("/");
  await waitForGalleryReady(page, 1);

  const fabricCheckbox = page.getByLabel(/fabric/i);
  if (await fabricCheckbox.isChecked()) {
    await fabricCheckbox.uncheck();
  }
  await page.getByLabel(/filter/i).selectOption("none");
  await page.getByLabel(/width/i).fill("768");
  await page.getByLabel(/height/i).fill("512");
  await setSeed(page.getByLabel(/seed/i), REPRO_SEED);
  await waitForGalleryReady(page, 1);

  // (a) Direct SVG preview rendered at 925x617 (checks both seam lines and neighbors).
  const preview = await rasterizeLivePreviewAt(page, 925, 617);
  expect(preview.src.startsWith("blob:")).toBe(true);
  expect(preview.blobText).toContain("<svg");
  expect((preview.blobText.match(/<rect\b/g) ?? []).length).toBe(1);
  expect(countNonOpaquePixels(preview.image)).toBe(0);
  assertNeighborhoodRgba(preview.image, 867, 154, EXPECTED_FIELD_RGBA, "preview 925x617 upper seam");
  assertNeighborhoodRgba(preview.image, 867, 462, EXPECTED_FIELD_RGBA, "preview 925x617 lower seam");
  assertWedgeAndMotifPreserved(preview.image, "preview 925x617");

  // (b) Downloaded flat SVG re-rendered at 925x617 (as-is and with rewritten root dimensions).
  const flatSvg = await downloadCardSvg(page, 0);
  expect((flatSvg.match(/<rect\b/g) ?? []).length).toBe(1);
  expect(flatSvg).toContain('<rect x="0" y="0" width="768" height="512" fill="#12356f"/>');

  const svgAt925 = await rasterizeSvgInBrowser(page, flatSvg, 925, 617);
  expect(countNonOpaquePixels(svgAt925)).toBe(0);
  assertNeighborhoodRgba(svgAt925, 867, 154, EXPECTED_FIELD_RGBA, "downloaded SVG 925x617 upper seam");
  assertNeighborhoodRgba(svgAt925, 867, 462, EXPECTED_FIELD_RGBA, "downloaded SVG 925x617 lower seam");
  assertWedgeAndMotifPreserved(svgAt925, "downloaded SVG 925x617");

  const resizedSvg = flatSvg
    .replace(/width="768"/, 'width="925"')
    .replace(/height="512"/, 'height="617"');
  const resizedSvgImg = await rasterizeSvgInBrowser(page, resizedSvg, 925, 617);
  expect(countNonOpaquePixels(resizedSvgImg, 1)).toBe(0);
  assertNeighborhoodRgba(resizedSvgImg, 867, 154, EXPECTED_FIELD_RGBA, "resized SVG 925x617 upper seam");
  assertNeighborhoodRgba(resizedSvgImg, 867, 462, EXPECTED_FIELD_RGBA, "resized SVG 925x617 lower seam");

  // (c) PNG exported in upscaled presets (HD 720p 1280x853 hits fractional y=213.25 / 639.75,
  // and Full HD 1080p 1920x1280 checks exact 3:2 upscaling) plus original 768x512 as control.
  const hdPngBytes = await downloadCardPng(page, 0, /^HD 720p/i);
  const hdPng = await decodePngInBrowser(page, hdPngBytes);
  expect({ width: hdPng.width, height: hdPng.height }).toEqual({ width: 1280, height: 853 });
  expect(countNonOpaquePixels(hdPng, 1)).toBe(0);
  assertNeighborhoodRgba(hdPng, 1200, 213, EXPECTED_FIELD_RGBA, "HD 720p PNG upper seam");
  assertNeighborhoodRgba(hdPng, 1200, 640, EXPECTED_FIELD_RGBA, "HD 720p PNG lower seam");
  assertWedgeAndMotifPreserved(hdPng, "HD 720p PNG");

  const fhdPngBytes = await downloadCardPng(page, 0, /^Full HD 1080p/i);
  const fhdPng = await decodePngInBrowser(page, fhdPngBytes);
  expect({ width: fhdPng.width, height: fhdPng.height }).toEqual({ width: 1920, height: 1280 });
  expect(countNonOpaquePixels(fhdPng)).toBe(0);
  assertNeighborhoodRgba(fhdPng, 1800, 320, EXPECTED_FIELD_RGBA, "Full HD PNG upper seam");
  assertNeighborhoodRgba(fhdPng, 1800, 960, EXPECTED_FIELD_RGBA, "Full HD PNG lower seam");
  assertWedgeAndMotifPreserved(fhdPng, "Full HD PNG");

  const origPngBytes = await downloadCardPng(page, 0, /^Original/i);
  const origPng = await decodePngInBrowser(page, origPngBytes);
  expect({ width: origPng.width, height: origPng.height }).toEqual({ width: 768, height: 512 });
  expect(countNonOpaquePixels(origPng)).toBe(0);
  assertNeighborhoodRgba(origPng, 720, 128, EXPECTED_FIELD_RGBA, "Original PNG upper seam");
  assertNeighborhoodRgba(origPng, 720, 384, EXPECTED_FIELD_RGBA, "Original PNG lower seam");
  assertWedgeAndMotifPreserved(origPng, "Original PNG");

  // Separate fields of different colors remain distinct and unmerged (v1:probe-649 tricolor).
  await setSeed(page.getByLabel(/seed/i), "v1:probe-649");
  await waitForGalleryReady(page, 1);
  const tricolorSvg = await downloadCardSvg(page, 0);
  expect((tricolorSvg.match(/<rect\b/g) ?? []).length).toBe(3);
  const tricolorImg = await rasterizeSvgInBrowser(page, tricolorSvg, 925, 617);
  assertRgbaNear(tricolorImg, 800, 70, [28, 84, 115, 255], "tricolor top band");
  assertRgbaNear(tricolorImg, 800, 308, [228, 193, 58, 255], "tricolor middle band");
  assertRgbaNear(tricolorImg, 800, 550, [17, 42, 86, 255], "tricolor bottom band");
}

test("eliminates anti-aliased seams between adjacent same-fill SVG rects on upscaled previews and exports", async ({
  page,
}) => {
  await verifySolidSvgField(page);
});
