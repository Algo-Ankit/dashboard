import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test as base, expect, type Page } from "@playwright/test";
import { createFakeBackend } from "../../dev/fake-backend/app.ts";
import { seedOrder, type Order } from "../../dev/fake-backend/orders-data.ts";
import { createApp } from "../../src/server/app.js";

export interface TestApp {
  url: string;
  fake: ReturnType<typeof createFakeBackend>;
  advance: (milliseconds: number) => void;
  now: () => number;
}

const START = Date.parse("2026-01-02T12:00:00.000Z");

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

function close(server: Server): Promise<void> {
  server.closeAllConnections();
  return new Promise((resolve) => {
    server.close(() => {
      resolve();
    });
  });
}

export const test = base.extend<{ app: TestApp }>({
  app: async ({ browserName: _browserName }, use) => {
    let time = START;
    const now = () => time;
    const dashboard = createServer();
    const url = await listen(dashboard);
    const fake = createFakeBackend({ now, authNow: now, origin: url, delayMs: 2_000 });
    const backend = createServer(fake.app);
    const backendUrl = await listen(backend);
    dashboard.on(
      "request",
      createApp({
        webRoot: path.resolve("dist/web"),
        previewEnabled: false,
        backendUrl,
        backendOrigin: url,
        publicOrigin: url,
        storefrontUrlTemplate: "https://{slug}.persai.test",
        now,
        log: () => undefined,
      }),
    );
    await use({
      url,
      fake,
      now,
      advance: (milliseconds) => {
        time += milliseconds;
      },
    });
    await Promise.all([close(dashboard), close(backend)]);
  },
  baseURL: async ({ app }, use) => {
    await use(app.url);
  },
});

export { expect };

export async function allScreensOn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.sessionStorage.setItem("persai-dashboard-all-screens", "on");
  });
}

export async function signIn(page: Page, email = "first@fake.test"): Promise<void> {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("fake-owner");
  await page.getByRole("button", { name: "Log in" }).click();
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function shopOf(app: TestApp, email = "first@fake.test") {
  const id = app.fake.state.accounts.get(email)?.stores[0]?.id ?? "";
  const shop = app.fake.state.shops.get(id);
  if (!shop) throw new Error("Missing fake shop");
  return shop;
}

export function addOrder(
  app: TestApp,
  number: number,
  age: { hours?: number; minutes?: number },
  change: (order: Order) => void = () => undefined,
): Order {
  const shop = shopOf(app);
  const product = [...shop.products.values()][0];
  if (!product) throw new Error("Missing fake product");
  const paidAt = app.now() - (age.hours ?? 0) * HOUR - (age.minutes ?? 0) * MINUTE;
  const order = seedOrder(product, app.fake.state.uid, paidAt, number);
  change(order);
  shop.orders.set(order.order_id, order);
  return order;
}

export function customer(order: Order, name: string | null, city: string): void {
  order.customer.name = name;
  order.shipping_address.city = city;
  if (name) order.shipping_address.full_name = name;
}
