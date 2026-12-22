import { EventEmitter, once } from "node:events";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import {
  dashboardHarness,
  HOUR,
  NOW,
  type Harness,
} from "../../../dev/fake-backend/dashboard-harness.js";
import type { Product } from "../../../dev/fake-backend/catalog-data.js";
import { productListAnswer } from "../../shared/api/catalog.js";
import { errorEnvelope } from "../../shared/api/errors.js";
import { inventoryAnswer } from "../../shared/api/inventory.js";

let harness: Harness;
afterEach(async () => {
  await harness.close();
});

async function catalog(options: Parameters<typeof dashboardHarness>[0] = {}) {
  harness = await dashboardHarness(options);
  harness.reset();
  const { owner } = harness;
  const product = owner.shop.products.values().next().value;
  if (product === undefined) throw new Error("Missing fake product");
  return { owner, product };
}

function addProducts(product: Product, count: number, status: Product["status"]) {
  for (let index = 0; index < count; index += 1) {
    const id = harness.fake.state.uid();
    harness.owner.shop.products.set(id, {
      ...product,
      id,
      status,
      is_deleted: status === "archived",
    });
  }
}

it("filters and pages products with photo, categories, variant metadata and seven-day units", async () => {
  const { owner, product } = await catalog();
  const category = harness.fake.state.uid();
  product.categories.push(category);
  product.media.push({
    media_id: "photo",
    type: "image",
    url: "https://images.example.test/basket.jpg",
    alt_text: null,
    position: null,
  });
  harness.addOrder(HOUR);
  harness.addOrder(HOUR, (order) => {
    order.fulfillment_status = "cancelled";
  });
  harness.addOrder(24 * 8 * HOUR);
  addProducts(product, 23, "active");
  addProducts(product, 1, "archived");
  const base = `/products?status=active&q=BASKET-NATURAL&category_id=${category}`;
  const page = await owner.get(base);
  expect(page.status).toBe(200);
  const pageBody = z.object({
    items: z.array(z.looseObject({ id: z.string() })),
    next_cursor: z.string().nullable(),
  });
  const { items, next_cursor } = pageBody.parse(page.body);
  const last = await owner.get(
    `${base}&cursor=${encodeURIComponent(z.string().parse(next_cursor))}`,
  );
  expect(last.status).toBe(200);
  const rest = pageBody.parse(last.body);
  expect(rest.next_cursor).toBeNull();
  expect(items).toHaveLength(20);
  expect(rest.items).toHaveLength(4);
  const all = [...items, ...rest.items];
  expect(new Set(all.map(({ id }) => id)).size).toBe(24);
  expect(all.find(({ id }) => id === product.id)).toMatchObject({
    id: product.id,
    image_url: "https://images.example.test/basket.jpg",
    category_ids: [category],
    units_7d: 1,
    variants: [{ title: "Natural", track_inventory: true }],
  });
  expect(await owner.get("/products?status=active&status=draft")).toMatchObject({ status: 400 });
});

it("reads product metadata once for a version and refreshes stock after a same-version sale", async () => {
  const { owner, product } = await catalog();
  const first = await Promise.all([owner.get("/products"), owner.get("/products")]);
  for (const response of first) expect(response.status).toBe(200);
  expect(
    harness.requested().filter((path) => path === `/admin/products/${product.id}`),
  ).toHaveLength(1);
  const variant = product.variants[0];
  if (variant === undefined) throw new Error("Missing fake variant");
  variant.inventory.on_hand = 11;
  variant.inventory.available = 9;
  expect(await owner.get("/products")).toMatchObject({
    status: 200,
    body: { items: [{ version: 1, variants: [{ on_hand: 11, available: 9 }] }] },
  });
  expect(
    harness.requested().filter((path) => path === `/admin/products/${product.id}`),
  ).toHaveLength(1);
  variant.title = "New title";
  product.version += 1;
  expect(await owner.get("/products")).toMatchObject({
    status: 200,
    body: { items: [{ version: 2, variants: [{ title: "New title", on_hand: 11 }] }] },
  });
  expect(
    harness.requested().filter((path) => path === `/admin/products/${product.id}`),
  ).toHaveLength(2);
});

it.each(["/products", "/inventory"])(
  "refreshes %s when catalogue metadata moves ahead of the list",
  async (path) => {
    const { owner, product } = await catalog({
      intercept: (url) => {
        if (!url.pathname.startsWith("/admin/products")) return undefined;
        if (url.pathname === `/admin/products/${product.id}` && product.version === 1) {
          const variant = product.variants[0];
          if (variant === undefined) throw new Error("Missing fake variant");
          product.version = 2;
          variant.title = "Edited between reads";
        }
        if (url.pathname === "/admin/products" && product.version === 2) {
          const variant = product.variants[0];
          if (variant === undefined) throw new Error("Missing fake variant");
          variant.inventory.on_hand = 10;
          variant.inventory.available = 8;
        }
        return undefined;
      },
    });
    const stock = { on_hand: 10, reserved: 2, available: 8 };
    const row =
      path === "/products"
        ? { version: 2, variants: [{ title: "Edited between reads", ...stock }] }
        : { version: 2, variant_title: "Edited between reads", ...stock };
    expect(await owner.get(path)).toMatchObject({ status: 200, body: { items: [row] } });
    expect(harness.requested().filter((url) => url.startsWith("/admin/products"))).toEqual([
      "/admin/products",
      `/admin/products/${product.id}`,
      "/admin/products",
    ]);
  },
);

