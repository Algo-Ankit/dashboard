import { FEATURES, type Screen } from "../shared/features.js";

const ALL_SCREENS_KEY = "persai-dashboard-all-screens";

function forcedOn(): boolean {
  if (!__PREVIEW__) return false;
  try {
    return window.sessionStorage.getItem(ALL_SCREENS_KEY) === "on";
  } catch {
    return false;
  }
}

export function isOn(screen: Screen): boolean {
  return FEATURES[screen] === "on" || forcedOn();
}
