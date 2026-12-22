import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorEnvelope } from "../../shared/api/errors.js";
import { createApp } from "../app.js";

const summaryUrl = "/api/dashboard/orders/summary";
const token = "c".repeat(43);
const storeId = "d".repeat(24);
const cookie = `dashboard=${token}`;
const at = Date.UTC(2026, 0, 2);
const iso = (age = 0) => new Date(at - age).toISOString();

const account = {
  admin: { id: "owner", email: "owner@example.test", role: "store_owner" },
  stores: [{ id: storeId, name: "Store", slug: "store", status: "active" }],
};
const order = (age: number, payment_status = "paid") => ({
  order_id: `order-${String(age)}`,
  order_number: "1001",
  status: payment_status === "paid" ? "paid" : "cancelled",
  payment_status,
  fulfillment_status: payment_status === "paid" ? "unfulfilled" : "cancelled",
  total_paise: 124_501,
  item_count: 1,
  customer: { name: null, phone: null },
  created_at: iso(age),
});
const issue = (reason: string, resolved_at: string | null = null) => ({
  reason,
  razorpay_payment_id: "pay_example",
  amount_paise: 124_501,
  currency: "INR",
  detected_at: iso(),
  resolved_at,
  resolved_by: null,
  note: null,
});
const payment = {
  checkout_id: "checkout",
  status: "paid",
  order_id: null,
  customer: { full_name: "Example", phone_e164: "+919876543210" },
  razorpay_order_id: "order_example",
  payment: { mode: "upi", key_id: "example" },
  flagged_at: iso(),
  issues: [issue("order_cancelled"), issue("stray"), issue("stray"), issue("stray", iso())],
};

function page(items: unknown[], next_cursor: string | null = null) {
  return Response.json({ items, next_cursor });
}

function fixture(read: (url: URL) => Response) {
  const log = vi.fn<(line: string) => void>();
  const fetcher = vi.fn<typeof fetch>((input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    return Promise.resolve(url.pathname === "/admin/auth/me" ? Response.json(account) : read(url));
  });
  return {
    app: request(createApp({ webRoot: ".", previewEnabled: false, now: () => at, fetcher, log })),
    fetcher,
    log,
  };
}

describe("order summary", () => {
  it("counts ready orders, strict late boundaries and open refund items across pages", async () => {
    const { app, fetcher, log } = fixture((url) => {
      if (url.pathname === "/admin/payments/needs-refund") return page([payment]);
      if (url.searchParams.get("payment_status") === "refund_pending")
        return page([order(0, "refund_pending")]);
      if (url.searchParams.get("cursor") === "next") return page([order(86_400_001)]);
      return page([order(1_799_999), order(1_800_000), order(86_400_000)], "next");
    });
    const response = await app.get(summaryUrl).set("Cookie", cookie);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      to_pack: 3,
      late: 1,
      waiting_paise: 373_503,
      refunds: 3,
      server_time: iso(),
    });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(fetcher).toHaveBeenCalledTimes(5);
    for (const [, init] of fetcher.mock.calls.slice(1)) {
      const headers = new Headers(init?.headers);
      expect(headers.get("Cookie")).toBe(`admin_session=${token}`);
      expect(headers.get("X-Store-Id")).toBe(storeId);
    }
    expect(JSON.stringify(log.mock.calls)).not.toContain("9876543210");
  });

  it("returns zeroes when lists are empty and requires a visitor session", async () => {
    const { app, fetcher } = fixture(() => page([]));
    const anonymous = await app.get(summaryUrl);
    expect(anonymous.status).toBe(401);
    expect(errorEnvelope.parse(anonymous.body).error.code).toBe("SESSION_ENDED");
    expect(fetcher).not.toHaveBeenCalled();
    const response = await app.get(summaryUrl).set("Cookie", cookie);
    expect(response.body).toEqual({
      to_pack: 0,
      late: 0,
      waiting_paise: 0,
      refunds: 0,
      server_time: iso(),
    });
  });

  it.each(["orders", "refunds"])(
    "rejects an incomplete %s list at forty pages",
    async (longList) => {
      let calls = 0;
      const { app } = fixture((url) => {
        if (longList === "orders" && url.searchParams.get("payment_status") === "paid") {
          calls += 1;
          return page([order(1_800_000)], String(calls));
        }
        if (longList === "refunds" && url.pathname === "/admin/payments/needs-refund") {
          calls += 1;
          return page([], String(calls));
        }
        return page([]);
      });
      const response = await app.get(summaryUrl).set("Cookie", cookie);
      expect(response.status).toBe(502);
      expect(errorEnvelope.parse(response.body).error.code).toBe("BACKEND_ERROR");
      expect(calls).toBe(40);
    },
  );

  it("rejects unreadable successful answers and forwards backend rate limits", async () => {
    const bad = fixture((url) =>
      url.searchParams.get("payment_status") === "paid"
        ? page([{ ...order(1_800_000), total_paise: 12.5 }])
        : page([]),
    );
    const invalid = await bad.app.get(summaryUrl).set("Cookie", cookie);
    expect(invalid.status).toBe(502);
    expect(errorEnvelope.parse(invalid.body).error.code).toBe("BACKEND_ERROR");
    const limit = fixture(() =>
      Response.json(
        { error: { code: "RATE_LIMITED", message: "Wait", details: { retry_after_seconds: 12 } } },
        { status: 429, headers: { "Retry-After": "12" } },
      ),
    );
    const limited = await limit.app.get(summaryUrl).set("Cookie", cookie);
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBe("12");
    expect(errorEnvelope.parse(limited.body).error.details).toEqual({ retry_after_seconds: 12 });
  });
});
