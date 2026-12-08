import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { motifCatalog } from "../src/flags/symbols.ts";

test("marks catalog symbols, restores the list and exports stable IDs", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Symbols", exact: true }).click();
  const cards = page.locator(".symbol-card");
  await expect(cards).toHaveCount(Object.keys(motifCatalog).length);
  await expect(cards.locator("svg")).toHaveCount(Object.keys(motifCatalog).length);

  const first = page.getByRole("checkbox", { name: /#001/ });
  await first.focus();
  await page.keyboard.press("Space");
  await page.reload();
  await expect(first).toBeChecked();
  await page.getByLabel("Show marked only").check();
  await expect(cards).toHaveCount(1);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download list" }).click();
  const file = await (await download).path();
  const [id, motif] = Object.entries(motifCatalog)[0];
  expect(JSON.parse(await readFile(file!, "utf8"))).toEqual({
    markedForRemoval: [{ number: 1, id, label: motif.label }],
  });
  await first.click();
  await expect(cards).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download list" })).toBeDisabled();
});
