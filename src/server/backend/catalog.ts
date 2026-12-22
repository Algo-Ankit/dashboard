import type { z } from "zod";
import { productDetail, productPage } from "../../shared/api/catalog.js";
import { backendError, type createBackendClient, readList } from "./client.js";
import type { createDetailMemory } from "./detail-memory.js";
import { loadDetails, MAX_NEW_DETAILS } from "./details.js";
import type { Scope } from "./orders.js";

type ProductRow = z.output<typeof productPage>["items"][number];
type ProductMetadata = ReturnType<ReturnType<typeof createDetailMemory>["products"]["get"]>;

export function productDetailFor(id: string) {
  return productDetail.refine((body) => body.id === id);
}

function enrich(product: ProductRow, cached: ProductMetadata) {
  if (cached === undefined) throw backendError();
  const variants = new Map(cached.variants.map((variant) => [variant.variant_id, variant]));
  return {
    ...product,
    image_url: cached.image_url,
    category_ids: cached.category_ids,
    variants: product.variants.map((variant) => {
      const metadata = variants.get(variant.variant_id);
      if (metadata === undefined) throw backendError();
      return { ...variant, ...metadata };
    }),
  };
}

export function createCatalogReader(
  backend: ReturnType<typeof createBackendClient>,
  memory: ReturnType<typeof createDetailMemory>,
) {
  const pending = new Map<string, Promise<number>>();

  async function page(scope: Scope, query: URLSearchParams) {
    return (await backend({ path: "/admin/products", query, schema: productPage, scope })).body;
  }

  function all(scope: Scope) {
    return readList((cursor) => {
      const query = new URLSearchParams({ limit: "50" });
      if (cursor !== null) query.set("cursor", cursor);
      return page(scope, query);
    });
  }

  async function load(scope: Scope, row: ProductRow): Promise<number> {
    const key = JSON.stringify([scope.sessionId, scope.storeId, row.id, row.version]);
    const running = pending.get(key);
    if (running !== undefined) return running;
    const path = `/admin/products/${row.id}`;
    const request = backend({ path, schema: productDetailFor(row.id), scope })
      .then(({ body }) => {
        memory.products.remember(scope.storeId, body);
        return body.version;
      })
      .finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  }

  async function details<Snapshot extends { items: ProductRow[] }>(
    scope: Scope,
    readSnapshot: () => Promise<Snapshot>,
  ) {
    let remaining = MAX_NEW_DETAILS;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const snapshot = await readSnapshot();
      const rows = new Map(snapshot.items.map((row) => [row.id, row]));
      const metadata = { stale: false };
      const detail = await loadDetails(
        [...rows.keys()],
        (id) => memory.products.get(scope.storeId, id, rows.get(id)?.version),
        async (id) => {
          const row = rows.get(id);
          if (row === undefined) throw backendError();
          remaining -= 1;
          const received = await load(scope, row);
          if (received !== row.version) metadata.stale = true;
        },
        remaining,
      );
      if (!metadata.stale) {
        const items = snapshot.items.map((product) => enrich(product, detail.get(product.id)));
        return { snapshot, items, remaining };
      }
    }
    throw backendError();
  }

  return { page, all, details };
}

export type CatalogReader = ReturnType<typeof createCatalogReader>;
