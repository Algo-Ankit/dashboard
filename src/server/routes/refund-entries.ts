import type { ListedOrder, OrderReader } from "../backend/orders.js";

type Checkout = Awaited<ReturnType<OrderReader["refunds"]>>[number];

function openPayments(checkouts: Checkout[]) {
  return checkouts.flatMap(({ checkout_id, customer, issues }) =>
    issues
      .filter((issue) => issue.reason !== "order_cancelled" && issue.resolved_at === null)
      .map((issue) => ({
        kind: "payment" as const,
        checkout_id,
        razorpay_payment_id: issue.razorpay_payment_id,
        customer_name: customer.full_name,
        phone: customer.phone_e164,
        amount_paise: issue.amount_paise,
        reason: issue.reason,
        detected_at: issue.detected_at,
      })),
  );
}

export type RefundPayment = ReturnType<typeof openPayments>[number];

export function refundEntries(orders: ListedOrder[], checkouts: Checkout[], phone?: string) {
  const cancelled = orders
    .filter((order) => order.payment_status === "refund_pending")
    .map((order) => ({
      at: order.created_at,
      id: order.order_id,
      item: { ...order, kind: "order" as const },
    }));
  const payments = openPayments(checkouts)
    .filter((payment) => phone === undefined || payment.phone.endsWith(phone))
    .map((payment) => ({
      at: payment.detected_at,
      id: `${payment.checkout_id}:${payment.razorpay_payment_id}`,
      item: payment,
    }));
  return [...cancelled, ...payments];
}
