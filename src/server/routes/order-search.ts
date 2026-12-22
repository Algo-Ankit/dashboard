import type { z } from "zod";
import { orderSearchAnswer, type orderSearchBody } from "../../shared/api/orders.js";
import { orderClock } from "../../shared/clock.js";
import { ApiError } from "../backend/client.js";
import type { createDetailMemory } from "../backend/detail-memory.js";
import { loadDetails } from "../backend/details.js";
import type { OrderReader, Scope } from "../backend/orders.js";
import { openPayments } from "./open-payments.js";
import { pageAfter } from "./order-pages.js";

type Search = z.output<typeof orderSearchBody>;
type Order = Awaited<ReturnType<OrderReader["page"]>>["items"][number];
type Payment = ReturnType<typeof openPayments>[number];
type Filter = { phone?: string; q?: string };

export interface OrderSources {
  reader: OrderReader;
  memory: ReturnType<typeof createDetailMemory>;
  now: () => number;
}

const tabFields: Record<Exclude<Search["tab"], "to_pack" | "refunds">, Record<string, string>> = {
  shipped: { fulfillment_status: "shipped" },
  delivered: { fulfillment_status: "delivered" },
  cancelled: { fulfillment_status: "cancelled" },
  all: {},
};

function filterFor(query: string | undefined): Filter {
  if (query === undefined) return {};
  const text = query.replace(/[\s#-]/g, "").replace(/^(?:\+91|0)/, "");
  if (/^[6-9]\d{9}$/.test(text)) return { phone: text };
  if (/^\d{1,12}$/.test(text)) return { q: text };
  throw new ApiError(400, {
    code: "UNSUPPORTED_SEARCH",
    message: "Search by order number or full phone number",
    details: null,
  });
}

function orderEntry(order: Order) {
  return { at: order.created_at, id: order.order_id, item: order };
}

async function toPack(reader: OrderReader, scope: Scope, search: Search, filter: Filter) {
  const fields = { payment_status: "paid", fulfillment_status: "unfulfilled", ...filter };
  const orders = await reader.orders(scope, fields);
  return pageAfter<Order>(orders.map(orderEntry), "oldest", search.cursor);
}

async function refunds(reader: OrderReader, scope: Scope, search: Search, filter: Filter) {
  const [orders, checkouts] = await Promise.all([
    reader.orders(scope, { payment_status: "refund_pending", ...filter }),
    filter.q === undefined ? reader.refunds(scope) : [],
  ]);
  const payments = openPayments(checkouts)
    .filter((payment) => filter.phone === undefined || payment.phone.endsWith(filter.phone))
    .map((payment) => ({
      at: payment.detected_at,
      id: `${payment.checkout_id}:${payment.razorpay_payment_id}`,
      item: payment,
    }));
  const entries = orders.map((order) => ({
    ...orderEntry(order),
    item: { ...order, kind: "order" as const },
  }));
  return pageAfter<Order | Payment>([...entries, ...payments], "newest", search.cursor);
}

async function found(reader: OrderReader, scope: Scope, search: Search) {
  const filter = filterFor(search.query);
  if (search.tab === "to_pack") return toPack(reader, scope, search, filter);
  if (search.tab === "refunds") return refunds(reader, scope, search, filter);
  const fields = { limit: "20", ...tabFields[search.tab], ...filter };
  return reader.page(scope, fields, search.cursor ?? null);
}

function paymentFacts(detail: { razorpay_payment_id: string; mode: string | null } | undefined) {
  return {
    razorpay_payment_id: detail?.razorpay_payment_id ?? null,
    mode: detail?.mode ?? null,
  };
}

async function withLines(sources: OrderSources, scope: Scope, items: (Order | Payment)[]) {
  const { reader, memory, now } = sources;
  const ids = items.flatMap((item) => ("order_id" in item ? [item.order_id] : []));
  const details = await loadDetails(
    ids,
    (id) => memory.orders.get(scope.storeId, id),
    async (id) => {
      memory.orders.remember(scope.storeId, await reader.detail(scope, id));
    },
  );
  return items.map((item) => {
    if (!("order_id" in item)) return item;
    const detail = details.get(item.order_id);
    const first = detail?.lines[0];
    return {
      ...item,
      ...("kind" in item ? paymentFacts(detail) : {}),
      bookable_at: orderClock(item.created_at, now()).bookableAt,
      city: detail?.city ?? null,
      line_count: detail?.lines.length ?? null,
      first_item: first ?? null,
    };
  });
}

export async function searchOrders(sources: OrderSources, scope: Scope, search: Search) {
  const page = await found(sources.reader, scope, search);
  return orderSearchAnswer.parse({
    items: await withLines(sources, scope, page.items),
    next_cursor: page.next_cursor,
    server_time: new Date(sources.now()).toISOString(),
  });
}
