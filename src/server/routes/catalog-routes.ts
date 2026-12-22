import { productListAnswer, productListQuery } from "../../shared/api/catalog.js";
import { createCatalogReader, type CatalogReader } from "../backend/catalog.js";
import {
  recentOrderIds,
  salesLines,
  type SalesSources,
  unitsFor,
  unitTotals,
} from "../backend/catalog-sales.js";
import { backendError, type createBackendClient } from "../backend/client.js";
import { createFigureReadScope } from "../backend/figure-budget.js";
import { categoryRoutes } from "./category-routes.js";
import { homeRoute } from "./home.js";
import { insightsRoute } from "./insights.js";
import { inventoryRoute } from "./inventory.js";
import type { SignedIn } from "./order-routes.js";
import { productRoutes } from "./product-routes.js";
import type { Route } from "./route.js";
import { stockRoute } from "./stock.js";

function listing(catalog: CatalogReader, sales: SalesSources, signedIn: SignedIn): Route {
  return {
    method: "get",
    path: "/products",
    allowQuery: true,
    async handle(req, res) {
      const { scope } = await signedIn(req);
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(productListQuery.parse(req.query))) {
        if (value !== undefined) query.set(key, value);
      }
      const { items, remaining, snapshot } = await catalog.details(scope, () =>
        catalog.page(scope, query),
      );
      const ids = items.length === 0 ? [] : await recentOrderIds(sales, scope, sales.now());
      const lines = await salesLines(sales, scope, [ids], remaining);
      const totals = unitTotals(ids, lines, (line) => line.product_id);
      const answer = productListAnswer.safeParse({
        items: items.map((item) => ({ ...item, units_7d: unitsFor(totals, item.id) })),
        next_cursor: snapshot.next_cursor,
      });
      if (!answer.success) throw backendError();
      res.json(answer.data);
    },
  };
}

function summary(catalog: CatalogReader, signedIn: SignedIn): Route {
  return {
    method: "get",
    path: "/products/summary",
    async handle(req, res) {
      const { scope } = await signedIn(req);
      const products = (await catalog.all(scope)).filter(({ status }) => status !== "archived");
      res.json({
        total: products.length,
        drafts: products.filter(({ status }) => status === "draft").length,
      });
    },
  };
}

export function catalogRoutes(
  backend: ReturnType<typeof createBackendClient>,
  sales: SalesSources,
  signedIn: SignedIn,
): Route[] {
  const catalog = createCatalogReader(backend, sales.memory);
  const figureScope = createFigureReadScope(sales.now);
  const signedInForFigures: SignedIn = async (req) => {
    const seller = await signedIn(req);
    return { ...seller, scope: figureScope(seller.scope) };
  };
  return [
    listing(catalog, sales, signedIn),
    summary(catalog, signedIn),
    ...productRoutes(backend, signedIn),
    ...categoryRoutes(backend, signedIn),
    stockRoute(backend, signedIn),
    inventoryRoute(catalog, sales, signedIn),
    homeRoute(backend, catalog, sales, signedInForFigures),
    insightsRoute(catalog, sales, signedInForFigures),
  ];
}
