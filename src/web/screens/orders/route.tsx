import { createRoute } from "@tanstack/react-router";
import { z } from "zod";
import { orderSearchBody } from "../../../shared/api/orders.js";
import { rootRoute } from "../../app/root.js";
import { gated } from "../gated.js";
import { OrdersScreen } from "./OrdersScreen.js";

const search = z.object({
  tab: orderSearchBody.shape.tab.optional().catch(undefined),
  order: z.string().min(1).max(64).optional().catch(undefined),
});

function OrdersRoute() {
  return <OrdersScreen {...ordersRoute.useSearch()} />;
}

export const ordersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "orders",
  validateSearch: (input: Record<string, unknown>): z.input<typeof search> => search.parse(input),
  component: gated("orders", OrdersRoute),
});
