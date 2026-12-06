import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { PREFERENCE_FEATURE_KEYS } from "../src/flags/preferences/ranking.ts";
import type {
  ReviewCard,
  ReviewRound,
  ReviewSession,
} from "../src/flags/preferences/review.ts";
import type { SymbolId } from "../src/flags/types.ts";

const ARTIFACT_DIR =
  "/home/sergio/.gemini/antigravity-cli/brain/b9e1e403-f818-4217-a806-f940b3ff5c8f";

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

function buildSeededSessionNearTarget(): ReviewSession {
  const rounds: ReviewRound[] = [];
  let cardIndex = 0;

  // 24 mixed confirmed rounds × 4 approvals each = 96 approved flags.
  // Approved cards favor geometric/high-contrast/vivid traits so fitPreferences
  // learns a strong, non-experimental signal with high held-out accuracy.
  for (let r = 0; r < 24; r++) {
    const cards: ReviewCard[] = [];
    const selected: string[] = [];

    for (let c = 0; c < 9; c++) {
      const isFavored = c < 4;
      const seedValue = `v4:seeded-${String(r).padStart(2, "0")}-${c}-${cardIndex}`;
      const svgHash = `hash-${String(r).padStart(2, "0")}-${c}-${cardIndex}`;
      cardIndex++;

      const features: Record<string, number> = {};
      for (const key of PREFERENCE_FEATURE_KEYS) {
        features[key] = 0;
      }

      if (isFavored) {
        features["compFamily:divided"] = 1;
        features["motifCount:none"] = 1;
        features.colorCountNorm = 0.25;
        features.dominantAreaShare = 0.55;
        features.secondaryAreaShare = 0.45;
        features.areaBalance = 0.9;
        features.motifAreaShare = 0;
        features.meanLightness = 0.62;
        features.dominantLightness = 0.58;
        features.meanChroma = 0.72;
        features.maxChroma = 0.85;
        features.majorFieldContrast = 0.82;
        features.meanFieldContrast = 0.78;
      } else {
        features["compFamily:bordered"] = 1;
        features["motifCount:repeated"] = 1;
        features["motifFamily:heraldry"] = 1;
        features.colorCountNorm = 0.95;
        features.dominantAreaShare = 0.35;
        features.secondaryAreaShare = 0.2;
        features.areaBalance = 0.35;
        features.motifAreaShare = 0.28;
        features.meanLightness = 0.32;
        features.dominantLightness = 0.28;
        features.meanChroma = 0.22;
        features.maxChroma = 0.3;
        features.majorFieldContrast = 0.3;
        features.meanFieldContrast = 0.28;
      }

      const motifIds: readonly SymbolId[] = isFavored ? [] : ["star"];
      cards.push({
        seed: { version: "v4", value: seedValue },
        svgHash,
        compositionId: isFavored ? "divided-bicolor" : "bordered-emblem",
        motifIds,
        features,
      });

      if (isFavored) {
        selected.push(seedValue);
      }
    }

    rounds.push({
      id: `round-seeded-${String(r).padStart(2, "0")}`,
      cards,
      selected,
      status: "confirmed",
    });
  }

  return {
    schema: 1,
    generatorRevision: "v4-1",
    featureVersion: 1,
    target: 100,
    rounds,
  };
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

async function waitForReviewCards(page: Page): Promise<string[]> {
  const cards = page.locator("button.flag-review-card");
  await expect(cards).toHaveCount(9, { timeout: 20_000 });
  for (let i = 0; i < 9; i++) {
    await expect(cards.nth(i).locator("img.flag-review-card-image")).toBeVisible();
  }
  return await cards.evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-seed") ?? ""),
  );
}

