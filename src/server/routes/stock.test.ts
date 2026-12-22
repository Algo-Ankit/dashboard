import { afterEach, expect, it } from "vitest";
import {
  dashboardHarness,
  type Harness,
  type Intercept,
} from "../../../dev/fake-backend/dashboard-harness.js";
import { errorEnvelope } from "../../shared/api/errors.js";

let harness: Harness;
afterEach(async () => {
  await harness.close();
});

const codeOf = (body: unknown) => errorEnvelope.parse(body).error.code;

async function stock(intercept?: Intercept) {
  harness = await dashboardHarness(intercept === undefined ? {} : { intercept });
  const { owner } = harness;
  const product = owner.shop.products.values().next().value;
  const variant = product?.variants[0];
  if (product === undefined || variant === undefined) throw new Error("Missing fake stock");
  const path = `/inventory/${product.id}/${variant.variant_id}`;
  return { owner, product, variant, path };
}

it("refuses Set to after a sale changes on-hand without changing the version", async () => {
  const { owner, product, variant, path } = await stock();
  const seen_on_hand = variant.inventory.on_hand;
  variant.inventory.on_hand -= 1;
  variant.inventory.available -= 1;
  const result = await owner.patch(path, {
    expected_version: product.version,
    on_hand: 8,
    seen_on_hand,
  });
  expect(result.status).toBe(409);
  expect(errorEnvelope.parse(result.body).error).toMatchObject({
    code: "STOCK_CHANGED",
    details: { on_hand: 11, reserved: 2 },
  });
  expect(harness.requested().filter((path) => path.endsWith("/stock"))).toEqual([]);
  expect(variant.inventory.on_hand).toBe(11);
});

it("keeps a sale that lands between the Set to check and the write", async () => {
  const { owner, product, path } = await stock((url) => {
    if (url.pathname.endsWith("/stock")) {
      const sold = owner.shop.products.get(product.id)?.variants[0];
      if (sold === undefined) throw new Error("Missing fake stock");
      sold.inventory.on_hand -= 1;
      sold.inventory.available -= 1;
    }
    return undefined;
  });
  expect(
    await owner.patch(path, { expected_version: 1, on_hand: 20, seen_on_hand: 12 }),
  ).toMatchObject({ status: 200, body: { on_hand: 19, reserved: 2, available: 17, version: 2 } });
});

it("refuses Set to with the number already seen before any backend write", async () => {
  const { owner, path } = await stock();
  const result = await owner.patch(path, { expected_version: 1, on_hand: 12, seen_on_hand: 12 });
  expect(result.status).toBe(400);
  expect(codeOf(result.body)).toBe("VALIDATION_ERROR");
  expect(harness.requested().filter((url) => url.endsWith("/stock"))).toEqual([]);
});

it.each([
  { on_hand: 20, available: 18 },
  { on_hand: 12, available: 10 },
])("starts tracking an untracked variant with a count of $on_hand", async (counted) => {
  const { owner, variant, path } = await stock();
  variant.inventory.track_inventory = false;
  const { on_hand } = counted;
  expect(
    await owner.patch(path, {
      expected_version: 1,
      on_hand,
      seen_on_hand: 12,
      track_inventory: true,
    }),
  ).toMatchObject({ status: 200, body: { ...counted, track_inventory: true, version: 2 } });
});

it("refuses to stop tracking, or to start tracking without a count", async () => {
  const { owner, path } = await stock();
  for (const change of [
    { on_hand: 20, seen_on_hand: 12, track_inventory: false },
    { delta: 1, track_inventory: true },
    { track_inventory: true },
  ]) {
    const result = await owner.patch(path, { expected_version: 1, ...change });
    expect(result.status).toBe(400);
    expect(codeOf(result.body)).toBe("VALIDATION_ERROR");
  }
});

it("sets observed stock, protects reserved units and lets only one versioned writer succeed", async () => {
  const { owner, path } = await stock();
  const below = await owner.patch(path, { expected_version: 1, on_hand: 1, seen_on_hand: 12 });
  expect(below.status).toBe(409);
  expect(errorEnvelope.parse(below.body).error).toMatchObject({
    code: "STOCK_BELOW_RESERVED",
    details: { on_hand: 12, reserved: 2 },
  });
  expect(
    await owner.patch(path, { expected_version: 1, on_hand: 8, seen_on_hand: 12 }),
  ).toMatchObject({ status: 200, body: { on_hand: 8, reserved: 2, available: 6, version: 2 } });
  const before = harness.requested().filter((url) => /\/products\/[^/]+$/.test(url)).length;
  const both = await Promise.all([
    owner.patch(path, { expected_version: 2, delta: 2 }),
    owner.patch(path, { expected_version: 2, delta: 2 }),
  ]);
  const passed = both.find((response) => response.status === 200);
  const failed = both.find((response) => response.status === 409);
  expect(passed?.body).toMatchObject({ on_hand: 10, version: 3 });
  expect(codeOf(failed?.body)).toBe("VERSION_CONFLICT");
  expect(harness.requested().filter((url) => /\/products\/[^/]+$/.test(url))).toHaveLength(before);
});
it("refuses stock writes for archived products and products owned by another store", async () => {
  const { owner, product, path } = await stock();
  const body = { expected_version: 1, on_hand: 8, seen_on_hand: 12 };
  const other = await harness.signIn("second@fake.test");
  const unavailable = await other.patch(path, body);
  expect(unavailable.status).toBe(404);
  expect(codeOf(unavailable.body)).toBe("PRODUCT_NOT_FOUND");
  product.status = "archived";
  product.is_deleted = true;
  for (const input of [body, { expected_version: 1, delta: 1 }]) {
    const result = await owner.patch(path, input);
    expect(result.status).toBe(409);
    expect(codeOf(result.body)).toBe("PRODUCT_ARCHIVED");
  }
});
