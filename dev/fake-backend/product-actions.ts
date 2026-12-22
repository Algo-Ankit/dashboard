import type { z } from "zod";
import type { Inventory, Product, Variant } from "./catalog-data.ts";
import { checkedVersion, record, slugOf } from "./catalog-helpers.ts";
import { FakeError, fromMap } from "./http.ts";
import type * as schema from "./product-schemas.ts";
import type { Shop, State } from "./state.ts";

type Create = z.output<typeof schema.createProductBody>;
type Edit = z.output<typeof schema.editProductBody>;
type SaveVariant = z.output<typeof schema.saveVariantBody>;
type Stock = z.output<typeof schema.stockBody>;

function newStock(): Inventory {
  return { track_inventory: true, allow_backorder: false, on_hand: 0, reserved: 0, available: 0 };
}

function mediaFor(state: State, media: NonNullable<Create["media"]>): Product["media"] {
  return media.map((item, position) => ({
    media_id: state.uid(),
    url: item.url,
    type: item.type ?? "image",
    alt_text: item.alt_text ?? null,
    position,
  }));
}

function checkProduct(shop: Shop, candidate: Product): void {
  for (const id of candidate.categories) fromMap(shop.categories, id, "CATEGORY_NOT_FOUND");
  const skus = new Set(
    Array.from(shop.products.values())
      .filter((product) => !product.is_deleted && product.id !== candidate.id)
      .flatMap((product) => product.variants.map((variant) => variant.sku)),
  );
  const options = new Map(
    candidate.option_definitions.map((definition) => [definition.name, new Set(definition.values)]),
  );
  const ids = new Set<string>();
  for (const variant of candidate.variants) {
    if (ids.has(variant.variant_id)) {
      throw new FakeError(400, "VALIDATION_ERROR", {
        issues: [{ path: "body.variants", message: "Duplicate variant" }],
      });
    }
    ids.add(variant.variant_id);
    if (variant.sku !== null && skus.has(variant.sku)) throw new FakeError(409, "SKU_TAKEN");
    skus.add(variant.sku);
    for (const [name, value] of Object.entries(variant.options)) {
      if (options.get(name)?.has(value) !== true) throw new FakeError(409, "OPTION_IN_USE");
    }
  }
}

function attrs(value: NonNullable<Create["attributes"]>): Product["attributes"] {
  return value.map((attribute) => ({ ...attribute, unit: attribute.unit ?? null }));
}

function stamp(state: State): string {
  return new Date(state.now()).toISOString();
}

function restore(before: Product, current: Product, updatedAt: string): Product {
  const variants = current.variants.map((variant) => {
    const older = before.variants.find((item) => item.variant_id === variant.variant_id);
    return older === undefined
      ? { ...variant, is_active: false }
      : { ...older, inventory: variant.inventory };
  });
  return { ...before, variants, version: current.version + 1, updated_at: updatedAt };
}

function save(shop: Shop, state: State, next: Product, before?: Product) {
  if (!next.is_deleted) checkProduct(shop, next);
  shop.products.set(next.id, next);
  return record(shop, state, () => {
    const current = fromMap(shop.products, next.id, "PRODUCT_NOT_FOUND");
    checkedVersion(current.version, next.version);
    const previous = before ?? { ...next, status: "archived", is_deleted: true };
    const restored = restore(previous, current, stamp(state));
    if (!restored.is_deleted) checkProduct(shop, restored);
    shop.products.set(next.id, restored);
    return restored.version;
  });
}

export function createProduct(shop: Shop, state: State, body: Create) {
  const id = state.uid();
  const slug = slugOf(body.title, `product-${id}`);
  if (Array.from(shop.products.values()).some((candidate) => candidate.slug === slug)) {
    throw new FakeError(409, "SLUG_TAKEN");
  }
  const at = stamp(state);
  const product: Product = {
    id,
    slug,
    title: body.title,
    description: body.description ?? "",
    status: "draft",
    is_deleted: false,
    version: 1,
    categories: body.categories ?? [],
    attributes: attrs(body.attributes ?? []),
    option_definitions: body.option_definitions ?? [],
    variants: body.variants.map((variant) => ({
      ...variant,
      sku: variant.sku ?? null,
      compare_at_price_paise: variant.compare_at_price_paise ?? null,
      is_active: variant.is_active ?? true,
      inventory: newStock(),
    })),
    media: mediaFor(state, body.media ?? []),
    created_at: at,
    updated_at: at,
  };
  return { id, slug, version: product.version, ...save(shop, state, product) };
}

