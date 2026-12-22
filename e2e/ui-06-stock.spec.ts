import type { Page } from "@playwright/test";
import { expect, shopOf, test, type TestApp } from "./support/app.js";
import { addStock, clearShop, openInventory, setOnHand, stockOf } from "./support/stock.js";

test.use({ viewport: { width: 1440, height: 900 } });

const panel = (page: Page) => page.getByRole("complementary", { name: "Variant stock" });
const field = (page: Page) => panel(page).getByRole("textbox");
const save = (page: Page) => panel(page).getByRole("button", { name: "Save" });
const undo = (page: Page) => page.getByRole("button", { name: "Undo" });
const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

function kurta(app: TestApp, stock: Partial<Parameters<typeof addStock>[2]> = {}) {
  return addStock(app, clearShop(app), { title: "Kurta", onHand: 12, reserved: 2, ...stock });
}

function bump(app: TestApp, id: string): void {
  const { products } = shopOf(app);
  const product = products.get(id);
  if (product) products.set(id, { ...product, version: product.version + 1 });
}

function writes(page: Page): unknown[] {
  const seen: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") seen.push(request.postDataJSON());
  });
  return seen;
}

async function type(page: Page, mode: "Add / remove" | "Set to", value: string): Promise<void> {
  await panel(page).getByRole("radio", { name: mode }).check();
  await field(page).fill(value);
}

test("adds by default, shows the new Available and saves once", async ({ page, app }) => {
  const product = kurta(app);
  await openInventory(page);
  const seen = writes(page);
  await expect(panel(page).getByRole("radio", { name: "Add / remove" })).toBeChecked();
  await field(page).fill("5");
  await expect(panel(page)).toContainText("New Available: 15");
  expect(seen).toEqual([]);
  await save(page).dblclick();
  await expect(page.getByText("Kurta · Standard: On hand changed from 12 to 17.")).toBeVisible();
  await expect(field(page)).toHaveValue("");
  await expect(row(page, "Kurta")).toContainText("17");
  expect(stockOf(app, product)).toMatchObject({ on_hand: 17, available: 15 });
  expect(seen).toEqual([{ expected_version: 1, delta: 5 }]);
});

test("sets a count and leaves out what is sold but not packed", async ({ page, app }) => {
  const product = kurta(app, { sold: 3, packed: false });
  await openInventory(page);
  await expect(panel(page)).toContainText("3 sold, not yet packed. Leave these out of your count.");
  await type(page, "Set to", "9");
  await expect(panel(page)).toContainText("New Available: 7");
  await field(page).press("Enter");
  await expect(page.getByText("On hand changed from 12 to 9.")).toBeVisible();
  expect(stockOf(app, product).on_hand).toBe(9);
});

test("refuses counts that cannot be right without asking the server", async ({ page, app }) => {
  kurta(app);
  await openInventory(page);
  const seen = writes(page);
  const cases = [
    ["Add / remove", "1.5", "whole number"],
    ["Add / remove", "0", "how many to add or remove"],
    ["Add / remove", "-11", "cannot go below 2"],
    ["Set to", "10,00,001", "up to 10,00,000"],
    ["Set to", "1", "cannot go below 2"],
    ["Set to", "", "whole number"],
  ] as const;
  for (const [mode, value, problem] of cases) {
    await type(page, mode, value);
    await save(page).click();
    await expect(panel(page).getByRole("alert")).toContainText(problem);
    await expect(field(page)).toBeFocused();
  }
  expect(seen).toEqual([]);
});

test("a sale while typing shows the new number and keeps the typed one", async ({ page, app }) => {
  const product = kurta(app);
  await openInventory(page);
  await type(page, "Set to", "9");
  setOnHand(app, product, 11);
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("On hand changed while you were");
  await expect(panel(page)).toContainText("On hand: 11");
  await expect(field(page)).toHaveValue("9");
  expect(stockOf(app, product).on_hand).toBe(11);
  await save(page).click();
  await expect(page.getByText("On hand changed from 11 to 9.")).toBeVisible();
});

