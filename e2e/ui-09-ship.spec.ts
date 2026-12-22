import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { Order } from "../dev/fake-backend/orders-data.ts";
import { schemes, viewports } from "./helpers.js";
import { addOrder, expect, shopOf, signIn, test, type TestApp } from "./support/app.js";

function only(app: TestApp, age = { hours: 2 }, change?: (order: Order) => void): Order {
  shopOf(app).orders.clear();
  return addOrder(app, 3001, age, change);
}

async function open(page: Page, order: Order, email?: string): Promise<void> {
  await page.goto(`/dashboard/orders?tab=all&order=${order.order_id}`);
  await signIn(page, email);
  await expect(panel(page)).toBeVisible();
}

const panel = (page: Page) => page.getByRole("region", { name: "Shipment" });
const detail = (page: Page) => page.getByRole("region", { name: "Order #3001" });
const button = (page: Page, name: string) => panel(page).getByRole("button", { name, exact: true });

async function fillElsewhere(page: Page, link = "https://track.example/AB12"): Promise<void> {
  await button(page, "I already booked it elsewhere").click();
  await panel(page).getByLabel("Courier").fill("Delhivery");
  await panel(page).getByLabel("Tracking number").fill("AB12");
  await panel(page)
    .getByLabel(/Tracking link/)
    .fill(link);
  await button(page, "Review").click();
}

function writes(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && /\/orders\/[a-f0-9]{24}\//.test(request.url())) {
      seen.push(`${request.method()} ${new URL(request.url()).pathname.split("/").at(-1) ?? ""}`);
    }
  });
  return seen;
}

const events = (order: Order) => order.status_history.map((entry) => entry.event);

test("records a shipment booked elsewhere after repeating the details", async ({ page, app }) => {
  const order = only(app);
  await open(page, order);
  const seen = writes(page);
  await fillElsewhere(page);
  for (const text of ["Delhivery", "AB12", "https://track.example/AB12", "The shopper will see"]) {
    await expect(panel(page)).toContainText(text);
  }
  expect(order.fulfillment_status).toBe("unfulfilled");
  await button(page, "Confirm").click();
  await expect(button(page, "Mark delivered")).toBeVisible();
  await expect(detail(page)).toContainText("Delhivery · AB12");
  expect(seen).toEqual(["POST ship"]);
  expect(events(order)).toEqual(["shipped"]);
});

test("a double click ships once", async ({ page, app }) => {
  const order = only(app);
  await open(page, order);
  const seen = writes(page);
  await fillElsewhere(page);
  await button(page, "Confirm").dblclick();
  await expect(button(page, "Mark delivered")).toBeVisible();
  await page.reload();
  await expect(button(page, "Mark delivered")).toBeVisible();
  expect(seen).toEqual(["POST ship"]);
  expect(events(order)).toEqual(["shipped"]);
});

test("a second tab cannot ship it again and shows what happened", async ({
  page,
  context,
  app,
}) => {
  const order = only(app);
  await open(page, order);
  const second = await context.newPage();
  await second.goto(`/dashboard/orders?tab=all&order=${order.order_id}`);
  await fillElsewhere(second);
  await fillElsewhere(page);
  await button(page, "Confirm").click();
  await expect(button(page, "Mark delivered")).toBeVisible();
  await button(second, "Confirm").click();
  await expect(panel(second)).toContainText("This order changed somewhere else");
  await expect(button(second, "Mark delivered")).toBeVisible();
  expect(events(order)).toEqual(["shipped"]);
});

