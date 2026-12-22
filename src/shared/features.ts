export type Screen =
  "home" | "orders" | "products" | "categories" | "inventory" | "shipping" | "insights";

export const FEATURES: Record<Screen, "on" | "off"> = {
  home: "off",
  orders: "off",
  products: "off",
  categories: "off",
  inventory: "off",
  shipping: "off",
  insights: "off",
};
