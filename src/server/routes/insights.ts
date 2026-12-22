import { insightsAnswer, insightsQuery } from "../../shared/api/insights.js";
import { istDayRange } from "../../shared/clock.js";
import type { CatalogReader } from "../backend/catalog.js";
import { salesLines, type SalesSources } from "../backend/catalog-sales.js";
import { backendError } from "../backend/client.js";
import { type ListedOrder, type OrderReader, sale, type Scope } from "../backend/orders.js";
import {
  cityCounts,
  customerCounts,
  heatmap,
  orderIds,
  productFigures,
} from "./insights-figures.js";
import type { SignedIn } from "./order-routes.js";
import type { Route } from "./route.js";
import { completeList, datedOrders, figureCatalogue, salesPaise } from "./sales-figures.js";

const windowDays = { today: 1, "7d": 7, "30d": 30 } as const;

async function earlierOrders(
  reader: OrderReader,
  scope: Scope,
  selected: ListedOrder[] | null,
  from: string,
) {
  if (!selected?.some(({ customer }) => customer.phone)) return [];
  return completeList(async () =>
    (await reader.orders(scope, { created_to: from })).filter(
      (order) => sale(order) && Date.parse(order.created_at) < Date.parse(from),
    ),
  );
}

async function insights(catalog: CatalogReader, sources: SalesSources, scope: Scope, days: number) {
  const now = sources.now();
  const { reader } = sources;
  const { from, to } = istDayRange(now, { days });
  const selection = datedOrders(reader, scope, now, { days });
  const [selected, week, month, earlier] = await Promise.all([
    selection,
    days === 7 ? selection : datedOrders(reader, scope, now, { days: 7 }),
    days === 30 ? selection : datedOrders(reader, scope, now, { days: 30 }),
    selection.then((orders) => earlierOrders(reader, scope, orders, from)),
  ]);
  const { items, remaining } = await figureCatalogue(catalog, scope);
  const windows = items?.length ? [week, month] : [];
  const lines = await salesLines(sources, scope, [selected, ...windows].map(orderIds), remaining);
  const answer = insightsAnswer.safeParse({
    server_time: new Date(now).toISOString(),
    from,
    to,
    orders: selected?.length ?? null,
    sales_paise: selected === null ? null : salesPaise(selected),
    heatmap: heatmap(selected),
    customers: customerCounts(selected, earlier),
    cities: cityCounts(selected, lines),
    products: productFigures(items, { selected, week, month }, lines, now),
  });
  if (!answer.success) throw backendError();
  return answer.data;
}

export function insightsRoute(
  catalog: CatalogReader,
  sources: SalesSources,
  signedIn: SignedIn,
): Route {
  return {
    method: "get",
    path: "/insights",
    allowQuery: true,
    async handle(req, res) {
      const { range } = insightsQuery.parse(req.query);
      const { scope } = await signedIn(req);
      res.json(await insights(catalog, sources, scope, windowDays[range]));
    },
  };
}