test("after a lost answer it checks the order and shows that it was saved", async ({
  page,
  app,
}) => {
  const order = only(app);
  await open(page, order);
  await page.route("**/ship", async (route) => {
    await route.fetch();
    await route.fulfill({
      status: 502,
      json: { error: { code: "BACKEND_ERROR", message: "x", details: null } },
    });
  });
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/dashboard/orders/${order.order_id}`, async (route) => {
    await held;
    await route.continue();
  });
  await fillElsewhere(page);
  await button(page, "Confirm").click();
  await expect(panel(page).getByRole("status")).toContainText("Checking");
  await expect(panel(page).getByRole("button")).toHaveCount(0);
  release();
  await expect(panel(page)).toContainText("We checked the order. It has been updated.");
  await expect(button(page, "Mark delivered")).toBeVisible();
  expect(events(order)).toEqual(["shipped"]);
});

test("after a request that never arrived it says nothing changed", async ({ page, app }) => {
  const order = only(app);
  await open(page, order);
  await page.route("**/ship", (route) => route.abort(), { times: 1 });
  await fillElsewhere(page);
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("We checked the order. Nothing changed.");
  await button(page, "Confirm").click();
  await expect(button(page, "Mark delivered")).toBeVisible();
  expect(events(order)).toEqual(["shipped"]);
});

test("offers no second try until the order could be read", async ({ page, app }) => {
  const order = only(app);
  await open(page, order);
  await fillElsewhere(page);
  await page.route("**/ship", (route) => route.abort());
  const address = `**/api/dashboard/orders/${order.order_id}`;
  await page.route(address, (route) => route.abort());
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("We could not check the order");
  await expect(button(page, "Confirm")).toHaveCount(0);
  await page.unroute(address);
  await button(page, "Check again").click();
  await expect(panel(page)).toContainText("Nothing changed");
});

test("marks an order delivered by the seller only after asking", async ({ page, app }) => {
  const order = only(app);
  await open(page, order);
  await button(page, "I delivered it myself").click();
  await expect(panel(page)).toContainText("Only confirm after the customer has it");
  expect(order.fulfillment_status).toBe("unfulfilled");
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("Delivered");
  await expect(panel(page).getByRole("button")).toHaveCount(0);
  expect(events(order)).toEqual(["delivered"]);
});

test.describe("a shipped order", () => {
  const shipped = (order: Order) => {
    order.fulfillment_status = "shipped";
    order.status = "shipped";
    order.tracking = {
      courier_partner: "DTDC",
      awb_number: "D100",
      tracking_url: "https://track.example/D100",
    };
  };

  test("edits tracking, saves nothing when nothing changed, and removes the link", async ({
    page,
    app,
  }) => {
    const order = only(app, { hours: 2 }, shipped);
    await open(page, order);
    const seen = writes(page);
    await button(page, "Edit tracking").click();
    await expect(panel(page).getByLabel("Courier")).toHaveValue("DTDC");
    await button(page, "Review").click();
    await expect(panel(page)).toContainText("Nothing changed");
    expect(seen).toEqual([]);
    await panel(page)
      .getByLabel(/Tracking link/)
      .fill("");
    await button(page, "Review").click();
    await button(page, "Confirm").click();
    await expect(button(page, "Edit tracking")).toBeVisible();
    await expect(button(page, "Copy tracking link")).toHaveCount(0);
    expect(order.tracking?.tracking_url).toBeNull();
    expect(seen).toEqual(["PATCH tracking"]);
  });

  test("copies the tracking link and says when the clipboard is blocked", async ({
    page,
    context,
    app,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, only(app, { hours: 2 }, shipped));
    await button(page, "Copy tracking link").click();
    await expect(panel(page)).toContainText("Link copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "https://track.example/D100",
    );
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"));
    });
    await button(page, "Copy tracking link").click();
    await expect(panel(page)).toContainText("Could not copy");
  });

  test("marks it delivered", async ({ page, app }) => {
    const order = only(app, { hours: 2 }, shipped);
    await open(page, order);
    await button(page, "Mark delivered").click();
    await button(page, "Confirm").click();
    await expect(panel(page)).toContainText("Delivered");
    expect(events(order)).toEqual(["delivered"]);
  });
});

test("refuses links that are not https and control characters", async ({ page, app }) => {
  const order = only(app);
  await open(page, order);
  const seen = writes(page);
  await fillElsewhere(page, "javascript:alert(1)");
  for (const link of ["http://track.example/1", "https://a b.example", "javascript:alert(1)"]) {
    await panel(page)
      .getByLabel(/Tracking link/)
      .fill(link);
    await button(page, "Review").click();
    await expect(panel(page).getByRole("alert")).toContainText("https://");
  }
  await panel(page)
    .getByLabel(/Tracking link/)
    .fill("");
  await panel(page).getByLabel("Tracking number").fill("AB\t12");
  await button(page, "Review").click();
  await expect(panel(page).getByRole("alert")).toContainText("tracking number");
  expect(seen).toEqual([]);
});

test("buttons stay off during the hold and turn on by themselves", async ({ page, app }) => {
  const order = only(app, { hours: 0 });
  order.created_at = new Date(app.now() - 29 * 60_000).toISOString();
  await page.clock.install();
  await open(page, order);
  await expect(button(page, "I already booked it elsewhere")).toBeDisabled();
  await expect(button(page, "I delivered it myself")).toBeDisabled();
  await expect(panel(page)).toContainText("Ready to pack in 1 min");
  app.advance(61_000);
  await page.clock.runFor(61_000);
  await expect(button(page, "I already booked it elsewhere")).toBeEnabled();
});

test("a cancelled order says so when another tab cancelled it", async ({ page, app }) => {
  const order = only(app);
  await open(page, order);
  await fillElsewhere(page);
  order.fulfillment_status = "cancelled";
  order.payment_status = "refund_pending";
  order.version += 1;
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("This order changed somewhere else");
  expect(order.tracking).toBeNull();
});

test("a suspended store can still send a paid order", async ({ page, app }) => {
  const shop = shopOf(app, "suspended@fake.test");
  const order = [...shop.orders.values()].find((found) => found.order_number === "1001");
  if (!order) throw new Error("Missing order");
  await open(page, order, "suspended@fake.test");
  await button(page, "I delivered it myself").click();
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("Delivered");
});

test("closing and reopening keeps the check, so nothing can be sent twice", async ({
  page,
  app,
}) => {
  const order = only(app);
  await open(page, order);
  await fillElsewhere(page);
  await page.route("**/ship", (route) => route.abort());
  const address = `**/api/dashboard/orders/${order.order_id}`;
  await page.route(address, (route) => route.abort());
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("We could not check the order");
  await detail(page).getByRole("button", { name: "Close" }).click();
  await page.getByRole("link", { name: "#3001", exact: true }).click();
  await expect(panel(page)).toContainText("We could not check the order");
  await expect(button(page, "I delivered it myself")).toHaveCount(0);
});

test("drops an old notice when the order changes afterwards", async ({ page, app }) => {
  const order = only(app);
  await page.clock.install();
  await open(page, order);
  await page.route("**/ship", (route) => route.abort());
  await fillElsewhere(page);
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("Nothing changed");
  order.fulfillment_status = "shipped";
  order.tracking = { courier_partner: "DTDC", awb_number: "D1", tracking_url: null };
  order.version += 1;
  app.advance(61_000);
  await page.clock.runFor(61_000);
  await expect(button(page, "Mark delivered")).toBeVisible();
  await expect(panel(page)).not.toContainText("Nothing changed");
});

test("gives up on a request that never answers and checks the order", async ({ page, app }) => {
  const order = only(app);
  await page.clock.install();
  await open(page, order);
  await page.route("**/ship", () => undefined);
  await fillElsewhere(page);
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("Saving");
  await page.clock.runFor(31_000);
  await expect(panel(page)).toContainText("We checked the order. Nothing changed.");
});

for (const viewport of viewports) {
  for (const scheme of schemes) {
    test.describe(`ship panel at ${viewport.name}px, ${scheme}`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: scheme,
      });

      test("is accessible and is screenshotted", async ({ page, app }) => {
        const order = only(app, { hours: 26 });
        await open(page, order);
        await button(page, "I already booked it elsewhere").click();
        await panel(page).getByLabel("Courier").fill("Delhivery");
        await panel(page).getByLabel("Tracking number").fill("7849 2014 8831");
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        await panel(page).evaluate((element) => {
          element.scrollIntoView({ block: "center" });
        });
        await page.screenshot({
          path: `test-results/screenshots/ui-09/ship-${viewport.name}-${scheme}.png`,
        });
      });
    });
  }
}