it("shares one product detail read across overlapping catalogue versions", async () => {
  const events = new EventEmitter();
  const firstDetail = once(events, "firstDetail");
  const secondSnapshot = once(events, "secondSnapshot");
  let listReads = 0;
  const { owner, product } = await catalog({
    intercept: (url, init) => {
      if (!url.pathname.startsWith("/admin/products")) return undefined;
      const variant = product.variants[0];
      if (variant === undefined) throw new Error("Missing fake variant");
      if (url.pathname === "/admin/products" && ++listReads === 3) {
        variant.inventory.on_hand = 10;
        variant.inventory.available = 8;
      }
      if (url.pathname === `/admin/products/${otherId}`) events.emit("secondSnapshot");
      if (url.pathname !== `/admin/products/${product.id}`) return undefined;
      if (product.version === 1) {
        product.version = 2;
        variant.title = "New title";
        variant.inventory.on_hand = 11;
        variant.inventory.available = 9;
        owner.shop.products.set(otherId, { ...product, id: otherId });
        events.emit("firstDetail");
      }
      return secondSnapshot.then(() => fetch(url, init));
    },
  });
  const otherId = harness.fake.state.uid();
  const first = Promise.resolve(owner.get("/products"));
  await firstDetail;
  const responses = await Promise.all([first, owner.get("/products")]);
  const stocks = [10, 11];
  for (const [index, response] of responses.entries()) {
    expect(response.status).toBe(200);
    const { items } = productListAnswer.parse(response.body);
    expect(items.find(({ id }) => id === product.id)).toMatchObject({
      version: 2,
      variants: [{ title: "New title", on_hand: stocks[index] }],
    });
  }
  expect(listReads).toBe(3);
  expect(
    harness.requested().filter((path) => path === `/admin/products/${product.id}`),
  ).toHaveLength(1);
});

it("reuses a product detail cached while inventory workers are busy", async () => {
  const events = new EventEmitter();
  const workersBusy = once(events, "workersBusy");
  const release = once(events, "release");
  let blocked = 0;
  const { owner, product } = await catalog({
    intercept: (url, init) => {
      if (!url.pathname.startsWith("/admin/products/") || url.pathname === detailPath) {
        return undefined;
      }
      if (++blocked === 8) events.emit("workersBusy");
      return release.then(() => fetch(url, init));
    },
  });
  addProducts(product, 8, "active");
  product.created_at = new Date(NOW - HOUR).toISOString();
  product.title = "Queued product";
  const detailPath = `/admin/products/${product.id}`;
  const inventory = Promise.resolve(owner.get("/inventory"));
  try {
    await workersBusy;
    expect(harness.requested()).not.toContain(detailPath);
    expect(await owner.get("/products?q=Queued")).toMatchObject({
      status: 200,
      body: { items: [{ id: product.id }] },
    });
  } finally {
    events.emit("release");
  }
  const response = await inventory;
  expect(response.status).toBe(200);
  expect(inventoryAnswer.parse(response.body).items).toHaveLength(9);
  expect(harness.requested().filter((path) => path === detailPath)).toHaveLength(1);
});

it("stops refreshing inventory after one retry while catalogue versions keep changing", async () => {
  const { owner, product } = await catalog({
    intercept: (url) => {
      if (!url.pathname.startsWith("/admin/products")) return undefined;
      if (url.pathname === `/admin/products/${product.id}`) product.version += 2;
      if (url.pathname === "/admin/products" && product.version > 1) product.version += 1;
      return undefined;
    },
  });
  const result = await owner.get("/inventory");
  expect(result.status).toBe(502);
  expect(errorEnvelope.parse(result.body).error.code).toBe("BACKEND_ERROR");
  expect(harness.requested().filter((url) => url.startsWith("/admin/products"))).toEqual([
    "/admin/products",
    `/admin/products/${product.id}`,
    "/admin/products",
    `/admin/products/${product.id}`,
  ]);
});

