import { Buffer } from "node:buffer";
import fs from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

interface DecodedImage {
  width: number;
  height: number;
  data: Uint8Array;
}

function parsePngDimensions(pngBytes: Uint8Array): { width: number; height: number } {
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < pngSig.length; i++) {
    if (pngBytes[i] !== pngSig[i]) {
      throw new Error("Downloaded file is not a valid PNG (bad signature)");
    }
  }
  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  const chunkType = String.fromCharCode(
    pngBytes[12],
    pngBytes[13],
    pngBytes[14],
    pngBytes[15],
  );
  if (chunkType !== "IHDR") {
    throw new Error(`Expected IHDR chunk first, got ${chunkType}`);
  }
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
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
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context unavailable");
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let bin = "";
    for (let i = 0; i < img.data.length; i += 0x8000) {
      bin += String.fromCharCode(...img.data.subarray(i, i + 0x8000));
    }
    return { width: img.width, height: img.height, b64: btoa(bin) };
  }, Buffer.from(pngBytes).toString("base64"));

  return {
    width: result.width,
    height: result.height,
    data: new Uint8Array(Buffer.from(result.b64, "base64")),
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

async function readPreviewCanvas(page: Page): Promise<DecodedImage> {
  const result = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!canvas) throw new Error("Preview canvas missing");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context unavailable");
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let bin = "";
    for (let i = 0; i < img.data.length; i += 0x8000) {
      bin += String.fromCharCode(...img.data.subarray(i, i + 0x8000));
    }
    return { width: img.width, height: img.height, b64: btoa(bin) };
  });
  return {
    width: result.width,
    height: result.height,
    data: new Uint8Array(Buffer.from(result.b64, "base64")),
  };
}

function assertImagesMatch(
  actual: DecodedImage,
  expected: DecodedImage,
  channelTolerance = 2,
  label = "images",
): void {
  expect(actual.width, `${label} width`).toBe(expected.width);
  expect(actual.height, `${label} height`).toBe(expected.height);
  expect(actual.data.length, `${label} buffer length`).toBe(expected.data.length);

  let maxDiff = 0;
  let mismatches = 0;
  for (let i = 0; i < actual.data.length; i++) {
    const diff = Math.abs(actual.data[i] - expected.data[i]);
    if (diff > maxDiff) maxDiff = diff;
    if (diff > channelTolerance) mismatches++;
  }
  expect(
    mismatches,
    `${label} had ${mismatches} channel mismatches > ${channelTolerance} (maxDiff=${maxDiff})`,
  ).toBe(0);
}

async function setSeed(seedInput: Locator, seed: string | number): Promise<void> {
  await seedInput.fill(String(seed));
  const inputType = await seedInput.getAttribute("type");
  if (inputType === "text" || inputType === null) {
    await seedInput.press("Enter");
  }
}

async function waitForReady(page: Page, expectedWidth?: number, expectedHeight?: number): Promise<void> {
  const exportPngBtn = page.getByRole("button", { name: /export png/i });
  const exportSvgBtn = page.getByRole("button", { name: /export svg/i });
  await expect(exportPngBtn).toBeEnabled();
  await expect(exportSvgBtn).toBeEnabled();
  if (expectedWidth !== undefined && expectedHeight !== undefined) {
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const c = document.querySelector("canvas");
          return c ? { width: c.width, height: c.height } : null;
        }),
      )
      .toEqual({ width: expectedWidth, height: expectedHeight });
  }
}

async function downloadPng(page: Page): Promise<Uint8Array> {
  const exportPngBtn = page.getByRole("button", { name: /export png/i });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportPngBtn.click(),
  ]);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  return fs.readFileSync(filePath!);
}

async function downloadSvg(page: Page): Promise<string> {
  const exportSvgBtn = page.getByRole("button", { name: /export svg/i });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportSvgBtn.click(),
  ]);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  return fs.readFileSync(filePath!, "utf8");
}

