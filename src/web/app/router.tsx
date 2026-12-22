import { createRoute, createRouter, Navigate } from "@tanstack/react-router";
import { BASE_PATH } from "../../shared/paths.js";
import { categoriesRoute } from "../screens/categories/route.js";
import { homeRoute } from "../screens/home/route.js";
import { insightsRoute } from "../screens/insights/route.js";
import { inventoryRoute } from "../screens/inventory/route.js";
import { ordersRoute } from "../screens/orders/route.js";
import { productsRoute } from "../screens/products/route.js";
import { shippingRoute } from "../screens/shipping/route.js";
import { rootRoute } from "./root.js";

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "sign-in",
  component: () => <Navigate to="/" replace />,
});

export const router = createRouter({
  basepath: BASE_PATH,
  routeTree: rootRoute.addChildren([
    homeRoute,
    ordersRoute,
    productsRoute,
    categoriesRoute,
    inventoryRoute,
    shippingRoute,
    insightsRoute,
    signInRoute,
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
