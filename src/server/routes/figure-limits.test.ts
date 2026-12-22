import { afterEach, expect, it } from "vitest";
import {
  dashboardHarness,
  HOUR,
  MINUTE,
  NOW,
  type Harness,
} from "../../../dev/fake-backend/dashboard-harness.js";
import { errorEnvelope } from "../../shared/api/errors.js";
import { homeAnswer } from "../../shared/api/home.js";
import { insightsAnswer } from "../../shared/api/insights.js";

let harness: Harness | undefined;
afterEach(async () => {
  await harness?.close();
});

it("warms 1,000 orders without exceeding the backend limit at the one-minute retry cadence", async () => {
  let now = NOW;
  let active = 0;
  let peak = 0;
  let firstMinute = 0;
  harness = await dashboardHarness({
    now: () => now,
    async intercept(url, init) {
      active += 1;
      if (now === NOW) firstMinute += 1;
      peak = Math.max(peak, active);
      try {
        const response = await fetch(url, init);
        return new Response(await response.text(), {
          status: response.status,
          headers: response.headers,
        });
      } finally {
        active -= 1;
      }
    },
  });
  harness.reset();
  for (let index = 0; index < 1_000; index += 1) {
    harness.addOrder(HOUR + index * 41 * MINUTE);
  }
  const { owner } = harness;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const before = harness.requested().length;
    const response = await owner.get("/insights?range=30d");
    expect(response.status).toBe(200);
    const body = insightsAnswer.parse(response.body);
    expect(body.orders).toBe(1_000);
    expect(body.sales_paise).toBe(54_900_000);
    expect(body.customers).not.toBeNull();
    const paths = harness.requested().slice(before);
    const details = paths.filter((path) => /^\/admin\/(?:orders|products)\//.test(path));
    expect(details.length).toBeLessThanOrEqual(300);
    expect(paths.length).toBeLessThan(600);
    if (attempt < 3) {
      expect(body.cities).toBeNull();
      expect(body.products).toBeNull();
    } else {
      expect(body.cities?.reduce((total, { orders }) => total + orders, 0)).toBe(1_000);
      expect(body.products?.[0]?.units).toBe(1_000);
    }
    now += MINUTE;
  }
  expect(firstMinute).toBeLessThan(600);
  expect(peak).toBeLessThanOrEqual(8);
}, 20_000);

it("shares one minute of backend attempts between Home and Insights", async () => {
  let now = NOW;
  let retry: string | undefined;
  let retried = false;
  harness = await dashboardHarness({
    now: () => now,
    intercept(url) {
      if (url.pathname !== retry) return undefined;
      retry = undefined;
      retried = true;
      return Promise.reject(new Error("Temporary connection failure"));
    },
  });
  const other = await harness.signIn("second@fake.test");
  harness.reset();
  for (let index = 0; index < 1_000; index += 1) {
    const order = harness.addOrder(HOUR + index * MINUTE, (row) => {
      row.fulfillment_status = "delivered";
    });
    if (index === 0) retry = `/admin/orders/${order.order_id}`;
  }
  const { owner } = harness;
  const before = harness.requested().length;
  const home = await owner.get("/home");
  expect(home.status).toBe(200);
  expect(homeAnswer.parse(home.body).best_sellers).toBeNull();
  const insight = await owner.get("/insights?range=7d");
  expect(insight.status).toBe(200);
  expect(insightsAnswer.parse(insight.body)).toMatchObject({
    orders: 1_000,
    sales_paise: 54_900_000,
    cities: null,
    products: null,
  });
  const attempted = harness.requested().slice(before);
  expect(retried).toBe(true);
  expect(attempted.filter((path) => path === "/admin/orders")).not.toHaveLength(0);
  expect(attempted).toHaveLength(550);
  const otherInsight = await other.get("/insights?range=7d");
  expect(otherInsight.status).toBe(200);
  expect(insightsAnswer.parse(otherInsight.body).orders).not.toBeNull();
  now += MINUTE;
  expect((await owner.get("/insights?range=7d")).status).toBe(200);
  now += MINUTE;
  const warmed = await owner.get("/insights?range=7d");
  expect(warmed.status).toBe(200);
  expect(insightsAnswer.parse(warmed.body).products?.[0]?.units).toBe(1_000);
}, 20_000);

it.each([
  { pending: 1, slots: 2 },
  { pending: 51, slots: 3 },
])(
  "loads required Home figures for $pending pending orders with only $slots reads available",
  async ({ pending, slots }) => {
    let now = NOW;
    let attempts = 0;
    let warming = false;
    harness = await dashboardHarness({
      now: () => now,
      intercept(url) {
        if (warming && url.pathname !== "/admin/auth/me" && ++attempts === slots) now = NOW + 1;
        return undefined;
      },
    });
    harness.reset();
    for (let index = 0; index < 1_000; index += 1) {
      harness.addOrder(HOUR + index * MINUTE, (order) => {
        order.fulfillment_status = "delivered";
      });
    }
    const { owner } = harness;
    warming = true;
    expect((await owner.get("/home")).status).toBe(200);
    expect((await owner.get("/insights?range=7d")).status).toBe(200);
    warming = false;
    expect(attempts).toBe(550);

    now = NOW + MINUTE;
    for (let index = 0; index < pending; index += 1) harness.addOrder(HOUR + index);
    const before = harness.requested().length;
    const response = await owner.get("/home");
    expect(response.status).toBe(200);
    expect(homeAnswer.parse(response.body)).toMatchObject({
      to_pack: { count: pending, value_paise: 54_900 * pending, late_count: 0 },
      delivery_charge_missing: true,
      on_the_way: { parcels: null },
      today: { orders: null, sales_paise: null, same_time_yesterday_paise: null },
      last_7_days: { sales_paise: null, previous_paise: null },
      running_out: null,
      pack_first: null,
      best_sellers: null,
    });
    const reads = harness
      .requested()
      .slice(before)
      .filter((path) => path !== "/admin/auth/me");
    expect(reads).toHaveLength(slots);
    expect(reads).toContain("/admin/settings/shipping");
    expect(reads.filter((path) => path === "/admin/orders")).toHaveLength(slots - 1);
  },
  20_000,
);