test("a refresh while typing does not hide a sale", async ({ page, app }) => {
  const product = kurta(app);
  await page.clock.install();
  await openInventory(page);
  await type(page, "Set to", "9");
  setOnHand(app, product, 11);
  await page.clock.fastForward(61_000);
  await expect(panel(page)).toContainText("On hand: 11");
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("On hand changed while you were");
  await expect(field(page)).toHaveValue("9");
  expect(stockOf(app, product).on_hand).toBe(11);
});

test("stock reserved while typing is refused and explained", async ({ page, app }) => {
  const product = kurta(app);
  await openInventory(page);
  await type(page, "Add / remove", "-8");
  stockOf(app, product).reserved = 6;
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("fewer than are reserved");
  await expect(panel(page)).toContainText("Reserved: 6");
  await expect(field(page)).toHaveValue("-8");
});

test("a product edited elsewhere can be saved after a look", async ({ page, app }) => {
  const product = kurta(app);
  await openInventory(page);
  await field(page).fill("5");
  bump(app, product.id);
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("changed somewhere else");
  await expect(field(page)).toHaveValue("5");
  await save(page).click();
  await expect(page.getByText("On hand changed from 12 to 17.")).toBeVisible();
});

test("an archived product leaves the list", async ({ page, app }) => {
  const product = kurta(app);
  await openInventory(page);
  await field(page).fill("5");
  const stored = shopOf(app).products.get(product.id);
  if (stored) Object.assign(stored, { status: "archived", is_deleted: true });
  await save(page).click();
  await expect(panel(page)).toContainText("This variant is no longer in your inventory");
});

test("a suspended store cannot change stock", async ({ page }) => {
  await openInventory(page, "suspended@fake.test");
  await field(page).fill("5");
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("Your store is suspended");
});

for (const [code, text] of [
  ["RATE_LIMITED", "Too many changes"],
  ["VALIDATION_ERROR", "not accepted"],
  ["BACKEND_ERROR", "Nothing changed. You can try again."],
] as const) {
  test(`${code} on save is explained`, async ({ page, app }) => {
    kurta(app);
    await openInventory(page);
    await page.route("**/api/dashboard/inventory/**", (route) =>
      route.fulfill({
        status: 502,
        json: { error: { code, message: "Request failed", details: null } },
      }),
    );
    await field(page).fill("5");
    await save(page).click();
    await expect(panel(page).getByRole("alert")).toContainText(text);
  });
}

