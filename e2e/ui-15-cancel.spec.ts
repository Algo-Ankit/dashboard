import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { createRefund, type Order } from "../dev/fake-backend/orders-data.ts";
import { schemes, viewports } from "./helpers.js";
import { addOrder, expect, shopOf, signIn, test, type TestApp } from "./support/app.js";

const WARNING =
  "This does not send the money back. Refund ₹549 in Razorpay, then mark it refunded here.";

function only(app: TestApp, change?: (order: Order) => void): Order {
  const shop = shopOf(app);
  shop.orders.clear();
  shop.refunds.clear();
  return addOrder(app, 3001, { hours: 2 }, change);
}

const shipped = (order: Order) => {
  order.fulfillment_status = "shipped";
  order.status = "shipped";
  order.tracking = { courier_partner: "DTDC", awb_number: "D100", tracking_url: null };
};

async function open(page: Page, path: string, email?: string): Promise<void> {
  await page.goto(`/dashboard/orders${path}`);
  await signIn(page, email);
}

const openOrder = (page: Page, order: Order) => open(page, `?tab=all&order=${order.order_id}`);
const panel = (page: Page) => page.getByRole("region", { name: "Shipment" });
const list = (page: Page) => page.getByRole("region", { name: "Orders list" });
const button = (page: Page, name: string) => panel(page).getByRole("button", { name, exact: true });

async function cancel(page: Page): Promise<void> {
  await button(page, "Cancel order").click();
  await panel(page).getByLabel("Reason").selectOption("customer_request");
  await button(page, "Review").click();
}

function writes(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && /\/(cancel|refunded|resolve)$/.test(path)) {
      seen.push(path.split("/").at(-1) ?? "");
    }
  });
  return seen;
}

test("asks for a reason and says the money is not sent back", async ({ page, app }) => {
  const order = only(app);
  await openOrder(page, order);
  const seen = writes(page);
  await button(page, "Cancel order").click();
  await expect(panel(page).getByLabel("Put the items back in stock")).toBeChecked();
  await button(page, "Review").click();
  await expect(panel(page).getByRole("alert")).toContainText("reason");
  await panel(page).getByLabel("Reason").selectOption("out_of_stock");
  await panel(page).getByLabel(/Note/).fill("Last one was torn");
  await button(page, "Review").click();
  await expect(panel(page)).toContainText(WARNING);
  expect(seen).toEqual([]);
  await button(page, "Confirm").dblclick();
  await expect(panel(page)).toContainText("Cotton basket Natural: 1 put back in stock");
  await expect(panel(page)).toContainText("Refund ₹549 in Razorpay");
  expect(seen).toEqual(["cancel"]);
  expect(order.cancellation).toMatchObject({ reason: "out_of_stock", restock: true });
});

test("a shipped order keeps stock out unless asked", async ({ page, app }) => {
  const order = only(app, shipped);
  await openOrder(page, order);
  await button(page, "Cancel order").click();
  await expect(panel(page).getByLabel("Put the items back in stock")).not.toBeChecked();
  await panel(page).getByLabel("Reason").selectOption("cannot_deliver");
  await button(page, "Review").click();
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("Cotton basket Natural: not put back in stock");
});

test("says what could not be put back", async ({ page, app }) => {
  const order = only(app);
  order.lines.forEach((line) => {
    line.product_id = "0".repeat(24);
  });
  await openOrder(page, order);
  await cancel(page);
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText(
    "Cotton basket Natural: 1 could not be put back, correct it in Inventory",
  );
});

test("can cancel during the hold but never a delivered order", async ({ page, app }) => {
  const held = only(app);
  held.created_at = new Date(app.now()).toISOString();
  const done = addOrder(app, 3002, { hours: 3 }, (order) => {
    order.fulfillment_status = "delivered";
    order.status = "delivered";
  });
  await openOrder(page, held);
  await expect(button(page, "Cancel order")).toBeEnabled();
  await page.goto(`/dashboard/orders?tab=all&order=${done.order_id}`);
  await expect(panel(page)).toContainText("Delivered");
  await expect(button(page, "Cancel order")).toHaveCount(0);
});

test("lists what to refund once each, with amount, payment ID and test warning", async ({
  page,
  app,
}) => {
  const order = only(app);
  order.payment_details.mode = "test";
  await openOrder(page, order);
  await cancel(page);
  await button(page, "Confirm").click();
  await expect(panel(page)).toContainText("This was a test payment");
  await page.getByRole("link", { name: /^Refunds/ }).click();
  await expect(page.getByRole("link", { name: /^Refunds/ })).toContainText("1");
  await expect(list(page).getByRole("link", { name: "#3001", exact: true })).toHaveCount(1);
  for (const text of ["₹549", order.payment_details.razorpay_payment_id, "test payment"]) {
    await expect(list(page)).toContainText(text);
  }
});

