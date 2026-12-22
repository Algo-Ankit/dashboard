export type Screen =
  "home" | "orders" | "products" | "categories" | "inventory" | "shipping" | "insights";

export const FEATURES: Record<Screen, "on" | "off"> = {
  home: "off",
  orders: "on",
  products: "off",
  categories: "off",
  inventory: "on",
  shipping: "off",
  insights: "off",
};