test("resizes to 768x512, verifies PNG/SVG exports, and matches PNG to SVG with effects off", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/");
  await waitForReady(page);

  const fabricCheckbox = page.getByLabel(/fabric/i);
  await expect(fabricCheckbox).not.toBeChecked();

  await page.getByLabel(/width/i).fill("768");
  await page.getByLabel(/height/i).fill("512");
  await setSeed(page.getByLabel(/seed/i), 10);
  await page.getByLabel(/filter/i).selectOption("none");
  await waitForReady(page, 768, 512);

  const pngBytes = await downloadPng(page);
  const svgText = await downloadSvg(page);

  expect(parsePngDimensions(pngBytes)).toEqual({ width: 768, height: 512 });
  expect(svgText).toContain("<svg");
  expect(svgText).toContain(`width="768"`);
  expect(svgText).toContain(`height="512"`);
  expect(svgText).toContain(`viewBox="0 0 768 512"`);
  expect(svgText).toMatch(/<(rect|polygon|circle|path)\b/);
  const withoutSvgXmlns = svgText.replaceAll("http://www.w3.org/2000/svg", "");
  expect(withoutSvgXmlns).not.toMatch(/https?:\/\//i);
  expect(svgText).toContain("</svg>");

  const exportedPng = await decodePngInBrowser(page, pngBytes);
  const rasterizedSvg = await rasterizeSvgInBrowser(page, svgText, 768, 512);
  const preview = await readPreviewCanvas(page);

  assertImagesMatch(exportedPng, rasterizedSvg, 2, "exported PNG vs rasterized SVG");
  assertImagesMatch(preview, exportedPng, 0, "preview canvas vs exported PNG");
  expect(pageErrors).toEqual([]);
});

test("applies vignette using actual non-square dimensions", async ({ page }) => {
  await page.goto("/");
  await waitForReady(page);

  await page.getByLabel(/width/i).fill("768");
  await page.getByLabel(/height/i).fill("256");
  // Seed 10 uses white (#ffffff) and crimson (#ce1126), so red channel is high everywhere.
  await setSeed(page.getByLabel(/seed/i), 10);
  await page.getByLabel(/filter/i).selectOption("none");
  await waitForReady(page, 768, 256);

  const flatPng = await decodePngInBrowser(page, await downloadPng(page));

  await page.getByLabel(/filter/i).selectOption("vignette");
  await waitForReady(page, 768, 256);
  const vigPng = await decodePngInBrowser(page, await downloadPng(page));

  const w = 768;
  const h = 256;
  const redRatio = (x: number, y: number): number => {
    const idx = (y * w + x) * 4;
    const base = flatPng.data[idx];
    expect(base).toBeGreaterThan(150);
    return vigPng.data[idx] / base;
  };

  // Center remains bright; all four corners darken strongly.
  expect(redRatio(w / 2, h / 2)).toBeGreaterThan(0.95);
  expect(redRatio(2, 2)).toBeLessThan(0.25);
  expect(redRatio(w - 3, 2)).toBeLessThan(0.25);
  expect(redRatio(2, h - 3)).toBeLessThan(0.25);
  expect(redRatio(w - 3, h - 3)).toBeLessThan(0.25);

  // On non-square 768x256, edge midpoints darken symmetrically (not wrapped by sqrt(w*h))
  // and remain brighter than corners while darker than center.
  const leftMid = redRatio(2, h / 2);
  const rightMid = redRatio(w - 3, h / 2);
  const topMid = redRatio(w / 2, 2);
  const bottomMid = redRatio(w / 2, h - 3);

  expect(leftMid).toBeGreaterThan(0.25);
  expect(leftMid).toBeLessThan(0.75);
  expect(rightMid).toBeGreaterThan(0.25);
  expect(rightMid).toBeLessThan(0.75);
  expect(topMid).toBeGreaterThan(0.25);
  expect(topMid).toBeLessThan(0.75);
  expect(bottomMid).toBeGreaterThan(0.25);
  expect(bottomMid).toBeLessThan(0.75);
  expect(Math.abs(leftMid - rightMid)).toBeLessThan(0.05);
  expect(Math.abs(topMid - bottomMid)).toBeLessThan(0.05);
  expect(redRatio(2, 2)).toBeLessThan(leftMid);
  expect(redRatio(w - 3, h - 3)).toBeLessThan(rightMid);

  // Alpha channel must remain untouched (255).
  let nonOpaqueCount = 0;
  for (let i = 3; i < vigPng.data.length; i += 4) {
    if (vigPng.data[i] !== 255) nonOpaqueCount++;
  }
  expect(nonOpaqueCount).toBe(0);
});

