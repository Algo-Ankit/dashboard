import type { z } from "zod";
import { inventoryAnswer } from "../../shared/api/inventory.js";
import type { CatalogReader } from "../backend/catalog.js";
import {
  pendingOrderIds,
  recentOrderIds,
  salesLines,
  type SalesSources,
  unitsFor,
  unitTotals,
} from "../backend/catalog-sales.js";
import { backendError } from "../backend/client.js";
import type { SignedIn } from "./order-routes.js";
import type { Route } from "./route.js";

type Item = z.output<typeof inventoryAnswer>["items"][number];

function variantKey({ product_id, variant_id }: { product_id: string; variant_id: string }) {
  return JSON.stringify([product_id, variant_id]);
}

export function daysLeft(item: Pick<Item, "available" | "units_7d">): number {
  if (item.units_7d === null || item.units_7d === 0) return Infinity;
  return (item.available * 7) / item.units_7d;
}

function compare(left: Item, right: Item): number {
  if (left.track_inventory !== right.track_inventory) return left.track_inventory ? -1 : 1;
  if (!left.track_inventory) return 0;
  return daysLeft(left) - daysLeft(right) || 0;
}

type Products = NonNullable<Awaited<ReturnType<CatalogReader["optionalDetails"]>>["items"]>;

export function inventoryItems(
  products: Products,
  pending: string[] | null,
  recent: string[] | null,
  lines: Awaited<ReturnType<typeof salesLines>>,
): Item[] {
  const sold = unitTotals(pending, lines, variantKey);
  const week = unitTotals(recent, lines, variantKey);
  return products
    .flatMap((product) =>
      product.variants.map((variant) => {
        const { variant_id, title, sku, track_inventory, on_hand, reserved, available } = variant;
        const product_id = product.id;
        const key = variantKey({ product_id, variant_id });
        return {
          product_id,
          product_title: product.title,
          variant_id,
          variant_title: title,
          sku,
          image_url: product.image_url,
          track_inventory,
          on_hand,
          reserved,
          available,
          version: product.version,
          units_7d: unitsFor(week, key),
          sold_not_packed: unitsFor(sold, key),
        };
      }),
    )
    .sort(compare);
}

export function inventoryRoute(
  catalog: CatalogReader,
  sales: SalesSources,
  signedIn: SignedIn,
): Route {
  return {
    method: "get",
    path: "/inventory",
    async handle(req, res) {
      const { scope } = await signedIn(req);
      const now = sales.now();
      const { items: products, remaining } = await catalog.details(scope, async () => ({
        items: (await catalog.all(scope)).filter(({ status }) => status !== "archived"),
      }));
      const [pending, recent] =
        products.length === 0
          ? [[], []]
          : await Promise.all([pendingOrderIds(sales, scope), recentOrderIds(sales, scope, now)]);
      const lines = await salesLines(sales, scope, [pending, recent], remaining);
      const items = inventoryItems(products, pending, recent, lines);
      const answer = inventoryAnswer.safeParse({ items, server_time: new Date(now).toISOString() });
      if (!answer.success) throw backendError();
      res.json(answer.data);
    },
  };
}
