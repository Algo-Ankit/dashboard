import type { OrderReader } from "../backend/orders.js";

type Checkout = Awaited<ReturnType<OrderReader["refunds"]>>[number];

export function openPayments(checkouts: Checkout[]) {
  return checkouts.flatMap(({ checkout_id, customer, payment, issues }) =>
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
        mode: payment.mode,
        detected_at: issue.detected_at,
      })),
  );
}
