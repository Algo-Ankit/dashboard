import { createRoute } from "@tanstack/react-router";
import { rootRoute } from "../../app/root.js";
import { gated } from "../gated.js";
import { InsightsScreen } from "./InsightsScreen.js";

export const insightsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "insights",
  component: gated("insights", InsightsScreen),
});