test.describe("Flag review mode", () => {
  test("toggles selections by click and keyboard, restores draft across leave/reload, and confirms empty round", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await clearReviewStorage(page);
    await page.reload();

    await page.getByRole("button", { name: /rate flags/i }).click();
    await expect(
      page.getByText(/select the flags you would keep or download/i),
    ).toBeVisible();

    const firstRoundSeeds = await waitForReviewCards(page);
    expect(new Set(firstRoundSeeds).size).toBe(9);

    // Verify grid layout, identical 3:2 card geometry, touch targets, and zero horizontal overflow.
    const layout = await page.evaluate(() => {
      const cards = Array.from(
        document.querySelectorAll("button.flag-review-card"),
      );
      const cardRects = cards.map((el) => el.getBoundingClientRect());
      const mediaRects = cards.map((el) =>
        el.querySelector(".flag-review-card-media")!.getBoundingClientRect(),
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
        uniqueCols: new Set(cardRects.map((r) => Math.round(r.left))).size,
        uniqueRows: new Set(cardRects.map((r) => Math.round(r.top))).size,
        widths: mediaRects.map((r) => r.width),
        heights: mediaRects.map((r) => r.height),
        smallButtons,
      };
    });

    expect(layout.docOverflow).toBeLessThanOrEqual(1);
    expect(layout.smallButtons).toEqual([]);
    if (layout.viewportWidth >= 768) {
      expect(layout.uniqueCols).toBe(3);
      expect(layout.uniqueRows).toBe(3);
    }
    const maxWidthDiff =
      Math.max(...layout.widths) - Math.min(...layout.widths);
    const maxHeightDiff =
      Math.max(...layout.heights) - Math.min(...layout.heights);
    expect(maxWidthDiff).toBeLessThanOrEqual(2);
    expect(maxHeightDiff).toBeLessThanOrEqual(2);
    for (let i = 0; i < 9; i++) {
      expect(Math.abs(layout.widths[i] / layout.heights[i] - 1.5)).toBeLessThan(
        0.05,
      );
    }

    const cards = page.locator("button.flag-review-card");

    // Toggle card 0 via click
    await cards.nth(0).click();
    await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "true");

    // Toggle card 2 via keyboard Space
    await cards.nth(2).focus();
    await page.keyboard.press("Space");
    await expect(cards.nth(2)).toHaveAttribute("aria-pressed", "true");

    // Toggle card 4 via keyboard Enter, then toggle off via Enter
    await cards.nth(4).focus();
    await page.keyboard.press("Enter");
    await expect(cards.nth(4)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    await expect(cards.nth(4)).toHaveAttribute("aria-pressed", "false");

    // Capture full-window desktop screenshot of 3x3 review grid with selections
    if (testInfo.project.name === "chromium") {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, "flag-review-grid.png"),
        fullPage: true,
      });
    }

    // Leave review mode and return -> exact same 9 cards and selections restored
    await page.getByRole("button", { name: /back to generator/i }).click();
    await expect(page.getByRole("button", { name: /rate flags/i })).toBeVisible();
    await page.getByRole("button", { name: /rate flags/i }).click();

    const afterReturnSeeds = await waitForReviewCards(page);
    expect(afterReturnSeeds).toEqual(firstRoundSeeds);
    await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(cards.nth(2)).toHaveAttribute("aria-pressed", "true");
    await expect(cards.nth(1)).toHaveAttribute("aria-pressed", "false");

    // Full page reload -> exact same open draft grid and selections restored from IndexedDB
    await page.reload();
    await page.getByRole("button", { name: /rate flags/i }).click();
    const afterReloadSeeds = await waitForReviewCards(page);
    expect(afterReloadSeeds).toEqual(firstRoundSeeds);
    await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(cards.nth(2)).toHaveAttribute("aria-pressed", "true");

    // Unselect both cards to test confirming an empty round (0 selected)
    await cards.nth(0).click();
    await cards.nth(2).click();
    await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "false");
    await expect(cards.nth(2)).toHaveAttribute("aria-pressed", "false");

    await page.getByRole("button", { name: /keep none/i }).click();

    // Advances to a fresh round of 9 distinct seeds
    await expect
      .poll(async () => {
        const count = await cards.count();
        if (count !== 9) return "";
        return (await cards.nth(0).getAttribute("data-seed")) ?? "";
      }, { timeout: 20_000 })
      .not.toBe(firstRoundSeeds[0]);

    const secondRoundSeeds = await waitForReviewCards(page);
    expect(new Set(secondRoundSeeds).size).toBe(9);
    for (const seed of secondRoundSeeds) {
      expect(firstRoundSeeds).not.toContain(seed);
    }
    await expect(page.getByText(/1 round completed/i)).toBeVisible();
  });

  test("fits a partial review, recommends immediately and remembers an explicit opt-out", async ({ page }) => {
    await page.goto("/");
    const session = buildSeededSessionNearTarget();
    await seedReviewSessionInIndexedDB(page, { ...session, rounds: session.rounds.slice(0, 5) });
    await page.reload();

    const headerToggle = page.getByRole("button", { name: /recommended:/i });
    await expect(headerToggle).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Rate Flags" }).click();
    await expect(page.getByText("20 / 100")).toBeVisible();
    await waitForReviewCards(page);
    await page.getByRole("button", { name: "View preference results" }).click();
    const results = page.getByRole("region", { name: "Personal flag preference results" });
    await expect(results.getByText("100.0%", { exact: true })).toBeVisible();
    await expect(results.getByRole("button", { name: "Download JSON" })).toBeEnabled();
    await results.getByRole("button", { name: /recommended generate/i }).click();
    await page.reload();
    await expect(headerToggle).toHaveAttribute("aria-pressed", "false");
  });

  test("crossing 100 approvals counts full last round, shows results, toggles recommendations, continues rating, and exports JSON", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await clearReviewStorage(page);
    await seedReviewSessionInIndexedDB(page, buildSeededSessionNearTarget());
    await page.reload();

    await page.getByRole("button", { name: /rate flags/i }).click();
    await expect(page.getByText("96 / 100")).toBeVisible();

    const finalRoundSeeds = await waitForReviewCards(page);
    expect(finalRoundSeeds).toHaveLength(9);

    // Select 6 flags so 96 + 6 = 102 (verifies full last round is counted past 100)
    const cards = page.locator("button.flag-review-card");
    for (let i = 0; i < 6; i++) {
      await cards.nth(i).click();
    }

    await page.getByRole("button", { name: /save picks/i }).click();

    // Personal results panel appears with full count (102), accuracy, and comparable rounds (25)
    const resultsPanel = page.getByRole("region", {
      name: /personal flag preference results/i,
    });
    await expect(resultsPanel).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("102 / 100")).toBeVisible();
    await expect(resultsPanel.getByText("25")).toBeVisible();
    await expect(resultsPanel.getByText(/vs 50\.0% random baseline/i)).toBeVisible();

    // A validated profile is on by default and the user can opt out.
    const prefToggle = resultsPanel.getByRole("button", {
      name: /recommended generate/i,
    });
    await expect(prefToggle).toBeEnabled();
    await expect(prefToggle).toHaveAttribute("aria-pressed", "true");
    await prefToggle.click();
    await expect(prefToggle).toHaveAttribute("aria-pressed", "false");
    await prefToggle.click();
    await expect(prefToggle).toHaveAttribute("aria-pressed", "true");

    // Capture full-window desktop screenshot of personal results panel
    if (testInfo.project.name === "chromium") {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, "flag-review-results.png"),
        fullPage: true,
      });
    }

    // Download JSON and verify it matches ReviewSession schema
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      resultsPanel.getByRole("button", { name: /download json/i }).click(),
    ]);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const exported = JSON.parse(fs.readFileSync(filePath!, "utf8")) as ReviewSession;
    expect(exported.schema).toBe(1);
    expect(exported.featureVersion).toBe(1);
    expect(exported.target).toBe(100);
    expect(exported.rounds).toHaveLength(25);
    const uniqueApproved = new Set(
      exported.rounds
        .filter((r) => r.status === "confirmed")
        .flatMap((r) => r.selected),
    );
    expect(uniqueApproved.size).toBe(102);

    // Continue rating draws another round of 9
    await resultsPanel.getByRole("button", { name: /continue rating/i }).click();
    const bonusRoundSeeds = await waitForReviewCards(page);
    expect(bonusRoundSeeds).toHaveLength(9);

    // Return to generator and verify Recommended toggle is active
    await page.getByRole("button", { name: /back to generator/i }).click();
    const headerToggle = page.getByRole("button", { name: /recommended:/i });
    await expect(headerToggle).toBeVisible();
    await expect(headerToggle).toHaveAttribute("aria-pressed", "true");
  });
});
