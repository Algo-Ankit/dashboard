import { CopyButton } from "../../components/index.js";
import { useOrderDetail, type OrderRow } from "../../data/orders.js";
import { useStoreIdentity } from "../../data/session.js";
import { OrderCard } from "./OrderRows.js";
import { TestPayment } from "./TestPayment.js";

function RefundFacts({ orderId }: { orderId: string }) {
  const { data, isError } = useOrderDetail(useStoreIdentity(), orderId);
  if (!data) {
    return (
      <span className="text-body-sm text-muted">
        {isError ? "Open the order to see the payment ID." : "Loading the payment ID"}
      </span>
    );
  }
  const paymentId = data.payment_details.razorpay_payment_id;
  return (
    <div className="flex flex-col items-start gap-gutter-xs">
      <TestPayment mode={data.payment_details.mode} />
      <span className="text-body-sm text-muted break-all">Payment ID: {paymentId}</span>
      <CopyButton label="Copy payment ID" value={paymentId} done="Copied." />
    </div>
  );
}

export function RefundOrderCard({ order, now }: { order: OrderRow; now: number }) {
  return (
    <OrderCard order={order} tab="refunds" now={now}>
      <RefundFacts orderId={order.order_id} />
    </OrderCard>
  );
}
