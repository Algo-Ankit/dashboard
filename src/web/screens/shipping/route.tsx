import { createRoute } from "@tanstack/react-router";
import { rootRoute } from "../../app/root.js";
import { gated } from "../gated.js";
import { ShippingScreen } from "./ShippingScreen.js";

export const shippingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "shipping",
  component: gated("shipping", ShippingScreen),
});
