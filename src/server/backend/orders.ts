import { z } from "zod";
import { type createBackendClient, readList } from "./client.js";

type Backend = ReturnType<typeof createBackendClient>;
interface Scope {
  sessionId: string;
  storeId: string;
}

const nullableString = z.string().nullable();
const paymentStatus = z.enum(["paid", "refund_pending", "refunded"]);
const listOrder = z.object({
  order_id: z.string().min(1),
  order_number: z.union([z.string(), z.int().nonnegative()]),
  status: z.string(),
  payment_status: paymentStatus,
  fulfillment_status: z.enum(["unfulfilled", "shipped", "delivered", "cancelled"]),
  total_paise: z.int().nonnegative(),
  item_count: z.int().nonnegative(),
  customer: z.object({ name: nullableString, phone: nullableString }),
  created_at: z.iso.datetime(),
});
const issue = z.object({
  reason: z.string(),
  razorpay_payment_id: z.string(),
  amount_paise: z.int().nonnegative(),
  currency: z.string(),
  detected_at: z.iso.datetime(),
  resolved_at: z.iso.datetime().nullable(),
  resolved_by: nullableString,
  note: nullableString,
});
const refund = z.object({
  checkout_id: z.string(),
  status: z.string(),
  order_id: nullableString,
  customer: z.object({ full_name: z.string(), phone_e164: z.string() }),
  razorpay_order_id: z.string(),
  payment: z.object({ mode: nullableString, key_id: nullableString }),
  flagged_at: z.iso.datetime(),
  issues: z.array(issue),
});

function list<Schema extends z.ZodType>(schema: Schema) {
  return z.object({ items: z.array(schema).max(50), next_cursor: z.string().min(1).nullable() });
}

const orderPage = list(listOrder);
const refundPage = list(refund);

function queryFor(cursor: string | null, fields: Record<string, string> = {}): URLSearchParams {
  const query = new URLSearchParams({ limit: "50", ...fields });
  if (cursor !== null) query.set("cursor", cursor);
  return query;
}

export function createOrderReader(backend: Backend) {
  return {
    orders(scope: Scope, payment_status: z.output<typeof paymentStatus>) {
      const fields: Record<string, string> = { payment_status };
      if (payment_status === "paid") fields["fulfillment_status"] = "unfulfilled";
      return readList(
        async (cursor) =>
          (
            await backend({
              path: "/admin/orders",
              query: queryFor(cursor, fields),
              schema: orderPage,
              scope,
            })
          ).body,
      );
    },
    refunds(scope: Scope) {
      return readList(
        async (cursor) =>
          (
            await backend({
              path: "/admin/payments/needs-refund",
              query: queryFor(cursor),
              schema: refundPage,
              scope,
            })
          ).body,
      );
    },
  };
}
