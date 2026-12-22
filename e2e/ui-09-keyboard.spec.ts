import type { Page } from "@playwright/test";
import type { Order } from "../dev/fake-backend/orders-data.ts";
import { addOrder, expect, shopOf, signIn, test, type TestApp } from "./support/app.js";

const panel = (page: Page) => page.getByRole("region", { name: "Shipment" });
const button = (page: Page, name: string) => panel(page).getByRole("button", { name, exact: true });
const focusInPanel = (page: Page) =>
  panel(page).evaluate((element) => element.contains(document.activeElement));

async function open(page: Page, app: TestApp): Promise<Order> {
  shopOf(app).orders.clear();
  const order = addOrder(app, 4301, { hours: 2 });
  await page.goto(`/dashboard/orders?tab=all&order=${order.order_id}`);
  await signIn(page);
  await expect(panel(page)).toBeVisible();
  return order;
}

async function press(page: Page, name: string): Promise<void> {
  await button(page, name).focus();
  await page.keyboard.press("Enter");
}

test("keyboard focus stays in the shipment card at every step", async ({ page, app }) => {
  await open(page, app);
  await press(page, "I already booked it elsewhere");
  expect(await focusInPanel(page)).toBe(true);
  await panel(page).getByLabel("Courier").fill("Delhivery");
  await panel(page).getByLabel("Tracking number").fill("AB12");
  await press(page, "Review");
  expect(await focusInPanel(page)).toBe(true);
  await expect(button(page, "Confirm")).not.toBeFocused();
  await press(page, "Back");
  expect(await focusInPanel(page)).toBe(true);
  await press(page, "Review");
  await press(page, "Confirm");
  await expect(button(page, "Mark delivered")).toBeVisible();
  expect(await focusInPanel(page)).toBe(true);
});

test("opening an order does not move focus into the card", async ({ page, app }) => {
  await open(page, app);
  expect(await focusInPanel(page)).toBe(false);
});

test("Back keeps the tracking details typed", async ({ page, app }) => {
  await open(page, app);
  await press(page, "I already booked it elsewhere");
  await panel(page).getByLabel("Courier").fill("Delhivery");
  await panel(page).getByLabel("Tracking number").fill("AB12");
  await panel(page)
    .getByLabel(/Tracking link/)
    .fill("https://track.example/AB12");
  await press(page, "Review");
  await press(page, "Back");
  await expect(panel(page).getByLabel("Courier")).toHaveValue("Delhivery");
  await expect(panel(page).getByLabel("Tracking number")).toHaveValue("AB12");
  await expect(panel(page).getByLabel(/Tracking link/)).toHaveValue("https://track.example/AB12");
});

test("Back keeps the cancel and refund details", async ({ page, app }) => {
  await open(page, app);
  await press(page, "Cancel order");
  await panel(page).getByLabel("Reason").selectOption("other");
  await panel(page).getByLabel(/Note/).fill("Torn");
  await panel(page).getByLabel("Put the items back in stock").uncheck();
  await press(page, "Review");
  await press(page, "Back");
  await expect(panel(page).getByLabel("Reason")).toHaveValue("other");
  await expect(panel(page).getByLabel(/Note/)).toHaveValue("Torn");
  await expect(panel(page).getByLabel("Put the items back in stock")).not.toBeChecked();
  await press(page, "Review");
  await press(page, "Confirm");
  await press(page, "Mark refunded");
  await panel(page).getByLabel("Razorpay refund ID (optional)").fill("rfnd_abc123");
  await panel(page).getByLabel(/Note/).fill("Sent");
  await press(page, "Review");
  await press(page, "Back");
  await expect(panel(page).getByLabel("Razorpay refund ID (optional)")).toHaveValue("rfnd_abc123");
  await expect(panel(page).getByLabel(/Note/)).toHaveValue("Sent");
});

test("keyboard focus stays on a returned payment", async ({ page }) => {
  await page.goto("/dashboard/orders?tab=refunds");
  await signIn(page);
  const list = page.getByRole("region", { name: "Orders list" });
  const inList = () => list.evaluate((element) => element.contains(document.activeElement));
  await list.getByRole("button", { name: "Mark refunded" }).focus();
  await page.keyboard.press("Enter");
  expect(await inList()).toBe(true);
  await list.getByRole("button", { name: "Back" }).focus();
  await page.keyboard.press("Enter");
  expect(await inList()).toBe(true);
});

test("closing an order returns focus to its number in the list", async ({ page, app }) => {
  await open(page, app);
  const order = page.getByRole("region", { name: "Order #4301" });
  await order.getByRole("button", { name: "Close" }).focus();
  await page.keyboard.press("Enter");
  await expect(order).toHaveCount(0);
  await expect(page.getByRole("link", { name: "#4301", exact: true })).toBeFocused();
});

test("closing an order that is not in this list returns focus to the list", async ({
  page,
  app,
}) => {
  const order = await open(page, app);
  await page.goto(`/dashboard/orders?tab=delivered&order=${order.order_id}`);
  const card = page.getByRole("region", { name: "Order #4301" });
  await card.getByRole("button", { name: "Close" }).focus();
  await page.keyboard.press("Enter");
  await expect(card).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Orders list" })).toBeFocused();
});

test("confirming a returned payment moves focus to the list", async ({ page }) => {
  await page.goto("/dashboard/orders?tab=refunds");
  await signIn(page);
  const list = page.getByRole("region", { name: "Orders list" });
  await list.getByRole("button", { name: "Mark refunded" }).focus();
  await page.keyboard.press("Enter");
  await list.getByRole("button", { name: "Confirm" }).focus();
  await page.keyboard.press("Enter");
  await expect(list.getByRole("button", { name: "Confirm" })).toHaveCount(0);
  await expect(list).toBeFocused();
});
