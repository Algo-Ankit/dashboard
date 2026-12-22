import { istDayRange } from "../../shared/clock.js";
import { ListLimitError } from "./client.js";
import type { createDetailMemory } from "./detail-memory.js";
import { loadDetails } from "./details.js";
import { type OrderReader, pendingSale, sale, type Scope } from "./orders.js";

type Memory = ReturnType<typeof createDetailMemory>;
export type SalesLine = NonNullable<ReturnType<Memory["orders"]["get"]>>["lines"][number];
type Order = Awaited<ReturnType<OrderReader["orders"]>>[number];

export interface SalesSources {
  reader: OrderReader;
  memory: Memory;
  now: () => number;
}

export function saleWithin(from: string, to: string, now: number) {
  const start = Date.parse(from);
  const end = Date.parse(to);
  return (order: Order) => {
    const at = Date.parse(order.created_at);
    return sale(order) && at >= start && at < end && at <= now;
  };
}

async function orderIds(
  reader: OrderReader,
  scope: Scope,
  fields: Record<string, string>,
  include: (row: Order) => boolean,
) {
  try {
    const rows = await reader.orders(scope, fields);
    return rows.filter(include).map(({ order_id }) => order_id);
  } catch (error) {
    if (error instanceof ListLimitError) return null;
    throw error;
  }
}

export function recentOrderIds(sources: SalesSources, scope: Scope, now: number) {
  const { from, to } = istDayRange(now, { days: 7 });
  return orderIds(
    sources.reader,
    scope,
    { created_from: from, created_to: to },
    saleWithin(from, to, now),
  );
}

export function pendingOrderIds(sources: SalesSources, scope: Scope) {
  return orderIds(
    sources.reader,
    scope,
    { payment_status: "paid", fulfillment_status: "unfulfilled" },
    pendingSale,
  );
}

export function salesLines(
  sources: SalesSources,
  scope: Scope,
  ids: (string[] | null)[],
  limit: number,
) {
  const { reader, memory } = sources;
  return loadDetails(
    ids.flatMap((group) => group ?? []),
    (id) => memory.orders.get(scope.storeId, id),
    async (id) => {
      memory.orders.remember(scope.storeId, await reader.detail(scope, id));
    },
    limit,
  );
}

export function unitTotals(
  ids: string[] | null,
  details: Awaited<ReturnType<typeof salesLines>>,
  keyOf: (line: SalesLine) => string,
) {
  if (ids === null) return null;
  const counts = new Map<string, number>();
  for (const id of new Set(ids)) {
    const detail = details.get(id);
    if (detail === undefined) return null;
    for (const line of detail.lines) {
      const key = keyOf(line);
      counts.set(key, (counts.get(key) ?? 0) + line.quantity);
    }
  }
  return counts;
}

export function unitsFor(totals: Map<string, number> | null, key: string): number | null {
  return totals === null ? null : (totals.get(key) ?? 0);
}

export function variantKey({ product_id, variant_id }: { product_id: string; variant_id: string }) {
  return JSON.stringify([product_id, variant_id]);
}
