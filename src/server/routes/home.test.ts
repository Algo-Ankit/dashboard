import { afterEach, expect, it } from "vitest";
import {
  dashboardHarness,
  HOUR,
  NOW,
  type Harness,
} from "../../../dev/fake-backend/dashboard-harness.js";
import { homeAnswer } from "../../shared/api/home.js";
import { inventoryAnswer } from "../../shared/api/inventory.js";
import { ordersSummaryAnswer } from "../../shared/api/orders.js";

let harness: Harness | undefined;
afterEach(async () => {
  await harness?.close();
});

it("uses the same packing counts and inventory rows when a pending order is repeated on consecutive pages", async () => {
  const data: { row?: object } = {};
  harness = await dashboardHarness({
    intercept(url) {
      if (url.pathname !== "/admin/orders" || url.searchParams.get("payment_status") !== "paid") {
        return undefined;
      }
      const next_cursor = url.searchParams.has("cursor") ? null : "second-page";
      return Promise.resolve(Response.json({ items: [data.row], next_cursor }));
    },
  });
  harness.reset();
  const order = harness.addOrder(25 * HOUR);
  data.row = { ...order, total_paise: order.pricing.total_paise, item_count: 1 };
  const product = [...harness.owner.shop.products.values()][0];
  const stock = product?.variants[0]?.inventory;
  if (stock === undefined) throw new Error("Missing fake inventory");
  stock.available = 0;
  const home = await harness.owner.get("/home");
  expect(home.status).toBe(200);
  const body = homeAnswer.parse(home.body);
  const summary = ordersSummaryAnswer.parse((await harness.owner.get("/orders/summary")).body);
  const inventory = inventoryAnswer.parse((await harness.owner.get("/inventory")).body);
  expect(body.to_pack).toEqual({ count: 1, late_count: 1, value_paise: order.pricing.total_paise });
  expect(body.to_pack).toEqual({
    count: summary.to_pack,
    late_count: summary.late,
    value_paise: summary.waiting_paise,
  });
  expect(body.running_out).toEqual(inventory.items);
  expect(body.running_out?.[0]).toMatchObject({ units_7d: 1, sold_not_packed: 1 });
});

it("counts the same seven-day units in Home and Inventory when an order is ahead of now", async () => {
  harness = await dashboardHarness();
  harness.reset();
  const product = [...harness.owner.shop.products.values()][0];
  const stock = product?.variants[0]?.inventory;
  if (stock === undefined) throw new Error("Missing fake inventory");
  stock.available = 0;
  for (const age of [0, -1]) {
    harness.addOrder(age, (order) => {
      order.fulfillment_status = "delivered";
    });
  }
  const home = homeAnswer.parse((await harness.owner.get("/home")).body);
  const inventory = inventoryAnswer.parse((await harness.owner.get("/inventory")).body);
  expect(home.running_out?.[0]?.units_7d).toBe(1);
  expect(inventory.items).toEqual(home.running_out);
});

it("retains order snapshots in best sellers with stable ties when products leave the list", async () => {
  harness = await dashboardHarness();
  harness.reset();
  harness.owner.shop.products.clear();
  const [left, right] = ["a".repeat(24), "b".repeat(24)];
  for (const productId of [right, left]) {
    harness.addOrder(HOUR, (order) => {
      const line = order.lines[0];
      if (line === undefined) throw new Error("Missing fake line");
      line.product_id = productId;
      line.title = productId;
    });
  }
  const response = await harness.owner.get("/home");
  expect(response.status).toBe(200);
  const body = homeAnswer.parse(response.body);
  expect(body.best_sellers?.map(({ product_id, title }) => [product_id, title])).toEqual([
    [left, left],
    [right, right],
  ]);
  expect(body.running_out).toEqual([]);
});

it("starts a new IST day at midnight and omits cancelled orders from both periods", async () => {
  const midnight = NOW - 5.5 * HOUR;
  harness = await dashboardHarness({ now: () => midnight });
  harness.reset();
  const yesterday = harness.addOrder(5.5 * HOUR + 1);
  harness.addOrder(5.5 * HOUR, (order) => {
    order.status = "cancelled";
    order.fulfillment_status = "cancelled";
    order.payment_status = "refund_pending";
  });
  const response = await harness.owner.get("/home");
  expect(response.status).toBe(200);
  const body = homeAnswer.parse(response.body);
  expect(body.today).toMatchObject({
    orders: 0,
    average_order_paise: null,
    same_time_yesterday_paise: 0,
  });
  expect(body.today.hourly[0]).toEqual({ hour: 0, today_paise: 0, yesterday_paise: 0 });
  expect(body.today.hourly[1]).toEqual({ hour: 1, today_paise: null, yesterday_paise: 0 });
  expect(body.last_7_days.sales_paise).toBe(yesterday.pricing.total_paise);
});

it("returns complete Home figures and empty groups for a new store", async () => {
  harness = await dashboardHarness();
  harness.reset();
  harness.owner.shop.products.clear();
  const response = await harness.owner.get("/home");
  expect(response.status).toBe(200);
  const body = homeAnswer.parse(response.body);
  expect(body).toMatchObject({
    server_time: new Date(NOW).toISOString(),
    to_pack: { count: 0, value_paise: 0, late_count: 0 },
    today: {
      sales_paise: 0,
      orders: 0,
      average_order_paise: null,
      same_time_yesterday_paise: 0,
      hourly: Array.from({ length: 24 }, (_, hour) => ({
        hour,
        today_paise: hour <= 5 ? 0 : null,
        yesterday_paise: 0,
      })),
    },
    last_7_days: { sales_paise: 0, previous_paise: 0 },
    on_the_way: { parcels: 0 },
    running_out: [],
    pack_first: [],
    best_sellers: [],
    delivery_charge_missing: true,
  });
});

it("counts paid and shipped sales across IST periods, excluding cancelled orders", async () => {
  harness = await dashboardHarness();
  harness.reset();
  const active = harness.addOrder(HOUR);
  const beforeMidnight = harness.addOrder(5.5 * HOUR + 1, (order) => {
    order.fulfillment_status = "shipped";
  });
  harness.addOrder(24 * HOUR + HOUR, (order) => {
    order.status = "cancelled";
    order.fulfillment_status = "cancelled";
  });
  const sameTimeYesterday = harness.addOrder(25 * HOUR);
  const previousWeek = harness.addOrder(24 * 9 * HOUR);
  const response = await harness.owner.get("/home");
  expect(response.status).toBe(200);
  const body = homeAnswer.parse(response.body);
  expect(body).toMatchObject({
    today: {
      sales_paise: active.pricing.total_paise,
      orders: 1,
      average_order_paise: active.pricing.total_paise,
      same_time_yesterday_paise: sameTimeYesterday.pricing.total_paise,
    },
    last_7_days: {
      sales_paise:
        active.pricing.total_paise +
        beforeMidnight.pricing.total_paise +
        sameTimeYesterday.pricing.total_paise,
      previous_paise: previousWeek.pricing.total_paise,
    },
    on_the_way: { parcels: 1 },
  });
  expect(body.today.hourly[4]).toEqual({
    hour: 4,
    today_paise: active.pricing.total_paise,
    yesterday_paise: sameTimeYesterday.pricing.total_paise,
  });
  expect(body.today.hourly[6]).toEqual({ hour: 6, today_paise: null, yesterday_paise: 0 });
  expect(body.today.hourly[23]).toEqual({
    hour: 23,
    today_paise: null,
    yesterday_paise: beforeMidnight.pricing.total_paise,
  });
});
