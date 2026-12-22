import { ordersSummaryAnswer } from "../../shared/api/orders.js";
import { orderClock } from "../../shared/clock.js";
import { backendError } from "../backend/client.js";
import type { createOrderReader } from "../backend/orders.js";

type Reader = ReturnType<typeof createOrderReader>;
type Scope = Parameters<Reader["orders"]>[0];

export async function ordersSummary(reader: Reader, scope: Scope, now: () => number) {
  const [orders, cancelled, refunds] = await Promise.all([
    reader.orders(scope, "paid"),
    reader.orders(scope, "refund_pending"),
    reader.refunds(scope),
  ]);
  const time = now();
  const answer = {
    to_pack: 0,
    late: 0,
    waiting_paise: 0,
    refunds: 0,
    server_time: new Date(time).toISOString(),
  };
  for (const order of orders) {
    if (order.payment_status !== "paid" || order.fulfillment_status !== "unfulfilled") continue;
    const clock = orderClock(order.created_at, time);
    if (clock.onHold) continue;
    answer.to_pack += 1;
    if (clock.late) answer.late += 1;
    answer.waiting_paise += order.total_paise;
  }
  answer.refunds = cancelled.filter((order) => order.payment_status === "refund_pending").length;
  for (const checkout of refunds) {
    answer.refunds += checkout.issues.filter(
      (issue) => issue.reason !== "order_cancelled" && issue.resolved_at === null,
    ).length;
  }
  const validated = ordersSummaryAnswer.safeParse(answer);
  if (!validated.success) throw backendError();
  return validated.data;
}
