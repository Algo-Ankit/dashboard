import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeBackend } from "./app.ts";

const origin = "http://localhost:5173";
const row = z.object({
  order_id: z.string(),
  order_number: z.string(),
  payment_status: z.string(),
});
const order = row.extend({
  version: z.int(),
  fulfillment_status: z.string(),
  customer: z.object({ id: z.string() }),
});
const page = z.object({ items: z.array(row), next_cursor: z.string().nullable() });
const issues = z.object({
  checkout_id: z.string(),
  issues: z.array(
    z.object({
      reason: z.string(),
      razorpay_payment_id: z.string(),
      resolved_at: z.string().nullable(),
    }),
  ),
});
const faults = z.object({ error: z.object({ code: z.string(), details: z.json() }) });
const orders = "/admin/orders";
const refunds = "/admin/payments/needs-refund";

async function fixture(email = "first@fake.test", fake = createFakeBackend()) {
  const app = request(fake.app);
  const login = await app
    .post("/admin/auth/login")
    .set("Origin", origin)
    .send({ email, password: "fake-owner" });
  const cookie = z.array(z.string()).parse(login.headers["set-cookie"])[0]?.split(";")[0] ?? "";
  const storeId =
    z.object({ stores: z.array(z.object({ id: z.string() })) }).parse(login.body).stores[0]?.id ??
    "";
  return {
    app,
    storeId,
    cookie,
    read: (path: string) => app.get(path).set("Cookie", cookie).set("X-Store-Id", storeId),
    write: (path: string, method: "post" | "patch" = "post") =>
      app[method](path).set("Cookie", cookie).set("X-Store-Id", storeId).set("Origin", origin),
  };
}

async function findOrder(user: Awaited<ReturnType<typeof fixture>>, status = "paid") {
  const list = await user.read(`${orders}?payment_status=${status}`);
  expect(list.status).toBe(200);
  const id = page.parse(list.body).items[0]?.order_id ?? "";
  const detail = await user.read(`${orders}/${id}`);
  expect(detail.status).toBe(200);
  return order.parse(detail.body);
}

describe("fake order and refund routes", () => {
  it("paginates, filters, resolves by number and rejects cross-store detail IDs", async () => {
    const fake = createFakeBackend();
    const first = await fixture("first@fake.test", fake);
    const second = await fixture("second@fake.test", fake);
    const list = page.parse((await first.read(`${orders}?limit=1`)).body);
    expect(list.items).toHaveLength(1);
    expect(list.next_cursor).toBeTruthy();
    const next = page.parse(
      (await first.read(`${orders}?limit=1&cursor=${z.string().parse(list.next_cursor)}`)).body,
    );
    const found = row.parse(list.items[0]);
    expect(row.parse(next.items[0]).order_id).not.toBe(found.order_id);
    const detail = await first.read(`${orders}/by-number/${found.order_number}`);
    expect(detail.status).toBe(200);
    expect(order.parse(detail.body).order_id).toBe(found.order_id);
    expect((await second.read(`${orders}/${found.order_id}`)).status).toBe(404);
    const forbidden = await second.app
      .get(orders)
      .set("Cookie", second.cookie)
      .set("X-Store-Id", first.storeId);
    expect(faults.parse(forbidden.body).error.code).toBe("ADMIN_STORE_FORBIDDEN");
    const search = await first.read(`${orders}?q=${found.order_number}`);
    expect(page.parse(search.body).items).toHaveLength(1);
    for (const query of [
      "q=not-a-number",
      "limit=51",
      "unexpected=1",
      "cursor=unknown",
      "created_from=2026-01-01",
    ]) {
      const invalid = await first.read(`${orders}?${query}`);
      expect(invalid.status).toBe(400);
      expect(faults.parse(invalid.body).error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("ships, edits tracking and delivers on a suspended store with version checks", async () => {
    const user = await fixture("suspended@fake.test");
    const before = await findOrder(user);
    const path = `${orders}/${before.order_id}`;
    const ship = {
      expected_version: before.version,
      courier_partner: "Courier",
      awb_number: "AWB",
    };
    expect(
      (await user.write(`${path}/ship`).send({ ...ship, tracking_url: "http://courier.example" }))
        .status,
    ).toBe(400);
    const shipped = await user.write(`${path}/ship`).send(ship);
    expect(shipped.status).toBe(200);
    expect(order.parse(shipped.body).fulfillment_status).toBe("shipped");
    const duplicate = await user.write(`${path}/ship`).send(ship);
    expect(faults.parse(duplicate.body).error).toEqual({
      code: "INVALID_TRANSITION",
      details: {
        status: "shipped",
        fulfillment_status: "shipped",
        payment_status: "paid",
        version: before.version + 1,
      },
    });
    const stale = await user
      .write(`${path}/tracking`, "patch")
      .send({ expected_version: before.version, awb_number: "NEW" });
    expect(faults.parse(stale.body).error).toEqual({
      code: "VERSION_CONFLICT",
      details: { current_version: before.version + 1 },
    });
    const tracked = await user.write(`${path}/tracking`, "patch").send({
      expected_version: before.version + 1,
      tracking_url: "https://courier.example/awb",
    });
    expect(tracked.status).toBe(200);
    const delivered = await user
      .write(`${path}/deliver`)
      .send({ expected_version: before.version + 2 });
    expect(order.parse(delivered.body).fulfillment_status).toBe("delivered");
    const invalid = await user
      .write(`${path}/deliver`)
      .send({ expected_version: before.version + 3 });
    expect(faults.parse(invalid.body).error.code).toBe("INVALID_TRANSITION");
  });

  it("cancels an order, updates its refund issue and resolves stray payments", async () => {
    const user = await fixture();
    const before = await findOrder(user);
    const path = `${orders}/${before.order_id}`;
    const cancelled = await user.write(`${path}/cancel`).send({
      expected_version: before.version,
      reason: "customer_request",
      restock: false,
    });
    expect(cancelled.status).toBe(200);
    expect(order.parse(cancelled.body).payment_status).toBe("refund_pending");
    expect(cancelled.body).toMatchObject({
      restock: [],
      refund_issue: "recorded",
    });
    const refunded = await user
      .write(`${path}/mark-refunded`)
      .send({ expected_version: before.version + 1 });
    expect(order.parse(refunded.body).payment_status).toBe("refunded");
    const open = z.object({ items: z.array(issues) }).parse((await user.read(refunds)).body).items;
    const stray = open.find((item) =>
      item.issues.some((issue) => issue.reason !== "order_cancelled"),
    );
    expect(stray).toBeDefined();
    const resolveUrl = `${refunds}/${stray?.checkout_id ?? ""}/resolve`;
    const body = { razorpay_payment_id: stray?.issues[0]?.razorpay_payment_id };
    const resolved = await user.write(resolveUrl).send(body);
    expect(issues.parse(resolved.body).issues[0]?.resolved_at).toBe("2026-01-02T00:00:00.000Z");
    expect(faults.parse((await user.write(resolveUrl).send(body)).body).error.code).toBe(
      "REFUND_ALREADY_RESOLVED",
    );
    const all = z
      .object({ items: z.array(issues) })
      .parse((await user.read(`${refunds}?include_resolved=true`)).body).items;
    expect(all.length).toBeGreaterThan(open.length);
  });
});
