import { createRoute } from "@tanstack/react-router";
import { rootRoute } from "../../app/root.js";
import { gated } from "../gated.js";
import { ProductsScreen } from "./ProductsScreen.js";

export const productsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "products",
  component: gated("products", ProductsScreen),
});
