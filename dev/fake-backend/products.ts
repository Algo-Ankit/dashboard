import { z } from "zod";
import type { Auth } from "./auth.ts";
import type { Product } from "./catalog-data.ts";
import { ref, undo } from "./catalog-helpers.ts";
import { FakeError, empty, fromMap, paginate, parse, type Register } from "./http.ts";
import * as actions from "./product-actions.ts";
import * as body from "./product-schemas.ts";
import type { State } from "./state.ts";

const route = "/admin/products";
const undoParam = z.object({ id: ref });

function item(product: Product) {
  const { id, title, slug, status, version } = product;
  return {
    id,
    title,
    slug,
    status,
    version,
    variants: product.variants.map(({ inventory, variant_id, sku, price_paise, is_active }) => ({
      variant_id,
      sku,
      price_paise,
      is_active,
      on_hand: inventory.on_hand,
      reserved: inventory.reserved,
      available: inventory.available,
    })),
  };
}

function match(products: Iterable<Product>, query: z.output<typeof body.productQuery>): Product[] {
  const q = query.q?.toLowerCase();
  return Array.from(products)
    .filter((product) =>
      query.status === undefined ? product.status !== "archived" : product.status === query.status,
    )
    .filter(
      (product) =>
        query.category_id === undefined || product.categories.includes(query.category_id),
    )
    .filter(
      (product) =>
        q === undefined ||
        product.title.toLowerCase().includes(q) ||
        product.variants.some((variant) => variant.sku?.toLowerCase().includes(q) === true),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
}

function mountWrites(register: Register, auth: Auth, state: State): void {
  register("post", route, (req, res) => {
    const { shop } = auth.scoped(req, true);
    parse(empty, req.query, "query");
    const parsed = parse(body.createProductBody, req.body, "body");
    res.status(201).json(actions.createProduct(shop, state, parsed));
  });
  register("patch", `${route}/:id`, (req, res) => {
    const { shop } = auth.scoped(req, true);
    parse(empty, req.query, "query");
    const { id } = parse(body.productParam, req.params, "path");
    const parsed = parse(body.editProductBody, req.body, "body");
    const before = actions.editable(shop, id, parsed.expected_version);
    res.json(actions.editProduct(shop, state, before, parsed));
  });
  register("delete", `${route}/:id`, (req, res) => {
    const { shop } = auth.scoped(req, true);
    if (req.body !== undefined)
      throw new FakeError(400, "VALIDATION_ERROR", {
        issues: [{ path: "body", message: "Archive takes no body" }],
      });
    const { id } = parse(body.productParam, req.params, "path");
    const query = parse(body.archiveQuery, req.query, "query");
    const before = actions.editable(shop, id, query.expected_version);
    res.json(actions.archiveProduct(shop, state, before));
  });
  register("put", `${route}/:id/variants/:variant_id`, (req, res) => {
    const { shop } = auth.scoped(req, true);
    parse(empty, req.query, "query");
    const { id, variant_id } = parse(body.variantParam, req.params, "path");
    const parsed = parse(body.saveVariantBody, req.body, "body");
    const before = actions.editable(shop, id, parsed.expected_version);
    const answer = actions.saveVariant(shop, state, before, { ...parsed, variant_id });
    res.status(answer.status).json(answer.body);
  });
  register("patch", `${route}/:id/variants/:variant_id/stock`, (req, res) => {
    const { shop } = auth.scoped(req, true);
    parse(empty, req.query, "query");
    const { id, variant_id } = parse(body.variantParam, req.params, "path");
    const parsed = parse(body.stockBody, req.body, "body");
    const before = actions.editable(shop, id, parsed.expected_version);
    res.json(actions.updateStock(shop, state, before, { ...parsed, variant_id }));
  });
}

export function mountProducts(register: Register, auth: Auth, state: State): void {
  register("get", route, (req, res) => {
    const { shop } = auth.scoped(req);
    const query = parse(body.productQuery, req.query, "query");
    const products = match(shop.products.values(), query);
    res.json(paginate(products.map(item), query, (item) => item.id));
  });
  register("get", `${route}/:id`, (req, res) => {
    const { shop } = auth.scoped(req);
    parse(empty, req.query, "query");
    const { id } = parse(body.productParam, req.params, "path");
    res.json(fromMap(shop.products, id, "PRODUCT_NOT_FOUND"));
  });
  register("post", "/admin/undo/:id", (req, res) => {
    const { shop } = auth.scoped(req, true);
    parse(empty, req.query, "query");
    parse(empty, req.body ?? {}, "body");
    const { id } = parse(undoParam, req.params, "path");
    res.json(undo(shop, state, id));
  });
  mountWrites(register, auth, state);
}