export function editable(shop: Shop, id: string, expected: number): Product {
  const product = fromMap(shop.products, id, "PRODUCT_NOT_FOUND");
  if (product.is_deleted) throw new FakeError(409, "PRODUCT_ARCHIVED");
  checkedVersion(product.version, expected);
  return product;
}

export function editProduct(shop: Shop, state: State, before: Product, body: Edit) {
  if (
    body.status === "active" &&
    !before.variants.some((variant) => variant.is_active && variant.price_paise > 0)
  ) {
    throw new FakeError(422, "NOT_PUBLISHABLE");
  }
  const product = {
    ...before,
    title: body.title ?? before.title,
    description: body.description ?? before.description,
    status: body.status ?? before.status,
    categories: body.categories ?? before.categories,
    attributes: body.attributes === undefined ? before.attributes : attrs(body.attributes),
    option_definitions: body.option_definitions ?? before.option_definitions,
    media: body.media === undefined ? before.media : mediaFor(state, body.media),
    version: before.version + 1,
    updated_at: stamp(state),
  };
  return { version: product.version, ...save(shop, state, product, before) };
}

export function archiveProduct(shop: Shop, state: State, before: Product) {
  const next = {
    ...before,
    status: "archived",
    is_deleted: true,
    version: before.version + 1,
    updated_at: stamp(state),
  } as const;
  return { version: next.version, ...save(shop, state, next, before) };
}

export function saveVariant(
  shop: Shop,
  state: State,
  before: Product,
  body: SaveVariant & { variant_id: string },
) {
  const { expected_version: _version, ...fields } = body;
  const existing = before.variants.find((variant) => variant.variant_id === fields.variant_id);
  if (existing === undefined && before.variants.length >= 100)
    throw new FakeError(409, "VARIANT_LIMIT_EXCEEDED");
  const variant = { ...fields, inventory: existing?.inventory ?? newStock() };
  const variants =
    existing === undefined
      ? [...before.variants, variant]
      : before.variants.map((candidate) => (candidate === existing ? variant : candidate));
  const product = { ...before, variants, version: before.version + 1, updated_at: stamp(state) };
  return {
    status: existing === undefined ? 201 : 200,
    body: {
      variant_id: variant.variant_id,
      version: product.version,
      listed:
        product.status === "active" &&
        !product.is_deleted &&
        product.variants.some((item) => item.is_active),
      ...save(shop, state, product, before),
    },
  };
}

function variantFor(product: Product, id: string): Variant {
  const variant = product.variants.find((item) => item.variant_id === id);
  if (variant === undefined) throw new FakeError(404, "VARIANT_NOT_FOUND");
  return variant;
}

function stockCount(onHand: number, { on_hand, reserved }: Inventory) {
  if (onHand < reserved) throw new FakeError(409, "STOCK_BELOW_RESERVED", { on_hand, reserved });
  if (onHand > 1_000_000) {
    throw new FakeError(400, "VALIDATION_ERROR", {
      issues: [{ path: "body.on_hand", message: "Stock exceeds limit" }],
    });
  }
  return { on_hand: onHand, available: onHand - reserved };
}

export function updateStock(
  shop: Shop,
  state: State,
  before: Product,
  body: Stock & { variant_id: string },
) {
  const product = structuredClone(before);
  const variant = variantFor(product, body.variant_id);
  const previous = variant.inventory;
  const delta = "delta" in body ? body.delta : 0;
  const onHand = "on_hand" in body ? body.on_hand : previous.on_hand + delta;
  variant.inventory = {
    ...previous,
    ...stockCount(onHand, previous),
    track_inventory: body.track_inventory ?? previous.track_inventory,
    allow_backorder: body.allow_backorder ?? previous.allow_backorder,
  };
  product.version += 1;
  product.updated_at = stamp(state);
  shop.products.set(product.id, product);
  const ledger = record(shop, state, () => {
    const current = fromMap(shop.products, product.id, "PRODUCT_NOT_FOUND");
    checkedVersion(current.version, product.version);
    const restored = structuredClone(current);
    const item = variantFor(restored, body.variant_id);
    const count = item.inventory.on_hand - (onHand - previous.on_hand);
    item.inventory = {
      ...previous,
      reserved: item.inventory.reserved,
      ...stockCount(count, item.inventory),
    };
    restored.version += 1;
    restored.updated_at = stamp(state);
    shop.products.set(restored.id, restored);
    return restored.version;
  });
  return { variant_id: body.variant_id, ...variant.inventory, version: product.version, ...ledger };
}
