import { createRoute } from "@tanstack/react-router";
import { rootRoute } from "../../app/root.js";
import { gated } from "../gated.js";
import { InventoryScreen } from "./InventoryScreen.js";

export const inventoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "inventory",
  component: gated("inventory", InventoryScreen),
});
