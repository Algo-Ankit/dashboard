import type { z } from "zod";
import { productDetail, productPage } from "../../shared/api/catalog.js";
import { backendError, type createBackendClient, readList } from "./client.js";
import type { createDetailMemory } from "./detail-memory.js";
import { loadDetails, MAX_NEW_DETAILS } from "./details.js";
import type { Scope } from "./orders.js";

type ProductRow = z.output<typeof productPage>["items"][number];

export function productDetailFor(id: string) {
  return productDetail.refine((body) => body.id === id);
}

export function createCatalogReader(
  backend: ReturnType<typeof createBackendClient>,
  memory: ReturnType<typeof createDetailMemory>,
) {
  const pending = new Map<string, Promise<void>>();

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

  async function load(scope: Scope, row: ProductRow): Promise<void> {
    const key = JSON.stringify([scope.sessionId, scope.storeId, row.id, row.version]);
    const running = pending.get(key);
    if (running !== undefined) return running;
    const path = `/admin/products/${row.id}`;
    const request = backend({ path, schema: productDetailFor(row.id), scope })
      .then(({ body }) => {
        memory.products.remember(scope.storeId, body);
      })
      .finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  }

  async function details(scope: Scope, products: ProductRow[]) {
    const rows = new Map(products.map((row) => [row.id, row]));
    let remaining = MAX_NEW_DETAILS;
    const detail = await loadDetails(
      [...rows.keys()],
      (id) => memory.products.get(scope.storeId, id, rows.get(id)?.version),
      async (id) => {
        const row = rows.get(id);
        if (row === undefined) throw backendError();
        remaining -= 1;
        await load(scope, row);
      },
    );
    const items = products.map((product) => {
      const cached = detail.get(product.id);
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
    });
    return { items, remaining };
  }

  return { page, all, details };
}

export type CatalogReader = ReturnType<typeof createCatalogReader>;
