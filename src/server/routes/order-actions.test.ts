import { afterEach, describe, expect, it } from "vitest";
import {
  dashboardHarness,
  HOUR,
  MINUTE,
  NOW,
  type Harness,
  type Intercept,
} from "../../../dev/fake-backend/dashboard-harness.js";
import { errorEnvelope } from "../../shared/api/errors.js";
import { orderDetailAnswer } from "../../shared/api/orders.js";

let harness: Harness;
afterEach(async () => {
  await harness.close();
});

async function start(intercept?: Intercept) {
  harness = await dashboardHarness(intercept === undefined ? {} : { intercept });
  harness.reset();
  return harness;
}

const writes = () => harness.fetcher.mock.calls.filter(([, init]) => init?.method !== "GET");
const code = (response: { body: unknown }) => errorEnvelope.parse(response.body).error.code;
const version = { expected_version: 0 };
const shipment = { ...version, courier_partner: "Delhivery", awb_number: "AWB1" };
const cancellation = { ...version, reason: "out_of_stock", restock: true };

describe("order detail", () => {
  it("answers the order without internal references", async () => {
    const { addOrder, owner } = await start();
    const order = addOrder(HOUR, (made) => {
      made.customer.name = null;
      made.status_history = [
        {
          event: "shipped",
          from: "unfulfilled",
          to: "shipped",
          at: made.created_at,
          actor: `admin:${owner.adminId}`,
          note: null,
          changes: null,
        },
        {
          event: "tracking_updated",
          from: "shipped",
          to: "shipped",
          at: made.created_at,
          actor: "admin:someone-else",
          note: null,
          changes: null,
        },
      ];
    });
    const response = await owner.get(`/orders/${order.order_id}`);
    expect(response.status).toBe(200);
    const body = orderDetailAnswer.parse(response.body);
    expect(body.bookable_at).toBe(new Date(NOW - HOUR + 30 * MINUTE).toISOString());
    expect(body.server_time).toBe(new Date(NOW).toISOString());
    expect(body.status_history.map((entry) => entry.actor)).toEqual(["You", "PersAI"]);
    expect(body.tracking).toBeNull();
    const text = JSON.stringify(response.body);
    for (const hidden of [
      "checkout_id",
      "razorpay_order_id",
      "key_id",
      "stock_committed_quantity",
      "admin:",
    ]) {
      expect(text).not.toContain(hidden);
    }
  });

  it("does not reach another store's order or an unreadable id", async () => {
    const { addOrder, signIn } = await start();
    const order = addOrder(HOUR);
    const other = await signIn("second@fake.test");
    for (const path of [`/orders/${order.order_id}`, "/orders/not-an-id"]) {
      const response = await other.get(path);
      expect(response.status).toBe(404);
      expect(code(response)).toBe("ORDER_NOT_FOUND");
    }
    const ship = await other.post(`/orders/${order.order_id}/ship`, shipment);
    expect(ship.status).toBe(404);
    expect(order.fulfillment_status).toBe("unfulfilled");
  });
});

describe("the 30 minute hold", () => {
  it.each(["ship", "deliver"])("refuses to %s one second early", async (action) => {
    const { addOrder, owner } = await start();
    const order = addOrder(30 * MINUTE - 1000);
    const before = writes().length;
    const response = await owner.post(
      `/orders/${order.order_id}/${action}`,
      action === "ship" ? shipment : version,
    );
    expect(response.status).toBe(409);
    expect(errorEnvelope.parse(response.body).error).toMatchObject({
      code: "ORDER_ON_HOLD",
      details: { bookable_at: new Date(NOW + 1000).toISOString() },
    });
    expect(writes()).toHaveLength(before);
  });

  it.each(["ship", "deliver"])("lets you %s at exactly thirty minutes", async (action) => {
    const { addOrder, owner } = await start();
    const order = addOrder(30 * MINUTE);
    const response = await owner.post(
      `/orders/${order.order_id}/${action}`,
      action === "ship" ? shipment : version,
    );
    expect(response.status).toBe(200);
  });

  it("does not hold back delivery of a shipped order", async () => {
    const { addOrder, owner } = await start();
    const order = addOrder(MINUTE, (made) => {
      made.fulfillment_status = "shipped";
    });
    const response = await owner.post(`/orders/${order.order_id}/deliver`, version);
    expect(response.status).toBe(200);
  });
});

