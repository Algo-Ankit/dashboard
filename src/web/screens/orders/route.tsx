import { createRoute } from "@tanstack/react-router";
import { rootRoute } from "../../app/root.js";
import { gated } from "../gated.js";
import { OrdersScreen } from "./OrdersScreen.js";

export const ordersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "orders",
  component: gated("orders", OrdersScreen),
});
