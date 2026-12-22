import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import {
  dashboardHarness,
  HOUR,
  type Harness,
} from "../../../dev/fake-backend/dashboard-harness.js";
import type { Product } from "../../../dev/fake-backend/catalog-data.js";
import { errorEnvelope } from "../../shared/api/errors.js";

let harness: Harness;
afterEach(async () => {
  await harness.close();
});

async function catalog() {
  harness = await dashboardHarness();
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
});
