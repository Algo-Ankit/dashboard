import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  dashboardHarness,
  HOUR,
  MINUTE,
  NOW,
  type Harness,
} from "../../../dev/fake-backend/dashboard-harness.js";
import { createRefund } from "../../../dev/fake-backend/orders-data.js";
import { errorEnvelope } from "../../shared/api/errors.js";
import { orderSearchAnswer } from "../../shared/api/orders.js";
import { createDetailMemory } from "../backend/detail-memory.js";

let harness: Harness;

afterEach(async () => {
  await harness.close();
});

async function start(options: Parameters<typeof dashboardHarness>[0] = {}) {
  harness = await dashboardHarness(options);
  harness.reset();
  return harness;
}

async function search(body: object) {
  const response = await harness.owner.post("/orders/search", body);
  expect(response.status).toBe(200);
  return orderSearchAnswer.parse(response.body);
}

const ids = (answer: Awaited<ReturnType<typeof search>>) =>
  answer.items.map((item) => ("order_id" in item ? item.order_id : item.razorpay_payment_id));

async function everyPage(body: object) {
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const answer: Awaited<ReturnType<typeof search>> = await search(
      cursor === null ? body : { ...body, cursor },
    );
    seen.push(...ids(answer));
    cursor = answer.next_cursor;
  } while (cursor !== null);
  return seen;
}

describe("to pack", () => {
  it("lists oldest first with held orders, lines, city and the bookable time", async () => {
    const { addOrder } = await start();
    const held = addOrder(10 * MINUTE);
    const old = addOrder(5 * HOUR, (order) => {
      const line = order.lines[0];
      if (line) line.image = { url: "https://images.example/a.jpg", alt_text: null };
      order.customer.name = null;
    });
    addOrder(HOUR, (order) => {
      order.fulfillment_status = "shipped";
    });
    const answer = await search({ tab: "to_pack" });
    expect(ids(answer)).toEqual([old.order_id, held.order_id]);
    expect(answer.server_time).toBe(new Date(NOW).toISOString());
    expect(answer.items[0]).toEqual({
      order_id: old.order_id,
      order_number: old.order_number,
      payment_status: "paid",
      fulfillment_status: "unfulfilled",
      total_paise: old.pricing.total_paise,
      item_count: 1,
      customer: { name: null, phone: "+919000000001" },
      created_at: old.created_at,
      bookable_at: new Date(NOW - 5 * HOUR + 30 * MINUTE).toISOString(),
      city: "Pune",
      line_count: 1,
      first_item: {
        title: old.lines[0]?.title,
        variant_title: old.lines[0]?.variant_title,
        quantity: 1,
        image_url: "https://images.example/a.jpg",
      },
    });
  });

  it("neither repeats nor skips while orders arrive and leave between pages", async () => {
    const { addOrder, owner } = await start();
    const orders = Array.from({ length: 45 }, (_, index) =>
      addOrder((100 - Math.floor(index / 2)) * MINUTE),
    );
    const first = await search({ tab: "to_pack" });
    expect(first.items).toHaveLength(20);
    const gone = [ids(first)[0], ids(first)[19]];
    for (const id of gone) owner.shop.orders.delete(id ?? "");
    const arrived = addOrder(0);
    const rest: string[] = [];
    let cursor = first.next_cursor;
    while (cursor !== null) {
      const page: Awaited<ReturnType<typeof search>> = await search({ tab: "to_pack", cursor });
      rest.push(...ids(page));
      cursor = page.next_cursor;
    }
    const all = [...ids(first), ...rest];
    expect(new Set(all).size).toBe(all.length);
    expect(new Set(all)).toEqual(new Set([...orders, arrived].map((order) => order.order_id)));
    expect(rest.at(-1)).toBe(arrived.order_id);
  });

  it.each([
    ["to_pack", "paid", "unfulfilled"],
    ["refunds", "refund_pending", "cancelled"],
  ] as const)("pages %s orders of one instant without gaps", async (tab, payment, state) => {
    const { addOrder } = await start();
    const orders = Array.from({ length: 45 }, () =>
      addOrder(HOUR, (order) => {
        order.payment_status = payment;
        order.fulfillment_status = state;
      }),
    );
    const seen = await everyPage({ tab });
    expect(seen).toHaveLength(45);
    expect(new Set(seen)).toEqual(new Set(orders.map((order) => order.order_id)));
  });

  it("lists an order once when two backend pages both carry it", async () => {
    const rows: object[] = [];
    const { addOrder } = await start({
      intercept: (url) => {
        if (url.pathname !== "/admin/orders") return undefined;
        const next = url.searchParams.has("cursor") ? null : "second";
        return Promise.resolve(Response.json({ items: rows, next_cursor: next }));
      },
    });
    const order = addOrder(HOUR);
    const { order_id, order_number, status, payment_status, fulfillment_status, created_at } =
      order;
    rows.push({
      order_id,
      order_number,
      status,
      payment_status,
      fulfillment_status,
      total_paise: order.pricing.total_paise,
      item_count: 1,
      customer: { name: null, phone: null },
      created_at,
    });
    expect(ids(await search({ tab: "to_pack" }))).toEqual([order_id]);
  });

  it("fails rather than show part of a list longer than forty pages", async () => {
    let calls = 0;
    await start({
      intercept: (url) => {
        if (url.pathname !== "/admin/orders") return undefined;
        calls += 1;
        return Promise.resolve(Response.json({ items: [], next_cursor: String(calls) }));
      },
    });
    const response = await harness.owner.post("/orders/search", { tab: "to_pack" });
    expect(response.status).toBe(502);
  });

  it("refuses a cursor it did not make", async () => {
    await start();
    const response = await harness.owner.post("/orders/search", {
      tab: "to_pack",
      cursor: "nonsense",
    });
    expect(response.status).toBe(400);
  });
});

