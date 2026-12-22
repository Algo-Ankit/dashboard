import { formatPaise } from "../../../shared/money.js";
import { restockText } from "../../../shared/order-text.js";
import { Button, CopyButton } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import { TestPayment } from "./TestPayment.js";
import type { Step } from "./steps.js";

interface Props {
  order: OrderDetail;
  onStep: (step: Step) => void;
}

function Money({ order, onStep }: Props) {
  const amount = formatPaise(order.pricing.total_paise);
  if (order.payment_status === "refunded") {
    return <p className="text-label-lg tabular-nums">Refunded {amount}</p>;
  }
  if (order.payment_status !== "refund_pending") return null;
  const paymentId = order.payment_details.razorpay_payment_id;
  return (
    <div className="flex flex-col items-start gap-gutter-sm">
      <p className="text-label-lg tabular-nums">
        Refund {amount} in Razorpay, then mark it refunded here.
      </p>
      <TestPayment mode={order.payment_details.mode} />
      <p className="text-body-md break-all">Payment ID: {paymentId}</p>
      <CopyButton label="Copy payment ID" value={paymentId} done="Copied." />
      <Button
        variant="primary"
        onClick={() => {
          onStep({ kind: "refund", version: order.version });
        }}
      >
        Mark refunded
      </Button>
    </div>
  );
}

export function CancelledChoices({ order, onStep }: Props) {
  const restock = order.cancellation?.restock ?? false;
  return (
    <>
      <p className="text-body-md">Cancelled. There is nothing to send.</p>
      <ul className="text-body-md text-muted">
        {order.lines.map((line) => (
          <li key={`${line.product_id}:${line.variant_id}`}>{restockText(line, restock)}</li>
        ))}
      </ul>
      <Money order={order} onStep={onStep} />
    </>
  );
}
