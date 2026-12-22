import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeBackend } from "./app.ts";
import { changeCategory } from "./categories.ts";
import { createState } from "./state.ts";

const products = "/admin/products";
const categories = "/admin/categories";
const version = z.object({ version: z.int(), ledger_entry_id: z.string() });
const created = version.extend({ id: z.string(), slug: z.string() });
const fault = z.object({ error: z.object({ code: z.string() }) });
const stock = z.object({ on_hand: z.int(), reserved: z.int(), available: z.int() });
const productList = z.object({ items: z.array(z.object({ id: z.string() })) });

function sampleVariant() {
  return { variant_id: "sample", title: "Sample", options: {}, price_paise: 0 };
}

async function open(email = "first@fake.test") {
  const app = request(createFakeBackend().app);
  const origin = "http://localhost:5173";
  const response = await app
    .post("/admin/auth/login")
    .set("Origin", origin)
    .send({ email, password: "fake-owner" });
  const cookie = z.array(z.string()).parse(response.headers["set-cookie"])[0]?.split(";")[0] ?? "";
  const store =
    z.object({ stores: z.array(z.object({ id: z.string() })) }).parse(response.body).stores[0]
      ?.id ?? "";
  const read = (url: string) => app.get(url).set("Cookie", cookie).set("X-Store-Id", store);
  const write = (method: "post" | "patch" | "put" | "delete", url: string) =>
    app[method](url)
      .set("Cookie", cookie)
      .set("X-Store-Id", store)
      .set("Origin", origin)
      .type("json");
  return { read, write };
}

