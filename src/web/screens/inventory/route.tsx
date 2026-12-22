import { createRoute } from "@tanstack/react-router";
import { z } from "zod";
import { rootRoute } from "../../app/root.js";
import { gated } from "../gated.js";
import { InventoryScreen } from "./InventoryScreen.js";

const search = z.object({
  item: z.string().min(1).max(100).optional().catch(undefined),
});

function InventoryRoute() {
  return <InventoryScreen {...inventoryRoute.useSearch()} />;
}

export const inventoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "inventory",
  validateSearch: (input: Record<string, unknown>): z.input<typeof search> => search.parse(input),
  component: gated("inventory", InventoryRoute),
});
