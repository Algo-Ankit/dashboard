import { ordersSummaryAnswer } from "../../shared/api/orders.js";
import { orderClock } from "../../shared/clock.js";
import { backendError } from "../backend/client.js";
import type { OrderReader, Scope } from "../backend/orders.js";
import { openPayments } from "./open-payments.js";

export async function ordersSummary(reader: OrderReader, scope: Scope, now: () => number) {
  const [orders, cancelled, refunds] = await Promise.all([
    reader.orders(scope, { payment_status: "paid", fulfillment_status: "unfulfilled" }),
    reader.orders(scope, { payment_status: "refund_pending" }),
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
  answer.refunds += openPayments(refunds).length;
  const validated = ordersSummaryAnswer.safeParse(answer);
  if (!validated.success) throw backendError();
  return validated.data;
}
