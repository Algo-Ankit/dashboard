import { z } from "zod";
import type { Auth } from "./auth.ts";
import type { Category } from "./catalog-data.ts";
import { checkedVersion, record, ref, slugOf, versionNumber } from "./catalog-helpers.ts";
import { FakeError, empty, fromMap, parse, type Register } from "./http.ts";
import type { Shop, State } from "./state.ts";

const route = "/admin/categories";
const MAX_KEYWORD_REFRESH_PRODUCTS = 2_000;
const param = z.object({ id: ref });
const name = z.string().trim().min(1).max(100);
const createBody = z.strictObject({
  name,
  slug: z
    .string()
    .max(100)
    .regex(/^[a-z\d]+(?:-[a-z\d]+)*$/)
    .optional(),
  parent_category_id: ref.optional(),
});
const editBody = z.strictObject({
  expected_version: versionNumber,
  name: name.optional(),
  parent_category_id: ref.nullable().optional(),
  is_active: z.boolean().optional(),
});

function ancestors(categories: Map<string, Category>, category: Category): Category[] {
  const seen = new Set<string>([category.id]);
  const values: Category[] = [];
  let parent = category.parent_category_id;
  while (parent !== null) {
    if (seen.has(parent)) throw new FakeError(409, "CATEGORY_CYCLE");
    const found = fromMap(categories, parent, "CATEGORY_NOT_FOUND");
    values.push(found);
    seen.add(parent);
    parent = found.parent_category_id;
  }
  return values;
}

function checkKeywordRefresh(shop: Shop, category: Category, ids: Set<string>): void {
  const old = shop.categories.get(category.id);
  if (
    old === undefined ||
    (old.name === category.name && old.parent_category_id === category.parent_category_id)
  )
    return;
  let affected = 0;
  for (const product of shop.products.values()) {
    if (product.categories.some((id) => ids.has(id))) affected += 1;
    if (affected > MAX_KEYWORD_REFRESH_PRODUCTS) {
      throw new FakeError(409, "CATEGORY_TOO_LARGE", { max: MAX_KEYWORD_REFRESH_PRODUCTS });
    }
  }
}

function save(shop: Shop, category: Category): void {
  const candidate = new Map(shop.categories).set(category.id, category);
  const subtree = new Set([category.id]);
  for (const value of candidate.values()) {
    const parents = ancestors(candidate, value);
    if (parents.length >= 3) throw new FakeError(409, "CATEGORY_DEPTH_EXCEEDED", { max: 3 });
    if (parents.some((parent) => parent.id === category.id)) subtree.add(value.id);
  }
  checkKeywordRefresh(shop, category, subtree);
  shop.categories.set(category.id, category);
}

function uniqueSlug(shop: Shop, body: z.output<typeof createBody>): string {
  const taken = new Set(Array.from(shop.categories.values(), (category) => category.slug));
  if (body.slug !== undefined) {
    if (taken.has(body.slug)) throw new FakeError(409, "SLUG_TAKEN");
    return body.slug;
  }
  const base = slugOf(body.name, "category");
  let candidate = base;
  for (let index = 2; taken.has(candidate); index += 1) candidate = `${base}-${String(index)}`;
  return candidate;
}

function answer(shop: Shop, category: Category) {
  const visible =
    category.is_active && ancestors(shop.categories, category).every((parent) => parent.is_active);
  const product_count = Array.from(shop.products.values()).filter(
    (product) => !product.is_deleted && product.categories.includes(category.id),
  ).length;
  return { ...category, visible, product_count };
}

export function changeCategory(
  shop: Shop,
  next: Category,
  state: State,
  before: Category | undefined,
) {
  save(shop, next);
  return record(shop, state, () => {
    const current = fromMap(shop.categories, next.id, "CATEGORY_NOT_FOUND");
    checkedVersion(current.version, next.version);
    const version = current.version + 1;
    save(
      shop,
      before === undefined ? { ...next, is_active: false, version } : { ...before, version },
    );
    return version;
  });
}

export function mountCategories(register: Register, auth: Auth, state: State): void {
  register("get", route, (req, res) => {
    const { shop } = auth.scoped(req);
    parse(empty, req.query, "query");
    res.json({
      categories: Array.from(shop.categories.values(), (category) => answer(shop, category)),
    });
  });
  register("post", route, (req, res) => {
    const { shop } = auth.scoped(req, true);
    parse(empty, req.query, "query");
    const body = parse(createBody, req.body, "body");
    const category = {
      id: state.uid(),
      name: body.name,
      slug: uniqueSlug(shop, body),
      parent_category_id: body.parent_category_id ?? null,
      is_active: true,
      version: 1,
    };
    const ledger = changeCategory(shop, category, state, undefined);
    res
      .status(201)
      .json({ id: category.id, slug: category.slug, version: category.version, ...ledger });
  });
  register("patch", `${route}/:id`, (req, res) => {
    const { shop } = auth.scoped(req, true);
    parse(empty, req.query, "query");
    const { id } = parse(param, req.params, "path");
    const body = parse(editBody, req.body, "body");
    const before = fromMap(shop.categories, id, "CATEGORY_NOT_FOUND");
    checkedVersion(before.version, body.expected_version);
    const next = {
      ...before,
      name: body.name ?? before.name,
      parent_category_id:
        body.parent_category_id === undefined ? before.parent_category_id : body.parent_category_id,
      is_active: body.is_active ?? before.is_active,
      version: before.version + 1,
    };
    res.json({ version: next.version, ...changeCategory(shop, next, state, before) });
  });
}