describe("other tabs", () => {
  it("filters by state, newest first, and follows the backend cursor", async () => {
    const { addOrder } = await start();
    const make = (age: number, state: "shipped" | "delivered" | "cancelled") =>
      addOrder(age, (order) => {
        order.fulfillment_status = state;
      });
    const shipped = Array.from({ length: 25 }, (_, index) => make((index + 1) * HOUR, "shipped"));
    const delivered = make(HOUR, "delivered");
    const cancelled = make(HOUR, "cancelled");
    expect(await everyPage({ tab: "shipped" })).toEqual(shipped.map((order) => order.order_id));
    expect(await everyPage({ tab: "delivered" })).toEqual([delivered.order_id]);
    expect(await everyPage({ tab: "cancelled" })).toEqual([cancelled.order_id]);
    expect(await everyPage({ tab: "all" })).toHaveLength(27);
  });
});

describe("orders from before the status list", () => {
  it("still lists and opens them, with the status the backend holds", async () => {
    const { addOrder, owner } = await start();
    const order = addOrder(HOUR, (made) => {
      Object.assign(made, { payment_status: "cod", fulfillment_status: "processing" });
    });
    const answer = await search({ tab: "all" });
    expect(answer.items[0]).toMatchObject({
      order_id: order.order_id,
      payment_status: "cod",
      fulfillment_status: "processing",
    });
    expect((await owner.get(`/orders/${order.order_id}`)).status).toBe(200);
  });
});

describe("search text", () => {
  it.each(["9000000002", "+91 90000-00002", "09000000002", "90000 00002"])(
    "reads %s as a phone without logging it",
    async (query) => {
      const { addOrder, log } = await start();
      addOrder(HOUR);
      const wanted = addOrder(HOUR, (order) => {
        order.customer.phone = "+919000000002";
      });
      expect(ids(await search({ tab: "all", query }))).toEqual([wanted.order_id]);
      expect(JSON.stringify(log.mock.calls)).not.toContain("00002");
    },
  );

  it("reads other digits as the start of an order number", async () => {
    const { addOrder } = await start();
    const wanted = addOrder(HOUR);
    addOrder(HOUR);
    const answer = await search({ tab: "to_pack", query: `#${wanted.order_number}` });
    expect(ids(answer)).toEqual([wanted.order_id]);
  });

  it.each(["asha", "1234567890123", "", "  ", "90000a0002", "+91"])("refuses %j", async (query) => {
    const { requested } = await start();
    const before = requested().length;
    const response = await harness.owner.post("/orders/search", { tab: "all", query });
    expect(response.status).toBe(400);
    expect(errorEnvelope.parse(response.body).error.code).toBe("UNSUPPORTED_SEARCH");
    expect(
      requested()
        .slice(before)
        .filter((path) => path.includes("orders")),
    ).toEqual([]);
  });

  it("takes only the documented body from our own pages and a signed-in seller", async () => {
    await start();
    const { app, owner } = harness;
    expect((await owner.post("/orders/search", { tab: "all", store_id: "x" })).status).toBe(400);
    expect((await owner.post("/orders/search", { tab: "late" })).status).toBe(400);
    const url = "/api/dashboard/orders/search";
    const foreign = await app.post(url).set("Origin", "https://evil.example").send({ tab: "all" });
    expect(foreign.status).toBe(403);
    const anonymous = await app
      .post(url)
      .set("Origin", "http://localhost:5173")
      .send({ tab: "all" });
    expect(anonymous.status).toBe(401);
  });
});