test("a lost answer is checked, and the same addition is not left ready to repeat", async ({
  page,
  app,
}) => {
  const product = kurta(app);
  await openInventory(page);
  await page.route("**/api/dashboard/inventory/**", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await field(page).fill("5");
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("It has been updated");
  await expect(panel(page)).toContainText("On hand: 17");
  await expect(field(page)).toHaveValue("");
  expect(stockOf(app, product).on_hand).toBe(17);
});

test("a sale after a lost answer is still noticed", async ({ page, app }) => {
  const product = kurta(app);
  await page.clock.install();
  await openInventory(page);
  await type(page, "Set to", "9");
  await page.route("**/api/dashboard/inventory/**", (route) => route.abort(), { times: 1 });
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("Nothing changed");
  await expect(field(page)).toHaveValue("9");
  setOnHand(app, product, 11);
  await page.clock.fastForward(61_000);
  await expect(panel(page)).toContainText("On hand: 11");
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("On hand changed while you were");
  expect(stockOf(app, product).on_hand).toBe(11);
});

test("an untracked variant can be tracked with a count, and undone", async ({ page, app }) => {
  const product = kurta(app, { onHand: 0, reserved: 0, tracked: false });
  await openInventory(page);
  await expect(panel(page)).toContainText("Not tracked. Stock counts are not recorded");
  await field(page).fill("0");
  await panel(page).getByRole("button", { name: "Start tracking" }).click();
  await expect(page.getByText("Kurta · Standard is now tracked, with 0 on hand.")).toBeVisible();
  expect(stockOf(app, product)).toMatchObject({ track_inventory: true, on_hand: 0 });
  await undo(page).click();
  await expect(panel(page)).toContainText("Not tracked. Stock counts are not recorded");
  expect(stockOf(app, product).track_inventory).toBe(false);
});

test.describe("undo", () => {
  test("takes back each change of this visit, newest first", async ({ page, app }) => {
    const first = kurta(app);
    const second = addStock(app, first, { title: "Shawl", onHand: 4 });
    await openInventory(page);
    for (const name of ["Kurta", "Shawl"]) {
      await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
      await expect(panel(page)).toContainText(`${name} · Standard`);
      await field(page).fill("5");
      await save(page).click();
      await expect(page.getByText(`${name} · Standard: On hand changed`)).toBeVisible();
    }
    await undo(page).click();
    await expect(page.getByText("Kurta · Standard: On hand changed")).toBeVisible();
    await expect(row(page, "Shawl")).toContainText("4");
    expect(stockOf(app, second).on_hand).toBe(4);
    await undo(page).dblclick();
    await expect(undo(page)).toHaveCount(0);
    expect(stockOf(app, first).on_hand).toBe(12);
  });

  async function saved(page: Page): Promise<void> {
    await openInventory(page);
    await field(page).fill("5");
    await save(page).click();
    await expect(undo(page)).toBeVisible();
  }

  test("is refused after another change", async ({ page, app }) => {
    const product = kurta(app);
    await saved(page);
    bump(app, product.id);
    await undo(page).click();
    await expect(page.getByRole("alert")).toContainText("changed after that");
    await expect(undo(page)).toHaveCount(0);
    expect(stockOf(app, product).on_hand).toBe(17);
  });

  test("a refusal goes away with the next save", async ({ page, app }) => {
    const product = kurta(app);
    await saved(page);
    bump(app, product.id);
    await undo(page).click();
    await expect(page.getByRole("alert")).toContainText("changed after that");
    await field(page).fill("1");
    await save(page).click();
    await expect(page.getByText("On hand changed from 17 to 18.")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("twice says it was already undone", async ({ page, app }) => {
    const product = kurta(app);
    await saved(page);
    await page.route("**/api/dashboard/undo/**", async (route) => {
      await route.fetch();
      await route.continue();
    });
    await undo(page).click();
    await expect(page.getByRole("alert")).toContainText("already undone");
    await expect(row(page, "Kurta")).toContainText("12");
    expect(stockOf(app, product).on_hand).toBe(12);
  });

  test("with a lost answer says what really happened", async ({ page, app }) => {
    const product = kurta(app);
    await saved(page);
    await page.route("**/api/dashboard/undo/**", async (route) => {
      await route.fetch();
      await route.abort();
    });
    await undo(page).click();
    await expect(page.getByRole("alert")).toContainText("It has been updated");
    await expect(row(page, "Kurta")).toContainText("12");
    await expect(undo(page)).toHaveCount(0);
    expect(stockOf(app, product).on_hand).toBe(12);
  });

  test("below Reserved is refused and explained", async ({ page, app }) => {
    const product = kurta(app);
    await saved(page);
    stockOf(app, product).reserved = 15;
    await undo(page).click();
    await expect(page.getByRole("alert")).toContainText("fewer than are reserved");
    expect(stockOf(app, product).on_hand).toBe(17);
  });

  test("is only offered during this visit", async ({ page, app }) => {
    kurta(app);
    await saved(page);
    await page.reload();
    await expect(row(page, "Kurta")).toBeVisible();
    await expect(undo(page)).toHaveCount(0);
  });
});
