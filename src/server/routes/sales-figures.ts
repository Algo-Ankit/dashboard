import { istDayRange } from "../../shared/clock.js";
import type { CatalogReader } from "../backend/catalog.js";
import { ListLimitError } from "../backend/client.js";
import { MAX_NEW_DETAILS } from "../backend/details.js";
import type { ListedOrder, OrderReader, Scope } from "../backend/orders.js";

export const DAY = 86_400_000;

export function sale(order: ListedOrder) {
  return order.status !== "cancelled" && order.fulfillment_status !== "cancelled";
}

export function uniqueOrders(orders: ListedOrder[]) {
  return [...new Map(orders.map((order) => [order.order_id, order])).values()];
}

export async function completeList<Item>(read: () => Promise<Item[]>) {
  try {
    return await read();
  } catch (error) {
    if (error instanceof ListLimitError) return null;
    throw error;
  }
}

export function datedOrders(
  reader: OrderReader,
  scope: Scope,
  now: number,
  window: Parameters<typeof istDayRange>[1] = {},
) {
  const { from, to } = istDayRange(now, window);
  return completeList(async () => {
    const orders = await reader.orders(scope, { created_from: from, created_to: to });
    return uniqueOrders(orders).filter(
      (order) =>
        sale(order) &&
        order.created_at >= from &&
        order.created_at < to &&
        Date.parse(order.created_at) <= now,
    );
  });
}

export async function figureCatalogue(catalog: CatalogReader, scope: Scope) {
  const first = await completeList(() => catalog.all(scope));
  if (first === null) return { items: null, remaining: MAX_NEW_DETAILS };
  let snapshot = first;
  try {
    return await catalog.optionalDetails(scope, async (attempt) => {
      if (attempt > 0) snapshot = await catalog.all(scope);
      return { items: snapshot.filter(({ status }) => status !== "archived") };
    });
  } catch (error) {
    if (error instanceof ListLimitError) return { items: null, remaining: 0 };
    throw error;
  }
}

export function salesPaise(orders: ListedOrder[]) {
  return orders.reduce((total, { total_paise }) => total + total_paise, 0);
}
