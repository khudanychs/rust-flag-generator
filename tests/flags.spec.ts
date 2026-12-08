import { Buffer } from "node:buffer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

interface DecodedImage {
  width: number;
  height: number;
  data: Uint8Array;
}

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const testOutputDir = path.resolve(testsDir, "../test-output");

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
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let bin = "";
      for (let i = 0; i < imgData.data.length; i += 0x8000) {
        bin += String.fromCharCode(...imgData.data.subarray(i, i + 0x8000));
      }
      return { width: imgData.width, height: imgData.height, b64: btoa(bin) };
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
  const target = String(seed);
  await seedInput.fill(target);
  if ((await seedInput.inputValue()) !== target) {
    await seedInput.fill(target);
  }
  await expect(seedInput).toHaveValue(target);
  await seedInput.press("Enter");
}

async function setBatchCount(page: Page, count: string | number): Promise<void> {
  const countInput = page.getByLabel(/count|batch/i);
  const target = String(count);
  await countInput.fill(target);
  if ((await countInput.inputValue()) !== target) {
    await countInput.fill(target);
  }
  await expect(countInput).toHaveValue(target);
}

function galleryCards(page: Page): Locator {
  return page.locator('[data-testid="flag-card"], .flag-card, .gallery-card, article');
}

async function waitForGalleryReady(page: Page, expectedCount?: number): Promise<void> {
  const cards = galleryCards(page);
  if (expectedCount !== undefined) {
    await expect(cards).toHaveCount(expectedCount);
  } else {
    await expect(cards.first()).toBeVisible();
  }
  const total = await cards.count();
  for (let i = 0; i < total; i++) {
    const card = cards.nth(i);
    await expect(card.getByRole("button", { name: /png/i })).toBeEnabled();
    await expect(card.getByRole("button", { name: /svg/i })).toBeEnabled();
  }
}

async function downloadCardPng(
  page: Page,
  cardIndex = 0,
  qualityOption: RegExp = /^original/i,
): Promise<Uint8Array> {
  const card = galleryCards(page).nth(cardIndex);
  const btn = card.getByRole("button", { name: /png/i });
  await btn.click();
  const dialog = page.locator("dialog.png-export-dialog[open]");
  await expect(dialog).toBeVisible();
  const optionBtn = dialog.getByRole("button", { name: qualityOption });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    optionBtn.click(),
  ]);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  return fs.readFileSync(filePath!);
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

/**
 * Verifies responsive 1-column mobile (320px) and multi-column desktop gallery layout,
 * touch targets, focus rings, long seed wrapping, and zero horizontal overflow.
 */
export async function verifyResponsiveGallery(
  page: Page,
  testInfo: TestInfo,
  viewportWidth: number,
  viewportHeight: number,
  expectSingleColumn: boolean,
): Promise<void> {
  await page.setViewportSize({ width: viewportWidth, height: viewportHeight });
  await page.goto("/");
  await setBatchCount(page, 10);
  await setSeed(page.getByLabel(/seed/i), "v3:42");
  await waitForGalleryReady(page, 10);

  const layoutMetrics = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const cards = Array.from(
      document.querySelectorAll('[data-testid="flag-card"], .flag-card, .gallery-card, article'),
    );
    const rects = cards.map((el) => el.getBoundingClientRect());
    const minCardHeight = Math.min(...rects.map((r) => r.height));
    const maxCardRight = Math.max(...rects.map((r) => r.right));

    const buttons = Array.from(document.querySelectorAll("button"));
    const smallButtons = buttons
      .map((btn) => {
        const r = btn.getBoundingClientRect();
        return { text: btn.textContent?.trim() ?? "", w: r.width, h: r.height };
      })
      .filter((b) => b.w > 0 && b.h > 0 && (b.h < 44 || b.w < 44));

    return {
      docOverflow,
      xs: rects.map((r) => Math.round(r.left)),
      ys: rects.map((r) => Math.round(r.top)),
      minCardHeight,
      maxCardRight,
      viewportWidth: window.innerWidth,
      smallButtons,
    };
  });

  expect(
    layoutMetrics.docOverflow,
    `Horizontal overflow at ${viewportWidth}px`,
  ).toBeLessThanOrEqual(1);
  expect(layoutMetrics.maxCardRight).toBeLessThanOrEqual(layoutMetrics.viewportWidth + 1);
  expect(layoutMetrics.smallButtons, "All interactive buttons should meet 44px touch target").toEqual(
    [],
  );

  if (expectSingleColumn) {
    const uniqueLefts = new Set(layoutMetrics.xs);
    expect(uniqueLefts.size, "Expected 1 column on narrow mobile").toBe(1);
    for (let i = 1; i < layoutMetrics.ys.length; i++) {
      expect(layoutMetrics.ys[i]).toBeGreaterThan(layoutMetrics.ys[i - 1]);
    }
  } else {
    const uniqueLefts = new Set(layoutMetrics.xs);
    expect(uniqueLefts.size, "Expected multi-column grid on desktop").toBeGreaterThan(1);
  }

  // Capture and attach 10-card batch screenshot for visual review.
  fs.mkdirSync(testOutputDir, { recursive: true });
  const tag = expectSingleColumn ? "mobile-320" : "desktop";
  const screenshotPath = path.join(
    testOutputDir,
    `batch-10-${tag}-${testInfo.project.name}.png`,
  );
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(`batch-10-${tag}`, {
    path: screenshotPath,
    contentType: "image/png",
  });
}

interface FrameLayoutSample {
  phase: string;
  cardCount: number;
  status: string;
  seed: string;
  pngDisabled: boolean;
  svgDisabled: boolean;
  hasImg: boolean;
  viewportWidth: number;
  viewportHeight: number;
  scrollHeight: number;
  clientHeight: number;
  metaTop: number;
  metaBottom: number;
  pngTop: number;
  pngBottom: number;
  pngLeft: number;
  pngRight: number;
  svgTop: number;
  svgBottom: number;
  svgLeft: number;
  svgRight: number;
  mediaWidth: number;
  mediaHeight: number;
}

