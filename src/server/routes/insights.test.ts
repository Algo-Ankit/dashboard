import { afterEach, expect, it } from "vitest";
import {
  dashboardHarness,
  HOUR,
  NOW,
  type Harness,
} from "../../../dev/fake-backend/dashboard-harness.js";
import { insightsAnswer } from "../../shared/api/insights.js";

let harness: Harness | undefined;
afterEach(async () => {
  await harness?.close();
});

it("shows only selected IST sales and counts repeat customers from earlier non-cancelled orders", async () => {
  harness = await dashboardHarness();
  harness.reset();
  harness.owner.shop.products.clear();
  harness.addOrder(45 * 24 * HOUR, (order) => {
    order.customer.phone = "9876543210";
  });
  const first = harness.addOrder(4 * HOUR, (order) => {
    order.customer.phone = "+919876543210";
    order.shipping_address.city = "  Navi   Mumbai ";
  });
  const second = harness.addOrder(3 * HOUR, (order) => {
    order.customer.phone = null;
    order.shipping_address.city = "navi mumbai";
  });
  const third = harness.addOrder(2 * HOUR, (order) => {
    order.customer.phone = null;
    order.shipping_address.city = "Navi Mumbai";
  });
  harness.addOrder(HOUR, (order) => {
    order.status = "cancelled";
    order.fulfillment_status = "cancelled";
    order.shipping_address.city = "Pune";
  });
  const response = await harness.owner.get("/insights?range=today");
  expect(response.status).toBe(200);
  const body = insightsAnswer.parse(response.body);
  expect(body).toMatchObject({
    server_time: new Date(NOW).toISOString(),
    from: "2026-01-01T18:30:00.000Z",
    to: "2026-01-02T18:30:00.000Z",
    orders: 3,
    sales_paise: first.pricing.total_paise + second.pricing.total_paise + third.pricing.total_paise,
    customers: { new_orders: 2, repeat_orders: 1 },
    cities: [{ city: "Navi Mumbai", orders: 3 }],
    products: [],
  });
  expect(body.heatmap?.filter(({ orders }) => orders > 0)).toEqual([
    { weekday: 5, hour: 1, orders: 1 },
    { weekday: 5, hour: 2, orders: 1 },
    { weekday: 5, hour: 3, orders: 1 },
  ]);
  expect(await harness.owner.get("/insights?range=month")).toMatchObject({ status: 400 });
});

it("uses distinct selected, seven-day and thirty-day figures in stock verdicts", async () => {
  harness = await dashboardHarness();
  harness.reset();
  const { shop } = harness.owner;
  const base = [...shop.products.values()][0];
  const variant = base?.variants[0];
  if (base === undefined || variant === undefined) throw new Error("Missing fake product");
  variant.inventory.available = 1;
  const old = {
    ...base,
    id: harness.fake.state.uid(),
    title: "Old with stock",
    created_at: new Date(NOW - 31 * 24 * HOUR).toISOString(),
  };
  const young = { ...base, id: harness.fake.state.uid(), title: "Young with stock" };
  shop.products.set(old.id, old);
  shop.products.set(young.id, young);
  const current = harness.addOrder(HOUR);
  const line = current.lines[0];
  if (line === undefined) throw new Error("Missing fake line");
  harness.addOrder(23 * HOUR);
  harness.addOrder(9 * 24 * HOUR, (order) => {
    const line = order.lines[0];
    if (line === undefined) throw new Error("Missing fake line");
    line.product_id = harness?.fake.state.uid() ?? "";
  });
  const response = await harness.owner.get("/insights?range=today");
  expect(response.status).toBe(200);
  const body = insightsAnswer.parse(response.body);
  expect(body.orders).toBe(1);
  expect(body.products).toHaveLength(3);
  const byId = new Map(body.products?.map((item) => [item.product_id, item]));
  expect(byId.get(base.id)).toMatchObject({
    title: base.title,
    units: 1,
    sales_paise: line.line_total_paise,
    units_7d: 2,
    available: 1,
    verdict: "restock",
  });
  expect(byId.get(old.id)).toMatchObject({
    units: 0,
    sales_paise: 0,
    units_7d: 0,
    verdict: "reduce_price",
  });
  expect(byId.get(young.id)).toMatchObject({
    units: 0,
    sales_paise: 0,
    units_7d: 0,
    verdict: "keep",
  });
  const month = await harness.owner.get("/insights?range=30d");
  expect(month.status).toBe(200);
  expect(insightsAnswer.parse(month.body).orders).toBe(3);
});

it("returns complete empty figures when every order was cancelled", async () => {
  harness = await dashboardHarness();
  harness.reset();
  harness.owner.shop.products.clear();
  harness.addOrder(HOUR, (order) => {
    order.status = "cancelled";
    order.fulfillment_status = "cancelled";
    order.payment_status = "refund_pending";
  });
  const response = await harness.owner.get("/insights?range=7d");
  expect(response.status).toBe(200);
  const body = insightsAnswer.parse(response.body);
  expect(body).toMatchObject({
    orders: 0,
    sales_paise: 0,
    customers: { new_orders: 0, repeat_orders: 0 },
    cities: [],
    products: [],
  });
  expect(body.heatmap?.every(({ orders }) => orders === 0)).toBe(true);
});
