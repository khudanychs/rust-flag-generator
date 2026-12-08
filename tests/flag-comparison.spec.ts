import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { expect, test, type Page } from "@playwright/test";
import { generateFlagV8 } from "../src/flags/generate-v8.ts";
import {
  COMPARISON_STORAGE_KEY,
  drawComparisonPairs,
  recordPairVote,
  resolveChosenEdition,
  type ComparisonExportPayload,
  type ComparisonStudy,
  type PairVote,
} from "../src/flags/preferences/comparison.ts";
import { hashSvg } from "../src/flags/preferences/review.ts";
import { renderFlagSvg } from "../src/flags/render.ts";
import { flagSymbols } from "../src/flags/symbols.ts";

const SCREENSHOT_DIR = process.env.COMPARISON_SCREENSHOT_DIR;

async function clearComparisonStorage(page: Page): Promise<void> {
  await page.evaluate(async (storageKey) => {
    localStorage.removeItem(storageKey);
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase("flag-generator-review");
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  }, COMPARISON_STORAGE_KEY);
}

async function waitForActivePairImages(page: Page): Promise<{
  leftSvg: string;
  rightSvg: string;
}> {
  const cards = page.locator("button.flag-comparison-card");
  await expect(cards).toHaveCount(2, { timeout: 25_000 });
  const leftImg = cards.nth(0).locator("img.flag-comparison-image");
  const rightImg = cards.nth(1).locator("img.flag-comparison-image");
  await expect(leftImg).toBeVisible();
  await expect(rightImg).toBeVisible();

  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const imgs = Array.from(
            document.querySelectorAll<HTMLImageElement>(
              "button.flag-comparison-card img.flag-comparison-image",
            ),
          );
          return (
            imgs.length === 2 &&
            imgs.every((img) => img.complete && img.naturalWidth > 0)
          );
        }),
      { timeout: 15_000 },
    )
    .toBe(true);

  return page.evaluate(async () => {
    const imgs = Array.from(
      document.querySelectorAll<HTMLImageElement>(
        "button.flag-comparison-card img.flag-comparison-image",
      ),
    );
    const [leftSvg, rightSvg] = await Promise.all(
      imgs.map(async (img) => {
        const res = await fetch(img.src);
        return res.text();
      }),
    );
    return { leftSvg, rightSvg };
  });
}

async function assertBlindDom(page: Page): Promise<void> {
  const snapshot = await page.evaluate(() => ({
    text: document.body.innerText,
    html: document.body.innerHTML,
  }));
  expect(snapshot.text).not.toMatch(/\bbaseline\b/i);
  expect(snapshot.text).not.toMatch(/\bcandidate\b/i);
  expect(snapshot.text).not.toMatch(/\bv8:/i);
  expect(snapshot.html).not.toMatch(/\bbaseline\b/i);
  expect(snapshot.html).not.toMatch(/\bcandidate\b/i);
  expect(snapshot.html).not.toMatch(/\bv8:/i);
  expect(snapshot.html).not.toMatch(/baselineSide/i);
}