async function measureGenerateStability(
  page: Page,
  requirePendingSample: boolean,
  assertInViewport = false,
): Promise<void> {
  const previousSeed = await galleryCards(page).first().getAttribute("data-seed");
  expect(previousSeed).toBeTruthy();

  await page.evaluate((prevSeed) => {
    const win = window as unknown as {
      __layoutSamples?: FrameLayoutSample[];
      __layoutDone?: Promise<FrameLayoutSample[]>;
    };
    const samples: FrameLayoutSample[] = [];
    win.__layoutSamples = samples;

    const capture = (phase: string): FrameLayoutSample | null => {
      const se = document.scrollingElement;
      const cards = Array.from(document.querySelectorAll(".gallery-card"));
      const card = cards[0];
      if (!card) {
        samples.push({
          phase,
          cardCount: 0,
          status: "missing",
          seed: "",
          pngDisabled: true,
          svgDisabled: true,
          hasImg: false,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          scrollHeight: se?.scrollHeight ?? 0,
          clientHeight: se?.clientHeight ?? 0,
          metaTop: -1,
          metaBottom: -1,
          pngTop: -1,
          pngBottom: -1,
          pngLeft: -1,
          pngRight: -1,
          svgTop: -1,
          svgBottom: -1,
          svgLeft: -1,
          svgRight: -1,
          mediaWidth: 0,
          mediaHeight: 0,
        });
        return null;
      }
      const media = card.querySelector(".gallery-card-media");
      const meta = card.querySelector(".gallery-card-meta");
      const buttons = Array.from(card.querySelectorAll(".gallery-card-actions button"));
      const pngBtn = buttons[0] as HTMLButtonElement | undefined;
      const svgBtn = buttons[1] as HTMLButtonElement | undefined;
      if (!media || !meta || !pngBtn || !svgBtn) return null;

      const mediaRect = media.getBoundingClientRect();
      const metaRect = meta.getBoundingClientRect();
      const pngRect = pngBtn.getBoundingClientRect();
      const svgRect = svgBtn.getBoundingClientRect();
      const sample: FrameLayoutSample = {
        phase,
        cardCount: cards.length,
        status: card.getAttribute("data-status") ?? "",
        seed: card.getAttribute("data-seed") ?? "",
        pngDisabled: pngBtn.disabled,
        svgDisabled: svgBtn.disabled,
        hasImg: Boolean(card.querySelector("img.gallery-card-image")),
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        scrollHeight: se?.scrollHeight ?? 0,
        clientHeight: se?.clientHeight ?? 0,
        metaTop: metaRect.top,
        metaBottom: metaRect.bottom,
        pngTop: pngRect.top,
        pngBottom: pngRect.bottom,
        pngLeft: pngRect.left,
        pngRight: pngRect.right,
        svgTop: svgRect.top,
        svgBottom: svgRect.bottom,
        svgLeft: svgRect.left,
        svgRight: svgRect.right,
        mediaWidth: mediaRect.width,
        mediaHeight: mediaRect.height,
      };
      samples.push(sample);
      return sample;
    };

    capture("baseline");

    const galleryRoot = document.querySelector(".gallery") ?? document.body;
    let settledFrames = 0;
    let finished = false;

    win.__layoutDone = new Promise<FrameLayoutSample[]>((resolve) => {
      const observer = new MutationObserver(() => {
        if (!finished) capture("mutation");
      });
      observer.observe(galleryRoot, {
        childList: true,
        subtree: true,
        attributes: true,
      });

      const tick = () => {
        const sample = capture("raf");
        const img = document.querySelector(".gallery-card img.gallery-card-image") as
          | HTMLImageElement
          | null;
        const isNewReady =
          sample !== null &&
          sample.status === "ready" &&
          sample.seed !== "" &&
          sample.seed !== prevSeed &&
          img !== null &&
          img.complete &&
          img.naturalWidth > 0;

        if (isNewReady) {
          settledFrames++;
          if (settledFrames >= 3) {
            finished = true;
            observer.disconnect();
            resolve(samples);
            return;
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, previousSeed);

  await page.getByRole("button", { name: /generate/i }).click();

  const samples = await page.evaluate(async () => {
    const win = window as unknown as {
      __layoutDone?: Promise<FrameLayoutSample[]>;
    };
    return await win.__layoutDone!;
  });

  expect(samples.length).toBeGreaterThan(2);
  const baseline = samples[0];
  expect(baseline.cardCount).toBe(1);
  expect(baseline.status).toBe("ready");

  if (requirePendingSample) {
    const sawPending = samples.some(
      (s) => s.status !== "ready" && s.pngDisabled && s.svgDisabled,
    );
    expect(
      sawPending,
      "Expected at least one intermediate non-ready frame with disabled export buttons",
    ).toBe(true);
  }

  for (const sample of samples) {
    expect(sample.cardCount, `cardCount during ${sample.phase}`).toBe(1);
    if (sample.status !== "ready") {
      expect(sample.pngDisabled, `PNG disabled when ${sample.status}`).toBe(true);
      expect(sample.svgDisabled, `SVG disabled when ${sample.status}`).toBe(true);
    }
    expect(
      Math.abs(sample.metaTop - baseline.metaTop),
      `metaTop shifted during ${sample.phase} (${sample.status})`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(sample.pngTop - baseline.pngTop),
      `pngTop shifted during ${sample.phase} (${sample.status})`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(sample.pngBottom - baseline.pngBottom),
      `pngBottom shifted during ${sample.phase} (${sample.status})`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(sample.svgTop - baseline.svgTop),
      `svgTop shifted during ${sample.phase} (${sample.status})`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(sample.svgBottom - baseline.svgBottom),
      `svgBottom shifted during ${sample.phase} (${sample.status})`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(sample.mediaHeight - baseline.mediaHeight),
      `mediaHeight shifted during ${sample.phase} (${sample.status})`,
    ).toBeLessThanOrEqual(1);
    if (assertInViewport) {
      expect(
        sample.scrollHeight,
        `scrollHeight === clientHeight during ${sample.phase} (${sample.status})`,
      ).toBe(sample.clientHeight);
      expect(sample.pngTop, `pngTop >= 0 during ${sample.phase}`).toBeGreaterThanOrEqual(0);
      expect(
        sample.pngBottom,
        `pngBottom <= viewportHeight during ${sample.phase}`,
      ).toBeLessThanOrEqual(sample.viewportHeight);
      expect(sample.pngLeft, `pngLeft >= 0 during ${sample.phase}`).toBeGreaterThanOrEqual(0);
      expect(
        sample.pngRight,
        `pngRight <= viewportWidth during ${sample.phase}`,
      ).toBeLessThanOrEqual(sample.viewportWidth);
      expect(sample.svgTop, `svgTop >= 0 during ${sample.phase}`).toBeGreaterThanOrEqual(0);
      expect(
        sample.svgBottom,
        `svgBottom <= viewportHeight during ${sample.phase}`,
      ).toBeLessThanOrEqual(sample.viewportHeight);
      expect(sample.svgLeft, `svgLeft >= 0 during ${sample.phase}`).toBeGreaterThanOrEqual(0);
      expect(
        sample.svgRight,
        `svgRight <= viewportWidth during ${sample.phase}`,
      ).toBeLessThanOrEqual(sample.viewportWidth);
    }
  }
}

async function assertSingleFlagViewportFit(page: Page, label: string): Promise<void> {
  const viewport = page.viewportSize();
  if (viewport) {
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, 200);
  }
  await page.evaluate(() => {
    window.scrollTo(0, 200);
  });

  const metrics = await page.evaluate(() => {
    const se = document.scrollingElement;
    const card = document.querySelector(".gallery-card");
    const media = card?.querySelector(".gallery-card-media");
    const meta = card?.querySelector(".gallery-card-meta");
    const buttons = Array.from(
      card?.querySelectorAll(".gallery-card-actions button") ?? [],
    );
    if (!se || !card || !media || !meta || buttons.length !== 2) return null;

    const mediaRect = media.getBoundingClientRect();
    const metaRect = meta.getBoundingClientRect();
    const buttonRects = buttons.map((b) => b.getBoundingClientRect());
    return {
      scrollHeight: se.scrollHeight,
      clientHeight: se.clientHeight,
      scrollTop: se.scrollTop,
      innerHeight: window.innerHeight,
      scrollWidth: se.scrollWidth,
      clientWidth: se.clientWidth,
      innerWidth: window.innerWidth,
      mediaWidth: mediaRect.width,
      mediaHeight: mediaRect.height,
      metaTop: metaRect.top,
      metaBottom: metaRect.bottom,
      buttons: buttonRects.map((r) => ({
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      })),
    };
  });

  expect(metrics, `Layout metrics missing at ${label}`).not.toBeNull();
  expect(
    metrics!.scrollHeight,
    `Expected scrollHeight === clientHeight at ${label}`,
  ).toBe(metrics!.clientHeight);
  expect(
    metrics!.scrollTop,
    `Expected scrollTop === 0 after vertical scroll attempt at ${label}`,
  ).toBe(0);
  expect(
    metrics!.scrollWidth,
    `Horizontal overflow at ${label}`,
  ).toBeLessThanOrEqual(metrics!.clientWidth);
  expect(
    Math.abs(metrics!.mediaWidth / metrics!.mediaHeight - 1.5),
    `Aspect ratio preserved at ${label}`,
  ).toBeLessThan(0.05);
  expect(metrics!.metaTop).toBeGreaterThanOrEqual(0);
  expect(metrics!.metaBottom).toBeLessThanOrEqual(metrics!.innerHeight);
  for (const btn of metrics!.buttons) {
    expect(btn.top).toBeGreaterThanOrEqual(0);
    expect(btn.bottom).toBeLessThanOrEqual(metrics!.innerHeight);
    expect(btn.left).toBeGreaterThanOrEqual(0);
    expect(btn.right).toBeLessThanOrEqual(metrics!.innerWidth);
    expect(btn.width).toBeGreaterThanOrEqual(44);
    expect(btn.height).toBeGreaterThanOrEqual(44);
  }
}

/**
 * Verifies single-flag desktop fit without vertical overflow across 1280x720,
 * 1366x768, 1140x850, 1024x650, 1000x640, docked DevTools dimensions, and 125%
 * zoom, and ensures export buttons and seed/actions row stay visible and steady
 * across intermediate frames from Generate through decoding.
 */
export async function verifySingleFlagLayout(page: Page): Promise<void> {
  const desktopViewports = [
    { label: "1280x720", width: 1280, height: 720 },
    { label: "1366x768", width: 1366, height: 768 },
    { label: "1140x850", width: 1140, height: 850 },
    { label: "1024x650", width: 1024, height: 650 },
    { label: "1000x640", width: 1000, height: 640 },
    { label: "devtools-right-900x720", width: 900, height: 720 },
    { label: "devtools-bottom-1280x500", width: 1280, height: 500 },
  ];

  await page.goto("/");
  await waitForGalleryReady(page, 1);

  for (const vp of desktopViewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await assertSingleFlagViewportFit(page, vp.label);
  }

  // Verify 125% Chrome zoom equivalents (deviceScaleFactor: 1.25 on scaled CSS viewports).
  const browser = page.context().browser();
  if (browser) {
    for (const zoomVp of [
      { label: "zoom-125%-1280x720 (1024x576)", width: 1024, height: 576 },
      { label: "zoom-125%-1366x768 (1093x614)", width: 1093, height: 614 },
    ]) {
      const zoomContext = await browser.newContext({
        viewport: { width: zoomVp.width, height: zoomVp.height },
        deviceScaleFactor: 1.25,
      });
      try {
        const zoomPage = await zoomContext.newPage();
        await zoomPage.goto("/");
        await waitForGalleryReady(zoomPage, 1);
        await assertSingleFlagViewportFit(zoomPage, zoomVp.label);
      } finally {
        await zoomContext.close();
      }
    }
  }

  // Measure intermediate frames during repeated Generate at 1280x720 and 1024x650.
  await page.setViewportSize({ width: 1280, height: 720 });
  await measureGenerateStability(page, false, true);

  await page.getByLabel(/fabric/i).check();
  await waitForGalleryReady(page, 1);
  await measureGenerateStability(page, true, true);

  await page.setViewportSize({ width: 1024, height: 650 });
  await measureGenerateStability(page, true, true);

  await page.getByLabel(/fabric/i).uncheck();
  await waitForGalleryReady(page, 1);
}

/**
 * Verifies that Export SVG (Flat) produces byte-identical output for the same
 * seed regardless of whether 3D fabric shading and pixel filters are enabled.
 */
export async function verifyFlatSvgWithFabric(page: Page): Promise<void> {
  await page.goto("/");
  await waitForGalleryReady(page, 1);

  await page.getByLabel(/width/i).fill("768");
  await page.getByLabel(/height/i).fill("512");
  await page.getByLabel(/filter/i).selectOption("none");
  const fabricCheckbox = page.getByLabel(/fabric/i);
  if (await fabricCheckbox.isChecked()) {
    await fabricCheckbox.uncheck();
  }
  await setSeed(page.getByLabel(/seed/i), "v3:42");
  await waitForGalleryReady(page, 1);

  const baselineSvg = await downloadCardSvg(page, 0);

  await fabricCheckbox.check();
  await waitForGalleryReady(page, 1);
  const fabricOnlySvg = await downloadCardSvg(page, 0);
  expect(
    Buffer.from(fabricOnlySvg, "utf8").equals(Buffer.from(baselineSvg, "utf8")),
    "Flat SVG with fabric ON must be byte-identical to fabric OFF",
  ).toBe(true);

  await page.getByLabel(/filter/i).selectOption("vignette");
  await waitForGalleryReady(page, 1);
  const fabricVignetteSvg = await downloadCardSvg(page, 0);
  expect(
    Buffer.from(fabricVignetteSvg, "utf8").equals(Buffer.from(baselineSvg, "utf8")),
    "Flat SVG with fabric + vignette must be byte-identical to flat baseline",
  ).toBe(true);
}

test("resizes to 768x512, verifies PNG/SVG exports, and matches PNG to SVG with effects off", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/");
  await waitForGalleryReady(page, 1);

  const fabricCheckbox = page.getByLabel(/fabric/i);
  await expect(fabricCheckbox).not.toBeChecked();

  await page.getByLabel(/width/i).fill("768");
  await page.getByLabel(/height/i).fill("512");
  await setSeed(page.getByLabel(/seed/i), 10);
  await page.getByLabel(/filter/i).selectOption("none");
  await waitForGalleryReady(page, 1);

  const pngBytes = await downloadCardPng(page, 0);
  const svgText = await downloadCardSvg(page, 0);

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
  assertImagesMatch(exportedPng, rasterizedSvg, 2, "exported PNG vs rasterized SVG");

  // Open native modal <dialog> PNG export popup on the 768x512 (3:2) flag and export 4K UHD (3840 × 2560).
  const firstCard = galleryCards(page).nth(0);
  const pngBtn = firstCard.getByRole("button", { name: /png/i });
  await expect(pngBtn).toHaveAttribute("aria-haspopup", "dialog");
  await pngBtn.click();

  const dialog = page.locator("dialog.png-export-dialog[open]");
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toHaveAttribute("role", "dialog");
  await expect(dialog).not.toHaveAttribute("aria-modal", /.*/);
  await expect(
    dialog.getByRole("heading", { name: "Export PNG Resolution" }),
  ).toBeVisible();
  await expect(dialog).toContainText("#1");
  await expect(dialog).toContainText("10");

  const optionButtons = dialog.locator(".png-quality-option");
  await expect(optionButtons).toHaveCount(5);
  await expect(optionButtons.nth(0)).toContainText("Original (768 × 512)");
  await expect(optionButtons.nth(0)).toContainText("Canvas size");
  await expect(optionButtons.nth(1)).toContainText("HD 720p (1280 × 853)");
  await expect(optionButtons.nth(1)).toContainText("Standard HD");
  await expect(optionButtons.nth(2)).toContainText("Full HD 1080p (1920 × 1280)");
  await expect(optionButtons.nth(2)).toContainText("Full HD");
  await expect(optionButtons.nth(3)).toContainText("2K QHD (2560 × 1707)");
  await expect(optionButtons.nth(3)).toContainText("Quad HD");
  await expect(optionButtons.nth(4)).toContainText("4K UHD (3840 × 2560)");
  await expect(optionButtons.nth(4)).toContainText("Ultra HD 4K");

  // Close on Escape.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // Re-open, verify clicking dialog padding keeps it open, and clicking backdrop closes it.
  await pngBtn.click();
  await expect(dialog).toBeVisible();
  await dialog.evaluate((el) =>
    Promise.all(el.getAnimations().map((animation) => animation.finished)),
  );
  const dialogBox = await dialog.boundingBox();
  expect(dialogBox).not.toBeNull();
  await page.mouse.click(dialogBox!.x + 6, dialogBox!.y + 6);
  await expect(dialog).toBeVisible();
  await page.mouse.click(4, 4);
  await expect(dialog).toHaveCount(0);

  // Re-open and select 4K UHD (3840 × 2560).
  await pngBtn.click();
  await expect(dialog).toBeVisible();
  const uhdOption = dialog.getByRole("button", { name: /4K UHD \(3840 × 2560\)/i });
  const [uhdDownload] = await Promise.all([
    page.waitForEvent("download"),
    uhdOption.click(),
  ]);
  await expect(dialog).toHaveCount(0);
  expect(uhdDownload.suggestedFilename()).toContain("3840x2560");
  const uhdPath = await uhdDownload.path();
  expect(uhdPath).toBeTruthy();
  const uhdBytes = fs.readFileSync(uhdPath!);
  expect(parsePngDimensions(uhdBytes)).toEqual({ width: 3840, height: 2560 });

  // Verify modal fits cleanly inside 320px mobile viewport with zero horizontal overflow and >= 44px touch targets.
  await page.setViewportSize({ width: 320, height: 568 });
  await pngBtn.click();
  await expect(dialog).toBeVisible();
  await dialog.evaluate((el) =>
    Promise.all(el.getAnimations().map((animation) => animation.finished)),
  );
  const mobileDialogMetrics = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const dialogEl = document.querySelector("dialog.png-export-dialog[open]");
    const closeBtn = dialogEl?.querySelector(".png-export-dialog-close");
    const options = Array.from(
      dialogEl?.querySelectorAll(".png-quality-option") ?? [],
    );
    if (!dialogEl || !closeBtn || options.length === 0) return null;
    const dialogRect = dialogEl.getBoundingClientRect();
    const closeRect = closeBtn.getBoundingClientRect();
    const optionHeights = options.map((el) => el.getBoundingClientRect().height);
    const optionRights = options.map((el) => el.getBoundingClientRect().right);
    return {
      docOverflow,
      dialogOverflow: dialogEl.scrollWidth - dialogEl.clientWidth,
      dialogLeft: dialogRect.left,
      dialogRight: dialogRect.right,
      viewportWidth: window.innerWidth,
      closeWidth: closeRect.width,
      closeHeight: closeRect.height,
      minOptionHeight: Math.min(...optionHeights),
      maxOptionRight: Math.max(...optionRights),
    };
  });
  expect(mobileDialogMetrics).not.toBeNull();
  expect(mobileDialogMetrics!.docOverflow).toBeLessThanOrEqual(1);
  expect(mobileDialogMetrics!.dialogOverflow).toBeLessThanOrEqual(1);
  expect(mobileDialogMetrics!.dialogLeft).toBeGreaterThanOrEqual(0);
  expect(mobileDialogMetrics!.dialogRight).toBeLessThanOrEqual(
    mobileDialogMetrics!.viewportWidth + 1,
  );
  expect(mobileDialogMetrics!.closeWidth).toBeGreaterThanOrEqual(44);
  expect(mobileDialogMetrics!.closeHeight).toBeGreaterThanOrEqual(44);
  expect(mobileDialogMetrics!.maxOptionRight).toBeLessThanOrEqual(
    mobileDialogMetrics!.dialogRight + 1,
  );
  expect(mobileDialogMetrics!.minOptionHeight).toBeGreaterThanOrEqual(44);
  await dialog.getByRole("button", { name: /close/i }).click();
  await expect(dialog).toHaveCount(0);

  expect(pageErrors).toEqual([]);
});

test("applies vignette using actual non-square dimensions while keeping SVG export flat", async ({
  page,
}) => {
  await page.goto("/");
  await waitForGalleryReady(page, 1);

  await page.getByLabel(/width/i).fill("768");
  await page.getByLabel(/height/i).fill("256");
  await setSeed(page.getByLabel(/seed/i), 10);
  await page.getByLabel(/filter/i).selectOption("none");
  await waitForGalleryReady(page, 1);

  const flatSvg = await downloadCardSvg(page, 0);
  const flatPng = await decodePngInBrowser(page, await downloadCardPng(page, 0));

  await page.getByLabel(/filter/i).selectOption("vignette");
  await waitForGalleryReady(page, 1);
  const vigSvg = await downloadCardSvg(page, 0);
  const vigPng = await decodePngInBrowser(page, await downloadCardPng(page, 0));

  // SVG export stays flat without filters/fabric.
  expect(vigSvg).toBe(flatSvg);

  // Also test fabric + vignette combined on non-square 768x256 export.
  await page.getByLabel(/fabric/i).check();
  await waitForGalleryReady(page, 1);
  const fabricVigSvg = await downloadCardSvg(page, 0);
  const fabricVigPngBytes = await downloadCardPng(page, 0);
  expect(parsePngDimensions(fabricVigPngBytes)).toEqual({ width: 768, height: 256 });
  expect(fabricVigSvg).toBe(flatSvg);
  const fabricVigPng = await decodePngInBrowser(page, fabricVigPngBytes);
  let fabricDiffs = 0;
  for (let i = 0; i < fabricVigPng.data.length; i++) {
    if (fabricVigPng.data[i] !== vigPng.data[i]) fabricDiffs++;
  }
  expect(fabricDiffs, "3D fabric + vignette must differ from vignette alone").toBeGreaterThan(0);
  let fabricNonOpaqueCount = 0;
  for (let i = 3; i < fabricVigPng.data.length; i += 4) {
    if (fabricVigPng.data[i] !== 255) fabricNonOpaqueCount++;
  }
  expect(fabricNonOpaqueCount).toBe(0);
  await page.getByLabel(/fabric/i).uncheck();

  const w = 768;
  const h = 256;
  const redRatio = (x: number, y: number): number => {
    const idx = (y * w + x) * 4;
    const base = flatPng.data[idx];
    expect(base).toBeGreaterThan(150);
    return vigPng.data[idx] / base;
  };

  expect(redRatio(w / 2, h / 2)).toBeGreaterThan(0.95);
  expect(redRatio(2, 2)).toBeLessThan(0.25);
  expect(redRatio(w - 3, 2)).toBeLessThan(0.25);
  expect(redRatio(2, h - 3)).toBeLessThan(0.25);
  expect(redRatio(w - 3, h - 3)).toBeLessThan(0.25);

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

  let nonOpaqueCount = 0;
  for (let i = 3; i < vigPng.data.length; i += 4) {
    if (vigPng.data[i] !== 255) nonOpaqueCount++;
  }
  expect(nonOpaqueCount).toBe(0);
});

test("rapid switching of batch counts, dimensions, seeds, and filters settles on latest input", async ({
  page,
}) => {
  await page.goto("/");
  await waitForGalleryReady(page, 1);

  const widthInput = page.getByLabel(/width/i);
  const heightInput = page.getByLabel(/height/i);
  const seedInput = page.getByLabel(/seed/i);
  const filterSelect = page.getByLabel(/filter/i);

  await widthInput.fill("640");
  await heightInput.fill("384");
  await setBatchCount(page, 6);
  await setSeed(seedInput, "v3:11");
  await filterSelect.selectOption("invert");

  await widthInput.fill("512");
  await heightInput.fill("512");
  await setBatchCount(page, 10);
  await setSeed(seedInput, "v3:22");
  await filterSelect.selectOption("grayscale");

  await widthInput.fill("640");
  await heightInput.fill("448");
  await setBatchCount(page, 4);
  await setSeed(seedInput, 2);
  await filterSelect.selectOption("invert");

  await waitForGalleryReady(page, 4);

  const settledPngBytes = await downloadCardPng(page, 0);
  const settledSvg = await downloadCardSvg(page, 0);
  const settledLastSvg = await downloadCardSvg(page, 3);
  const settledPng = await decodePngInBrowser(page, settledPngBytes);

  expect(parsePngDimensions(settledPngBytes)).toEqual({ width: 640, height: 448 });
  expect(settledSvg).toContain(`viewBox="0 0 640 448"`);
  expect(settledLastSvg).toContain(`viewBox="0 0 640 448"`);

  // Compare against a clean fresh page configured solely to the final target state.
  await page.goto("/");
  await waitForGalleryReady(page, 1);
  await page.getByLabel(/width/i).fill("640");
  await page.getByLabel(/height/i).fill("448");
  await setBatchCount(page, 4);
  await setSeed(page.getByLabel(/seed/i), 2);
  await page.getByLabel(/filter/i).selectOption("invert");
  await waitForGalleryReady(page, 4);

  const expectedSvg = await downloadCardSvg(page, 0);
  const expectedLastSvg = await downloadCardSvg(page, 3);
  const expectedPng = await decodePngInBrowser(page, await downloadCardPng(page, 0));

  expect(settledSvg).toBe(expectedSvg);
  expect(settledLastSvg).toBe(expectedLastSvg);
  assertImagesMatch(settledPng, expectedPng, 0, "settled PNG vs clean-state PNG");
});

test.describe("Phase B v2 & v3 seed parsing, gallery batching, and responsive UX", () => {
  test("defaults to v8 at 3:2 aspect ratio, count=1, generates random v8 seeds, and exports matching PNG/SVG", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForGalleryReady(page, 1);

    const seedInput = page.getByLabel(/seed/i);
    const initialSeed = await seedInput.inputValue();
    expect(initialSeed).toMatch(/^v8:[0-9a-f]{32}$/);
    await expect(page.locator('label[for="seed-input"]')).toContainText("Seed (v8)");
    await expect(galleryCards(page).first()).toHaveAttribute("data-seed", initialSeed);

    const countInput = page.getByLabel(/count|batch/i);
    await expect(countInput).toHaveValue("1");
    await expect(countInput).toHaveAttribute("inputmode", "numeric");

    await page.getByRole("button", { name: /generate/i }).click();
    await expect(galleryCards(page).first()).not.toHaveAttribute("data-seed", initialSeed);
    await waitForGalleryReady(page, 1);

    const randomSeedValue = await seedInput.inputValue();
    expect(randomSeedValue).toMatch(/^v8:[0-9a-f]{32}$/);
    expect(randomSeedValue).not.toBe(initialSeed);
    await expect(galleryCards(page).first()).toHaveAttribute("data-seed", randomSeedValue);
    await expect(galleryCards(page).first().locator(".gallery-card-seed")).toHaveText(
      randomSeedValue,
    );

    const pngBytes = await downloadCardPng(page, 0);
    const svgText = await downloadCardSvg(page, 0);
    const size = parsePngDimensions(pngBytes);
    expect(size.width * 2).toBe(size.height * 3);

    const exportedPng = await decodePngInBrowser(page, pngBytes);
    const rasterizedSvg = await rasterizeSvgInBrowser(page, svgText, size.width, size.height);
    assertImagesMatch(exportedPng, rasterizedSvg, 2, "random v8 PNG vs rasterized SVG");
  });

  test("reproduces identical SVG and PNG across independent browser sessions", async ({
    browser,
  }) => {
    const runSession = async (seedValue: string) => {
      const context = await browser.newContext({ acceptDownloads: true });
      try {
        const page = await context.newPage();
        await page.goto("/");
        await waitForGalleryReady(page, 1);
        await page.getByLabel(/width/i).fill("768");
        await page.getByLabel(/height/i).fill("512");
        await setSeed(page.getByLabel(/seed/i), seedValue);
        await page.getByLabel(/filter/i).selectOption("none");
        await waitForGalleryReady(page, 1);

        const svg = await downloadCardSvg(page, 0);
        const png = await decodePngInBrowser(page, await downloadCardPng(page, 0));
        const rasterized = await rasterizeSvgInBrowser(page, svg, 768, 512);
        assertImagesMatch(png, rasterized, 2, `${seedValue} PNG vs rasterized SVG`);
        return { svg, png };
      } finally {
        await context.close();
      }
    };

    const session1 = await runSession("v3:3");
    const session2 = await runSession("v3:3");
    expect(session2.svg).toBe(session1.svg);
    assertImagesMatch(session2.png, session1.png, 0, "cross-session PNG reproducibility");
  });

  test("distinguishes v1 '2' vs 'v2:2' vs 'v3:2', large decimals, and reports untruncated >256-byte error", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForGalleryReady(page, 1);
    await page.getByLabel(/width/i).fill("768");
    await page.getByLabel(/height/i).fill("512");
    await page.getByLabel(/filter/i).selectOption("none");

    const seedInput = page.getByLabel(/seed/i);

    await setSeed(seedInput, "2");
    await waitForGalleryReady(page, 1);
    const v1Svg = await downloadCardSvg(page, 0);

    await setSeed(seedInput, "v2:2");
    await waitForGalleryReady(page, 1);
    const v2Svg = await downloadCardSvg(page, 0);
    expect(v2Svg).not.toBe(v1Svg);

    await setSeed(seedInput, "v3:2");
    await waitForGalleryReady(page, 1);
    const v3Svg = await downloadCardSvg(page, 0);
    const v3Png = await decodePngInBrowser(page, await downloadCardPng(page, 0));
    const v3Raster = await rasterizeSvgInBrowser(page, v3Svg, 768, 512);
    expect(v3Svg).not.toBe(v2Svg);
    assertImagesMatch(v3Png, v3Raster, 2, "v3:2 PNG vs rasterized SVG");

    await setSeed(seedInput, "999999999999999999999999999991");
    await waitForGalleryReady(page, 1);
    const largeSvgA = await downloadCardSvg(page, 0);

    await setSeed(seedInput, "999999999999999999999999999992");
    await waitForGalleryReady(page, 1);
    const largeSvgB = await downloadCardSvg(page, 0);
    expect(largeSvgB).not.toBe(largeSvgA);

    const tooLong = `PREFIX_${"x".repeat(250)}_SUFFIX`;
    await setSeed(seedInput, tooLong);
    const errorEl = page.getByRole("alert");
    await expect(errorEl).toBeVisible();
    await expect(errorEl).toContainText(tooLong);

    await setSeed(seedInput, "v2:15");
    await waitForGalleryReady(page, 1);
    const recoveredSvg = await downloadCardSvg(page, 0);
    const recoveredPng = await decodePngInBrowser(page, await downloadCardPng(page, 0));
    const recoveredRaster = await rasterizeSvgInBrowser(page, recoveredSvg, 768, 512);
    assertImagesMatch(recoveredPng, recoveredRaster, 2, "recovered v2:15 PNG vs SVG");
  });

  test("renders 10-card batch, exports last card PNG/SVG cleanly, wraps long seeds, and announces live status", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await waitForGalleryReady(page, 1);

    await page.getByLabel(/width/i).fill("768");
    await page.getByLabel(/height/i).fill("512");
    await page.getByLabel(/filter/i).selectOption("none");
    await setBatchCount(page, 10);
    const longSeed = `v3:${"long-seed-segment-".repeat(12)}end`;
    await setSeed(page.getByLabel(/seed/i), longSeed);
    await waitForGalleryReady(page, 10);

    // Live region exists and announces batch state.
    const liveRegion = page.locator('[aria-live="polite"], [aria-live="assertive"]');
    await expect(liveRegion).toHaveCount(1);
    await expect(liveRegion).not.toBeEmpty();

    // Verify last card (index 9) exports valid PNG matching its flat SVG.
    const lastPngBytes = await downloadCardPng(page, 9);
    const lastSvg = await downloadCardSvg(page, 9);
    expect(parsePngDimensions(lastPngBytes)).toEqual({ width: 768, height: 512 });
    expect(lastSvg.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:\/\//i);
    const lastPng = await decodePngInBrowser(page, lastPngBytes);
    const lastRaster = await rasterizeSvgInBrowser(page, lastSvg, 768, 512);
    assertImagesMatch(lastPng, lastRaster, 2, "10th card PNG vs rasterized SVG");

    // Verify long seed wraps inside first card without overflowing viewport at 320px.
    await page.setViewportSize({ width: 320, height: 568 });
    const wrapMetrics = await page.evaluate(() => {
      const card = document.querySelector(".gallery-card");
      const seedEl = document.querySelector(".gallery-card-seed");
      if (!card || !seedEl) return null;
      const cardRect = card.getBoundingClientRect();
      const seedRect = seedEl.getBoundingClientRect();
      return {
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        cardRight: cardRect.right,
        seedRight: seedRect.right,
        seedScrollWidth: seedEl.scrollWidth,
        seedClientWidth: seedEl.clientWidth,
        seedHeight: seedRect.height,
      };
    });
    expect(wrapMetrics).not.toBeNull();
    expect(wrapMetrics!.docOverflow).toBeLessThanOrEqual(1);
    expect(wrapMetrics!.seedRight).toBeLessThanOrEqual(wrapMetrics!.cardRight + 1);
    expect(wrapMetrics!.seedScrollWidth).toBeLessThanOrEqual(wrapMetrics!.seedClientWidth + 1);
    expect(wrapMetrics!.seedHeight).toBeGreaterThan(30);

    // Reject invalid batch counts (empty, 0, 11, decimal) and recover.
    for (const badCount of ["", "0", "11", "1.5"]) {
      await setBatchCount(page, badCount);
      await page.getByRole("button", { name: /apply/i }).click();
      await expect(page.getByRole("alert")).toBeVisible();
    }

    // Responsive gallery check & screenshots for mobile (320px) and desktop (1280px).
    await verifyResponsiveGallery(page, testInfo, 320, 568, true);
    if (testInfo.project.name === "chromium") {
      await verifyResponsiveGallery(page, testInfo, 1280, 900, false);
    }
  });

  test("supports keyboard navigation and visible focus indicators", async ({ page }) => {
    await page.goto("/");
    await waitForGalleryReady(page, 1);

    const seedInput = page.getByLabel(/seed/i);
    await seedInput.focus();
    await seedInput.fill("v3:24");
    await page.keyboard.press("Enter");
    await waitForGalleryReady(page, 1);

    // Tab to an interactive button and verify focus is visible.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
      if (activeTag === "BUTTON") {
        const focusStyle = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el) return null;
          const style = getComputedStyle(el);
          return {
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            boxShadow: style.boxShadow,
          };
        });
        expect(focusStyle).not.toBeNull();
        const hasVisibleRing =
          (focusStyle!.outlineStyle !== "none" && focusStyle!.outlineWidth !== "0px") ||
          focusStyle!.boxShadow !== "none";
        expect(hasVisibleRing, "Focused button must display a visible focus ring").toBe(true);
        break;
      }
    }
  });

  test("renders all motif catalog entries cleanly at 32px and 96px and attaches screenshot", async ({
    page,
  }, testInfo) => {
    const motifHtmlPath = path.join(testOutputDir, "v3-motifs-grid.html");
    expect(
      fs.existsSync(motifHtmlPath),
      `Missing ${motifHtmlPath}; run pnpm test first to generate motif grid`,
    ).toBe(true);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(pathToFileURL(motifHtmlPath).href);

    const svgStats = await page.evaluate(() => {
      const svgs = Array.from(document.querySelectorAll("svg"));
      const zeroSized = svgs.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width <= 0 || r.height <= 0;
      });
      return { total: svgs.length, zeroSized: zeroSized.length };
    });

    expect(svgStats.total).toBeGreaterThanOrEqual(200);
    expect(svgStats.zeroSized).toBe(0);

    const screenshotPath = path.join(
      testOutputDir,
      `v3-motifs-grid-${testInfo.project.name}.png`,
    );
    await page.screenshot({ path: screenshotPath, fullPage: true });
    await testInfo.attach("v3-motifs-grid", {
      path: screenshotPath,
      contentType: "image/png",
    });
  });

  test("fits single flag in desktop viewports without overflow and keeps seed/actions steady", async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name === "chromium") {
      await verifySingleFlagLayout(page);

      // Verify extreme aspect ratios (1:4 and 4:1) preserve ratio, fit without overflow, and keep controls accessible.
      await page.setViewportSize({ width: 1280, height: 720 });
      for (const [w, h, ratio] of [
        ["256", "1024", 0.25],
        ["1024", "256", 4.0],
      ] as const) {
        await page.getByLabel(/width/i).fill(w);
        await page.getByLabel(/height/i).fill(h);
        await waitForGalleryReady(page, 1);
        const aspectMetrics = await page.evaluate(() => {
          const se = document.scrollingElement;
          const box = document.querySelector(".gallery-card-media")?.getBoundingClientRect();
          if (!se || !box) return null;
          return {
            scrollHeight: se.scrollHeight,
            clientHeight: se.clientHeight,
            width: box.width,
            height: box.height,
          };
        });
        expect(aspectMetrics).not.toBeNull();
        expect(aspectMetrics!.scrollHeight).toBe(aspectMetrics!.clientHeight);
        expect(Math.abs(aspectMetrics!.width / aspectMetrics!.height - ratio)).toBeLessThan(0.05);
      }

      // Restore 3:2 and verify short windows, long error messages, and batches still scroll naturally without clipping.
      await page.getByLabel(/width/i).fill("768");
      await page.getByLabel(/height/i).fill("512");
      await waitForGalleryReady(page, 1);

      await page.setViewportSize({ width: 1280, height: 360 });
      await page.evaluate(() => window.scrollTo(0, 200));
      const shortWindowScroll = await page.evaluate(() => {
        const se = document.scrollingElement!;
        return {
          scrollHeight: se.scrollHeight,
          clientHeight: se.clientHeight,
          scrollTop: se.scrollTop,
        };
      });
      expect(shortWindowScroll.scrollHeight).toBeGreaterThan(shortWindowScroll.clientHeight);
      expect(shortWindowScroll.scrollTop).toBeGreaterThan(0);

      await page.setViewportSize({ width: 1024, height: 650 });
      await setSeed(page.getByLabel(/seed/i), `PREFIX_${"x".repeat(250)}_SUFFIX`);
      await expect(page.getByRole("alert")).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 200));
      const errorScroll = await page.evaluate(() => {
        const se = document.scrollingElement!;
        return {
          scrollHeight: se.scrollHeight,
          clientHeight: se.clientHeight,
          scrollTop: se.scrollTop,
        };
      });
      expect(errorScroll.scrollHeight).toBeGreaterThan(errorScroll.clientHeight);
      expect(errorScroll.scrollTop).toBeGreaterThan(0);

      await setBatchCount(page, 10);
      await setSeed(page.getByLabel(/seed/i), "v3:42");
      await waitForGalleryReady(page, 10);
      await page.evaluate(() => window.scrollTo(0, 200));
      const batchScroll = await page.evaluate(() => {
        const se = document.scrollingElement!;
        return {
          scrollHeight: se.scrollHeight,
          clientHeight: se.clientHeight,
          scrollTop: se.scrollTop,
        };
      });
      expect(batchScroll.scrollHeight).toBeGreaterThan(batchScroll.clientHeight);
      expect(batchScroll.scrollTop).toBeGreaterThan(0);
    }

    // Verify 320px mobile single-card mode preserves stability and zero horizontal overflow.
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/");
    await waitForGalleryReady(page, 1);
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(mobileOverflow).toBeLessThanOrEqual(1);
    await measureGenerateStability(page, false);
  });

  test("keeps exported flat SVG byte-identical with fabric and filter enabled", async ({
    page,
  }) => {
    await verifyFlatSvgWithFabric(page);
  });
});

