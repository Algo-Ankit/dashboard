import type { Request, Response } from "express";
import { z } from "zod";
import {
  cancelBody,
  deliverBody,
  orderSearchBody,
  refundedBody,
  resolveBody,
  shipBody,
  trackingBody,
} from "../../shared/api/orders.js";
import { ApiError } from "../backend/client.js";
import type { Scope } from "../backend/orders.js";
import { detailAnswer, refuseHeld } from "./order-actions.js";
import { type OrderSources, searchOrders } from "./order-search.js";
import { ordersSummary } from "./orders-summary.js";
import type { Route } from "./route.js";

export type SignedIn = (req: Request) => Promise<{ scope: Scope; adminId: string }>;

const recordId = z.string().regex(/^[a-f\d]{24}$/i);

interface Action {
  method: "post" | "patch";
  path: string;
  backend: string;
  body: z.ZodType<{ expected_version: number }>;
  held: boolean;
}

const actions: Action[] = [
  { method: "post", path: "ship", backend: "ship", body: shipBody, held: true },
  { method: "post", path: "deliver", backend: "deliver", body: deliverBody, held: true },
  { method: "patch", path: "tracking", backend: "tracking", body: trackingBody, held: false },
  { method: "post", path: "cancel", backend: "cancel", body: cancelBody, held: false },
  { method: "post", path: "refunded", backend: "mark-refunded", body: refundedBody, held: false },
];

function idFrom(req: Request, code: string): string {
  const id = recordId.safeParse(req.params["id"]).data;
  if (id === undefined) throw new ApiError(404, { code, message: "Not found", details: null });
  return id;
}

function actionRoute(action: Action, sources: OrderSources, signedIn: SignedIn): Route {
  const { reader, now } = sources;
  return {
    method: action.method,
    path: `/orders/:id/${action.path}`,
    async handle(req, res) {
      const orderId = idFrom(req, "ORDER_NOT_FOUND");
      const body = action.body.parse(req.body);
      const { scope, adminId } = await signedIn(req);
      if (action.held) await refuseHeld(reader, scope, orderId, now);
      const method = action.method === "post" ? "POST" : "PATCH";
      const order = await reader.act(scope, orderId, { method, name: action.backend, body });
      res.json(detailAnswer(order, adminId, now()));
    },
  };
}

export function orderRoutes(sources: OrderSources, signedIn: SignedIn): Route[] {
  const { reader, now } = sources;
  return [
    {
      method: "get",
      path: "/orders/summary",
      async handle(req, res) {
        const { scope } = await signedIn(req);
        res.json(await ordersSummary(reader, scope, now));
      },
    },
    {
      method: "post",
      path: "/orders/search",
      async handle(req, res) {
        const search = orderSearchBody.parse(req.body);
        const { scope } = await signedIn(req);
        res.json(await searchOrders(sources, scope, search));
      },
    },
    {
      method: "get",
      path: "/orders/:id",
      async handle(req: Request, res: Response) {
        const orderId = idFrom(req, "ORDER_NOT_FOUND");
        const { scope, adminId } = await signedIn(req);
        res.json(detailAnswer(await reader.detail(scope, orderId), adminId, now()));
      },
    },
    ...actions.map((action) => actionRoute(action, sources, signedIn)),
    {
      method: "post",
      path: "/refunds/:id/resolve",
      async handle(req, res) {
        const checkoutId = idFrom(req, "REFUND_ISSUE_NOT_FOUND");
        const body = resolveBody.parse(req.body);
        const { scope } = await signedIn(req);
        await reader.resolve(scope, checkoutId, body);
        res.status(204).end();
      },
    },
  ];
}