it("returns independent sales after two stale catalogue snapshots and completes on retry", async () => {
  let changes = 0;
  const update = { product: undefined as ReturnType<Harness["owner"]["shop"]["products"]["get"]> };
  harness = await dashboardHarness({
    intercept(url) {
      const product = update.product;
      if (product === undefined) return undefined;
      if (url.pathname === "/admin/products" && changes === 1) product.version += 1;
      if (url.pathname === `/admin/products/${product.id}` && changes < 2) {
        changes += 1;
        product.version += 1;
      }
      return undefined;
    },
  });
  harness.reset();
  update.product = [...harness.owner.shop.products.values()][0];
  for (let index = 0; index < 299; index += 1) harness.addOrder(HOUR + index);
  const before = harness.requested().length;
  const cold = await harness.owner.get("/insights?range=7d");
  expect(cold.status).toBe(200);
  expect(insightsAnswer.parse(cold.body)).toMatchObject({
    orders: 299,
    sales_paise: 16_415_100,
    cities: null,
    products: null,
  });
  const paths = harness.requested().slice(before);
  expect(paths.filter((path) => path.startsWith("/admin/products/"))).toHaveLength(2);
  expect(paths.filter((path) => path.startsWith("/admin/orders/"))).toHaveLength(298);
  const warmed = await harness.owner.get("/insights?range=7d");
  expect(warmed.status).toBe(200);
  const complete = insightsAnswer.parse(warmed.body);
  expect(complete.products?.[0]?.units).toBe(299);
  expect(complete.cities).toMatchObject([{ orders: 299 }]);
}, 20_000);

it.each([2_000, 2_001])(
  "keeps independent Home figures and applies the cap to a seven-day list of %i sales",
  async (count) => {
    harness = await dashboardHarness();
    harness.reset();
    const order = harness.addOrder(HOUR);
    for (let index = 1; index < count; index += 1) {
      harness.addOrder(48 * HOUR + index, (older) => {
        older.fulfillment_status = "delivered";
      });
    }
    const response = await harness.owner.get("/home");
    expect(response.status).toBe(200);
    const total = order.pricing.total_paise;
    expect(homeAnswer.parse(response.body)).toMatchObject({
      to_pack: { count: 1 },
      today: { orders: 1, sales_paise: total },
      last_7_days: { sales_paise: count === 2_000 ? total * count : null, previous_paise: 0 },
      running_out: null,
      best_sellers: null,
    });
  },
);

it("returns BACKEND_ERROR when the packing list is over the cap", async () => {
  let pages = 0;
  harness = await dashboardHarness({
    intercept(url) {
      if (url.pathname !== "/admin/orders" || url.searchParams.get("payment_status") !== "paid") {
        return undefined;
      }
      pages += 1;
      return Promise.resolve(Response.json({ items: [], next_cursor: String(pages) }));
    },
  });
  const response = await harness.owner.get("/home");
  expect(response.status).toBe(502);
  expect(errorEnvelope.parse(response.body).error.code).toBe("BACKEND_ERROR");
  expect(pages).toBe(40);
});

it("keeps current Insights figures when prior customer history is over the cap", async () => {
  let pages = 0;
  harness = await dashboardHarness({
    intercept(url) {
      if (
        url.pathname !== "/admin/orders" ||
        url.searchParams.has("created_from") ||
        !url.searchParams.has("created_to")
      ) {
        return undefined;
      }
      pages += 1;
      return Promise.resolve(Response.json({ items: [], next_cursor: String(pages) }));
    },
  });
  harness.reset();
  const order = harness.addOrder(HOUR);
  const response = await harness.owner.get("/insights?range=today");
  expect(response.status).toBe(200);
  expect(insightsAnswer.parse(response.body)).toMatchObject({
    orders: 1,
    sales_paise: order.pricing.total_paise,
    customers: null,
    cities: [{ city: order.shipping_address.city, orders: 1 }],
  });
  expect(pages).toBe(40);
});

it("rejects an order detail returned for a different ID", async () => {
  const data: { wrong?: ReturnType<Harness["addOrder"]> } = {};
  harness = await dashboardHarness({
    intercept(url) {
      if (!url.pathname.startsWith("/admin/orders/")) return undefined;
      return Promise.resolve(Response.json(data.wrong));
    },
  });
  harness.reset();
  const order = harness.addOrder(HOUR);
  data.wrong = { ...order, order_id: harness.fake.state.uid() };
  const response = await harness.owner.get("/insights?range=today");
  expect(response.status).toBe(502);
  expect(errorEnvelope.parse(response.body).error.code).toBe("BACKEND_ERROR");
});