it("shares the 300-detail budget between both inventory snapshots and sales", async () => {
  const { owner, product } = await catalog({
    intercept: (url) => {
      if (!url.pathname.startsWith("/admin/products")) return undefined;
      if (url.pathname === `/admin/products/${product.id}` && product.version === 1) {
        product.version = 2;
      }
      if (url.pathname === "/admin/products" && product.version === 2) product.version = 3;
      return undefined;
    },
  });
  for (let index = 0; index < 299; index += 1) harness.addOrder(HOUR);
  expect(await owner.get("/inventory")).toMatchObject({
    status: 200,
    body: { items: [{ version: 3, units_7d: null, sold_not_packed: null }] },
  });
  const requests = harness.requested();
  expect(requests.filter((url) => /\/admin\/products\/[^/]+$/.test(url))).toHaveLength(2);
  expect(requests.filter((url) => /\/admin\/orders\/[^/]+$/.test(url))).toHaveLength(298);
});

it("counts drafts and non-archived products and rejects a catalogue above 2,000 rows", async () => {
  const { owner, product } = await catalog();
  addProducts(product, 1, "draft");
  addProducts(product, 1, "archived");
  expect(await owner.get("/products/summary")).toMatchObject({
    status: 200,
    body: { total: 2, drafts: 1 },
  });
  addProducts(product, 1997, "active");
  const boundary = await owner.get("/products/summary");
  expect(boundary).toMatchObject({ status: 200, body: { total: 1999, drafts: 1 } });
  addProducts(product, 1, "active");
  const over = await owner.get("/products/summary");
  expect(over.status).toBe(502);
  expect(errorEnvelope.parse(over.body).error.code).toBe("BACKEND_ERROR");
  expect((await owner.get("/inventory")).status).toBe(502);
});

it("sorts inventory by runout, then no sales, then untracked and counts old unshipped units", async () => {
  const { owner, product } = await catalog();
  const base = product.variants[0];
  if (base === undefined) throw new Error("Missing fake variant");
  product.variants.push(
    {
      ...base,
      variant_id: "quick",
      title: "Quick",
      inventory: { ...base.inventory, on_hand: 3, available: 1 },
    },
    { ...base, variant_id: "no-sales", inventory: { ...base.inventory } },
    { ...base, variant_id: "untracked", inventory: { ...base.inventory, track_inventory: false } },
  );
  addProducts(product, 1, "archived");
  harness.addOrder(10 * 24 * HOUR);
  harness.addOrder(HOUR, (order) => {
    order.fulfillment_status = "shipped";
  });
  harness.addOrder(HOUR / 10, (order) => {
    const line = order.lines[0];
    if (line === undefined) throw new Error("Missing fake line");
    line.variant_id = "quick";
    line.quantity = 2;
  });
  harness.addOrder(HOUR, (order) => {
    order.fulfillment_status = "cancelled";
  });
  expect(await owner.get("/inventory")).toMatchObject({
    status: 200,
    body: {
      server_time: new Date(NOW).toISOString(),
      items: [
        {
          product_id: product.id,
          variant_id: "quick",
          units_7d: 2,
          sold_not_packed: 2,
          available: 1,
        },
        {
          product_id: product.id,
          variant_id: "natural",
          units_7d: 1,
          sold_not_packed: 1,
          available: 10,
        },
        { product_id: product.id, variant_id: "no-sales", units_7d: 0, sold_not_packed: 0 },
        {
          product_id: product.id,
          variant_id: "untracked",
          units_7d: 0,
          sold_not_packed: 0,
          track_inventory: false,
        },
      ],
    },
  });
});

it("warms a cold inventory at the 300-detail limit and returns every row on retry", async () => {
  const { owner, product } = await catalog();
  addProducts(product, 300, "draft");
  const cold = await owner.get("/inventory");
  expect(cold.status).toBe(502);
  expect(errorEnvelope.parse(cold.body).error.code).toBe("BACKEND_ERROR");
  const reads = () =>
    harness.requested().filter((path) => /\/admin\/products\/[^/]+$/.test(path)).length;
  expect(reads()).toBe(300);
  const warmed = await owner.get("/inventory");
  expect(warmed.status).toBe(200);
  expect(z.object({ items: z.array(z.unknown()) }).parse(warmed.body).items).toHaveLength(301);
  expect(reads()).toBe(301);
});
it("returns null sales counts until all required order lines have been read", async () => {
  const { owner } = await catalog();
  for (let index = 0; index < 300; index += 1) harness.addOrder(HOUR);
  const cold = await owner.get("/inventory");
  expect(cold).toMatchObject({
    status: 200,
    body: { items: [{ units_7d: null, sold_not_packed: null }] },
  });
  const reads = () =>
    harness.requested().filter((path) => /\/admin\/orders\/[^/]+$/.test(path)).length;
  expect(reads()).toBe(299);
  const warmed = await owner.get("/inventory");
  expect(warmed).toMatchObject({
    status: 200,
    body: { items: [{ units_7d: 300, sold_not_packed: 300 }] },
  });
  expect(reads()).toBe(300);
});
