import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { schemes, viewports } from "./helpers.js";
import { addOrder, customer, expect, shopOf, signIn, test, type TestApp } from "./support/app.js";

async function open(page: Page, address = "/dashboard/orders"): Promise<void> {
  await page.goto(address);
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const list = (page: Page) => page.getByRole("region", { name: "Orders list" });
const detail = (page: Page, number: number) =>
  page.getByRole("region", { name: `Order #${String(number)}` });
const tabs = (page: Page) => page.getByRole("navigation", { name: "Order status" });
const orderLink = (page: Page, number: number) =>
  list(page).getByRole("link", { name: `#${String(number)}`, exact: true });
const search = (page: Page) => page.getByRole("searchbox", { name: /Search by order number/ });

async function find(page: Page, text: string): Promise<void> {
  await search(page).fill(text);
  await search(page).press("Enter");
}

function clear(app: TestApp): void {
  shopOf(app).orders.clear();
  shopOf(app).refunds.clear();
}

for (const width of [1440, 390]) {
  test.describe(`at ${String(width)}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("counts and lists what is waiting, late and held", async ({ page }) => {
      await open(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 to pack, 1 is late");
      await expect(list(page)).toContainText("#1001");
      await expect(list(page)).toContainText("25h 00m");
      await expect(list(page)).toContainText("Late");
      await expect(list(page)).toContainText("Ready to pack in 20 min");
      await expect(list(page)).toContainText("Sample customer");
      await expect(list(page)).toContainText("Pune");
    });
  });
}

test("the tab is in the address, the search text is not", async ({ page }) => {
  await open(page);
  await tabs(page).getByRole("link", { name: "Cancelled" }).click();
  await expect(page).toHaveURL(/tab=cancelled/);
  await expect(orderLink(page, 1003)).toBeVisible();
  await page.reload();
  await expect(tabs(page).getByRole("link", { name: "Cancelled" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await tabs(page).getByRole("link", { name: "All" }).click();
  await find(page, "+91 90000-00001");
  await expect(orderLink(page, 1001)).toBeVisible();
  expect(page.url()).not.toContain("9000");
});

test("searches by number, explains letters without asking, and says when nothing matches", async ({
  page,
}) => {
  await open(page, "/dashboard/orders?tab=all");
  await expect(orderLink(page, 1001)).toBeVisible();
  let searches = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/orders/search")) searches += 1;
  });
  await find(page, "Meera");
  await expect(page.getByRole("alert")).toHaveText("Search by order number or full phone number.");
  expect(searches).toBe(0);
  await find(page, "#1002");
  await expect(orderLink(page, 1002)).toBeVisible();
  await expect(orderLink(page, 1001)).toHaveCount(0);
  await find(page, "5555");
  await expect(list(page)).toContainText("No orders match that search");
});

test("an empty store says there are no orders yet, not that nothing matched", async ({
  page,
  app,
}) => {
  clear(app);
  await open(page, "/dashboard/orders?tab=all");
  await expect(list(page)).toContainText("No orders yet");
  await tabs(page).getByRole("link", { name: "To pack" }).click();
  await expect(list(page)).toContainText("Nothing to pack");
});

test("loads more without repeats or gaps", async ({ page, app }) => {
  clear(app);
  for (let number = 3000; number < 3025; number += 1) {
    addOrder(app, number, { hours: 2, minutes: 3025 - number });
  }
  await open(page);
  const rows = list(page).getByRole("link", { name: /^#30/ });
  await expect(rows).toHaveCount(20);
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(rows).toHaveCount(25);
  expect(new Set(await rows.allTextContents()).size).toBe(25);
  await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
});

test("waiting time and the hold move by themselves, whatever the device clock says", async ({
  page,
  app,
}) => {
  clear(app);
  addOrder(app, 3001, { minutes: 29 });
  await page.clock.install({ time: new Date("2031-05-05T00:00:00Z") });
  await open(page);
  await expect(list(page)).toContainText("Ready to pack in 1 min");
  app.advance(61_000);
  await page.clock.runFor(61_000);
  await expect(list(page)).toContainText("30m");
  await expect(list(page)).not.toContainText("Ready to pack");
});

test("shows the full order", async ({ page }) => {
  await open(page);
  await orderLink(page, 1001).click();
  await expect(page).toHaveURL(/order=/);
  const order = detail(page, 1001);
  for (const text of [
    "Late, waiting 25h 00m",
    "Items",
    "SKU",
    "Subtotal",
    "Delivery",
    "Includes tax",
    "Payment ID",
    "+91 90000 00001",
    "Sample address, Pune, Maharashtra · 411001",
    "Order placed",
    "Payment verified",
  ]) {
    await expect(order).toContainText(text);
  }
  await expect(order).not.toContainText(/UPI|card/i);
  await page.reload();
  await expect(detail(page, 1001)).toBeVisible();
  await detail(page, 1001).getByRole("button", { name: "Close" }).click();
  await expect(page).not.toHaveURL(/order=/);
});

test("copes with a customer without name or phone and a broken photo", async ({ page, app }) => {
  clear(app);
  addOrder(app, 3001, { hours: 1 }, (order) => {
    customer(order, null, "Kochi");
    order.customer.phone = null;
    for (const line of order.lines) {
      line.image = { url: "https://images.invalid/none.png", alt_text: null };
    }
  });
  await page.route("https://images.invalid/**", (route) => route.abort());
  await open(page);
  await expect(list(page)).toContainText("No name");
  await expect(list(page).getByRole("img", { name: "No photo" })).toBeVisible();
});

test("says so while the city is still being counted", async ({ page }) => {
  await page.route("**/api/dashboard/orders/search", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: Record<string, unknown>[] };
    body.items = body.items.map((item) => ({
      ...item,
      city: null,
      first_item: null,
      line_count: null,
    }));
    await route.fulfill({ response, json: body });
  });
  await open(page);
  await expect(list(page)).toContainText("Still counting");
});

test("shows an error with Retry for a wrong answer, never part of a list", async ({ page }) => {
  let broken = true;
  await page.route("**/api/dashboard/orders/search", (route) =>
    broken ? route.fulfill({ json: { items: [{ nonsense: true }] } }) : route.continue(),
  );
  await open(page);
  await expect(list(page).getByRole("alert")).toContainText("We could not load your orders");
  await expect(list(page)).not.toContainText("#1001");
  broken = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(orderLink(page, 1001)).toBeVisible();
});

test("lists refunds: orders to refund and payments to return", async ({ page }) => {
  await open(page, "/dashboard/orders?tab=refunds");
  await expect(list(page)).toContainText("#1003");
  await expect(list(page)).toContainText("Paid too late");
});

test("does not repeat the recipient when the customer receives it", async ({ page, app }) => {
  clear(app);
  addOrder(app, 3001, { hours: 1 });
  addOrder(app, 3002, { hours: 2 }, (order) => {
    order.shipping_address.full_name = "Gift Receiver";
  });
  await open(page);
  await orderLink(page, 3001).click();
  await expect(detail(page, 3001).getByText("+91 90000 00001")).toHaveCount(1);
  await orderLink(page, 3002).click();
  await expect(detail(page, 3002)).toContainText("Deliver to Gift Receiver");
});

test("keeps an open order on screen when it leaves the tab", async ({ page, app }) => {
  clear(app);
  const order = addOrder(app, 3001, { hours: 1 });
  await page.clock.install();
  await open(page);
  await orderLink(page, 3001).click();
  await expect(detail(page, 3001)).toContainText("Waiting 1h 00m");
  order.fulfillment_status = "shipped";
  order.tracking = { courier_partner: "Delhivery", awb_number: "AWB1", tracking_url: null };
  app.advance(61_000);
  await page.clock.runFor(61_000);
  await expect(list(page)).toContainText("Nothing to pack");
  await expect(detail(page, 3001)).toContainText("Delhivery · AWB1");
});

test("says when an order in the address is not this store's", async ({ page, app }) => {
  const other = [...shopOf(app, "second@fake.test").orders.keys()][0] ?? "";
  await open(page, `/dashboard/orders?order=${other}`);
  await expect(page.getByRole("region", { name: "Order", exact: true })).toContainText(
    "This order was not found",
  );
});

for (const viewport of viewports) {
  for (const scheme of schemes) {
    test.describe(`orders at ${viewport.name}px, ${scheme}`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: scheme,
      });

      test("fits, is accessible and is screenshotted", async ({ page, app }) => {
        const people: [string, string, number][] = [
          ["Aarav Kulkarni", "Pune", 29],
          ["Meera Nair", "Kochi", 26],
          ["Rohan Deshmukh", "Mumbai", 19],
          ["Ananya Iyer", "Bengaluru", 9],
        ];
        clear(app);
        people.forEach(([name, city, hours], index) =>
          addOrder(app, 4821 + index, { hours, minutes: 10 }, (order) => {
            customer(order, name, city);
          }),
        );
        await open(page);
        await orderLink(page, 4821).click();
        await expect(detail(page, 4821)).toContainText("Payment verified");
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        await page.evaluate(() => {
          window.scrollTo(0, 0);
        });
        await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
        await page.screenshot({
          path: `test-results/screenshots/ui-08/orders-${viewport.name}-${scheme}.png`,
        });
      });
    });
  }
}
