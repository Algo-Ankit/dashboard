import { z } from "zod";
import type { Auth } from "./auth.ts";
import { FakeError, empty, fromMap, listFields, paginate, parse, type Register } from "./http.ts";
import * as actions from "./order-actions.ts";
import type { Order } from "./orders-data.ts";

const orders = "/admin/orders";
const refunds = "/admin/payments/needs-refund";
const orderQuery = z.strictObject({
  ...listFields,
  status: z.string().min(1).optional(),
  payment_status: z.enum(["paid", "refund_pending", "refunded"]).optional(),
  fulfillment_status: z.enum(["unfulfilled", "shipped", "delivered", "cancelled"]).optional(),
  phone: z
    .string()
    .regex(/^(?:\+91)?\d{10}$/)
    .optional(),
  created_from: z.iso.datetime({ offset: true }).optional(),
  created_to: z.iso.datetime({ offset: true }).optional(),
  q: z
    .string()
    .regex(/^\d{1,12}$/)
    .optional(),
});
const refundQuery = z.strictObject({
  ...listFields,
  include_resolved: z.enum(["true", "false"]).optional(),
});
const orderParam = z.object({ order_id: z.string().min(1) });
const numberParam = z.object({ order_number: z.string().regex(/^\d{1,12}$/) });
const checkoutParam = z.object({ checkout_id: z.string().min(1) });

function orderItem(order: Order) {
  const { order_id, order_number, status, payment_status, fulfillment_status, created_at } = order;
  const { name, phone } = order.customer;
  return {
    order_id,
    order_number,
    status,
    payment_status,
    fulfillment_status,
    total_paise: order.pricing.total_paise,
    item_count: order.lines.reduce((total, line) => total + line.quantity, 0),
    customer: { name, phone },
    created_at,
  };
}

function matching(orders: Iterable<Order>, filter: z.output<typeof orderQuery>): Order[] {
  const from = filter.created_from === undefined ? -Infinity : Date.parse(filter.created_from);
  const to = filter.created_to === undefined ? Infinity : Date.parse(filter.created_to);
  const phone = filter.phone?.replace(/^\+91/, "");
  return Array.from(orders)
    .filter((order) => filter.status === undefined || order.status === filter.status)
    .filter(
      (order) =>
        filter.payment_status === undefined || order.payment_status === filter.payment_status,
    )
    .filter(
      (order) =>
        filter.fulfillment_status === undefined ||
        order.fulfillment_status === filter.fulfillment_status,
    )
    .filter((order) => phone === undefined || order.customer.phone?.replace(/^\+91/, "") === phone)
    .filter((order) => filter.q === undefined || order.order_number.startsWith(filter.q))
    .filter((order) => Date.parse(order.created_at) >= from && Date.parse(order.created_at) < to)
    .sort(
      (a, b) => b.created_at.localeCompare(a.created_at) || b.order_id.localeCompare(a.order_id),
    );
}

type Action = Parameters<typeof actions.ship>[0];

function registerOrderWrites(register: Register, auth: Auth, now: () => number): void {
  function action<Schema extends z.ZodType<{ expected_version: number }>>(
    method: "post" | "patch",
    suffix: string,
    schema: Schema,
    run: (context: Action, body: z.output<Schema>) => unknown,
  ): void {
    register(method, `${orders}/:order_id/${suffix}`, (req, res) => {
      const { shop, actor } = auth.scoped(req);
      parse(empty, req.query, "query");
      const { order_id } = parse(orderParam, req.params, "path");
      const order = fromMap(shop.orders, order_id, "ORDER_NOT_FOUND");
      const body = parse(schema, req.body, "body");
      actions.version(order, body.expected_version);
      res.json(run({ shop, order, actor, at: new Date(now()).toISOString() }, body));
    });
  }

  action("post", "ship", actions.shipBody, actions.ship);
  action("patch", "tracking", actions.trackingBody, actions.tracking);
  action("post", "deliver", actions.deliverBody, actions.deliver);
  action("post", "cancel", actions.cancelBody, actions.cancel);
  action("post", "mark-refunded", actions.refundedBody, actions.markRefunded);
}

export function mountOrders(register: Register, auth: Auth, now: () => number): void {
  register("get", orders, (req, res) => {
    const { shop } = auth.scoped(req);
    const query = parse(orderQuery, req.query, "query");
    res.json(
      paginate(
        matching(shop.orders.values(), query).map(orderItem),
        query,
        (item) => item.order_id,
      ),
    );
  });
  register("get", `${orders}/by-number/:order_number`, (req, res) => {
    const { shop } = auth.scoped(req);
    parse(empty, req.query, "query");
    const { order_number } = parse(numberParam, req.params, "path");
    const order = Array.from(shop.orders.values()).find(
      (order) => order.order_number === order_number,
    );
    if (order === undefined) throw new FakeError(404, "ORDER_NOT_FOUND");
    res.json(order);
  });
  register("get", `${orders}/:order_id`, (req, res) => {
    const { shop } = auth.scoped(req);
    parse(empty, req.query, "query");
    const { order_id } = parse(orderParam, req.params, "path");
    res.json(fromMap(shop.orders, order_id, "ORDER_NOT_FOUND"));
  });
  register("get", refunds, (req, res) => {
    const { shop } = auth.scoped(req);
    const query = parse(refundQuery, req.query, "query");
    const list = Array.from(shop.refunds.values())
      .map((item) =>
        query.include_resolved === "true"
          ? item
          : {
              ...item,
              issues: item.issues.filter((issue) => issue.resolved_at === null),
            },
      )
      .filter((item) => item.issues.length > 0)
      .sort(
        (a, b) =>
          b.flagged_at.localeCompare(a.flagged_at) || b.checkout_id.localeCompare(a.checkout_id),
      );
    res.json(paginate(list, query, (item) => item.checkout_id));
  });
  register("post", `${refunds}/:checkout_id/resolve`, (req, res) => {
    const { shop, actor } = auth.scoped(req);
    parse(empty, req.query, "query");
    const { checkout_id } = parse(checkoutParam, req.params, "path");
    const body = parse(actions.resolveBody, req.body, "body");
    res.json(
      actions.resolve(shop, checkout_id, body, { actor, at: new Date(now()).toISOString() }),
    );
  });
  registerOrderWrites(register, auth, now);
}