describe("fake catalog", () => {
  it.each([
    [
      "a 101-character variant title",
      { variants: [{ ...sampleVariant(), title: "a".repeat(101) }] },
    ],
    ["a null create SKU", { variants: [{ ...sampleVariant(), sku: null }] }],
    ["a null attribute unit", { attributes: [{ key: "weight", value: 200, unit: null }] }],
    [
      "a 21-character attribute unit",
      { attributes: [{ key: "weight", value: 200, unit: "a".repeat(21) }] },
    ],
    [
      "null media alt text",
      { media: [{ url: "https://example.test/coaster.png", alt_text: null }] },
    ],
    [
      "201-character media alt text",
      { media: [{ url: "https://example.test/coaster.png", alt_text: "a".repeat(201) }] },
    ],
  ])("rejects %s when creating a product", async (_field, change) => {
    const { write } = await open();
    const result = await write("post", products).send({
      title: "Coaster",
      variants: [sampleVariant()],
      ...change,
    });
    expect(result.status).toBe(400);
    expect(fault.parse(result.body).error.code).toBe("VALIDATION_ERROR");
  });

  it("limits variant upsert titles to 100 characters and accepts a null upsert SKU", async () => {
    const { read, write } = await open();
    const product = z
      .object({ id: z.string() })
      .parse(productList.parse((await read(products)).body).items[0]);
    const path = `${products}/${product.id}/variants/natural`;
    const body = {
      sku: null,
      title: "a".repeat(100),
      options: {},
      price_paise: 10001,
      compare_at_price_paise: null,
      is_active: true,
      expected_version: 1,
    };
    const invalid = await write("put", path).send({ ...body, title: `${body.title}a` });
    expect(invalid.status).toBe(400);
    expect(fault.parse(invalid.body).error.code).toBe("VALIDATION_ERROR");
    const saved = await write("put", path).send(body);
    expect(saved).toMatchObject({ status: 200, body: { version: 2 } });
  });

  it("rejects a zero stock delta at the current product version", async () => {
    const { read, write } = await open();
    const product = z
      .object({ id: z.string() })
      .parse(productList.parse((await read(products)).body).items[0]);
    const path = `${products}/${product.id}/variants/natural/stock`;
    const result = await write("patch", path).send({ expected_version: 1, delta: 0 });
    expect(result.status).toBe(400);
    expect(fault.parse(result.body).error.code).toBe("VALIDATION_ERROR");
    const detail = await read(`${products}/${product.id}`);
    expect(detail.body).toMatchObject({ version: 1, variants: [{ inventory: { on_hand: 12 } }] });
  });

  it("accepts zero-byte JSON for archive and rejects a nonempty JSON object", async () => {
    const { read, write } = await open();
    const { items } = productList.parse((await read(products)).body);
    const url = `${products}/${items[0]?.id ?? ""}?expected_version=1`;
    const rejected = await write("delete", url).send({});
    expect(rejected.status).toBe(400);
    expect(fault.parse(rejected.body).error.code).toBe("VALIDATION_ERROR");
    expect((await write("delete", url).set("Content-Length", "0")).status).toBe(200);
  });

  it("lists archived products when no status is requested", async () => {
    const { read, write } = await open();
    const item = created.parse(
      (
        await write("post", products).send({
          title: "Archived example",
          variants: [sampleVariant()],
        })
      ).body,
    );
    expect((await write("delete", `${products}/${item.id}?expected_version=1`)).status).toBe(200);
    const listed = productList.parse((await read(products)).body);
    expect(listed.items.some((product) => product.id === item.id)).toBe(true);
    expect(productList.parse((await read(`${products}?status=archived`)).body).items).toEqual([
      { id: item.id },
    ]);
  });

  it("reports whether the whole product is listed when a variant is saved", async () => {
    const { read, write } = await open();
    const product = z
      .object({ id: z.string() })
      .parse(productList.parse((await read(products)).body).items[0]);
    const body = {
      sku: null,
      title: "Sample",
      options: {},
      price_paise: 0,
      compare_at_price_paise: null,
    };
    const url = `${products}/${product.id}/variants`;
    const inactive = await write("put", `${url}/inactive`).send({
      ...body,
      is_active: false,
      expected_version: 1,
    });
    expect(inactive.body).toMatchObject({ listed: true });
    const deactivated = await write("put", `${url}/natural`).send({
      ...body,
      is_active: false,
      expected_version: 2,
    });
    expect(deactivated.body).toMatchObject({ listed: false });
    const unpriced = await write("put", `${url}/natural`).send({
      ...body,
      is_active: true,
      expected_version: 3,
    });
    expect(unpriced.body).toMatchObject({ listed: true });
  });

  it("limits a category rename by affected products in its subtree", () => {
    const state = createState(() => Date.UTC(2026, 0, 2));
    const shop = state.shops.values().next().value;
    if (shop === undefined) throw new Error("Missing sample store");
    const sample = shop.products.values().next().value;
    if (sample === undefined) throw new Error("Missing sample product");
    const before = {
      id: state.uid(),
      name: "Before",
      slug: "before",
      parent_category_id: null,
      is_active: true,
      version: 1,
    };
    const child = {
      ...before,
      id: state.uid(),
      name: "Child",
      slug: "child",
      parent_category_id: before.id,
    };
    shop.categories.set(before.id, before);
    shop.categories.set(child.id, child);
    for (let count = 0; count < 2001; count += 1) {
      const id = String(count);
      shop.products.set(id, { ...sample, id, categories: [child.id] });
    }
    const after = { ...before, version: 2, name: "After" };
    expect(() => changeCategory(shop, after, state, before)).toThrow("CATEGORY_TOO_LARGE");
    expect(shop.categories.get(before.id)).toEqual(before);
    shop.products.delete("2000");
    expect(() => changeCategory(shop, after, state, before)).not.toThrow();
    expect(shop.categories.get(before.id)).toEqual(after);
  });

  it("creates a draft, validates publishing and strict bodies, upserts a variant and archives with undo", async () => {
    const { read, write } = await open();
    const draft = { title: "Coaster", variants: [sampleVariant()] };
    const invalid = await write("post", products).send({ ...draft, inventory: {} });
    expect(fault.parse(invalid.body).error.code).toBe("VALIDATION_ERROR");
    const creation = await write("post", products).send(draft);
    expect(creation.status).toBe(201);
    const item = created.parse(creation.body);
    const url = `${products}/${item.id}`;
    expect((await read(url)).body).toMatchObject({
      status: "draft",
      variants: [{ inventory: { track_inventory: true, on_hand: 0 } }],
    });
    expect((await write("patch", url).send({ expected_version: 1, status: "active" })).status).toBe(
      422,
    );
    const variant = {
      sku: "COASTER",
      title: "Sample",
      options: {},
      price_paise: 10001,
      compare_at_price_paise: null,
      is_active: true,
    };
    const updated = await write("put", `${url}/variants/sample`).send({
      ...variant,
      expected_version: 1,
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ variant_id: "sample", listed: false, version: 2 });
    const another = await write("put", `${url}/variants/large`).send({
      ...variant,
      sku: null,
      expected_version: 2,
    });
    expect(another.status).toBe(201);
    expect((await write("patch", url).send({ expected_version: 3, status: "active" })).status).toBe(
      200,
    );
    const archived = await write("delete", `${url}?expected_version=4`);
    expect(archived.status).toBe(200);
    expect(
      fault.parse((await write("patch", url).send({ expected_version: 5, title: "Updated" })).body)
        .error.code,
    ).toBe("PRODUCT_ARCHIVED");
    const entry = version.parse(archived.body).ledger_entry_id;
    const undone = await write("post", `/admin/undo/${entry}`);
    expect(undone.body).toMatchObject({ undone: entry, version: 6 });
    expect((await read(url)).body).toMatchObject({ status: "active", is_deleted: false });
    expect(
      fault.parse((await write("post", `/admin/undo/${entry}`).send({})).body).error.code,
    ).toBe("ALREADY_UNDONE");
  });

  it("uses stock versions, rejects stock below reserved and undoes stock consistently", async () => {
    const { read, write } = await open();
    const product = z
      .object({ id: z.string() })
      .parse(productList.parse((await read(products)).body).items[0]);
    const path = `${products}/${product.id}/variants/natural/stock`;
    expect(
      fault.parse((await write("patch", path).send({ expected_version: 1, on_hand: 1 })).body).error
        .code,
    ).toBe("STOCK_BELOW_RESERVED");
    const updated = await write("patch", path).send({ expected_version: 1, delta: -3 });
    expect(stock.parse(updated.body)).toEqual({ on_hand: 9, reserved: 2, available: 7 });
    const entry = version.parse(updated.body).ledger_entry_id;
    expect(
      fault.parse((await write("patch", path).send({ expected_version: 1, delta: 2 })).body).error
        .code,
    ).toBe("VERSION_CONFLICT");
    const undone = await write("post", `/admin/undo/${entry}`).send({});
    expect(undone.status).toBe(200);
    expect((await read(`${products}/${product.id}`)).body).toMatchObject({
      version: 3,
      variants: [{ inventory: { on_hand: 12, reserved: 2, available: 10 } }],
    });
    const after = await write("patch", path).send({ expected_version: 3, delta: 5 });
    expect((await write("patch", path).send({ expected_version: 4, delta: 1 })).status).toBe(200);
    expect(
      fault.parse(
        (await write("post", `/admin/undo/${version.parse(after.body).ledger_entry_id}`)).body,
      ).error.code,
    ).toBe("VERSION_CONFLICT");
  });

  it("supports categories, product category filters and hierarchical constraints", async () => {
    const { read, write } = await open();
    const root = created.parse(
      (await write("post", categories).send({ name: "Baskets", slug: "baskets" })).body,
    );
    const duplicate = await write("post", categories).send({ name: "Other", slug: "baskets" });
    expect(fault.parse(duplicate.body).error.code).toBe("SLUG_TAKEN");
    const child = created.parse(
      (await write("post", categories).send({ name: "Baskets", parent_category_id: root.id })).body,
    );
    expect(child.slug).toBe("baskets-2");
    const grandchild = created.parse(
      (await write("post", categories).send({ name: "Tiny", parent_category_id: child.id })).body,
    );
    const tooDeep = await write("post", categories).send({
      name: "Too deep",
      parent_category_id: grandchild.id,
    });
    expect(fault.parse(tooDeep.body).error.code).toBe("CATEGORY_DEPTH_EXCEEDED");
    const cycle = await write("patch", `${categories}/${root.id}`).send({
      expected_version: 1,
      parent_category_id: child.id,
    });
    expect(fault.parse(cycle.body).error.code).toBe("CATEGORY_CYCLE");
    const added = created.parse(
      (
        await write("post", products).send({
          title: "Category sample",
          categories: [child.id],
          variants: [sampleVariant()],
        })
      ).body,
    );
    const filtered = await read(`${products}?q=Category&category_id=${child.id}&status=draft`);
    expect(productList.parse(filtered.body).items).toEqual([{ id: added.id }]);
    const edit = await write("patch", `${categories}/${root.id}`).send({
      expected_version: 1,
      is_active: false,
    });
    expect(edit.status).toBe(200);
    const listed = z
      .object({
        categories: z.array(
          z.object({ id: z.string(), visible: z.boolean(), product_count: z.int() }),
        ),
      })
      .parse((await read(categories)).body);
    expect(listed.categories.find((category) => category.id === child.id)).toEqual({
      id: child.id,
      visible: false,
      product_count: 1,
    });
  });

  it("allows suspended store reads and refuses catalog writes", async () => {
    const { read, write } = await open("suspended@fake.test");
    expect((await read(products)).status).toBe(200);
    const failed = await write("post", products).send({
      title: "Draft",
      variants: [sampleVariant()],
    });
    expect(fault.parse(failed.body).error.code).toBe("STORE_NOT_ACTIVE");
  });

  it("restocks an unshipped cancellation without changing the product version", async () => {
    const { read, write } = await open();
    const product = z
      .object({ id: z.string() })
      .parse(productList.parse((await read(products)).body).items[0]);
    const orders = z
      .object({ items: z.array(z.object({ order_id: z.string() })) })
      .parse((await read("/admin/orders?payment_status=paid")).body);
    const { order_id } = z.object({ order_id: z.string() }).parse(orders.items[0]);
    const cancelled = await write("post", `/admin/orders/${order_id}/cancel`).send({
      expected_version: 0,
      reason: "customer_request",
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({
      restock: [{ product_id: product.id, quantity: 1, result: "restocked" }],
    });
    expect((await read(`${products}/${product.id}`)).body).toMatchObject({
      version: 1,
      variants: [{ inventory: { on_hand: 13, reserved: 2, available: 11 } }],
    });
  });
});

describe("fake delivery charge", () => {
  it("returns an unset charge, validates the rates and returns the last saved settings", async () => {
    const { read, write } = await open();
    const url = "/admin/settings/shipping";
    expect((await read(url)).body).toEqual({ shipping: null });
    for (const data of [
      { flat_rate_paise: -1, free_above_paise: null },
      { flat_rate_paise: 1_000_001, free_above_paise: null },
      { flat_rate_paise: 0, free_above_paise: 0 },
      { flat_rate_paise: 0, free_above_paise: 100_000_001 },
      { flat_rate_paise: 0, free_above_paise: null, unknown: true },
    ]) {
      expect((await write("put", url).send(data)).status).toBe(400);
    }
    const first = { flat_rate_paise: 1_000_000, free_above_paise: 100_000_000 };
    const saved = await write("put", url).send(first);
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ shipping: first });
    const second = { flat_rate_paise: 0, free_above_paise: null };
    expect((await write("put", url).send(second)).body).toEqual({ shipping: second });
    expect((await read(url)).body).toEqual({ shipping: second });
  });
});