describe("shipping", () => {
  it("ships once when two requests arrive together", async () => {
    const { addOrder, owner } = await start();
    const order = addOrder(HOUR);
    const path = `/orders/${order.order_id}/ship`;
    const answers = await Promise.all([owner.post(path, shipment), owner.post(path, shipment)]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect(order.status_history).toHaveLength(1);
    expect(order.version).toBe(1);
    const done = answers.find((answer) => answer.status === 200);
    const body = orderDetailAnswer.parse(done?.body);
    expect(body.tracking).toEqual({
      courier_partner: "Delhivery",
      awb_number: "AWB1",
      tracking_url: null,
    });
    expect(body.status_history[0]?.actor).toBe("You");
  });

  it("refuses a stale version", async () => {
    const { addOrder, owner } = await start();
    const order = addOrder(HOUR, (made) => {
      made.version = 3;
    });
    const response = await owner.post(`/orders/${order.order_id}/ship`, shipment);
    expect(response.status).toBe(409);
    expect(code(response)).toBe("VERSION_CONFLICT");
  });

  it("changes tracking and delivers", async () => {
    const { addOrder, owner } = await start();
    const order = addOrder(HOUR);
    const path = `/orders/${order.order_id}`;
    await owner.post(`${path}/ship`, { ...shipment, tracking_url: "https://track.example/1" });
    const changed = await owner.patch(`${path}/tracking`, {
      expected_version: 1,
      awb_number: "AWB2",
      tracking_url: null,
    });
    expect(changed.status).toBe(200);
    expect(orderDetailAnswer.parse(changed.body).tracking).toMatchObject({
      awb_number: "AWB2",
      tracking_url: null,
    });
    const delivered = await owner.post(`${path}/deliver`, { expected_version: 2 });
    expect(orderDetailAnswer.parse(delivered.body).fulfillment_status).toBe("delivered");
    const again = await owner.post(`${path}/deliver`, { expected_version: 3 });
    expect(code(again)).toBe("INVALID_TRANSITION");
  });

  it.each([
    ["ship", { ...shipment, store_id: "x" }],
    ["ship", { ...shipment, actor: "admin:x" }],
    ["ship", { ...shipment, awb_number: " " }],
    ["ship", { ...shipment, tracking_url: "http://track.example" }],
    ["deliver", {}],
    ["cancel", { ...version, reason: "other" }],
    ["cancel", { ...version, reason: "bored", restock: true }],
    ["refunded", { ...version, razorpay_refund_id: "nope" }],
    ["refunded", { ...version, razorpay_refund_id: "rfnd_abc" }],
    ["refunded", { ...version, note: "" }],
    ["cancel", { ...version, reason: "other", restock: true, note: "  " }],
    ["ship", { ...shipment, courier_partner: "Delhi\nvery" }],
    ["ship", { ...shipment, awb_number: "AW\u0007B" }],
    ["ship", { ...shipment, tracking_url: "https://user:pass@track.example" }],
    ["ship", { ...shipment, tracking_url: "https://track.example/a b" }],
  ])("refuses a wrong %s body before the backend", async (action, body) => {
    const { addOrder, owner } = await start();
    const order = addOrder(HOUR);
    const before = harness.fetcher.mock.calls.length;
    const response = await owner.post(`/orders/${order.order_id}/${action}`, body);
    expect(response.status).toBe(400);
    expect(code(response)).toBe("VALIDATION_ERROR");
    expect(harness.fetcher.mock.calls.length).toBe(before);
  });

  it("refuses an empty tracking change and another site", async () => {
    const { addOrder, owner, app } = await start();
    const order = addOrder(HOUR);
    const path = `/orders/${order.order_id}`;
    expect((await owner.patch(`${path}/tracking`, version)).status).toBe(400);
    const foreign = await app
      .post(`/api/dashboard${path}/ship`)
      .set("Origin", "https://evil.example")
      .send(shipment);
    expect(foreign.status).toBe(403);
  });
});

describe("cancel and refund", () => {
  it("cancels with the seller's restock choice and records the refund once", async () => {
    const { addOrder, owner } = await start();
    const order = addOrder(MINUTE);
    const path = `/orders/${order.order_id}`;
    const cancelled = await owner.post(`${path}/cancel`, {
      ...cancellation,
      note: "Broken",
    });
    expect(cancelled.status).toBe(200);
    const body = orderDetailAnswer.parse(cancelled.body);
    expect(body.payment_status).toBe("refund_pending");
    expect(body.cancellation).toMatchObject({ restock: true, note: "Broken" });
    expect(cancelled.body).not.toHaveProperty("restock");
    expect(cancelled.body).not.toHaveProperty("refund_issue");
    const tab = await owner.post("/orders/search", { tab: "refunds" });
    expect(tab.body).toMatchObject({ items: [{ kind: "order", order_id: order.order_id }] });
    expect((tab.body as { items: unknown[] }).items).toHaveLength(1);
    const refunded = await owner.post(`${path}/refunded`, {
      expected_version: 1,
      razorpay_refund_id: "rfnd_abc123",
    });
    expect(orderDetailAnswer.parse(refunded.body).payment_status).toBe("refunded");
    const again = await owner.post(`${path}/refunded`, { expected_version: 2 });
    expect(code(again)).toBe("INVALID_TRANSITION");
    expect(order.refunds).toHaveLength(1);
  });

  it("resolves a stray payment once, only in its own store", async () => {
    const { addOrder, owner, signIn } = await start();
    const order = addOrder(HOUR);
    owner.shop.orders.delete(order.order_id);
    const payment = order.payment_details.razorpay_payment_id;
    owner.shop.refunds.set(order.checkout_id, {
      checkout_id: order.checkout_id,
      status: "paid",
      order_id: null,
      customer: { full_name: "Sample", phone_e164: "+919000000001" },
      razorpay_order_id: "order_x",
      payment: { mode: null, key_id: null },
      flagged_at: order.created_at,
      issues: [
        {
          reason: "paid_after_expiry",
          razorpay_payment_id: payment,
          amount_paise: 100,
          currency: "INR",
          detected_at: order.created_at,
          resolved_at: null,
          resolved_by: null,
          note: null,
        },
      ],
    });
    const path = `/refunds/${order.checkout_id}/resolve`;
    const body = { razorpay_payment_id: payment };
    expect((await owner.post(path, { razorpay_payment_id: "pay_abc" })).status).toBe(400);
    expect((await owner.post(path, { ...body, note: "" })).status).toBe(400);
    const other = await signIn("second@fake.test");
    expect(code(await other.post(path, body))).toBe("REFUND_ISSUE_NOT_FOUND");
    expect((await owner.post(path, { ...body, amount_paise: 1 })).status).toBe(400);
    const done = await owner.post(path, body);
    expect(done.status).toBe(204);
    expect(done.text).toBe("");
    expect(code(await owner.post(path, body))).toBe("REFUND_ALREADY_RESOLVED");
    expect(code(await owner.post("/refunds/not-an-id/resolve", body))).toBe(
      "REFUND_ISSUE_NOT_FOUND",
    );
  });
});

describe("a write that times out", () => {
  it.each([
    ["post", "ship", shipment],
    ["post", "deliver", version],
    ["patch", "tracking", { ...version, awb_number: "AWB9" }],
    ["post", "cancel", cancellation],
    ["post", "refunded", version],
  ] as const)("is sent once: %s %s", async (method, action, body) => {
    const { addOrder, owner } = await start((_url, init) =>
      init?.method === "GET" || _url.pathname.startsWith("/admin/auth/")
        ? undefined
        : Promise.reject(new DOMException("Timed out", "TimeoutError")),
    );
    const order = addOrder(HOUR);
    const before = writes().length;
    const response = await owner[method](`/orders/${order.order_id}/${action}`, body);
    expect(response.status).toBe(502);
    expect(code(response)).toBe("BACKEND_ERROR");
    expect(writes()).toHaveLength(before + 1);
  });

  it("leaves one shipment when the backend acted before the answer was lost", async () => {
    let lost = false;
    const { addOrder, owner } = await start((url, init) => {
      if (lost || !url.pathname.endsWith("/ship")) return undefined;
      lost = true;
      return fetch(url, init).then(() =>
        Promise.reject(new DOMException("Timed out", "TimeoutError")),
      );
    });
    const order = addOrder(HOUR);
    const path = `/orders/${order.order_id}`;
    expect((await owner.post(`${path}/ship`, shipment)).status).toBe(502);
    const read = orderDetailAnswer.parse((await owner.get(path)).body);
    expect(read).toMatchObject({ fulfillment_status: "shipped", version: 1 });
    expect(code(await owner.post(`${path}/ship`, shipment))).toBe("INVALID_TRANSITION");
    expect(order.status_history).toHaveLength(1);
  });

  it("is sent once: resolve", async () => {
    const { owner } = await start((url, init) =>
      url.pathname.endsWith("/resolve") && init?.method === "POST"
        ? Promise.reject(new DOMException("Timed out", "TimeoutError"))
        : undefined,
    );
    const before = writes().length;
    const response = await owner.post(`/refunds/${"a".repeat(24)}/resolve`, {
      razorpay_payment_id: "pay_abc123",
    });
    expect(response.status).toBe(502);
    expect(writes()).toHaveLength(before + 1);
  });
});
