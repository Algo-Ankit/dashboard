import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeBackend } from "./app.ts";
import { createRefund, type Order } from "./orders-data.ts";

const origin = "http://localhost:5173";
const list = z.object({
  items: z.array(
    z.object({
      checkout_id: z.string(),
      issues: z.array(z.object({ reason: z.string(), resolved_at: z.string().nullable() })),
    }),
  ),
});
const fault = z.object({ error: z.object({ code: z.string() }) });
const version = { expected_version: 0 };
const shipment = { ...version, courier_partner: "Courier", awb_number: "AWB" };
const cancellation = { ...version, reason: "other" };

async function fixture() {
  const fake = createFakeBackend();
  const app = request(fake.app);
  const login = await app
    .post("/admin/auth/login")
    .set("Origin", origin)
    .send({ email: "first@fake.test", password: "fake-owner" });
  const cookie = z.array(z.string()).parse(login.headers["set-cookie"])[0]?.split(";")[0] ?? "";
  const storeId = fake.state.accounts.get("first@fake.test")?.stores[0]?.id ?? "";
  const shop = fake.state.shops.get(storeId);
  const order = [...(shop?.orders.values() ?? [])].find(
    (item) => item.payment_status === "paid" && item.fulfillment_status === "unfulfilled",
  );
  if (shop === undefined || order === undefined) throw new Error("Missing fake order");
  return {
    shop,
    order,
    read: (path: string) => app.get(path).set("Cookie", cookie).set("X-Store-Id", storeId),
    write: (path: string, method: "post" | "patch" = "post") =>
      app[method](path).set("Cookie", cookie).set("X-Store-Id", storeId).set("Origin", origin),
  };
}

const at = (order: Order, action: string) => `/admin/orders/${order.order_id}/${action}`;
const refunds = "/admin/payments/needs-refund";

describe("fake order rules match the backend", () => {
  it("checks the order's state before its version", async () => {
    const { order, write } = await fixture();
    await write(at(order, "ship")).send(shipment);
    const again = await write(at(order, "ship")).send(shipment);
    expect(fault.parse(again.body).error.code).toBe("INVALID_TRANSITION");
  });

  it("changes nothing for tracking that is already there", async () => {
    const { order, write } = await fixture();
    await write(at(order, "ship")).send(shipment);
    const same = { expected_version: 1, awb_number: "AWB" };
    expect((await write(at(order, "tracking"), "patch").send(same)).status).toBe(200);
    expect(order.version).toBe(1);
    expect(order.status_history).toHaveLength(1);
    const stale = await write(at(order, "tracking"), "patch").send({
      ...same,
      expected_version: 0,
    });
    expect(fault.parse(stale.body).error.code).toBe("VERSION_CONFLICT");
  });

  it("keeps a duplicate payment when the order is cancelled, and lists resolved issues", async () => {
    const { shop, order, read, write } = await fixture();
    const duplicate = createRefund(order, "duplicate_payment", order.created_at);
    const [issue] = duplicate.issues;
    if (issue) issue.razorpay_payment_id = "pay_second000";
    shop.refunds.set(duplicate.checkout_id, duplicate);
    const cancelled = await write(at(order, "cancel")).send(cancellation);
    expect(cancelled.body).toMatchObject({ refund_issue: "recorded" });
    await write(at(order, "mark-refunded")).send({ expected_version: 1 });
    const found = list
      .parse((await read(refunds)).body)
      .items.find((item) => item.checkout_id === order.checkout_id);
    expect(found?.issues.map((entry) => [entry.reason, entry.resolved_at === null])).toEqual([
      ["duplicate_payment", true],
      ["order_cancelled", false],
    ]);
    expect((await read(`${refunds}?include_resolved=false`)).status).toBe(400);
  });

  it.each([
    ["ship", { ...shipment, courier_partner: "Cou\nrier" }],
    ["ship", { ...shipment, awb_number: "AW\u0007B" }],
    ["ship", { ...shipment, tracking_url: "https://user:pass@courier.example" }],
    ["ship", { ...shipment, tracking_url: "https://courier.example/a b" }],
    ["cancel", { ...cancellation, note: "  " }],
    ["mark-refunded", { ...version, note: "" }],
    ["mark-refunded", { ...version, razorpay_refund_id: "rfnd_abc" }],
  ])("refuses a %s body the backend refuses: %j", async (action, body) => {
    const { order, write } = await fixture();
    const response = await write(at(order, action)).send(body);
    expect(fault.parse(response.body).error.code).toBe("VALIDATION_ERROR");
  });

  it.each([{ razorpay_payment_id: "pay_abc" }, { razorpay_payment_id: "pay_abc123", note: "" }])(
    "refuses a resolve body the backend refuses: %j",
    async (body) => {
      const { order, write } = await fixture();
      const response = await write(`${refunds}/${order.checkout_id}/resolve`).send(body);
      expect(fault.parse(response.body).error.code).toBe("VALIDATION_ERROR");
    },
  );
});
