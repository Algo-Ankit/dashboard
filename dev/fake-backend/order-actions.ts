import { z } from "zod";
import { FakeError, fromMap } from "./http.ts";
import { createRefund, type CancelReason, type Order, type RefundItem } from "./orders-data.ts";
import type { Shop } from "./state.ts";

const expected = { expected_version: z.int().min(0) };
const plain = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !/\p{Cc}/u.test(value), "Must not contain control characters");
const courier = plain(100);
const awb = plain(64);
const https = z
  .url({ protocol: /^https$/ })
  .max(500)
  .refine((value) => {
    const url = URL.parse(value);
    return !/[\s\p{Cc}]/u.test(value) && url?.username === "" && url.password === "";
  }, "Must be an https:// link");
const note = z.string().trim().min(1).max(500);
const refundReference = z.string().regex(/^rfnd_[A-Za-z0-9]{6,40}$/);

export const shipBody = z.strictObject({
  ...expected,
  courier_partner: courier,
  awb_number: awb,
  tracking_url: https.optional(),
});
export const trackingBody = z
  .strictObject({
    ...expected,
    courier_partner: courier.optional(),
    awb_number: awb.optional(),
    tracking_url: https.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 1, "Supply a tracking change");
export const deliverBody = z.strictObject(expected);
export const cancelBody = z.strictObject({
  ...expected,
  reason: z.enum(["out_of_stock", "customer_request", "cannot_deliver", "other"]),
  note: note.optional(),
  restock: z.boolean().optional(),
});
export const refundedBody = z.strictObject({
  ...expected,
  razorpay_refund_id: refundReference.optional(),
  note: note.optional(),
});
export const resolveBody = z.strictObject({
  razorpay_payment_id: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
  note: note.nullable().optional(),
});

type Event = Order["status_history"][number]["event"];
interface Action {
  shop: Shop;
  order: Order;
  at: string;
  actor: string;
}

function record(
  action: Action,
  event: Event,
  from: string,
  info?: { note?: string; changes?: Record<string, unknown> },
) {
  action.order.version += 1;
  action.order.status_history.push({
    event,
    from,
    to: action.order.fulfillment_status,
    at: action.at,
    actor: action.actor,
    note: info?.note ?? null,
    changes: info?.changes ?? null,
  });
}

function invalid(order: Order): never {
  throw new FakeError(409, "INVALID_TRANSITION", {
    status: order.status,
    fulfillment_status: order.fulfillment_status,
    payment_status: order.payment_status,
    version: order.version,
  });
}

const allowed = {
  ship: { payment: "paid", from: ["unfulfilled"] },
  tracking: { payment: "paid", from: ["shipped"] },
  deliver: { payment: "paid", from: ["unfulfilled", "shipped"] },
  cancel: { payment: "paid", from: ["unfulfilled", "shipped"] },
  "mark-refunded": { payment: "refund_pending", from: ["cancelled"] },
} satisfies Record<
  string,
  { payment: Order["payment_status"]; from: Order["fulfillment_status"][] }
>;

export type Rule = keyof typeof allowed;

function allow(order: Order, rule: Rule): void {
  const { payment, from } = allowed[rule];
  const states: string[] = from;
  if (order.payment_status !== payment || !states.includes(order.fulfillment_status))
    invalid(order);
}

export function guard(order: Order, rule: Rule, expectedVersion: number): void {
  allow(order, rule);
  if (order.version !== expectedVersion)
    throw new FakeError(409, "VERSION_CONFLICT", { current_version: order.version });
}

export function ship(action: Action, body: z.output<typeof shipBody>) {
  const { order, at } = action;
  order.tracking = {
    courier_partner: body.courier_partner,
    awb_number: body.awb_number,
    tracking_url: body.tracking_url ?? null,
  };
  order.shipped_at = at;
  order.fulfillment_status = "shipped";
  order.status = "shipped";
  record(action, "shipped", "unfulfilled");
  return order;
}

export function tracking(action: Action, body: z.output<typeof trackingBody>) {
  const { order } = action;
  if (order.tracking === null) invalid(order);
  const { expected_version: _version, ...changes } = body;
  const current: Record<string, unknown> = { ...order.tracking };
  if (Object.entries(changes).every(([field, value]) => current[field] === value)) return order;
  order.tracking = {
    courier_partner: changes.courier_partner ?? order.tracking.courier_partner,
    awb_number: changes.awb_number ?? order.tracking.awb_number,
    tracking_url:
      changes.tracking_url === undefined ? order.tracking.tracking_url : changes.tracking_url,
  };
  record(action, "tracking_updated", "shipped", { changes });
  return order;
}

export function deliver(action: Action) {
  const { order, at } = action;
  const from = order.fulfillment_status;
  order.delivered_at = at;
  order.fulfillment_status = "delivered";
  order.status = "delivered";
  record(action, "delivered", from);
  return order;
}

const labels: Record<CancelReason, string> = {
  out_of_stock: "Out of stock",
  customer_request: "Customer request",
  cannot_deliver: "Cannot deliver",
  other: "Other",
};

function restockLines(shop: Shop, order: Order) {
  return order.lines.map((line) => {
    const inventory = shop.products
      .get(line.product_id)
      ?.variants.find((variant) => variant.variant_id === line.variant_id)?.inventory;
    const quantity =
      inventory?.track_inventory === true
        ? (line.stock_committed_quantity ?? 0) - line.restocked_quantity
        : 0;
    if (inventory !== undefined && quantity > 0) {
      inventory.on_hand += quantity;
      inventory.available = inventory.on_hand - inventory.reserved;
      line.restocked_quantity += quantity;
    }
    return {
      product_id: line.product_id,
      variant_id: line.variant_id,
      result: quantity > 0 ? "restocked" : "skipped",
      quantity,
    };
  });
}

function recordRefund(shop: Shop, refund: RefundItem): "recorded" | "not_recorded" {
  const current = shop.refunds.get(refund.checkout_id);
  if (current === undefined) {
    shop.refunds.set(refund.checkout_id, refund);
    return "recorded";
  }
  const payments = new Set(current.issues.map((issue) => issue.razorpay_payment_id));
  const added = refund.issues.filter((issue) => !payments.has(issue.razorpay_payment_id));
  current.issues.push(...added);
  return added.length > 0 ? "recorded" : "not_recorded";
}

export function cancel(action: Action, body: z.output<typeof cancelBody>) {
  const { order, shop, at } = action;
  const from = order.fulfillment_status;
  const restock = body.restock ?? from === "unfulfilled";
  order.status = "cancelled";
  order.fulfillment_status = "cancelled";
  order.payment_status = "refund_pending";
  order.cancelled_at = at;
  order.cancellation = {
    reason: body.reason,
    label: labels[body.reason],
    note: body.note ?? null,
    restock,
  };
  const result = restock ? restockLines(shop, order) : [];
  const refundIssue = recordRefund(shop, createRefund(order, "order_cancelled", at));
  record(action, "cancelled", from, body.note === undefined ? undefined : { note: body.note });
  return { ...order, restock: result, refund_issue: refundIssue };
}

function markIssue(action: Action, issue: RefundItem, noteText: string | null) {
  for (const item of issue.issues) {
    if (item.reason !== "order_cancelled") continue;
    item.resolved_at = action.at;
    item.resolved_by = action.actor;
    item.note = noteText;
  }
}

export function markRefunded(
  action: Action,
  body: { razorpay_refund_id?: string | undefined; note?: string | undefined },
) {
  const { order, shop, actor, at } = action;
  allow(order, "mark-refunded");
  order.payment_status = "refunded";
  order.refunded_at = at;
  order.refunds.push({
    amount_paise: order.pricing.total_paise,
    razorpay_refund_id: body.razorpay_refund_id ?? null,
    at,
    actor,
    note: body.note ?? null,
  });
  const item = shop.refunds.get(order.checkout_id);
  if (item !== undefined) markIssue(action, item, body.note ?? null);
  record(
    action,
    "refunded",
    "cancelled",
    body.note === undefined ? undefined : { note: body.note },
  );
  return order;
}

export function resolve(
  shop: Shop,
  id: string,
  body: z.output<typeof resolveBody>,
  context: Pick<Action, "actor" | "at">,
) {
  const refund = fromMap(shop.refunds, id, "REFUND_ISSUE_NOT_FOUND");
  const issue = refund.issues.find((item) => item.razorpay_payment_id === body.razorpay_payment_id);
  if (issue === undefined) throw new FakeError(404, "REFUND_ISSUE_NOT_FOUND");
  if (issue.resolved_at !== null) throw new FakeError(409, "REFUND_ALREADY_RESOLVED");
  if (issue.reason === "order_cancelled" && refund.order_id !== null) {
    const order = fromMap(shop.orders, refund.order_id, "ORDER_NOT_FOUND");
    markRefunded({ ...context, order, shop }, body.note == null ? {} : { note: body.note });
  } else {
    issue.resolved_at = context.at;
    issue.resolved_by = context.actor;
    issue.note = body.note ?? null;
  }
  return refund;
}
