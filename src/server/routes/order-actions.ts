import type { z } from "zod";
import { orderDetailAnswer, type orderDetailFields } from "../../shared/api/orders.js";
import { orderClock } from "../../shared/clock.js";
import { ApiError } from "../backend/client.js";
import type { OrderReader, Scope } from "../backend/orders.js";

type Detail = z.output<typeof orderDetailFields>;

export function detailAnswer(order: Detail, adminId: string, time: number) {
  const shown = <Entry extends { actor: string }>(entry: Entry) => ({
    ...entry,
    actor: entry.actor === `admin:${adminId}` ? "You" : "PersAI",
  });
  return orderDetailAnswer.parse({
    ...order,
    refunds: order.refunds.map(shown),
    status_history: order.status_history.map(shown),
    bookable_at: orderClock(order.created_at, time).bookableAt,
    server_time: new Date(time).toISOString(),
  });
}

export async function refuseHeld(
  reader: OrderReader,
  scope: Scope,
  orderId: string,
  now: () => number,
): Promise<void> {
  const order = await reader.detail(scope, orderId);
  if (order.fulfillment_status !== "unfulfilled") return;
  const clock = orderClock(order.created_at, now());
  if (!clock.onHold) return;
  throw new ApiError(409, {
    code: "ORDER_ON_HOLD",
    message: "Order is on hold",
    details: { bookable_at: clock.bookableAt },
  });
}
