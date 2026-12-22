import { ordersSummaryAnswer } from "../../shared/api/orders.js";
import { orderClock } from "../../shared/clock.js";
import { backendError } from "../backend/client.js";
import type { ListedOrder, OrderReader, Scope } from "../backend/orders.js";
import { openPayments } from "./open-payments.js";

export function pendingOrders(reader: OrderReader, scope: Scope) {
  return reader.orders(scope, { payment_status: "paid", fulfillment_status: "unfulfilled" });
}

export function readyToPack(orders: ListedOrder[], time: number) {
  return orders.flatMap((order) => {
    if (
      order.payment_status !== "paid" ||
      order.fulfillment_status !== "unfulfilled" ||
      order.status === "cancelled"
    ) {
      return [];
    }
    const clock = orderClock(order.created_at, time);
    return clock.onHold ? [] : [{ order, clock }];
  });
}

export function packTotals(ready: ReturnType<typeof readyToPack>) {
  return {
    count: ready.length,
    late_count: ready.filter(({ clock }) => clock.late).length,
    value_paise: ready.reduce((total, { order }) => total + order.total_paise, 0),
  };
}

export async function ordersSummary(reader: OrderReader, scope: Scope, now: () => number) {
  const [orders, cancelled, refunds] = await Promise.all([
    pendingOrders(reader, scope),
    reader.orders(scope, { payment_status: "refund_pending" }),
    reader.refunds(scope),
  ]);
  const time = now();
  const totals = packTotals(readyToPack(orders, time));
  const answer = {
    to_pack: totals.count,
    late: totals.late_count,
    waiting_paise: totals.value_paise,
    refunds:
      cancelled.filter((order) => order.payment_status === "refund_pending").length +
      openPayments(refunds).length,
    server_time: new Date(time).toISOString(),
  };
  const validated = ordersSummaryAnswer.safeParse(answer);
  if (!validated.success) throw backendError();
  return validated.data;
}