test.describe("v8 UI generation, re-apply, export, legacy replay, and cancellation", () => {
  test("re-applies displayed v8 seed via Apply across preview/SVG/PNG, preserves legacy removed-symbol seeds, and keeps 130 /symbols archive intact", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForGalleryReady(page, 1);

    const seedInput = page.getByLabel(/seed/i);
    await setSeed(seedInput, "v4:explicit-history-check");
    await waitForGalleryReady(page, 1);
    const baselineExplicitSvg = await downloadCardSvg(page, 0);

    // Legacy seed with a removed (non-approved) symbol (`caravel`) renders and exports deterministically.
    await setSeed(seedInput, "v6:removed-check-2");
    await waitForGalleryReady(page, 1);
    await expect(page.locator('label[for="seed-input"]')).toContainText("Seed (v6)");
    const legacyRemovedSvg = await downloadCardSvg(page, 0);
    const legacyRemovedPng = await decodePngInBrowser(page, await downloadCardPng(page, 0));
    const legacyRemovedRaster = await rasterizeSvgInBrowser(page, legacyRemovedSvg, 768, 512);
    assertImagesMatch(legacyRemovedPng, legacyRemovedRaster, 2, "legacy removed-symbol PNG vs SVG");

    // Build session history via Generate and a 4-card v8 batch.
    await page.getByRole("button", { name: /generate/i }).click();
    await expect(galleryCards(page).first()).not.toHaveAttribute(
      "data-seed",
      "v6:removed-check-2",
    );
    await waitForGalleryReady(page, 1);

    await setBatchCount(page, 4);
    await page.getByRole("button", { name: /generate/i }).click();
    await waitForGalleryReady(page, 4);

    const selectedRootSeed = await seedInput.inputValue();
    expect(selectedRootSeed).toMatch(/^v8:[0-9a-f]{32}$/);
    await expect(galleryCards(page).first()).toHaveAttribute("data-seed", selectedRootSeed);

    const card3Seed = await galleryCards(page).nth(2).getAttribute("data-seed");
    expect(card3Seed).toMatch(/^v8:[0-9a-f]{32}$/);

    const card3PreviewSvg = await galleryCards(page)
      .nth(2)
      .locator("img.gallery-card-image")
      .evaluate(async (el) => {
        const img = el as HTMLImageElement;
        const response = await fetch(img.src);
        return await response.text();
      });
    const card3FlatSvg = await downloadCardSvg(page, 2);
    expect(card3PreviewSvg).toBe(card3FlatSvg);

    const card3FlatPngBytes = await downloadCardPng(page, 2);
    expect(parsePngDimensions(card3FlatPngBytes)).toEqual({ width: 768, height: 512 });
    const card3FlatPng = await decodePngInBrowser(page, card3FlatPngBytes);
    const card3Raster = await rasterizeSvgInBrowser(page, card3FlatSvg, 768, 512);
    assertImagesMatch(card3FlatPng, card3Raster, 2, "v8 card 3 flat PNG vs SVG");

    // Verify v8 SVG stays byte-identical and PNG reflects 3D fabric when enabled.
    const fabricCheckbox = page.getByLabel(/fabric/i);
    await fabricCheckbox.check();
    await waitForGalleryReady(page, 4);

    const card3FabricSvg = await downloadCardSvg(page, 2);
    expect(
      Buffer.from(card3FabricSvg, "utf8").equals(Buffer.from(card3FlatSvg, "utf8")),
      "v8 flat SVG export must stay byte-identical when 3D fabric is enabled",
    ).toBe(true);

    const card3FabricPngBytes = await downloadCardPng(page, 2);
    expect(parsePngDimensions(card3FabricPngBytes)).toEqual({ width: 768, height: 512 });
    const card3FabricPng = await decodePngInBrowser(page, card3FabricPngBytes);
    let diffBytes = 0;
    for (let i = 0; i < card3FabricPng.data.length; i++) {
      if (card3FabricPng.data[i] !== card3FlatPng.data[i]) diffBytes++;
    }
    expect(diffBytes, "v8 PNG with fabric must differ from flat PNG").toBeGreaterThan(0);

    await fabricCheckbox.uncheck();
    await waitForGalleryReady(page, 4);

    // Re-apply card #3's displayed v8 seed via Apply at count=1 and verify identical preview, SVG, and PNG.
    await setBatchCount(page, 1);
    await seedInput.fill(card3Seed!);
    await page.getByRole("button", { name: /apply/i }).click();
    await waitForGalleryReady(page, 1);
    await expect(galleryCards(page).first()).toHaveAttribute("data-seed", card3Seed!);
    await expect(page.locator('label[for="seed-input"]')).toContainText("Seed (v8)");

    const reappliedPreviewSvg = await galleryCards(page)
      .first()
      .locator("img.gallery-card-image")
      .evaluate(async (el) => {
        const img = el as HTMLImageElement;
        const response = await fetch(img.src);
        return await response.text();
      });
    const reappliedSvg = await downloadCardSvg(page, 0);
    const reappliedPng = await decodePngInBrowser(page, await downloadCardPng(page, 0));
    expect(reappliedPreviewSvg).toBe(card3FlatSvg);
    expect(reappliedSvg).toBe(card3FlatSvg);
    assertImagesMatch(reappliedPng, card3FlatPng, 0, "re-applied v8 seed PNG");

    // Explicit Apply legacy seed outputs must remain unaffected by v8 session history.
    await setSeed(seedInput, "v4:explicit-history-check");
    await waitForGalleryReady(page, 1);
    expect(await downloadCardSvg(page, 0)).toBe(baselineExplicitSvg);

    await setSeed(seedInput, "v6:removed-check-2");
    await waitForGalleryReady(page, 1);
    expect(await downloadCardSvg(page, 0)).toBe(legacyRemovedSvg);

    // /symbols archive keeps all 130 IDs untouched.
    await page.goto("/symbols");
    await expect(page.getByRole("status")).toContainText("of 130 marked");
    await expect(page.locator(".symbol-card")).toHaveCount(130);
  });

  test("cancels in-flight Generate selection when interrupted by Apply or a newer Generate", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForGalleryReady(page, 1);

    await page.evaluate(() => {
      const proto = SubtleCrypto.prototype;
      const origDigest = proto.digest;
      const decoder = new TextDecoder();
      const ctrl = {
        pauseGenerateV4: false,
        pendingResolvers: [] as Array<() => void>,
      };
      (window as unknown as { __v4CancelCtrl: typeof ctrl }).__v4CancelCtrl = ctrl;

      proto.digest = async function (
        algorithm: AlgorithmIdentifier,
        data: BufferSource,
      ): Promise<ArrayBuffer> {
        if (ctrl.pauseGenerateV4) {
          const bytes =
            data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
          if (decoder.decode(bytes).startsWith("v8:")) {
            await new Promise<void>((resolve) => {
              ctrl.pendingResolvers.push(resolve);
            });
          }
        }
        return origDigest.call(this, algorithm, data);
      };
    });

    const seedInput = page.getByLabel(/seed/i);
    const generateBtn = page.locator("button.generate");
    const applyBtn = page.getByRole("button", { name: /apply/i });

    // 1. Interrupt active Generate with Apply.
    await page.evaluate(() => {
      const win = window as unknown as {
        __v4CancelCtrl: { pauseGenerateV4: boolean; pendingResolvers: Array<() => void> };
      };
      win.__v4CancelCtrl.pauseGenerateV4 = true;
    });
    await generateBtn.click();
    await expect(generateBtn).toHaveText("Generating…");
    await page.waitForFunction(() => {
      const win = window as unknown as {
        __v4CancelCtrl: { pendingResolvers: Array<() => void> };
      };
      return win.__v4CancelCtrl.pendingResolvers.length > 0;
    });

    await page.evaluate(() => {
      const win = window as unknown as {
        __v4CancelCtrl: { pauseGenerateV4: boolean };
      };
      win.__v4CancelCtrl.pauseGenerateV4 = false;
    });
    await seedInput.fill("v4:apply-interrupts-generate");
    await applyBtn.click();
    await expect(galleryCards(page).first()).toHaveAttribute(
      "data-seed",
      "v4:apply-interrupts-generate",
    );
    await waitForGalleryReady(page, 1);

    await page.evaluate(() => {
      const win = window as unknown as {
        __v4CancelCtrl: { pendingResolvers: Array<() => void> };
      };
      const resolvers = win.__v4CancelCtrl.pendingResolvers.splice(0);
      for (const resolve of resolvers) resolve();
    });
    await page.waitForTimeout(80);
    await expect(seedInput).toHaveValue("v4:apply-interrupts-generate");
    await expect(galleryCards(page).first()).toHaveAttribute(
      "data-seed",
      "v4:apply-interrupts-generate",
    );

    // 2. Interrupt active Generate (#1) with a newer Generate (#2).
    await page.evaluate(() => {
      const win = window as unknown as {
        __v4CancelCtrl: {
          pauseGenerateV4: boolean;
          pendingResolvers: Array<() => void>;
          gen1Resolvers?: Array<() => void>;
        };
      };
      win.__v4CancelCtrl.pauseGenerateV4 = true;
    });
    await generateBtn.click();
    await expect(generateBtn).toHaveText("Generating…");
    await page.waitForFunction(() => {
      const win = window as unknown as {
        __v4CancelCtrl: { pendingResolvers: Array<() => void> };
      };
      return win.__v4CancelCtrl.pendingResolvers.length > 0;
    });

    await page.evaluate(() => {
      const win = window as unknown as {
        __v4CancelCtrl: {
          pauseGenerateV4: boolean;
          pendingResolvers: Array<() => void>;
          gen1Resolvers?: Array<() => void>;
        };
      };
      win.__v4CancelCtrl.gen1Resolvers = win.__v4CancelCtrl.pendingResolvers.splice(0);
      win.__v4CancelCtrl.pauseGenerateV4 = false;
    });

    await generateBtn.click();
    await expect(galleryCards(page).first()).not.toHaveAttribute(
      "data-seed",
      "v4:apply-interrupts-generate",
    );
    await waitForGalleryReady(page, 1);

    const gen2Seed = await galleryCards(page).first().getAttribute("data-seed");
    expect(gen2Seed).toMatch(/^v8:[0-9a-f]{32}$/);
    await expect(seedInput).toHaveValue(gen2Seed!);

    await page.evaluate(() => {
      const win = window as unknown as {
        __v4CancelCtrl: { gen1Resolvers?: Array<() => void> };
      };
      for (const resolve of win.__v4CancelCtrl.gen1Resolvers ?? []) resolve();
      win.__v4CancelCtrl.gen1Resolvers = [];
    });
    await page.waitForTimeout(80);
    await expect(seedInput).toHaveValue(gen2Seed!);
    await expect(galleryCards(page).first()).toHaveAttribute("data-seed", gen2Seed!);
  });
});
