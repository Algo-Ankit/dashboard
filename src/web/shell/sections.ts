import { isOn } from "../features.js";

const SECTIONS = [
  { screen: "home", label: "Home", to: "/" },
  { screen: "orders", label: "Orders", to: "/orders" },
  { screen: "products", label: "Products", to: "/products" },
  { screen: "inventory", label: "Inventory", to: "/inventory" },
  { screen: "shipping", label: "Shipping", to: "/shipping" },
  { screen: "insights", label: "Insights", to: "/insights" },
] as const;

export type Section = (typeof SECTIONS)[number];

export function openSections(): Section[] {
  return SECTIONS.filter((section) => isOn(section.screen));
}
