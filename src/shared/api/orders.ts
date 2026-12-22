import { z } from "zod";

const count = z.int().nonnegative();
const instant = z.iso.datetime();
const text = z.string().nullable();
const paymentStatus = z.enum(["paid", "refund_pending", "refunded"]);
const fulfillmentStatus = z.enum(["unfulfilled", "shipped", "delivered", "cancelled"]);

export const ordersSummaryAnswer = z.object({
  to_pack: count,
  late: count,
  waiting_paise: count,
  refunds: count,
  server_time: instant,
});

export const orderSearchBody = z.strictObject({
  tab: z.enum(["to_pack", "shipped", "delivered", "refunds", "cancelled", "all"]),
  query: z.string().optional(),
  cursor: z.string().min(1).max(512).optional(),
});

export const orderRow = z.object({
  order_id: z.string().min(1),
  order_number: z.union([z.string(), count]),
  payment_status: paymentStatus,
  fulfillment_status: fulfillmentStatus,
  total_paise: count,
  item_count: count,
  customer: z.object({ name: text, phone: text }),
  created_at: instant,
});

const orderItem = orderRow.extend({
  kind: z.literal("order").optional(),
  bookable_at: instant,
  city: text,
  line_count: count.nullable(),
  first_item: z
    .object({ title: z.string(), variant_title: z.string(), quantity: count, image_url: text })
    .nullable(),
});

const paymentItem = z.object({
  kind: z.literal("payment"),
  checkout_id: z.string(),
  razorpay_payment_id: z.string(),
  customer_name: z.string(),
  phone: z.string(),
  amount_paise: count,
  reason: z.string(),
  detected_at: instant,
});

export const orderSearchAnswer = z.object({
  items: z.array(z.union([paymentItem, orderItem])),
  next_cursor: z.string().nullable(),
  server_time: instant,
});

const line = z.object({
  product_id: z.string().min(1),
  variant_id: z.string().min(1),
  sku: text,
  title: z.string(),
  variant_title: z.string(),
  options: z.record(z.string(), z.string()),
  image: z.object({ url: z.url(), alt_text: text }).nullable(),
  unit_price_paise: count,
  quantity: z.int().positive(),
  line_total_paise: count,
  restocked_quantity: count,
});

const tracking = z.object({
  courier_partner: z.string(),
  awb_number: z.string(),
  tracking_url: text,
});

export const orderDetailFields = z.object({
  order_id: z.string().min(1),
  order_number: orderRow.shape.order_number,
  status: z.string(),
  payment_status: paymentStatus,
  fulfillment_status: fulfillmentStatus,
  currency: z.string(),
  pricing: z.object({
    subtotal_paise: count,
    shipping_paise: count,
    discount_paise: count,
    tax_paise: count,
    total_paise: count,
  }),
  lines: z.array(line),
  shipping_address: z.object({
    full_name: z.string(),
    phone_e164: z.string(),
    line1: z.string(),
    line2: text,
    city: z.string(),
    state: z.string(),
    postal_code: z.string(),
    country: z.string(),
  }),
  customer: z.object({ id: text, name: text, phone: text }),
  payment_details: z.object({
    provider: z.string(),
    razorpay_payment_id: z.string(),
    captured_at: instant,
    mode: text,
  }),
  version: count,
  tracking: tracking.nullable(),
  shipped_at: instant.nullable(),
  delivered_at: instant.nullable(),
  cancelled_at: instant.nullable(),
  refunded_at: instant.nullable(),
  cancellation: z
    .object({ reason: z.string(), label: z.string(), note: text, restock: z.boolean() })
    .nullable(),
  refunds: z.array(
    z.object({
      amount_paise: count,
      razorpay_refund_id: text,
      at: instant,
      actor: z.string(),
      note: text,
    }),
  ),
  status_history: z.array(
    z.object({
      event: z.string(),
      from: z.string(),
      to: z.string(),
      at: instant,
      actor: z.string(),
      note: text,
      changes: z.record(z.string(), z.json()).nullable(),
    }),
  ),
  created_at: instant,
});

const shownActor = z.enum(["You", "PersAI"]);

export const orderDetailAnswer = orderDetailFields.extend({
  refunds: z.array(orderDetailFields.shape.refunds.element.extend({ actor: shownActor })),
  status_history: z.array(
    orderDetailFields.shape.status_history.element.extend({ actor: shownActor }),
  ),
  bookable_at: instant,
  server_time: instant,
});

const expected = { expected_version: count };
const plain = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !/\p{Cc}/u.test(value), "Must not contain control characters");
const courier = plain(100);
const awb = plain(64);
const trackingUrl = z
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
  tracking_url: trackingUrl.optional(),
});
export const deliverBody = z.strictObject(expected);
export const trackingBody = z
  .strictObject({
    ...expected,
    courier_partner: courier.optional(),
    awb_number: awb.optional(),
    tracking_url: trackingUrl.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 1);
export const cancelBody = z.strictObject({
  ...expected,
  reason: z.enum(["out_of_stock", "customer_request", "cannot_deliver", "other"]),
  note: note.optional(),
  restock: z.boolean(),
});
export const refundedBody = z.strictObject({
  ...expected,
  razorpay_refund_id: refundReference.optional(),
  note: note.optional(),
});
export const resolveBody = z.strictObject({
  razorpay_payment_id: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
  note: note.optional(),
});
