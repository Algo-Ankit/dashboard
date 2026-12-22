import { formatWaitingTime, orderClock } from "./clock.js";

interface OrderState {
  payment_status: string;
  fulfillment_status: string;
  created_at: string;
}

export type Waiting = { held: true; text: string } | { held: false; late: boolean; text: string };

export function waitingText(order: OrderState, now: number): Waiting | null {
  if (order.payment_status !== "paid" || order.fulfillment_status !== "unfulfilled") return null;
  const clock = orderClock(order.created_at, now);
  if (clock.onHold) {
    return { held: true, text: `Ready to pack in ${String(clock.holdMinutes)} min` };
  }
  return { held: false, late: clock.late, text: formatWaitingTime(order.created_at, now) };
}

export function ordersHeading(toPack: number, late: number): string {
  if (toPack === 0) return "Nothing to pack";
  if (late === 0) return `${String(toPack)} to pack`;
  return `${String(toPack)} to pack, ${String(late)} ${late === 1 ? "is" : "are"} late`;
}

export function orderNumber(value: string | number): string {
  return `#${String(value)}`;
}

export function formatPhone(phone: string): string {
  return phone.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");
}

const fulfillment: Record<string, string> = {
  unfulfilled: "To pack",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export function fulfillmentLabel(status: string): string {
  return fulfillment[status] ?? status;
}

const payment: Record<string, string> = {
  paid: "Paid",
  refund_pending: "Refund waiting",
  refunded: "Refunded",
};

export function paymentLabel(status: string): string {
  return payment[status] ?? status;
}

const refundReasons: Record<string, string> = {
  duplicate_payment: "Paid twice",
  paid_after_expiry: "Paid too late",
  amount_mismatch: "Wrong amount",
  currency_mismatch: "Wrong currency",
};

export function refundReason(reason: string): string {
  return refundReasons[reason] ?? "Payment to return";
}

const events: Record<string, string> = {
  shipped: "Shipped",
  tracking_updated: "Tracking updated",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Marked refunded",
};

export function eventLabel(event: string): string {
  return events[event] ?? event;
}

interface Item {
  title: string;
  variant_title: string;
  quantity: number;
}

export function itemsText(first: Item | null, lineCount: number | null): string | null {
  if (!first || lineCount === null) return null;
  const name = `${first.title} ${first.variant_title}`.trim();
  if (lineCount > 1) return `${name} + ${String(lineCount - 1)}`;
  return `${name} · ${String(first.quantity)}`;
}

export function searchProblem(text: string): string | null {
  const digits = text.replace(/[\s#-]/g, "").replace(/^(?:\+91|0)/, "");
  return text === "" || /^\d{1,12}$/.test(digits)
    ? null
    : "Search by order number or full phone number.";
}

export function restockText(line: Item & { restocked_quantity: number }, restock: boolean): string {
  const name = `${line.title} ${line.variant_title}`.trim();
  if (!restock) return `${name}: not put back in stock`;
  const back = line.restocked_quantity;
  const lost = line.quantity - back;
  const parts = [
    back > 0 ? `${String(back)} put back in stock` : "",
    lost > 0
      ? `${String(lost)} could not be put back, correct it in Inventory if you count its stock`
      : "",
  ];
  return `${name}: ${parts.filter(Boolean).join(", ")}`;
}