test("rapid switching of dimensions, seeds, and filters settles on latest input", async ({
  page,
}) => {
  await page.goto("/");
  await waitForReady(page);

  const widthInput = page.getByLabel(/width/i);
  const heightInput = page.getByLabel(/height/i);
  const seedInput = page.getByLabel(/seed/i);
  const filterSelect = page.getByLabel(/filter/i);

  // Rapidly issue multiple updates without waiting for intermediate worker results.
  await widthInput.fill("640");
  await heightInput.fill("384");
  await setSeed(seedInput, 2);
  await filterSelect.selectOption("invert");

  await widthInput.fill("512");
  await heightInput.fill("512");
  await setSeed(seedInput, 5);
  await filterSelect.selectOption("grayscale");

  await widthInput.fill("768");
  await heightInput.fill("512");
  await setSeed(seedInput, 10);
  await filterSelect.selectOption("vignette");

  // Final target state
  await widthInput.fill("640");
  await heightInput.fill("448");
  await setSeed(seedInput, 2);
  await filterSelect.selectOption("invert");

  await waitForReady(page, 640, 448);

  const settledPngBytes = await downloadPng(page);
  const settledSvg = await downloadSvg(page);
  const settledPng = await decodePngInBrowser(page, settledPngBytes);
  const settledPreview = await readPreviewCanvas(page);

  expect(parsePngDimensions(settledPngBytes)).toEqual({ width: 640, height: 448 });
  expect(settledSvg).toContain(`viewBox="0 0 640 448"`);
  assertImagesMatch(settledPreview, settledPng, 0, "settled preview vs exported PNG");

  // Compare against a clean fresh page configured solely to the final target state.
  await page.goto("/");
  await waitForReady(page);
  await page.getByLabel(/width/i).fill("640");
  await page.getByLabel(/height/i).fill("448");
  await setSeed(page.getByLabel(/seed/i), 2);
  await page.getByLabel(/filter/i).selectOption("invert");
  await waitForReady(page, 640, 448);

  const expectedSvg = await downloadSvg(page);
  const expectedPng = await decodePngInBrowser(page, await downloadPng(page));

  expect(settledSvg).toBe(expectedSvg);
  assertImagesMatch(settledPng, expectedPng, 0, "settled PNG vs clean-state PNG");
});

