import { Link } from "@tanstack/react-router";
import { orderNumber, paymentLabel, waitingText } from "../../../shared/order-text.js";
import { Tag } from "../../components/index.js";
import type { OrderRow, OrderTab } from "../../data/orders.js";

export function OrderLink({ order, tab }: { order: OrderRow; tab: OrderTab }) {
  return (
    <Link
      to="/orders"
      search={{ tab, order: order.order_id }}
      resetScroll={false}
      data-order={order.order_id}
      className="text-label-lg text-on-surface underline underline-offset-4 tabular-nums"
    >
      {orderNumber(order.order_number)}
    </Link>
  );
}

const paymentTones: Partial<Record<string, "success" | "warning">> = {
  paid: "success",
  refund_pending: "warning",
};

export function PaymentTag({ status }: { status: string }) {
  return <Tag tone={paymentTones[status] ?? "neutral"}>{paymentLabel(status)}</Tag>;
}

export function Waiting({ order, now }: { order: OrderRow; now: number }) {
  const waiting = waitingText(order, now);
  if (!waiting) return <span className="text-muted">—</span>;
  if (waiting.held) return <span className="text-muted">{waiting.text}</span>;
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-gutter-sm">
      <span>{waiting.text}</span>
      {waiting.late ? <Tag tone="danger">Late</Tag> : null}
    </span>
  );
}
