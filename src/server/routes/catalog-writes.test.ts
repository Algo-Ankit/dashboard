import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import { dashboardHarness, type Harness } from "../../../dev/fake-backend/dashboard-harness.js";
import { productDetail } from "../../shared/api/catalog.js";
import { errorEnvelope } from "../../shared/api/errors.js";

let harness: Harness;
afterEach(async () => {
  await harness.close();
});

const created = z.object({ id: z.string(), slug: z.string(), ledger_entry_id: z.string() });
const edited = z.object({ ledger_entry_id: z.string() });
const code = (response: { body: unknown }) => errorEnvelope.parse(response.body).error.code;
const draft = {
  title: "New cotton basket",
  variants: [{ variant_id: "regular", title: "Regular", options: {}, price_paise: 0 }],
};

it("creates, reads, publishes, edits variants and archives products with backend statuses", async () => {
  harness = await dashboardHarness();
  const { owner } = harness;
  const made = await owner.post("/products", draft);
  expect(made.status).toBe(201);
  const { id } = created.parse(made.body);
  const path = `/products/${id}`;
  expect(await owner.get(path)).toMatchObject({
    status: 200,
    body: {
      id,
      status: "draft",
      version: 1,
      variants: [{ inventory: { on_hand: 0, track_inventory: true } }],
    },
  });
  const noPrice = await owner.patch(path, { status: "active", expected_version: 1 });
  expect(noPrice.status).toBe(422);
  expect(code(noPrice)).toBe("NOT_PUBLISHABLE");
  const variant = {
    title: "Regular",
    options: {},
    sku: null,
    price_paise: 9999,
    compare_at_price_paise: null,
    is_active: true,
  };
  expect(
    await owner.put(`${path}/variants/regular`, { ...variant, expected_version: 1 }),
  ).toMatchObject({ status: 200, body: { version: 2, listed: false } });
  expect(
    await owner.put(`${path}/variants/large`, { ...variant, expected_version: 2 }),
  ).toMatchObject({ status: 201, body: { version: 3, variant_id: "large" } });
  expect(await owner.patch(path, { status: "active", expected_version: 3 })).toMatchObject({
    status: 200,
    body: { version: 4 },
  });
  const archive = await owner.delete(`${path}?expected_version=4`);
  expect(archive.status).toBe(200);
  expect(edited.parse(archive.body).ledger_entry_id).toBeTruthy();
  const refused = await owner.patch(path, { title: "Too late", expected_version: 5 });
  expect(refused.status).toBe(409);
  expect(code(refused)).toBe("PRODUCT_ARCHIVED");
});

it("rejects initial inventory at both product and variant level before any backend write", async () => {
  harness = await dashboardHarness();
  const { owner } = harness;
  for (const invalid of [
    { ...draft, inventory: {} },
    {
      ...draft,
      variants: draft.variants.map((variant) => ({ ...variant, inventory: { on_hand: 10 } })),
    },
  ]) {
    const result = await owner.post("/products", invalid);
    expect(result.status).toBe(400);
    expect(code(result)).toBe("VALIDATION_ERROR");
  }
  expect(harness.requested()).not.toContain("/admin/products");
});

it("keeps product reads and writes in the signed-in store", async () => {
  harness = await dashboardHarness();
  const { owner, signIn } = harness;
  const made = await owner.post("/products", draft);
  expect(made.status).toBe(201);
  const path = `/products/${created.parse(made.body).id}`;
  const other = await signIn("second@fake.test");
  for (const result of [
    await other.get(path),
    await other.patch(path, { title: "Other store", expected_version: 1 }),
  ]) {
    expect(result.status).toBe(404);
    expect(code(result)).toBe("PRODUCT_NOT_FOUND");
  }
  expect(await owner.get(path)).toMatchObject({ body: { title: draft.title, version: 1 } });
});

it("rejects a product detail with an ID different from the requested ID", async () => {
  harness = await dashboardHarness({
    intercept: (url, init) => {
      if (!/^\/admin\/products\/[^/]+$/.test(url.pathname)) return undefined;
      return fetch(url, init).then(async (response) =>
        Response.json({ ...productDetail.parse(await response.json()), id: "a".repeat(24) }),
      );
    },
  });
  const { owner } = harness;
  const made = await owner.post("/products", draft);
  expect(made.status).toBe(201);
  const { id } = created.parse(made.body);
  const result = await owner.get(`/products/${id}`);
  expect(result.status).toBe(502);
  expect(code(result)).toBe("BACKEND_ERROR");
});

it("round-trips text, numeric and boolean product attributes through the fake backend", async () => {
  harness = await dashboardHarness();
  const { owner } = harness;
  const made = await owner.post("/products", {
    ...draft,
    attributes: [
      { key: "material", value: "cotton" },
      { key: "weight", value: 200, unit: "g" },
      { key: "washable", value: false },
    ],
  });
  expect(made.status).toBe(201);
  const path = `/products/${created.parse(made.body).id}`;
  expect(await owner.get(path)).toMatchObject({
    status: 200,
    body: {
      attributes: [
        { key: "material", value: "cotton", unit: null },
        { key: "weight", value: 200, unit: "g" },
        { key: "washable", value: false, unit: null },
      ],
    },
  });
  const edited = await owner.patch(path, {
    expected_version: 1,
    attributes: [
      { key: "weight", value: 350, unit: "g" },
      { key: "washable", value: true },
    ],
  });
  expect(edited).toMatchObject({ status: 200, body: { version: 2 } });
  expect(await owner.get(path)).toMatchObject({
    status: 200,
    body: {
      attributes: [
        { key: "weight", value: 350, unit: "g" },
        { key: "washable", value: true, unit: null },
      ],
    },
  });
});
