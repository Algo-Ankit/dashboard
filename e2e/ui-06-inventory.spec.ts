import { EventEmitter, once } from "node:events";
import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { schemes, viewports } from "./helpers.js";
import { expect, test, type TestApp } from "./support/app.js";
import { addStock, clearShop, openInventory } from "./support/stock.js";

const list = (page: Page) => page.getByRole("region", { name: "Inventory list" });
const panel = (page: Page) => page.getByRole("complementary", { name: "Variant stock" });
const heading = (page: Page) => page.getByRole("heading", { level: 1 });

function fill(app: TestApp) {
  const sample = clearShop(app);
  const add = (stock: Parameters<typeof addStock>[2]) => addStock(app, sample, stock);
  add({ title: "Cotton Tote Bag", tracked: false });
  add({ title: "Nehru Jacket", variant: "M", onHand: 9 });
  add({ title: "Handloom Kurta", variant: "S", onHand: 8, reserved: 2, sold: 14 });
  add({ title: "Linen Camp Shirt", variant: "M", onHand: 5, reserved: 2, sold: 21, packed: false });
  add({ title: "Heavyweight Tee", variant: "L", onHand: 40, reserved: 1, sold: 7 });
}

test.describe("on a PC", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("lists what runs out first, with no sales and untracked last", async ({ page, app }) => {
    fill(app);
    await openInventory(page);
    await expect(heading(page)).toHaveText("2 variants run out within 5 days");
    await expect(page.getByText("4 variants tracked · Only On hand is editable")).toBeVisible();
    const rows = list(page).getByRole("row");
    await expect(rows).toHaveCount(6);
    const expected = [
      ["Linen Camp Shirt · M", "SKU-LINEN-CAMP-SHIRT", "5", "2", "3", "3", "1 day"],
      ["Handloom Kurta · S", "SKU-HANDLOOM-KURTA", "8", "2", "6", "2", "3 days"],
      ["Heavyweight Tee · L", "SKU-HEAVYWEIGHT-TEE", "40", "1", "39", "1", "39 days"],
      ["Nehru Jacket · M", "SKU-NEHRU-JACKET", "9", "0", "9", "0", "No recent sales"],
      [
        "Cotton Tote Bag · Standard",
        "SKU-COTTON-TOTE-BAG",
        "Not tracked",
        "—",
        "Not tracked",
        "—",
        "Not tracked",
      ],
    ];
    for (const [index, cells] of expected.entries()) {
      await expect(rows.nth(index + 1).getByRole("cell")).toHaveText(["", ...cells]);
    }
  });

  test("keeps the panel on one variant when the order changes", async ({ page, app }) => {
    fill(app);
    await openInventory(page);
    await expect(panel(page)).toContainText("Linen Camp Shirt · M");
    await panel(page).getByLabel("Add or remove").fill("500");
    await panel(page).getByRole("button", { name: "Save" }).click();
    await expect(list(page).getByRole("row").nth(1)).toContainText("Handloom Kurta");
    await expect(panel(page)).toContainText("Linen Camp Shirt · M");
  });
});

test.describe("on a small PC", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("fits every column without cutting words", async ({ page, app }) => {
    const sample = clearShop(app);
    addStock(app, sample, {
      title: "Handwoven Kanjivaram Silk Saree With Temple Border",
      variant: "Peacock Green",
      onHand: 1_000_000,
      reserved: 120_000,
      sold: 90,
    });
    addStock(app, sample, { title: "Tote", tracked: false });
    addStock(app, sample, { title: "Jacket", onHand: 9 });
    await openInventory(page);
    await expect(list(page).getByRole("row")).toHaveCount(4);
    const cut = await list(page).evaluate((section) => {
      const words = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      const broken: string[] = [];
      while (words.nextNode()) {
        const text = words.currentNode.textContent ?? "";
        for (const match of text.matchAll(/[\p{L}\d,]+/gu)) {
          range.setStart(words.currentNode, match.index);
          range.setEnd(words.currentNode, match.index + match[0].length);
          if (range.getClientRects().length > 1) broken.push(match[0]);
        }
      }
      const table = section.querySelector("table");
      return { broken, over: (table?.scrollWidth ?? 0) - section.clientWidth };
    });
    expect(cut.broken).toEqual([]);
    expect(cut.over).toBeLessThanOrEqual(0);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const way of ["Close", "Back"]) {
    test(`${way} returns to the same row`, async ({ page, app }) => {
      const sample = clearShop(app);
      for (let index = 10; index < 40; index += 1) {
        addStock(app, sample, { title: `Shirt ${String(index)}`, onHand: 5 });
      }
      await openInventory(page);
      const row = list(page).getByRole("link", { name: /^Shirt 22/ });
      await row.click();
      await expect(panel(page)).toBeInViewport();
      await expect(panel(page)).toContainText("Shirt 22");
      if (way === "Close") await panel(page).getByRole("button", { name: "Close" }).click();
      else await page.goBack();
      await expect(panel(page)).toHaveCount(0);
      await expect(row).toBeFocused();
      await expect(row).toBeInViewport();
    });
  }
});

test("shows loading, then an error that Retry clears", async ({ page, app }) => {
  fill(app);
  await page.goto("/dashboard/inventory");
  const gate = new EventEmitter();
  await page.route(
    "**/api/dashboard/inventory",
    async (route) => {
      await once(gate, "open");
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByLabel("Email").fill("first@fake.test");
  await page.getByLabel("Password").fill("fake-owner");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(list(page)).toContainText("Loading inventory");
  gate.emit("open");
  await expect(list(page).getByRole("alert")).toContainText("Could not load inventory");
  await list(page).getByRole("button", { name: "Retry" }).click();
  await expect(list(page)).toContainText("Linen Camp Shirt");
});

test("says when there is nothing to count", async ({ page, app }) => {
  clearShop(app);
  await openInventory(page);
  await expect(list(page)).toContainText("No inventory items yet");
  await expect(heading(page)).toHaveText("Inventory");
});

test("does not guess while sales are still being counted", async ({ page, app }) => {
  fill(app);
  await page.route("**/api/dashboard/inventory", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: Record<string, unknown>[] };
    const items = body.items.map((item) => ({ ...item, units_7d: null, sold_not_packed: null }));
    await route.fulfill({ response, json: { ...body, items } });
  });
  await openInventory(page);
  await expect(heading(page)).toHaveText("Inventory");
  await expect(page.getByText("Still counting your orders")).toBeVisible();
  await expect(list(page)).toContainText("Still counting");
  await expect(list(page)).not.toContainText("No recent sales");
});

test("a variant that is gone says so", async ({ page, app }) => {
  fill(app);
  await page.goto(`/dashboard/inventory?item=${"0".repeat(24)}.gone`);
  await page.getByLabel("Email").fill("first@fake.test");
  await page.getByLabel("Password").fill("fake-owner");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(panel(page)).toContainText("This variant is no longer in your inventory");
});

for (const viewport of viewports) {
  for (const scheme of schemes) {
    test.describe(`inventory at ${viewport.name}px, ${scheme}`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: scheme,
      });

      test("is accessible and is screenshotted", async ({ page, app }) => {
        fill(app);
        await openInventory(page);
        await list(page)
          .getByRole("link", { name: /^Linen/ })
          .click();
        await panel(page).getByLabel("Add or remove").fill("20");
        await expect(panel(page)).toContainText("New Available: 23");
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        await page.evaluate(() => {
          window.scrollTo(0, 0);
        });
        await page.screenshot({
          path: `test-results/screenshots/ui-06/inventory-${viewport.name}-${scheme}.png`,
          fullPage: true,
        });
      });
    });
  }
}
