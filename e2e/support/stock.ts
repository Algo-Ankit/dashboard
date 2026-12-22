import type { Page } from "@playwright/test";
import type { Product } from "../../dev/fake-backend/catalog-data.ts";
import { seedOrder } from "../../dev/fake-backend/orders-data.ts";
import { shopOf, signIn, type TestApp } from "./app.js";

interface Stock {
  title: string;
  variant?: string;
  onHand?: number;
  reserved?: number;
  sold?: number;
  packed?: boolean;
  tracked?: boolean;
}

const HOUR = 3_600_000;

export function clearShop(app: TestApp): Product {
  const shop = shopOf(app);
  const [sample] = shop.products.values();
  if (!sample) throw new Error("Missing fake product");
  shop.products.clear();
  shop.orders.clear();
  shop.refunds.clear();
  return sample;
}

export function addStock(app: TestApp, sample: Product, stock: Stock): Product {
  const { title, variant = "Standard", onHand = 0, reserved = 0, sold = 0 } = stock;
  const shop = shopOf(app);
  const product = structuredClone(sample);
  const [first] = product.variants;
  if (!first) throw new Error("Missing fake variant");
  product.id = app.fake.state.uid();
  product.title = title;
  product.slug = title.toLowerCase().replaceAll(" ", "-");
  first.title = variant;
  first.sku = `SKU-${title.toUpperCase().replaceAll(" ", "-")}`;
  first.inventory = {
    track_inventory: stock.tracked ?? true,
    allow_backorder: false,
    on_hand: onHand,
    reserved,
    available: onHand - reserved,
  };
  shop.products.set(product.id, product);
  if (sold > 0) sell(app, product, sold, stock.packed ?? true);
  return product;
}

function sell(app: TestApp, product: Product, quantity: number, packed: boolean): void {
  const shop = shopOf(app);
  const number = 5001 + shop.orders.size;
  const order = seedOrder(product, app.fake.state.uid, app.now() - 2 * HOUR, number);
  order.lines.forEach((line) => {
    line.quantity = quantity;
  });
  if (packed) {
    order.fulfillment_status = "shipped";
    order.status = "shipped";
  }
  shop.orders.set(order.order_id, order);
}

export function stockOf(app: TestApp, product: Product) {
  const found = shopOf(app).products.get(product.id)?.variants[0]?.inventory;
  if (!found) throw new Error("Missing fake stock");
  return found;
}

export function setOnHand(app: TestApp, product: Product, onHand: number): void {
  const stock = stockOf(app, product);
  stock.on_hand = onHand;
  stock.available = onHand - stock.reserved;
}

export async function openInventory(page: Page, email?: string): Promise<void> {
  await page.goto("/dashboard/inventory");
  await signIn(page, email);
}
