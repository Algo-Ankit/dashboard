import type { Locator, Page } from "@playwright/test";
import { addOrder, customer, expect, shopOf, signIn, test, type TestApp } from "./support/app.js";

async function open(page: Page, address = "/dashboard/orders"): Promise<void> {
  await page.goto(address);
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const list = (page: Page) => page.getByRole("region", { name: "Orders list" });

function lines(text: Locator): Promise<number> {
  return text.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
  });
}

function longTexts(app: TestApp): void {
  addOrder(app, 4001, { hours: 2 }, (order) => {
    customer(order, "Venkatanarasimharaju Subrahmanyeswara", "Thiruvananthapuram");
    const line = order.lines[0];
    if (line) line.title = "Handwoven Chanderi cotton silk saree with a broad zari border";
  });
}

for (const width of [1280, 1440]) {
  test(`long names do not break numbers, totals or payment at ${String(width)}px`, async ({
    page,
    app,
  }) => {
    longTexts(app);
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const row = list(page).getByRole("row").filter({ hasText: "#4001" });
    for (const text of ["#4001", "₹549", "Paid"]) {
      expect(await lines(row.getByText(text, { exact: true })), text).toBe(1);
    }
    for (const name of ["Order #", "Total", "Payment"]) {
      const head = list(page).getByRole("columnheader", { name, exact: true });
      expect(await lines(head), name).toBe(1);
    }
    const table = list(page).getByRole("table");
    const overflow = await table.evaluate(
      (element) => element.scrollWidth - (element.parentElement?.clientWidth ?? 0),
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("a failed background refresh keeps the list and what was typed", async ({ page }) => {
  await page.clock.install();
  await open(page, "/dashboard/orders?tab=refunds");
  await list(page).getByRole("button", { name: "Mark refunded" }).click();
  await list(page).getByLabel(/Note/).fill("sent by UPI");
  await page.route("**/api/dashboard/orders/search", (route) => route.abort());
  await page.clock.runFor(61_000);
  await expect(list(page)).toContainText("Could not refresh");
  await expect(list(page).getByLabel(/Note/)).toHaveValue("sent by UPI");
  await page.unroute("**/api/dashboard/orders/search");
  await list(page).getByRole("button", { name: "Retry" }).click();
  await expect(list(page)).not.toContainText("Could not refresh");
});

test("the hold does not jump back after loading more", async ({ page, app }) => {
  shopOf(app).orders.clear();
  for (let index = 0; index < 22; index += 1) {
    addOrder(app, 4100 + index, { hours: 2, minutes: index });
  }
  addOrder(app, 4200, { minutes: 10 }, (order) => {
    order.created_at = new Date(app.now() - 630_000).toISOString();
  });
  await page.clock.install();
  await open(page);
  const more = list(page).getByRole("button", { name: "Load more" });
  await expect(more).toBeVisible();
  await page.clock.runFor(55_000);
  app.advance(55_000);
  await more.click();
  await expect(list(page)).toContainText("Ready to pack in 19 min");
});

const emptyHints = {
  cancelled: "Orders you cancel show up here.",
  refunds: "Money you need to return shows up here.",
  shipped: "Orders you send show up here.",
  delivered: "Orders that reach the customer show up here.",
};

for (const [tab, hint] of Object.entries(emptyHints)) {
  test(`an empty ${tab} tab says what belongs there`, async ({ page, app }) => {
    shopOf(app).orders.clear();
    shopOf(app).refunds.clear();
    await open(page, `/dashboard/orders?tab=${tab}`);
    await expect(list(page)).toContainText(hint);
  });
}
