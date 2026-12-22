import { homeAnswer } from "../../shared/api/home.js";
import type { CatalogReader } from "../backend/catalog.js";
import { salesLines, type SalesSources } from "../backend/catalog-sales.js";
import { backendError, type createBackendClient } from "../backend/client.js";
import type { ListedOrder, Scope } from "../backend/orders.js";
import { bestSellers, dailySales, weeklySales } from "./home-figures.js";
import { daysLeft, inventoryItems } from "./inventory.js";
import type { SignedIn } from "./order-routes.js";
import { packTotals, pendingOrders, readyToPack } from "./orders-summary.js";
import type { Route } from "./route.js";
import { completeList, datedOrders, figureCatalogue, sale, uniqueOrders } from "./sales-figures.js";
import { currentShipping } from "./shipping-charge.js";

function firstOrders(ready: ReturnType<typeof readyToPack>) {
  return [...ready]
    .sort(
      ({ order: left }, { order: right }) =>
        left.created_at.localeCompare(right.created_at) ||
        left.order_id.localeCompare(right.order_id),
    )
    .slice(0, 3);
}

function packFirst(
  ready: ReturnType<typeof firstOrders>,
  details: Awaited<ReturnType<typeof salesLines>>,
) {
  return ready.map(({ order, clock }) => {
    const detail = details.get(order.order_id);
    return {
      ...order,
      bookable_at: clock.bookableAt,
      city: detail?.city ?? null,
      line_count: detail?.lines.length ?? null,
      first_item: detail?.lines[0] ?? null,
    };
  });
}

function ids(orders: ListedOrder[] | null) {
  return orders?.map(({ order_id }) => order_id) ?? null;
}

async function stockAndLines(
  catalog: CatalogReader,
  sources: SalesSources,
  scope: Scope,
  {
    pending,
    week,
    first,
  }: {
    pending: ListedOrder[];
    week: ListedOrder[] | null;
    first: ReturnType<typeof firstOrders>;
  },
) {
  const { items, remaining } = await figureCatalogue(catalog, scope);
  const pendingIds = ids(
    uniqueOrders(pending).filter(
      (order) =>
        sale(order) &&
        order.payment_status === "paid" &&
        order.fulfillment_status === "unfulfilled",
    ),
  );
  const weekIds = ids(week);
  const lines = await salesLines(
    sources,
    scope,
    [first.map(({ order }) => order.order_id), weekIds, items?.length ? pendingIds : []],
    remaining,
  );
  const inventory = items === null ? null : inventoryItems(items, pendingIds, weekIds, lines);
  const running = inventory?.every(
    ({ track_inventory, units_7d }) => !track_inventory || units_7d !== null,
  )
    ? inventory.filter((item) => item.track_inventory && daysLeft(item) <= 5)
    : null;
  return { lines, running };
}

export function homeRoute(
  backend: ReturnType<typeof createBackendClient>,
  catalog: CatalogReader,
  sources: SalesSources,
  signedIn: SignedIn,
): Route {
  const { reader } = sources;
  async function home(scope: Scope, now: number) {
    const [pending, shipped, today, yesterday, week, previous, shipping] = await Promise.all([
      pendingOrders(reader, scope),
      completeList(() => reader.orders(scope, { fulfillment_status: "shipped" })),
      datedOrders(reader, scope, now),
      datedOrders(reader, scope, now, { endDayOffset: -1 }),
      datedOrders(reader, scope, now, { days: 7 }),
      datedOrders(reader, scope, now, { days: 7, endDayOffset: -7 }),
      currentShipping(backend, scope),
    ]);
    const ready = readyToPack(uniqueOrders(pending), now);
    const first = firstOrders(ready);
    const { lines, running } = await stockAndLines(catalog, sources, scope, {
      pending,
      week,
      first,
    });

    return {
      server_time: new Date(now).toISOString(),
      to_pack: packTotals(ready),
      today: dailySales(today, yesterday, now),
      last_7_days: weeklySales(week, previous, now),
      on_the_way: {
        parcels:
          shipped === null
            ? null
            : uniqueOrders(shipped).filter(
                (order) => sale(order) && order.fulfillment_status === "shipped",
              ).length,
      },
      running_out: running,
      pack_first: first.every(({ order }) => lines.get(order.order_id) !== undefined)
        ? packFirst(first, lines)
        : null,
      best_sellers: bestSellers(week, lines),
      delivery_charge_missing: shipping.body.shipping === null,
    };
  }

  return {
    method: "get",
    path: "/home",
    async handle(req, res) {
      const { scope } = await signedIn(req);
      const answer = homeAnswer.safeParse(await home(scope, sources.now()));
      if (!answer.success) throw backendError();
      res.json(answer.data);
    },
  };
}
