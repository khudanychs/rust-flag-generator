import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { expect, test, type Page } from "@playwright/test";
import {
  DUEL_STORAGE_KEY,
  type PersistedDuelState,
} from "../src/app/duel-store.ts";
import type { DuelTelemetryPayload, DuelVote } from "../src/app/flag-api.ts";

const SCREENSHOT_DIR =
  process.env.COMPARISON_SCREENSHOT_DIR ?? path.resolve(process.cwd(), "test-output/redesign-check");

async function clearDuelStorage(page: Page): Promise<void> {
  await page.evaluate(async (storageKey) => {
    localStorage.removeItem(storageKey);
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase("flag-generator-review");
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  }, DUEL_STORAGE_KEY);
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

test.describe("10-round Flag Duel (/compare)", () => {
  test("supports 1-click voting, central Neither, keyboard shortcuts, Undo, reload persistence, telemetry, Open in Generator, and JSON export", async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);

    const telemetryPosts: DuelTelemetryPayload[] = [];
    const telemetryStatuses: number[] = [];
    page.on("response", async (res) => {
      if (
        res.url().endsWith("/api/compare/telemetry") &&
        res.request().method() === "POST"
      ) {
        telemetryStatuses.push(res.status());
        const body = res.request().postDataJSON() as DuelTelemetryPayload;
        telemetryPosts.push(body);
      }
    });

    await page.goto("/");
    await clearDuelStorage(page);
    await page.reload();
    await expect(page.locator("article.gallery-card").first()).toHaveAttribute("data-status", "ready");

    if (SCREENSHOT_DIR) {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      const suffix = testInfo.project.name === "chromium" ? "desktop" : "mobile";
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `generator-home-${suffix}.png`),
        fullPage: false,
      });
    }

    // Navigate via header Flag Duel link
    const compareLink = page.getByRole("link", { name: /flag duel/i });
    await expect(compareLink).toBeVisible();
    await compareLink.click();
    await expect(page).toHaveURL(/\/compare$/);

    await expect(
      page.getByRole("heading", { name: /flag duel/i }),
    ).toBeVisible();
    await expect(
      page.getByText("Pick the better flag, or skip both."),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /round 1 of 10/i }),
    ).toBeAttached({ timeout: 25_000 });
    await expect(page.locator(".flag-comparison-progress-meta")).toHaveText("Round 1 / 10");

    await waitForActivePairImages(page);

    const leftCard = page.locator("button.flag-comparison-card").nth(0);
    const rightCard = page.locator("button.flag-comparison-card").nth(1);
    const neitherBtn = page.locator("button.flag-comparison-neither");
    const undoBtn = page.getByRole("button", { name: /undo/i });

    await expect(undoBtn).toBeDisabled();

    // Pointer capability gate: keyboard keycaps and shortcut legend appear ONLY on hover+fine-pointer desktop
    if (testInfo.project.name === "chromium") {
      await expect(page.locator(".flag-duel-key").first()).toBeVisible();
      await expect(page.locator(".flag-duel-shortcuts")).toBeVisible();
    } else {
      await expect(page.locator(".flag-duel-key").first()).toBeHidden();
      await expect(page.locator(".flag-duel-shortcuts")).toBeHidden();
    }

    // Verify responsive geometry, centered Neither pill below the flags, touch targets >= 44px, and zero overflow
    const layout = await page.evaluate(() => {
      const cards = Array.from(
        document.querySelectorAll("button.flag-comparison-card"),
      );
      const cardRects = cards.map((el) => el.getBoundingClientRect());
      const mediaRects = cards.map((el) =>
        el.querySelector(".flag-comparison-media")!.getBoundingClientRect(),
      );
      const neitherRect = document
        .querySelector("button.flag-comparison-neither")!
        .getBoundingClientRect();
      const buttons = Array.from(document.querySelectorAll("button"));
      const smallButtons = buttons
        .map((btn) => {
          const r = btn.getBoundingClientRect();
          return { text: btn.textContent?.trim() ?? "", w: r.width, h: r.height };
        })
        .filter((b) => b.w > 0 && b.h > 0 && (b.w < 44 || b.h < 44));

      return {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        cardsBottomMax: Math.max(cardRects[0].bottom, cardRects[1].bottom),
        neitherTop: neitherRect.top,
        neitherBottom: neitherRect.bottom,
        neitherCenterX: (neitherRect.left + neitherRect.right) / 2,
        widths: mediaRects.map((r) => r.width),
        heights: mediaRects.map((r) => r.height),
        smallButtons,
      };
    });

    expect(layout.docOverflow).toBeLessThanOrEqual(1);
    expect(layout.smallButtons).toEqual([]);
    expect(layout.neitherTop).toBeGreaterThanOrEqual(layout.cardsBottomMax - 1);
    expect(
      Math.abs(layout.neitherCenterX - layout.viewportWidth / 2),
    ).toBeLessThan(24);
    expect(layout.neitherBottom).toBeLessThanOrEqual(layout.viewportHeight);
    expect(Math.abs(layout.widths[0] - layout.widths[1])).toBeLessThanOrEqual(2);
    expect(Math.abs(layout.heights[0] - layout.heights[1])).toBeLessThanOrEqual(2);
    for (let i = 0; i < 2; i++) {
      expect(Math.abs(layout.widths[i] / layout.heights[i] - 1.5)).toBeLessThan(
        0.05,
      );
    }

    // Desktop hover must keep button backdrop transparent (no half-ellipse leak)
    if (testInfo.project.name === "chromium") {
      await rightCard.hover();
      const hoverBg = await rightCard.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(hoverBg).toBe("rgba(0, 0, 0, 0)");
    }

    if (SCREENSHOT_DIR) {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      const suffix = testInfo.project.name === "chromium" ? "desktop" : "mobile";
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `flag-duel-active-${suffix}.png`),
        fullPage: false,
      });
    }

    // 1. Keyboard shortcut 1 picks Left and advances immediately to Round 2
    await page.keyboard.press("1");
    await expect(
      page.locator(".flag-comparison-progress-meta"),
    ).toHaveText("Round 2 / 10");
    await expect(undoBtn).toBeEnabled();

    // 2. Undo via 'z' reverts back to Round 1
    await page.keyboard.press("z");
    await expect(
      page.locator(".flag-comparison-progress-meta"),
    ).toHaveText("Round 1 / 10");
    await expect(undoBtn).toBeDisabled();

    // Re-pick Round 1 with 1-click on Left
    await leftCard.click();
    await expect(
      page.locator(".flag-comparison-progress-meta"),
    ).toHaveText("Round 2 / 10");

    // 3. Same-tick double-click safety on Right: must advance strictly 1 round (to Round 3)
    await rightCard.evaluate((btn: HTMLButtonElement) => {
      btn.click();
      btn.click();
    });
    await expect(
      page.locator(".flag-comparison-progress-meta"),
    ).toHaveText("Round 3 / 10");

    // Verify Undo button click also works cleanly
    await undoBtn.click();
    await expect(
      page.locator(".flag-comparison-progress-meta"),
    ).toHaveText("Round 2 / 10");
    await rightCard.click();
    await expect(
      page.locator(".flag-comparison-progress-meta"),
    ).toHaveText("Round 3 / 10");

    // Capture Round 3 SVGs before reload
    const round3BeforeReload = await waitForActivePairImages(page);

    // Verify storage isolation from Rate Flags IndexedDB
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
    }, DUEL_STORAGE_KEY);

    expect(storageBeforeReload.raw).toBeTruthy();
    expect(storageBeforeReload.reviewRecord).toBeNull();
    const savedMidDuel = JSON.parse(
      storageBeforeReload.raw!,
    ) as PersistedDuelState;
    expect(savedMidDuel.votes).toEqual(["left", "right"]);
    expect(savedMidDuel.telemetrySent).toBe(false);

    // Reload mid-duel: must restore Round 3 with exact same flag SVGs
    await page.reload();
    await expect(
      page.locator(".flag-comparison-progress-meta"),
    ).toHaveText("Round 3 / 10", { timeout: 25_000 });
    const round3AfterReload = await waitForActivePairImages(page);
    expect(round3AfterReload.leftSvg).toBe(round3BeforeReload.leftSvg);
    expect(round3AfterReload.rightSvg).toBe(round3BeforeReload.rightSvg);

    // Finish rounds 3..10 with mixed Left / Right / Neither (button + key '3')
    const remainingVotes: readonly DuelVote[] = [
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
      const roundNum = idx + 3;
      const vote = remainingVotes[idx];
      await expect(
        page.locator(".flag-comparison-progress-meta"),
      ).toHaveText(`Round ${roundNum} / 10`);

      if (vote === "left") await leftCard.click();
      else if (vote === "right") await rightCard.click();
      else if (idx === 0) await neitherBtn.click();
      else await page.keyboard.press("3");
    }

    // Results screen appears, heading focus shows zero outline rectangle, and telemetry fires once
    const resultsRegion = page.getByRole("region", {
      name: /flag duel results/i,
    });
    await expect(resultsRegion).toBeVisible({ timeout: 20_000 });
    const headingOutlineWidth = await resultsRegion
      .getByRole("heading", { name: /duel complete/i })
      .evaluate((el) => getComputedStyle(el).outlineWidth);
    expect(headingOutlineWidth).toBe("0px");
    await expect(
      resultsRegion.locator(
        '.flag-comparison-metric[data-metric="picked"] .flag-comparison-metric-value',
      ),
    ).toHaveText("8");
    await expect(
      resultsRegion.locator(
        '.flag-comparison-metric[data-metric="neither"] .flag-comparison-metric-value',
      ),
    ).toHaveText("2");

    await expect.poll(() => telemetryPosts.length, { timeout: 10_000 }).toBe(1);
    expect(telemetryStatuses[0]).toBe(201);
    expect(telemetryPosts[0].studySeed).toBe(savedMidDuel.studySeed);
    expect(telemetryPosts[0].gameVersion).toBe("v1-flag-duel-1");
    expect(telemetryPosts[0].generatorRevision).toBe("v1-1");
    expect(telemetryPosts[0].pairs).toHaveLength(10);
    expect(
      telemetryPosts[0].pairs.filter((p) => p.vote === "neither"),
    ).toHaveLength(2);
    expect(
      telemetryPosts[0].pairs.filter((p) => p.winnerSeed !== null),
    ).toHaveLength(8);

    // Wait for winning flag images & verify zero overflow
    const winnerCards = resultsRegion.locator("li.flag-duel-winner-card");
    await expect(winnerCards).toHaveCount(8);
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const imgs = Array.from(
              document.querySelectorAll<HTMLImageElement>(
                "li.flag-duel-winner-card img.flag-comparison-image",
              ),
            );
            return (
              imgs.length === 8 &&
              imgs.every((img) => img.complete && img.naturalWidth > 0)
            );
          }),
        { timeout: 15_000 },
      )
      .toBe(true);

    const revealOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(revealOverflow).toBeLessThanOrEqual(1);

    if (SCREENSHOT_DIR && testInfo.project.name === "chromium") {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "flag-duel-results-desktop.png"),
        fullPage: true,
      });
    }

    // Download JSON export
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      resultsRegion.getByRole("button", { name: /download json/i }).click(),
    ]);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const exported = JSON.parse(
      fs.readFileSync(filePath!, "utf8"),
    ) as DuelTelemetryPayload;
    expect(exported.studySeed).toBe(savedMidDuel.studySeed);
    expect(exported.pairs).toHaveLength(10);

    // Reloading after completion preserves results and does NOT re-send telemetry
    await page.reload();
    await expect(
      page.getByRole("region", { name: /flag duel results/i }),
    ).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(300);
    expect(telemetryPosts).toHaveLength(1);

    // Open in Generator loads the winning seed directly on /
    const firstWinnerSeed = await resultsRegion
      .locator("li.flag-duel-winner-card code.flag-comparison-seed")
      .first()
      .textContent();
    expect(firstWinnerSeed).toMatch(/^v1:[0-9a-f]{32}$/);
    await resultsRegion
      .locator("li.flag-duel-winner-card a.flag-duel-open-link")
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`seed=${encodeURIComponent(firstWinnerSeed!)}`));
    await expect(page.getByLabel(/seed/i)).toHaveValue(firstWinnerSeed!);
  });
});
