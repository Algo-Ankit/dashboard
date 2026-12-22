import { istDayRange, istParts } from "../../shared/clock.js";
import type { SalesLine, salesLines } from "../backend/catalog-sales.js";
import type { ListedOrder } from "../backend/orders.js";
import { DAY, salesPaise } from "./sales-figures.js";

type Orders = ListedOrder[] | null;
type Details = Awaited<ReturnType<typeof salesLines>>;

function series<Key>(orders: ListedOrder[] | null, keyFor: (order: ListedOrder) => Key) {
  if (orders === null) return () => null;
  const sums = new Map<Key, number>();
  for (const order of orders) {
    const key = keyFor(order);
    sums.set(key, (sums.get(key) ?? 0) + order.total_paise);
  }
  return (key: Key) => sums.get(key) ?? 0;
}

export function dailySales(today: Orders, yesterday: Orders, now: number) {
  const hourOf = (order: ListedOrder) => istParts(order.created_at).hour;
  const todayAt = series(today, hourOf);
  const yesterdayAt = series(yesterday, hourOf);
  const currentHour = istParts(now).hour;
  const sales = today === null ? null : salesPaise(today);
  return {
    sales_paise: sales,
    orders: today?.length ?? null,
    average_order_paise: today?.length && sales !== null ? Math.round(sales / today.length) : null,
    same_time_yesterday_paise:
      yesterday === null
        ? null
        : salesPaise(yesterday.filter(({ created_at }) => Date.parse(created_at) <= now - DAY)),
    hourly: Array.from({ length: 24 }, (_, hour) => ({
      hour,
      today_paise: hour <= currentHour ? todayAt(hour) : null,
      yesterday_paise: yesterdayAt(hour),
    })),
  };
}

export function weeklySales(current: Orders, previous: Orders, now: number) {
  const dayOf = (order: ListedOrder) => istParts(order.created_at).day;
  const currentAt = series(current, dayOf);
  const previousAt = series(previous, dayOf);
  const beginning = Date.parse(istDayRange(now, { days: 7 }).from);
  return {
    sales_paise: current === null ? null : salesPaise(current),
    previous_paise: previous === null ? null : salesPaise(previous),
    days: Array.from({ length: 7 }, (_, index) => {
      const time = beginning + index * DAY;
      const { day } = istParts(time);
      return {
        date: day,
        sales_paise: currentAt(day),
        previous_paise: previousAt(istParts(time - 7 * DAY).day),
      };
    }),
  };
}

function bestseller(line: SalesLine) {
  return {
    product_id: line.product_id,
    title: line.title,
    image_url: line.image_url,
    units: 0,
    sales_paise: 0,
  };
}

export function bestSellers(orders: Orders, details: Details) {
  if (orders === null) return null;
  const products = new Map<string, ReturnType<typeof bestseller>>();
  const ordered = [...orders].sort(
    (left, right) =>
      Date.parse(right.created_at) - Date.parse(left.created_at) ||
      left.order_id.localeCompare(right.order_id),
  );
  for (const order of ordered) {
    const detail = details.get(order.order_id);
    if (detail === undefined) return null;
    for (const line of detail.lines) {
      const product = products.get(line.product_id) ?? bestseller(line);
      product.units += line.quantity;
      product.sales_paise += line.line_total_paise;
      products.set(line.product_id, product);
    }
  }
  return [...products.values()].sort(
    (left, right) =>
      right.units - left.units ||
      right.sales_paise - left.sales_paise ||
      left.product_id.localeCompare(right.product_id),
  );
}
