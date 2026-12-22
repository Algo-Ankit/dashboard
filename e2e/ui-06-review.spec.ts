import type { Page } from "@playwright/test";
import { expect, shopOf, test, type TestApp } from "./support/app.js";
import { addStock, clearShop, openInventory, setOnHand, stockOf } from "./support/stock.js";

const panel = (page: Page) => page.getByRole("complementary", { name: "Variant stock" });
const field = (page: Page) => panel(page).getByRole("textbox");
const save = (page: Page) => panel(page).getByRole("button", { name: "Save" });
const undo = (page: Page) => page.getByRole("button", { name: "Undo" });
const row = (page: Page, name: string) =>
  page.getByRole("region", { name: "Inventory list" }).getByRole("link", { name });

function kurta(app: TestApp, stock: Partial<Parameters<typeof addStock>[2]> = {}) {
  return addStock(app, clearShop(app), { title: "Kurta", onHand: 12, reserved: 2, ...stock });
}

function bump(app: TestApp, id: string): void {
  const { products } = shopOf(app);
  const product = products.get(id);
  if (product) products.set(id, { ...product, version: product.version + 1 });
}

async function loseAnswer(page: Page, path: string): Promise<void> {
  await page.route(
    path,
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
}

async function add(page: Page, name: string, value: string): Promise<void> {
  await row(page, name).click();
  await expect(panel(page)).toContainText(name);
  await field(page).fill(value);
  await save(page).click();
  await expect(page.getByText(`${name} · Standard: On hand changed`)).toBeVisible();
}

test.describe("on a PC", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const untracked = { onHand: 0, reserved: 0, tracked: false };

  test("a count whose answer was lost is never added on top", async ({ page, app }) => {
    const product = kurta(app, untracked);
    await openInventory(page);
    await loseAnswer(page, "**/api/dashboard/inventory/**");
    await field(page).fill("40");
    await panel(page).getByRole("button", { name: "Start tracking" }).click();
    await expect(panel(page)).toContainText("On hand: 40");
    await expect(panel(page).getByRole("radio", { name: "Set to" })).toBeChecked();
    await save(page).click();
    await expect(panel(page).getByRole("alert").last()).toContainText("already 40");
    expect(stockOf(app, product).on_hand).toBe(40);
  });

  test("a count typed before tracking began elsewhere stays a count", async ({ page, app }) => {
    const product = kurta(app, untracked);
    await page.clock.install();
    await openInventory(page);
    await field(page).fill("40");
    stockOf(app, product).track_inventory = true;
    setOnHand(app, product, 40);
    bump(app, product.id);
    await page.clock.fastForward(61_000);
    await expect(panel(page)).toContainText("On hand: 40");
    await save(page).click();
    await expect(panel(page).getByRole("alert")).toContainText("On hand changed while you were");
    expect(stockOf(app, product).on_hand).toBe(40);
  });

  test("an addition typed before tracking stopped is not kept as a count", async ({
    page,
    app,
  }) => {
    const product = kurta(app);
    await page.clock.install();
    await openInventory(page);
    await field(page).fill("5");
    stockOf(app, product).track_inventory = false;
    bump(app, product.id);
    await page.clock.fastForward(61_000);
    await expect(panel(page)).toContainText("Not tracked. Stock counts");
    await expect(field(page)).toHaveValue("");
  });

  test("Undo is not offered once the product changed elsewhere", async ({ page, app }) => {
    const product = kurta(app);
    await page.clock.install();
    await openInventory(page);
    await add(page, "Kurta", "5");
    await expect(undo(page)).toBeVisible();
    bump(app, product.id);
    await page.clock.fastForward(61_000);
    await expect(undo(page)).toHaveCount(0);
  });

  test("Check again looks at the change that was being undone", async ({ page, app }) => {
    const first = kurta(app);
    addStock(app, first, { title: "Shawl", onHand: 4 });
    await openInventory(page);
    await add(page, "Kurta", "5");
    await loseAnswer(page, "**/api/dashboard/undo/**");
    const list = "**/api/dashboard/inventory";
    await page.route(list, (route) => route.abort());
    await undo(page).click();
    await expect(page.getByRole("button", { name: "Check again" })).toBeVisible();
    await page.unroute(list);
    await row(page, "Shawl").click();
    await field(page).fill("1");
    await save(page).click();
    await expect(panel(page)).toContainText("On hand: 5");
    await page.getByRole("button", { name: "Check again" }).click();
    await expect(page.getByRole("alert")).toContainText("It has been updated");
    expect(stockOf(app, first).on_hand).toBe(12);
  });

  test("undoing by keyboard says so and keeps focus", async ({ page, app }) => {
    kurta(app);
    await openInventory(page);
    await add(page, "Kurta", "5");
    await undo(page).focus();
    await page.keyboard.press("Enter");
    const done = page.getByText("The change to Kurta · Standard was undone.");
    await expect(done).toBeVisible();
    await expect(undo(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
    await add(page, "Kurta", "1");
    await expect(done).toHaveCount(0);
  });

  test("an old message does not come back with the variant", async ({ page, app }) => {
    const product = kurta(app);
    addStock(app, product, { title: "Shawl", onHand: 4 });
    await openInventory(page);
    await row(page, "Kurta").click();
    await panel(page).getByRole("radio", { name: "Set to" }).check();
    await field(page).fill("9");
    setOnHand(app, product, 11);
    await save(page).click();
    await expect(panel(page).getByRole("alert")).toContainText("On hand changed");
    await row(page, "Shawl").click();
    await expect(panel(page)).toContainText("Shawl");
    await row(page, "Kurta").click();
    await expect(panel(page)).toContainText("On hand: 11");
    await expect(panel(page).getByRole("alert")).toHaveCount(0);
  });

  test("a refused undo is not shown again after leaving", async ({ page, app }) => {
    const product = kurta(app);
    await openInventory(page);
    await add(page, "Kurta", "5");
    stockOf(app, product).reserved = 15;
    await undo(page).click();
    await expect(page.getByRole("alert")).toContainText("fewer than are reserved");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await nav.getByRole("link", { name: /^Orders/ }).click();
    await expect(page.getByRole("region", { name: "Orders list" })).toBeVisible();
    await nav.getByRole("link", { name: "Inventory" }).click();
    await expect(undo(page)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});

test.describe("on a phone with a long list", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the result and Undo are in view, and focus follows the choice", async ({ page, app }) => {
    const sample = clearShop(app);
    for (let index = 10; index < 40; index += 1) {
      addStock(app, sample, { title: `Shirt ${String(index)}`, onHand: 5 });
    }
    await openInventory(page);
    await row(page, "Shirt 22").focus();
    await page.keyboard.press("Enter");
    await expect(panel(page)).toBeFocused();
    await field(page).fill("5");
    await save(page).click();
    await expect(page.getByText("On hand changed from 5 to 10.")).toBeInViewport();
    await expect(undo(page)).toHaveCount(1);
    await expect(undo(page)).toBeInViewport();
    await page.screenshot({ path: "test-results/screenshots/ui-06/undo-390-light.png" });
    await undo(page).click();
    await expect(page.getByText("The change to Shirt 22 · Standard was undone.")).toBeInViewport();
  });
});
