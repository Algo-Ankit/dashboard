import { istParts } from "../../shared/clock.js";
import type { CatalogReader } from "../backend/catalog.js";
import { type salesLines, unitTotals, variantKey } from "../backend/catalog-sales.js";
import type { ListedOrder } from "../backend/orders.js";
import { daysLeft } from "./inventory.js";
import { DAY } from "./sales-figures.js";

type Orders = ListedOrder[] | null;
type Details = Awaited<ReturnType<typeof salesLines>>;
type Products = Awaited<ReturnType<CatalogReader["optionalDetails"]>>["items"];

export function heatmap(orders: Orders) {
  if (orders === null) return null;
  const counts = Array.from({ length: 7 }, (_, weekday) =>
    Array.from({ length: 24 }, (_, hour) => ({ weekday, hour, orders: 0 })),
  );
  for (const order of orders) {
    const { weekday, hour } = istParts(order.created_at);
    const cell = counts[weekday]?.[hour];
    if (cell !== undefined) cell.orders += 1;
  }
  return counts.flat();
}

function phone(order: ListedOrder) {
  return order.customer.phone?.trim().replace(/^\+91(?=\d{10}$)/, "") || null;
}

export function customerCounts(selected: Orders, earlier: Orders) {
  if (selected === null || earlier === null) return null;
  const firstByPhone = new Map<string, number>();
  for (const order of [...earlier, ...selected]) {
    const key = phone(order);
    if (key === null) continue;
    const at = Date.parse(order.created_at);
    firstByPhone.set(key, Math.min(firstByPhone.get(key) ?? Infinity, at));
  }
  const repeat = selected.filter((order) => {
    const key = phone(order);
    return key !== null && (firstByPhone.get(key) ?? Infinity) < Date.parse(order.created_at);
  }).length;
  return { new_orders: selected.length - repeat, repeat_orders: repeat };
}

export function cityCounts(selected: Orders, details: Details) {
  if (selected === null) return null;
  const cities = new Map<string, { orders: number; forms: Map<string, number> }>();
  for (const order of selected) {
    const detail = details.get(order.order_id);
    if (detail === undefined) return null;
    const form = detail.city.normalize("NFC").trim().replace(/\s+/g, " ");
    const key = form.toLowerCase();
    const entry = cities.get(key) ?? { orders: 0, forms: new Map<string, number>() };
    entry.orders += 1;
    entry.forms.set(form, (entry.forms.get(form) ?? 0) + 1);
    cities.set(key, entry);
  }
  return [...cities.values()]
    .map(({ orders, forms }) => ({
      city:
        [...forms].sort(([left, a], [right, b]) => b - a || left.localeCompare(right))[0]?.[0] ??
        "",
      orders,
    }))
    .sort((left, right) => right.orders - left.orders || left.city.localeCompare(right.city));
}

function variantSales(selected: Orders, details: Details) {
  if (selected === null) return null;
  const totals = new Map<string, { units: number; sales_paise: number }>();
  for (const order of selected) {
    const detail = details.get(order.order_id);
    if (detail === undefined) return null;
    for (const line of detail.lines) {
      const key = variantKey(line);
      const total = totals.get(key) ?? { units: 0, sales_paise: 0 };
      total.units += line.quantity;
      total.sales_paise += line.line_total_paise;
      totals.set(key, total);
    }
  }
  return totals;
}

function verdict(
  item: { available: number; track_inventory: boolean; units_7d: number },
  units30d: number,
  age: number,
) {
  if (item.track_inventory && daysLeft(item) <= 5) return "restock";
  if (units30d === 0 && item.available > 0 && age >= 30 * DAY) return "reduce_price";
  return "keep";
}

export function orderIds(orders: Orders) {
  return orders?.map(({ order_id }) => order_id) ?? null;
}

export function productFigures(
  products: Products,
  windows: { selected: Orders; week: Orders; month: Orders },
  details: Details,
  now: number,
) {
  if (products === null || products.length === 0) return products;
  const sold = variantSales(windows.selected, details);
  const week = unitTotals(orderIds(windows.week), details, variantKey);
  const month = unitTotals(orderIds(windows.month), details, variantKey);
  if (sold === null || week === null || month === null) return null;
  return products.flatMap((product) =>
    product.variants.map((variant) => {
      const key = variantKey({ product_id: product.id, variant_id: variant.variant_id });
      const item = {
        product_id: product.id,
        variant_id: variant.variant_id,
        title: product.title,
        variant_title: variant.title,
        image_url: product.image_url,
        available: variant.available,
        track_inventory: variant.track_inventory,
        units_7d: week.get(key) ?? 0,
        ...(sold.get(key) ?? { units: 0, sales_paise: 0 }),
      };
      return {
        ...item,
        verdict: verdict(item, month.get(key) ?? 0, now - Date.parse(product.created_at)),
      };
    }),
  );
}
