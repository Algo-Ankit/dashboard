import { z } from "zod";
import { orderDetailFields, orderRow } from "../../shared/api/orders.js";
import { type createBackendClient, readList } from "./client.js";

type Backend = ReturnType<typeof createBackendClient>;
export interface Scope {
  sessionId: string;
  storeId: string;
  claimFigureRead?: () => void;
}

const nullableString = z.string().nullable();
const listOrder = orderRow.extend({ status: z.string() });
export type ListedOrder = z.output<typeof listOrder>;

export function uniqueOrders(orders: ListedOrder[]) {
  return [...new Map(orders.map((order) => [order.order_id, order])).values()];
}

export function sale(order: ListedOrder) {
  return order.status !== "cancelled" && order.fulfillment_status !== "cancelled";
}

export function pendingSale(order: ListedOrder) {
  return (
    sale(order) && order.payment_status === "paid" && order.fulfillment_status === "unfulfilled"
  );
}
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
const resolved = z.object({ checkout_id: z.string() });

function list<Schema extends z.ZodType>(schema: Schema) {
  return z.object({ items: z.array(schema).max(50), next_cursor: z.string().min(1).nullable() });
}

const orderPage = list(listOrder);
const refundPage = list(refund);

function queryFor(cursor: string | null, fields: Record<string, string>): URLSearchParams {
  const query = new URLSearchParams(fields);
  if (cursor !== null) query.set("cursor", cursor);
  return query;
}

export function createOrderReader(backend: Backend) {
  async function page(scope: Scope, fields: Record<string, string>, cursor: string | null) {
    const query = queryFor(cursor, fields);
    return (await backend({ path: "/admin/orders", query, schema: orderPage, scope })).body;
  }

  return {
    page,
    orders(scope: Scope, fields: Record<string, string>) {
      return readList((cursor) => page(scope, { limit: "50", ...fields }, cursor));
    },
    refunds(scope: Scope) {
      return readList(async (cursor) => {
        const query = queryFor(cursor, { limit: "50" });
        const path = "/admin/payments/needs-refund";
        return (await backend({ path, query, schema: refundPage, scope })).body;
      });
    },
    async detail(scope: Scope, orderId: string) {
      const path = `/admin/orders/${orderId}`;
      const schema = orderDetailFields.refine((order) => order.order_id === orderId);
      return (await backend({ path, schema, scope })).body;
    },
    async act(
      scope: Scope,
      orderId: string,
      action: { method: "POST" | "PATCH"; name: string; body: unknown },
    ) {
      const { method, name, body } = action;
      const path = `/admin/orders/${orderId}/${name}`;
      return (await backend({ path, method, body, schema: orderDetailFields, scope })).body;
    },
    async resolve(scope: Scope, checkoutId: string, body: unknown): Promise<void> {
      const path = `/admin/payments/needs-refund/${checkoutId}/resolve`;
      await backend({ path, method: "POST", body, schema: resolved, scope });
    },
  };
}

export type OrderReader = ReturnType<typeof createOrderReader>;