test.describe("Blind 10-pair flag comparison", () => {
  test("drawComparisonPairs is deterministic, balanced, unique, and replayable in both modes", async () => {
    const studySeed = "deterministic-study-alpha";
    const [firstDraw, secondDraw] = await Promise.all([
      drawComparisonPairs(studySeed),
      drawComparisonPairs(studySeed),
    ]);

    expect(firstDraw).toHaveLength(10);
    expect(secondDraw).toEqual(firstDraw);

    const leftBaselineCount = firstDraw.filter(
      (p) => p.baselineSide === "left",
    ).length;
    const rightBaselineCount = firstDraw.filter(
      (p) => p.baselineSide === "right",
    ).length;
    expect(leftBaselineCount).toBe(5);
    expect(rightBaselineCount).toBe(5);

    const allSeeds = new Set<string>();
    for (const pair of firstDraw) {
      expect(pair.left.version).toBe("v8");
      expect(pair.right.version).toBe("v8");
      expect(pair.left.value).not.toBe(pair.right.value);
      allSeeds.add(pair.left.value);
      allSeeds.add(pair.right.value);
    }
    expect(allSeeds.size).toBe(20);

    // Verify recordPairVote idempotency on duplicate pairIndex submissions
    const stubStudy: ComparisonStudy = {
      schema: 1,
      studyVersion: "v8-blind-comparison-1",
      generatorRevision: "v8-1",
      studySeed,
      dimensions: { width: 768, height: 512 },
      candidateBudget: 8,
      profileApplied: false,
      baselineMode: "baseline",
      candidateMode: "candidate",
      pairs: firstDraw,
      votes: [],
      completedAt: null,
    };
    const afterFirst = recordPairVote(stubStudy, 0, "left");
    const afterDuplicate = recordPairVote(afterFirst, 0, "right");
    expect(afterFirst.votes).toEqual(["left"]);
    expect(afterDuplicate).toBe(afterFirst);
    expect(afterDuplicate.votes).toEqual(["left"]);
  });

  test("supports keyboard voting, mobile layout, repeat-confirmation safety, reload restoration, blinding, reveal, and JSON export", async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);

    await page.goto("/");
    await clearComparisonStorage(page);
    await page.reload();

    // Navigate via header Compare link
    const compareLink = page.getByRole("link", { name: /^compare$/i });
    await expect(compareLink).toBeVisible();
    await compareLink.click();
    await expect(page).toHaveURL(/\/compare$/);

    await expect(
      page.getByRole("heading", { name: /blind flag comparison/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /pair 1 of 10/i }),
    ).toBeVisible({ timeout: 25_000 });

    await waitForActivePairImages(page);

    // Strict blinding before reveal
    await assertBlindDom(page);

    // Verify no pre-voted defaults: confirm button starts disabled and all choices unchecked
    const leftCard = page.locator("button.flag-comparison-card").nth(0);
    const rightCard = page.locator("button.flag-comparison-card").nth(1);
    const neitherBtn = page.getByRole("radio", { name: /neither flag/i });
    const confirmBtn = page.getByRole("button", {
      name: /confirm choice|finish & reveal/i,
    });

    await expect(leftCard).toHaveAttribute("aria-checked", "false");
    await expect(rightCard).toHaveAttribute("aria-checked", "false");
    await expect(neitherBtn).toHaveAttribute("aria-checked", "false");
    await expect(confirmBtn).toBeDisabled();

    // Verify responsive geometry, symmetric 3:2 aspect ratio, touch targets, and zero horizontal overflow
    const layout = await page.evaluate(() => {
      const cards = Array.from(
        document.querySelectorAll("button.flag-comparison-card"),
      );
      const cardRects = cards.map((el) => el.getBoundingClientRect());
      const mediaRects = cards.map((el) =>
        el.querySelector(".flag-comparison-media")!.getBoundingClientRect(),
      );
      const buttons = Array.from(document.querySelectorAll("button"));
      const smallButtons = buttons
        .map((btn) => {
          const r = btn.getBoundingClientRect();
          return { text: btn.textContent?.trim() ?? "", w: r.width, h: r.height };
        })
        .filter((b) => b.w > 0 && b.h > 0 && (b.w < 44 || b.h < 44));

      return {
        viewportWidth: window.innerWidth,
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        cardLefts: cardRects.map((r) => Math.round(r.left)),
        widths: mediaRects.map((r) => r.width),
        heights: mediaRects.map((r) => r.height),
        smallButtons,
      };
    });

    expect(layout.docOverflow).toBeLessThanOrEqual(1);
    expect(layout.smallButtons).toEqual([]);
    if (layout.viewportWidth >= 640) {
      expect(new Set(layout.cardLefts).size).toBe(2);
    }
    expect(Math.abs(layout.widths[0] - layout.widths[1])).toBeLessThanOrEqual(2);
    expect(Math.abs(layout.heights[0] - layout.heights[1])).toBeLessThanOrEqual(2);
    for (let i = 0; i < 2; i++) {
      expect(Math.abs(layout.widths[i] / layout.heights[i] - 1.5)).toBeLessThan(
        0.05,
      );
    }

    // Keyboard navigation across radio options (ArrowRight / ArrowLeft / digit shortcuts)
    await leftCard.focus();
    await page.keyboard.press("ArrowRight");
    await expect(rightCard).toHaveAttribute("aria-checked", "true");
    await expect(rightCard).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(neitherBtn).toHaveAttribute("aria-checked", "true");
    await expect(neitherBtn).toBeFocused();

    await page.keyboard.press("ArrowLeft");
    await expect(rightCard).toHaveAttribute("aria-checked", "true");

    await page.keyboard.press("1");
    await expect(leftCard).toHaveAttribute("aria-checked", "true");
    await expect(confirmBtn).toBeEnabled();

    // Capture full-window desktop screenshot of active blind voting view
    if (SCREENSHOT_DIR && testInfo.project.name === "chromium") {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "flag-comparison-blind.png"),
        fullPage: true,
      });
    }

    // Confirm Pair 1 via keyboard Enter on Confirm button
    await confirmBtn.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: /pair 2 of 10/i }),
    ).toBeVisible();
    await expect(confirmBtn).toBeDisabled();

    // Repeat-confirmation safety: select Right on Pair 2 and fire two synchronous same-tick clicks
    // on Confirm before React flushes `setPendingChoice(null)`
    await waitForActivePairImages(page);
    await rightCard.click();
    await expect(rightCard).toHaveAttribute("aria-checked", "true");
    await confirmBtn.evaluate((btn: HTMLButtonElement) => {
      btn.click();
      btn.click();
    });

    // Must advance strictly to Pair 3 (never Pair 4!) and reset selection
    await expect(
      page.getByRole("heading", { name: /pair 3 of 10/i }),
    ).toBeVisible();
    await expect(confirmBtn).toBeDisabled();

    // Capture Pair 3 exact SVG images before reload
    const pair3BeforeReload = await waitForActivePairImages(page);
    await assertBlindDom(page);

    // Verify study is persisted separately from Rate Flags storage (IndexedDB sessions store stays untouched)
    const storageBeforeReload = await page.evaluate(async (storageKey) => {
      const raw = localStorage.getItem(storageKey);
      const reviewRecord = await new Promise<unknown>((resolve) => {
        const openReq = indexedDB.open("flag-generator-review", 1);
        openReq.onupgradeneeded = () => {
          const db = openReq.result;
          if (!db.objectStoreNames.contains("sessions")) {
            db.createObjectStore("sessions");
          }
        };
        openReq.onerror = () => resolve(null);
        openReq.onsuccess = () => {
          const db = openReq.result;
          if (!db.objectStoreNames.contains("sessions")) {
            db.close();
            resolve(null);
            return;
          }
          const tx = db.transaction("sessions", "readonly");
          const req = tx.objectStore("sessions").get("current");
          req.onsuccess = () => {
            const val = req.result ?? null;
            db.close();
            resolve(val);
          };
          req.onerror = () => {
            db.close();
            resolve(null);
          };
        };
      });
      return { raw, reviewRecord };
    }, COMPARISON_STORAGE_KEY);

    expect(storageBeforeReload.raw).toBeTruthy();
    expect(storageBeforeReload.reviewRecord).toBeNull();
    const savedMidStudy = JSON.parse(
      storageBeforeReload.raw!,
    ) as ComparisonStudy;
    expect(savedMidStudy.votes).toEqual(["left", "right"]);
    expect(savedMidStudy.pairs).toHaveLength(10);

    // Reload mid-study: must restore Pair 3 with exact same pair order and exact same flag SVGs
    await page.reload();
    await expect(
      page.getByRole("heading", { name: /pair 3 of 10/i }),
    ).toBeVisible({ timeout: 25_000 });
    const pair3AfterReload = await waitForActivePairImages(page);
    expect(pair3AfterReload.leftSvg).toBe(pair3BeforeReload.leftSvg);
    expect(pair3AfterReload.rightSvg).toBe(pair3BeforeReload.rightSvg);
    await assertBlindDom(page);

    // Complete remaining pairs 3..10 with mixed votes
    const remainingVotes: readonly PairVote[] = [
      "neither",
      "left",
      "right",
      "left",
      "neither",
      "right",
      "left",
      "right",
    ];
    for (let idx = 0; idx < remainingVotes.length; idx++) {
      const pairNum = idx + 3;
      const vote = remainingVotes[idx];
      await expect(
        page.getByRole("heading", { name: new RegExp(`pair ${pairNum} of 10`, "i") }),
      ).toBeVisible();
      await waitForActivePairImages(page);
      await assertBlindDom(page);

      if (vote === "left") await leftCard.click();
      else if (vote === "right") await rightCard.click();
      else await neitherBtn.click();

      if (pairNum === 10) {
        await expect(confirmBtn).toHaveText(/finish & reveal/i);
      }
      await confirmBtn.click();
    }

    // Final reveal screen appears with accurate counts, all 10 pairs, edition labels, and seeds
    const revealRegion = page.getByRole("region", {
      name: /blind comparison results/i,
    });
    await expect(revealRegion).toBeVisible({ timeout: 25_000 });

    const allVotes: readonly PairVote[] = ["left", "right", ...remainingVotes];
    let expectedBaseline = 0;
    let expectedCandidate = 0;
    let expectedNeither = 0;
    for (let i = 0; i < 10; i++) {
      const edition = resolveChosenEdition(savedMidStudy.pairs[i], allVotes[i]);
      if (edition === "baseline") expectedBaseline++;
      else if (edition === "candidate") expectedCandidate++;
      else expectedNeither++;
    }
    expect(expectedBaseline + expectedCandidate + expectedNeither).toBe(10);

    await expect(
      revealRegion.locator(
        '.flag-comparison-metric[data-metric="baseline"] .flag-comparison-metric-value',
      ),
    ).toHaveText(String(expectedBaseline));
    await expect(
      revealRegion.locator(
        '.flag-comparison-metric[data-metric="candidate"] .flag-comparison-metric-value',
      ),
    ).toHaveText(String(expectedCandidate));
    await expect(
      revealRegion.locator(
        '.flag-comparison-metric[data-metric="neither"] .flag-comparison-metric-value',
      ),
    ).toHaveText(String(expectedNeither));

    const revealedItems = revealRegion.locator("li.flag-comparison-reveal-item");
    await expect(revealedItems).toHaveCount(10);

    // Wait for all 20 revealed images to render cleanly
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const imgs = Array.from(
              document.querySelectorAll<HTMLImageElement>(
                "li.flag-comparison-reveal-item img.flag-comparison-image",
              ),
            );
            return (
              imgs.length === 20 &&
              imgs.every((img) => img.complete && img.naturalWidth > 0)
            );
          }),
        { timeout: 20_000 },
      )
      .toBe(true);

    // Verify revealed edition labels and v8 seeds on all 10 pairs
    const revealedSeeds = await revealRegion
      .locator("code.flag-comparison-seed")
      .allTextContents();
    expect(revealedSeeds).toHaveLength(20);
    for (let i = 0; i < 10; i++) {
      expect(revealedSeeds[i * 2]).toBe(savedMidStudy.pairs[i].left.value);
      expect(revealedSeeds[i * 2 + 1]).toBe(savedMidStudy.pairs[i].right.value);
    }

    // Verify zero horizontal overflow on reveal screen (both desktop and iPhone 15 390px)
    const revealOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(revealOverflow).toBeLessThanOrEqual(1);

    // Capture full-window desktop screenshot of final reveal screen
    if (SCREENSHOT_DIR && testInfo.project.name === "chromium") {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "flag-comparison-reveal.png"),
        fullPage: false,
      });
    }

    // Export JSON and validate full schema + deterministic baseline/candidate replay
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      revealRegion.getByRole("button", { name: /export json/i }).click(),
    ]);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const exported = JSON.parse(
      fs.readFileSync(filePath!, "utf8"),
    ) as ComparisonExportPayload;

    expect(exported.schema).toBe(1);
    expect(exported.studyVersion).toBe("v8-blind-comparison-1");
    expect(exported.generatorRevision).toBe("v8-1");
    expect(exported.studySeed).toBe(savedMidStudy.studySeed);
    expect(exported.dimensions).toEqual({ width: 768, height: 512 });
    expect(exported.profileApplied).toBe(false);
    expect(exported.baselineMode).toBe("baseline");
    expect(exported.candidateMode).toBe("candidate");
    expect(exported.summary).toEqual({
      baseline: expectedBaseline,
      candidate: expectedCandidate,
      neither: expectedNeither,
      voted: 10,
      total: 10,
      completed: true,
    });
    expect(exported.pairs).toHaveLength(10);

    // Replay pair 0's baseline and candidate seeds directly from exported JSON and verify SVG hash parity
    const firstExportPair = exported.pairs[0];
    expect(firstExportPair.leftSvgHash).toBeTruthy();
    expect(firstExportPair.rightSvgHash).toBeTruthy();

    const replayLeftMode =
      firstExportPair.baselineSide === "left" ? "baseline" : "candidate";
    const replayRightMode =
      firstExportPair.baselineSide === "right" ? "baseline" : "candidate";
    const [replayedLeft, replayedRight] = await Promise.all([
      generateFlagV8(
        firstExportPair.leftSeed,
        exported.dimensions,
        replayLeftMode,
      ),
      generateFlagV8(
        firstExportPair.rightSeed,
        exported.dimensions,
        replayRightMode,
      ),
    ]);
    expect(await hashSvg(renderFlagSvg(replayedLeft.flag, flagSymbols))).toBe(
      firstExportPair.leftSvgHash,
    );
    expect(await hashSvg(renderFlagSvg(replayedRight.flag, flagSymbols))).toBe(
      firstExportPair.rightSvgHash,
    );

    // Reloading after completion preserves the reveal screen
    await page.reload();
    await expect(
      page.getByRole("region", { name: /blind comparison results/i }),
    ).toBeVisible({ timeout: 20_000 });
  });
});
