import { createRoute } from "@tanstack/react-router";
import { rootRoute } from "../../app/root.js";
import { gated } from "../gated.js";
import { CategoriesScreen } from "./CategoriesScreen.js";

export const categoriesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "categories",
  component: gated("categories", CategoriesScreen),
});
