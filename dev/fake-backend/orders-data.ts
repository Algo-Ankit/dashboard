import type { Product } from "./catalog-data.ts";

type Nullable = string | null;
type Fulfillment = "unfulfilled" | "shipped" | "delivered" | "cancelled";
type PaymentStatus = "paid" | "refund_pending" | "refunded";
export type CancelReason = "out_of_stock" | "customer_request" | "cannot_deliver" | "other";

interface Tracking {
  courier_partner: string;
  awb_number: string;
  tracking_url: Nullable;
}

interface History {
  event: "shipped" | "tracking_updated" | "delivered" | "cancelled" | "refunded";
  from: string;
  to: string;
  at: string;
  actor: string;
  note: Nullable;
  changes: Record<string, unknown> | null;
}

interface Refund {
  amount_paise: number;
  razorpay_refund_id: Nullable;
  at: string;
  actor: string;
  note: Nullable;
}

export interface Order {
  order_id: string;
  order_number: string;
  status: string;
  payment_status: PaymentStatus;
  fulfillment_status: Fulfillment;
  currency: string;
  pricing: {
    subtotal_paise: number;
    shipping_paise: number;
    discount_paise: number;
    tax_paise: number;
    total_paise: number;
  };
  lines: {
    product_id: string;
    variant_id: string;
    sku: Nullable;
    title: string;
    variant_title: string;
    options: Record<string, string>;
    image: { url: string; alt_text: Nullable } | null;
    unit_price_paise: number;
    quantity: number;
    line_total_paise: number;
    stock_committed_quantity: number | null;
    restocked_quantity: number;
  }[];
  shipping_address: {
    full_name: string;
    phone_e164: string;
    line1: string;
    line2: Nullable;
    city: string;
    state: string;
    postal_code: string;
    country: string;
  };
  customer: { id: string; name: Nullable; phone: Nullable };
  payment_details: {
    provider: string;
    razorpay_order_id: string;
    razorpay_payment_id: string;
    captured_at: string;
    mode: Nullable;
    key_id: Nullable;
  };
  checkout_id: string;
  version: number;
  tracking: Tracking | null;
  shipped_at: Nullable;
  delivered_at: Nullable;
  cancelled_at: Nullable;
  refunded_at: Nullable;
  cancellation: { reason: CancelReason; label: string; note: Nullable; restock: boolean } | null;
  refunds: Refund[];
  status_history: History[];
  created_at: string;
}

interface Issue {
  reason: string;
  razorpay_payment_id: string;
  amount_paise: number;
  currency: string;
  detected_at: string;
  resolved_at: Nullable;
  resolved_by: Nullable;
  note: Nullable;
}

export interface RefundItem {
  checkout_id: string;
  status: string;
  order_id: Nullable;
  customer: { full_name: string; phone_e164: string };
  razorpay_order_id: string;
  payment: { mode: Nullable; key_id: Nullable };
  flagged_at: string;
  issues: Issue[];
}

function sampleLine(product: Product): Order["lines"][number] {
  const variant = product.variants[0];
  if (variant === undefined) throw new Error("Missing sample variant");
  return {
    product_id: product.id,
    variant_id: variant.variant_id,
    sku: variant.sku,
    title: product.title,
    variant_title: variant.title,
    options: {},
    image: null,
    unit_price_paise: variant.price_paise,
    quantity: 1,
    line_total_paise: variant.price_paise,
    stock_committed_quantity: 1,
    restocked_quantity: 0,
  };
}

export function seedOrder(
  product: Product,
  uid: () => string,
  time: number,
  number: number,
): Order {
  const line = sampleLine(product);
  const amount = line.line_total_paise;
  const at = new Date(time).toISOString();
  const customer = { id: uid(), name: "Sample customer", phone: "+919000000001" };
  return {
    order_id: uid(),
    order_number: String(number),
    status: "paid",
    payment_status: "paid",
    fulfillment_status: "unfulfilled",
    currency: "INR",
    pricing: {
      subtotal_paise: amount,
      shipping_paise: 5000,
      discount_paise: 0,
      tax_paise: 0,
      total_paise: amount + 5000,
    },
    lines: [line],
    shipping_address: {
      full_name: customer.name,
      phone_e164: customer.phone,
      line1: "Sample address",
      line2: null,
      city: "Pune",
      state: "Maharashtra",
      postal_code: "411001",
      country: "IN",
    },
    customer,
    payment_details: {
      provider: "razorpay",
      razorpay_order_id: `order_${uid()}`,
      razorpay_payment_id: `pay_${uid()}`,
      captured_at: at,
      mode: "test",
      key_id: null,
    },
    checkout_id: uid(),
    version: 0,
    tracking: null,
    shipped_at: null,
    delivered_at: null,
    cancelled_at: null,
    refunded_at: null,
    cancellation: null,
    refunds: [],
    status_history: [],
    created_at: at,
  };
}

export function createRefund(
  order: Order,
  reason: string,
  at: string,
  orderId: Nullable = order.order_id,
): RefundItem {
  return {
    checkout_id: order.checkout_id,
    status: order.status,
    order_id: orderId,
    customer: {
      full_name: order.shipping_address.full_name,
      phone_e164: order.shipping_address.phone_e164,
    },
    razorpay_order_id: order.payment_details.razorpay_order_id,
    payment: { mode: order.payment_details.mode, key_id: order.payment_details.key_id },
    flagged_at: at,
    issues: [
      {
        reason,
        razorpay_payment_id: order.payment_details.razorpay_payment_id,
        amount_paise: order.pricing.total_paise,
        currency: order.currency,
        detected_at: at,
        resolved_at: null,
        resolved_by: null,
        note: null,
      },
    ],
  };
}
