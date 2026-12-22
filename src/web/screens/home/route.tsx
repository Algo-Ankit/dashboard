import { createRoute, Navigate } from "@tanstack/react-router";
import { rootRoute } from "../../app/root.js";
import { isOn } from "../../features.js";
import { openSections } from "../../shell/sections.js";
import { NotFound } from "../NotFound.js";
import { HomeScreen } from "./HomeScreen.js";

function HomeOrFirst() {
  if (isOn("home")) return <HomeScreen />;
  const [first] = openSections();
  return first ? <Navigate to={first.to} replace /> : <NotFound />;
}

export const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomeOrFirst,
});