test.describe("marking a cancelled order refunded", () => {
  const cancelled = (order: Order) => {
    order.fulfillment_status = "cancelled";
    order.status = "cancelled";
    order.payment_status = "refund_pending";
    order.cancellation = { reason: "other", label: "Other", note: null, restock: false };
  };

  test("checks the refund ID, says it cannot be undone and runs once", async ({ page, app }) => {
    const order = only(app, cancelled);
    await openOrder(page, order);
    const seen = writes(page);
    await button(page, "Mark refunded").click();
    await panel(page)
      .getByLabel(/Razorpay refund ID/)
      .fill("abc");
    await button(page, "Review").click();
    await expect(panel(page).getByRole("alert")).toContainText("rfnd_");
    await panel(page)
      .getByLabel(/Razorpay refund ID/)
      .fill("rfnd_abc");
    await button(page, "Review").click();
    await expect(panel(page).getByRole("alert")).toContainText("at least 6 letters or numbers");
    await panel(page)
      .getByLabel(/Razorpay refund ID/)
      .fill("rfnd_ABC123456");
    await button(page, "Review").click();
    await expect(panel(page)).toContainText("cannot be undone");
    await button(page, "Confirm").dblclick();
    await expect(panel(page)).toContainText("Refunded ₹549");
    await expect(button(page, "Mark refunded")).toHaveCount(0);
    expect(seen).toEqual(["refunded"]);
    expect(order.payment_status).toBe("refunded");
  });

  test("shows when another device already did it", async ({ page, app }) => {
    const order = only(app, cancelled);
    await openOrder(page, order);
    await button(page, "Mark refunded").click();
    await button(page, "Review").click();
    order.payment_status = "refunded";
    order.version += 1;
    await button(page, "Confirm").click();
    await expect(panel(page)).toContainText("changed somewhere else");
    await expect(button(page, "Mark refunded")).toHaveCount(0);
  });
});

test.describe("a payment with no order", () => {
  const stray = (app: TestApp) =>
    [...shopOf(app).refunds.values()].filter((item) => !item.order_id);
  const card = (page: Page) =>
    list(page).getByRole("listitem").filter({ hasText: "Paid too late" });

  test("is returned from the Refunds tab, once", async ({ page, app }) => {
    const [item] = stray(app);
    await open(page, "?tab=refunds");
    const seen = writes(page);
    await expect(card(page)).toContainText(item?.issues[0]?.razorpay_payment_id ?? "missing");
    await card(page).getByRole("button", { name: "Mark refunded" }).click();
    await expect(card(page)).toContainText("cannot be undone");
    await card(page).getByLabel(/Note/).fill("Sent back by UPI");
    await card(page).getByRole("button", { name: "Confirm" }).dblclick();
    await expect(card(page)).toHaveCount(0);
    expect(seen).toEqual(["resolve"]);
    expect(item?.issues[0]?.resolved_at).not.toBeNull();
  });

  test("says nothing changed when the request never arrived", async ({ page }) => {
    await open(page, "?tab=refunds");
    await page.route("**/resolve", (route) => route.abort(), { times: 1 });
    await card(page).getByRole("button", { name: "Mark refunded" }).click();
    await card(page).getByRole("button", { name: "Confirm" }).click();
    await expect(card(page)).toContainText("Nothing changed");
  });

  test("copies the payment ID", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, "?tab=refunds");
    await card(page).getByRole("button", { name: "Copy payment ID" }).click();
    await expect(card(page)).toContainText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^pay_/);
  });
});

for (const viewport of viewports) {
  for (const scheme of schemes) {
    test.describe(`refunds at ${viewport.name}px, ${scheme}`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: scheme,
      });

      test("is accessible and is screenshotted", async ({ page }) => {
        await open(page, "?tab=refunds");
        await expect(list(page)).toContainText("Paid too late");
        await expect(list(page).getByRole("button", { name: "Copy payment ID" })).toHaveCount(2);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        await page.screenshot({
          path: `test-results/screenshots/ui-15/refunds-${viewport.name}-${scheme}.png`,
        });
      });
    });
  }
}

for (const mode of ["test", "live"]) {
  test(`a returned ${mode} payment says whether real money was taken`, async ({ page, app }) => {
    const order = only(app, (stray) => {
      stray.payment_details.mode = mode;
    });
    const shop = shopOf(app);
    shop.orders.clear();
    const refund = createRefund(order, "duplicate_payment", order.created_at, null);
    shop.refunds.set(refund.checkout_id, refund);
    await open(page, "?tab=refunds");
    await expect(list(page)).toContainText("Paid twice");
    await expect(list(page).getByText("This was a test payment")).toHaveCount(
      mode === "test" ? 1 : 0,
    );
  });
}

test("the Refunds tab shows payment IDs without opening each order", async ({ page, app }) => {
  const order = only(app, (cancelled) => {
    cancelled.fulfillment_status = "cancelled";
    cancelled.status = "cancelled";
    cancelled.payment_status = "refund_pending";
    cancelled.payment_details.mode = "test";
  });
  const details: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/dashboard\/orders\/[a-f0-9]{24}$/.test(request.url())) details.push(request.url());
  });
  await open(page, "?tab=refunds");
  await expect(list(page)).toContainText(order.payment_details.razorpay_payment_id);
  await expect(list(page)).toContainText("This was a test payment");
  await expect(list(page).getByRole("button", { name: "Copy payment ID" })).toBeVisible();
  expect(details).toEqual([]);
});