test.describe("Phase B v2 generation and seed parsing", () => {
  test("defaults to 3:2 aspect ratio, generates random v2 seeds, and exports matching PNG/SVG", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForReady(page);

    const startupSize = await page.evaluate(() => {
      const c = document.querySelector("canvas");
      return c ? { width: c.width, height: c.height } : null;
    });
    expect(startupSize).not.toBeNull();
    expect(startupSize!.width * 2).toBe(startupSize!.height * 3);

    await page.getByRole("button", { name: /generate/i }).click();
    await waitForReady(page);

    const randomSeedValue = await page.getByLabel(/seed/i).inputValue();
    expect(randomSeedValue).toMatch(/^v2:[0-9a-f]{32}$/);

    const size = await page.evaluate(() => {
      const c = document.querySelector("canvas")!;
      return { width: c.width, height: c.height };
    });
    const pngBytes = await downloadPng(page);
    const svgText = await downloadSvg(page);
    expect(parsePngDimensions(pngBytes)).toEqual(size);

    const exportedPng = await decodePngInBrowser(page, pngBytes);
    const rasterizedSvg = await rasterizeSvgInBrowser(page, svgText, size.width, size.height);
    assertImagesMatch(exportedPng, rasterizedSvg, 2, "random v2 PNG vs rasterized SVG");
  });

  test("reproduces identical SVG and PNG for a v2 seed across independent browser sessions", async ({
    browser,
  }) => {
    const runSession = async (seedValue: string) => {
      const context = await browser.newContext({ acceptDownloads: true });
      try {
        const page = await context.newPage();
        await page.goto("/");
        await waitForReady(page);
        await page.getByLabel(/width/i).fill("768");
        await page.getByLabel(/height/i).fill("512");
        await setSeed(page.getByLabel(/seed/i), seedValue);
        await page.getByLabel(/filter/i).selectOption("none");
        await waitForReady(page, 768, 512);

        const svg = await downloadSvg(page);
        const png = await decodePngInBrowser(page, await downloadPng(page));
        const rasterized = await rasterizeSvgInBrowser(page, svg, 768, 512);
        assertImagesMatch(png, rasterized, 2, `${seedValue} PNG vs rasterized SVG`);
        return { svg, png };
      } finally {
        await context.close();
      }
    };

    const session1 = await runSession("v2:3");
    const session2 = await runSession("v2:3");
    expect(session2.svg).toBe(session1.svg);
    assertImagesMatch(session2.png, session1.png, 0, "cross-session PNG reproducibility");
  });

  test("distinguishes v1 '2' vs 'v2:2', large decimal seeds differing in last digit, and reports untruncated >256-byte error", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForReady(page);
    await page.getByLabel(/width/i).fill("768");
    await page.getByLabel(/height/i).fill("512");
    await page.getByLabel(/filter/i).selectOption("none");

    const seedInput = page.getByLabel(/seed/i);

    await setSeed(seedInput, "2");
    await waitForReady(page, 768, 512);
    const v1Svg = await downloadSvg(page);

    await setSeed(seedInput, "v2:2");
    await waitForReady(page, 768, 512);
    const v2Svg = await downloadSvg(page);
    const v2Png = await decodePngInBrowser(page, await downloadPng(page));
    const v2Raster = await rasterizeSvgInBrowser(page, v2Svg, 768, 512);
    expect(v2Svg).not.toBe(v1Svg);
    assertImagesMatch(v2Png, v2Raster, 2, "v2:2 PNG vs rasterized SVG");

    await setSeed(seedInput, "999999999999999999999999999991");
    await waitForReady(page, 768, 512);
    const largeSvgA = await downloadSvg(page);

    await setSeed(seedInput, "999999999999999999999999999992");
    await waitForReady(page, 768, 512);
    const largeSvgB = await downloadSvg(page);
    expect(largeSvgB).not.toBe(largeSvgA);

    const tooLong = `PREFIX_${"x".repeat(250)}_SUFFIX`;
    await setSeed(seedInput, tooLong);
    const errorEl = page.getByRole("alert");
    await expect(errorEl).toBeVisible();
    await expect(errorEl).toContainText(tooLong);
    await expect(page.getByRole("button", { name: /export png/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /export svg/i })).toBeDisabled();

    // Recovery after validation error
    await setSeed(seedInput, "v2:15");
    await waitForReady(page, 768, 512);
    const recoveredSvg = await downloadSvg(page);
    const recoveredPng = await decodePngInBrowser(page, await downloadPng(page));
    const recoveredRaster = await rasterizeSvgInBrowser(page, recoveredSvg, 768, 512);
    assertImagesMatch(recoveredPng, recoveredRaster, 2, "recovered v2:15 PNG vs SVG");
  });

  test("renders complex heraldic v2 motifs offline with matching PNG and SVG across aspect ratios", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForReady(page);
    await page.getByLabel(/filter/i).selectOption("none");

    for (const [seedValue, w, h] of [
      ["v2:3", 768, 512],
      ["v2:5", 512, 512],
      ["v2:46", 768, 512],
    ] as const) {
      await page.getByLabel(/width/i).fill(String(w));
      await page.getByLabel(/height/i).fill(String(h));
      await setSeed(page.getByLabel(/seed/i), seedValue);
      await waitForReady(page, w, h);

      const svg = await downloadSvg(page);
      const pngBytes = await downloadPng(page);
      expect(parsePngDimensions(pngBytes)).toEqual({ width: w, height: h });
      expect(svg.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:\/\//i);

      const png = await decodePngInBrowser(page, pngBytes);
      const raster = await rasterizeSvgInBrowser(page, svg, w, h);
      assertImagesMatch(png, raster, 2, `${seedValue} (${w}x${h}) PNG vs SVG`);
    }
  });
});