describe("refunds tab", () => {
  async function seed(options?: Parameters<typeof start>[0]) {
    const { addOrder, owner } = await start(options);
    const at = (age: number) => new Date(NOW - age).toISOString();
    const pending = addOrder(3 * HOUR, (order) => {
      order.fulfillment_status = "cancelled";
      order.payment_status = "refund_pending";
    });
    const stray = addOrder(HOUR, (order) => {
      order.shipping_address.phone_e164 = "+919000000009";
    });
    owner.shop.orders.delete(stray.order_id);
    const lists = [
      createRefund(pending, "order_cancelled", at(2 * HOUR)),
      createRefund(stray, "late_payment", at(HOUR), null),
    ];
    for (const refund of lists) owner.shop.refunds.set(refund.checkout_id, refund);
    return { pending, stray };
  }

  it("shows each refund once and agrees with the summary count", async () => {
    const { pending, stray } = await seed();
    const answer = await search({ tab: "refunds" });
    expect(answer.items.map((item) => item.kind)).toEqual(["payment", "order"]);
    expect(answer.items[0]).toEqual({
      kind: "payment",
      checkout_id: stray.checkout_id,
      razorpay_payment_id: stray.payment_details.razorpay_payment_id,
      customer_name: "Sample customer",
      phone: "+919000000009",
      amount_paise: stray.pricing.total_paise,
      reason: "late_payment",
      detected_at: new Date(NOW - HOUR).toISOString(),
    });
    expect(answer.items[1]).toMatchObject({ kind: "order", order_id: pending.order_id });
    const summary = await harness.owner.get("/orders/summary");
    expect(summary.body).toMatchObject({ refunds: 2 });
  });

  it("agrees with the summary when backend refund pages overlap", async () => {
    const list = z.object({ items: z.array(z.unknown()) });
    await seed({
      intercept: (url, init) => {
        const refundList =
          url.pathname === "/admin/payments/needs-refund" ||
          (url.pathname === "/admin/orders" &&
            url.searchParams.get("payment_status") === "refund_pending");
        if (!refundList) return undefined;
        const next_cursor = url.searchParams.has("cursor") ? null : "overlap";
        url.searchParams.delete("cursor");
        return fetch(url, init).then(async (response) =>
          Response.json({ ...list.parse(await response.json()), next_cursor }),
        );
      },
    });
    const seen = await everyPage({ tab: "refunds" });
    expect(seen).toHaveLength(2);
    const summary = await harness.owner.get("/orders/summary");
    expect(summary.status).toBe(200);
    expect(summary.body).toMatchObject({ refunds: seen.length });
  });

  it("finds a payment by phone and leaves payments out of a number search", async () => {
    const { pending, stray } = await seed();
    const byPhone = await search({ tab: "refunds", query: "9000000009" });
    expect(ids(byPhone)).toEqual([stray.payment_details.razorpay_payment_id]);
    const byNumber = await search({ tab: "refunds", query: pending.order_number });
    expect(ids(byNumber)).toEqual([pending.order_id]);
  });

  it("pages orders and payments together without repeats", async () => {
    const { addOrder, owner } = await start();
    for (let index = 0; index < 23; index += 1) {
      const order = addOrder((index + 1) * MINUTE, (made) => {
        made.payment_status = "refund_pending";
        made.fulfillment_status = "cancelled";
      });
      const other = addOrder((index + 1) * MINUTE);
      owner.shop.orders.delete(other.order_id);
      const refund = createRefund(other, "late_payment", order.created_at, null);
      owner.shop.refunds.set(refund.checkout_id, refund);
    }
    const seen = await everyPage({ tab: "refunds" });
    expect(seen).toHaveLength(46);
    expect(new Set(seen).size).toBe(46);
  });
});

describe("what the server keeps", () => {
  it("logs and remembers no name, phone or street", async () => {
    const memory = createDetailMemory();
    const { addOrder, owner, log } = await start({ memory });
    const order = addOrder(HOUR, (made) => {
      made.customer = { ...made.customer, name: "Hidden Person", phone: "+919111111111" };
      made.shipping_address = {
        ...made.shipping_address,
        full_name: "Hidden Person",
        phone_e164: "+919111111111",
        line1: "Hidden Street",
      };
    });
    await search({ tab: "to_pack", query: "9111111111" });
    await owner.get(`/orders/${order.order_id}`);
    const kept = JSON.stringify(memory.orders.get(owner.storeId, order.order_id));
    expect(kept).toContain("Pune");
    for (const secret of ["Hidden", "9111111111"]) {
      expect(kept).not.toContain(secret);
      expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
    }
  });

  it("logs the type of an unexpected error and nothing it says", async () => {
    const memory = createDetailMemory();
    memory.orders.get = () => {
      throw new TypeError("Hidden Person +919111111111");
    };
    const { addOrder, owner, log } = await start({ memory });
    addOrder(HOUR);
    const response = await owner.post("/orders/search", { tab: "to_pack" });
    expect(response.status).toBe(500);
    const lines = JSON.stringify(log.mock.calls);
    expect(lines).toContain("TypeError");
    expect(lines).not.toContain("Hidden");
  });

  it("reads an order detail only once for the lists", async () => {
    const { addOrder, requested } = await start();
    const order = addOrder(HOUR);
    await search({ tab: "to_pack" });
    await search({ tab: "to_pack" });
    const reads = requested().filter((path) => path === `/admin/orders/${order.order_id}`);
    expect(reads).toHaveLength(1);
  });
});
