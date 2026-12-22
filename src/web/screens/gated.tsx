import type { ComponentType } from "react";
import type { Screen } from "../../shared/features.js";
import { isOn } from "../features.js";
import { NotFound } from "./NotFound.js";

export function gated(screen: Screen, Component: ComponentType) {
  return function GatedScreen() {
    return isOn(screen) ? <Component /> : <NotFound />;
  };
}
