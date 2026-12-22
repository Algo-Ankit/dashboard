import { formatIstDateTime } from "../../../shared/clock.js";
import { formatPaise } from "../../../shared/money.js";
import { formatPhone, refundReason } from "../../../shared/order-text.js";
import { Tag } from "../../components/index.js";
import type { PaymentRow } from "../../data/orders.js";

export function PaymentCard({ payment }: { payment: PaymentRow }) {
  return (
    <li className="flex flex-col gap-gutter-xs p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <Tag tone="warning">{refundReason(payment.reason)}</Tag>
        <span className="text-headline-md tabular-nums">{formatPaise(payment.amount_paise)}</span>
      </div>
      <span className="text-body-md">
        {payment.customer_name} · {formatPhone(payment.phone)}
      </span>
      <span className="text-body-sm text-muted tabular-nums">
        Payment ID: {payment.razorpay_payment_id} · {formatIstDateTime(payment.detected_at)}
      </span>
    </li>
  );
}
