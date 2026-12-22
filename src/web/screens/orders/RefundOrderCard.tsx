import { CopyButton } from "../../components/index.js";
import type { OrderRow } from "../../data/orders.js";
import { OrderCard } from "./OrderRows.js";
import { TestPayment } from "./TestPayment.js";

function RefundFacts({ order }: { order: OrderRow }) {
  const paymentId = order.razorpay_payment_id;
  if (!paymentId) {
    return <span className="text-body-sm text-muted">Open the order to see the payment ID.</span>;
  }
  return (
    <div className="flex flex-col items-start gap-gutter-xs">
      <TestPayment mode={order.mode ?? null} />
      <span className="text-body-sm text-muted break-all">Payment ID: {paymentId}</span>
      <CopyButton label="Copy payment ID" value={paymentId} done="Copied." />
    </div>
  );
}

export function RefundOrderCard({ order, now }: { order: OrderRow; now: number }) {
  return (
    <OrderCard order={order} tab="refunds" now={now}>
      <RefundFacts order={order} />
    </OrderCard>
  );
}
