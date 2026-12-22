import { once } from "node:events";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { vi } from "vitest";
import { z } from "zod";
import { createApp } from "../../src/server/app.ts";
import type { createDetailMemory } from "../../src/server/backend/detail-memory.ts";
import type { State } from "./state.ts";
import { createFakeBackend } from "./app.ts";
import { seedOrder, type Order } from "./orders-data.ts";

export const NOW = Date.UTC(2026, 0, 2);
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
const origin = "http://localhost:5173";

export type Intercept = (url: URL, init: RequestInit | undefined) => Promise<Response> | undefined;

type Agent = ReturnType<typeof request>;

interface HarnessOptions {
  memory?: ReturnType<typeof createDetailMemory>;
  intercept?: Intercept;
  now?: () => number;
}

async function signedInSeller(app: Agent, state: State, email: string) {
  const response = await app
    .post("/api/dashboard/session")
    .set("Origin", origin)
    .send({ email, password: "fake-owner" });
  const cookie = z.array(z.string()).parse(response.headers["set-cookie"])[0]?.split(";")[0] ?? "";
  const account = state.accounts.get(email);
  const storeId = account?.stores[0]?.id ?? "";
  const shop = state.shops.get(storeId);
  if (shop === undefined) throw new Error("Missing fake shop");
  const url = (path: string) => `/api/dashboard${path}`;
  return {
    storeId,
    shop,
    adminId: account?.admin.id ?? "",
    get: (path: string) => app.get(url(path)).set("Cookie", cookie),
    post: (path: string, body?: object) =>
      app.post(url(path)).set("Cookie", cookie).set("Origin", origin).type("json").send(body),
    patch: (path: string, body: object) =>
      app.patch(url(path)).set("Cookie", cookie).set("Origin", origin).send(body),
    put: (path: string, body: object) =>
      app.put(url(path)).set("Cookie", cookie).set("Origin", origin).send(body),
    delete: (path: string) =>
      app.delete(url(path)).set("Cookie", cookie).set("Origin", origin).type("json"),
  };
}

export async function dashboardHarness(options: HarnessOptions = {}) {
  const now = options.now ?? (() => NOW);
  const fake = createFakeBackend({ now, ...(options.now === undefined ? {} : { authNow: now }) });
  const server = fake.app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  const log = vi.fn<(line: string) => void>();
  const fetcher = vi.fn<typeof fetch>((input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    return options.intercept?.(url, init) ?? fetch(url, init);
  });
  const app = request(
    createApp({
      webRoot: ".",
      previewEnabled: false,
      backendUrl: `http://127.0.0.1:${String(port)}`,
      backendOrigin: origin,
      publicOrigin: origin,
      now,
      fetcher,
      log,
      ...(options.memory === undefined ? {} : { detailMemory: options.memory }),
    }),
  );

  const signIn = (email: string) => signedInSeller(app, fake.state, email);

  const owner = await signIn("first@fake.test");
  const product = [...owner.shop.products.values()][0];
  if (product === undefined) throw new Error("Missing fake product");
  let number = 2000;

  function addOrder(age: number, change: (order: Order) => void = () => undefined): Order {
    if (product === undefined) throw new Error("Missing fake product");
    number += 1;
    const order = seedOrder(product, fake.state.uid, NOW - age, number);
    change(order);
    owner.shop.orders.set(order.order_id, order);
    return order;
  }

  return {
    app,
    fake,
    fetcher,
    requested: () =>
      fetcher.mock.calls.map(
        ([input]) => new URL(input instanceof Request ? input.url : input).pathname,
      ),
    log,
    owner,
    signIn,
    addOrder,
    reset(): void {
      owner.shop.orders.clear();
      owner.shop.refunds.clear();
    },
    async close(): Promise<void> {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
}

export type Harness = Awaited<ReturnType<typeof dashboardHarness>>;
