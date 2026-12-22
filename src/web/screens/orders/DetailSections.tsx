import type { ReactNode } from "react";
import { formatIstDateTime } from "../../../shared/clock.js";
import { formatPaise } from "../../../shared/money.js";
import { eventLabel, formatPhone, paymentLabel } from "../../../shared/order-text.js";
import { Photo } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";

interface Props {
  order: OrderDetail;
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-gutter-xs border-t border-outline-subtle pt-gutter-md">
      <h3 className="text-title-md">{title}</h3>
      {children}
    </div>
  );
}

export function Items({ order }: Props) {
  return (
    <Part title="Items">
      <ul className="divide-y divide-outline-subtle">
        {order.lines.map((line) => (
          <li
            key={`${line.product_id}:${line.variant_id}`}
            className="flex items-center gap-gutter-md py-gutter-sm"
          >
            <Photo url={line.image?.url ?? null} alt={line.image?.alt_text ?? ""} size="size-12" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-title-md">
                {line.quantity} × {line.title} {line.variant_title}
              </span>
              <span className="text-body-sm text-muted tabular-nums">
                SKU: {line.sku ?? "none"} · {formatPaise(line.unit_price_paise)} each
              </span>
            </div>
            <span className="text-headline-md tabular-nums">
              {formatPaise(line.line_total_paise)}
            </span>
          </li>
        ))}
      </ul>
    </Part>
  );
}

function Amount({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex justify-between gap-gutter-md text-body-md text-muted tabular-nums">
      <span>{label}</span>
      <span>{formatPaise(paise)}</span>
    </div>
  );
}

export function Money({ order }: Props) {
  const { pricing, payment_details: paid } = order;
  return (
    <>
      <Part title="Amounts">
        <Amount label="Subtotal" paise={pricing.subtotal_paise} />
        <Amount label="Discount" paise={pricing.discount_paise} />
        <Amount label="Delivery" paise={pricing.shipping_paise} />
        <div className="flex justify-between gap-gutter-md text-headline-md tabular-nums">
          <span>Total</span>
          <span>{formatPaise(pricing.total_paise)}</span>
        </div>
        <span className="text-body-sm text-muted">Includes tax</span>
      </Part>
      <Part title="Payment">
        <p className="text-body-md">
          {paymentLabel(order.payment_status)} · Payment ID: {paid.razorpay_payment_id}
        </p>
        <p className="text-body-sm text-muted">Paid {formatIstDateTime(paid.captured_at)}</p>
      </Part>
    </>
  );
}

export function Customer({ order }: Props) {
  const address = order.shipping_address;
  const street = [address.line1, address.line2, address.city, address.state]
    .filter(Boolean)
    .join(", ");
  return (
    <Part title="Customer">
      <p className="text-body-md">
        {order.customer.name ?? "No name"} ·{" "}
        {order.customer.phone ? formatPhone(order.customer.phone) : "No phone"}
      </p>
      {address.full_name !== order.customer.name || address.phone_e164 !== order.customer.phone ? (
        <p className="text-body-md text-muted">
          Deliver to {address.full_name} · {formatPhone(address.phone_e164)}
        </p>
      ) : null}
      <p className="text-body-md text-muted">
        {street} · {address.postal_code}
      </p>
    </Part>
  );
}

export function Shipment({ order }: Props) {
  const { tracking, cancellation, refunds } = order;
  return (
    <>
      {tracking ? (
        <Part title="Tracking">
          <p className="text-body-md">
            {tracking.courier_partner} · {tracking.awb_number}
          </p>
          {tracking.tracking_url ? (
            <a
              className="text-body-md underline underline-offset-4"
              href={tracking.tracking_url}
              target="_blank"
              rel="noreferrer"
            >
              {tracking.tracking_url}
            </a>
          ) : null}
        </Part>
      ) : null}
      {cancellation ? (
        <Part title="Cancelled">
          <p className="text-body-md">{cancellation.label}</p>
          {cancellation.note ? (
            <p className="text-body-md text-muted">{cancellation.note}</p>
          ) : null}
          {refunds.map((refund) => (
            <p key={refund.at} className="text-body-md tabular-nums">
              {formatPaise(refund.amount_paise)} refunded · {formatIstDateTime(refund.at)}
              {refund.razorpay_refund_id ? ` · ${refund.razorpay_refund_id}` : ""}
            </p>
          ))}
        </Part>
      ) : null}
    </>
  );
}

export function History({ order }: Props) {
  const entries = [
    ...order.status_history.map((entry) => ({
      what: `${eventLabel(entry.event)} · ${entry.actor}`,
      at: entry.at,
    })),
    { what: "Payment verified · Razorpay", at: order.payment_details.captured_at },
    { what: `Order placed · ${order.customer.name ?? "No name"}`, at: order.created_at },
  ].sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
  return (
    <Part title="History">
      <ul className="divide-y divide-outline-subtle text-body-sm text-muted">
        {entries.map((entry) => (
          <li
            key={`${entry.what}${entry.at}`}
            className="flex flex-wrap justify-between gap-gutter-md py-gutter-xs"
          >
            <span>{entry.what}</span>
            <span className="tabular-nums">{formatIstDateTime(entry.at)}</span>
          </li>
        ))}
      </ul>
    </Part>
  );
}
