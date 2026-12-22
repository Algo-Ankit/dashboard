import type { ReactNode } from "react";
import { formatIstDateTime } from "../../../shared/clock.js";
import { formatPaise } from "../../../shared/money.js";
import { fulfillmentLabel, itemsText } from "../../../shared/order-text.js";
import { Photo } from "../../components/index.js";
import type { OrderRow, OrderTab } from "../../data/orders.js";
import { OrderLink, PaymentTag, Waiting } from "./parts.js";

const COUNTING = "Still counting";

function texts(order: OrderRow) {
  return {
    name: order.customer.name ?? "No name",
    city: order.city ?? COUNTING,
    items: itemsText(order.first_item, order.line_count) ?? COUNTING,
  };
}

function photo(order: OrderRow) {
  const alt = order.first_item?.title ?? "";
  return <Photo url={order.first_item?.image_url ?? null} alt={alt} />;
}

interface Props {
  rows: OrderRow[];
  tab: OrderTab;
  now: number;
}

const columns = [
  "Photo",
  "Order #",
  "Customer",
  "City",
  "Items",
  "Total",
  "Payment",
  "Order status",
  "Order time",
  "Waiting time",
];
const cell = "px-gutter-sm py-gutter-md first:pl-gutter-lg last:pr-gutter-lg last:text-right";
const unbroken = `${cell} whitespace-nowrap`;
const short = new Set(["Order #", "Total", "Payment"]);

export function OrderTable({ rows, tab, now }: Props) {
  return (
    <table className="w-full border-collapse text-left text-body-md [overflow-wrap:break-word]">
      <thead>
        <tr className="border-b border-outline-subtle text-label-md text-muted">
          {columns.map((column) => (
            <th key={column} scope="col" className={short.has(column) ? unbroken : cell}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-outline-subtle">
        {rows.map((order) => {
          const { name, city, items } = texts(order);
          return (
            <tr key={order.order_id}>
              <td className={cell}>{photo(order)}</td>
              <td className={unbroken}>
                <OrderLink order={order} tab={tab} />
              </td>
              <td className={cell}>{name}</td>
              <td className={`${cell} text-muted`}>{city}</td>
              <td className={cell}>{items}</td>
              <td className={`${unbroken} text-label-md tabular-nums`}>
                {formatPaise(order.total_paise)}
              </td>
              <td className={unbroken}>
                <PaymentTag status={order.payment_status} />
              </td>
              <td className={cell}>{fulfillmentLabel(order.fulfillment_status)}</td>
              <td className={`${cell} text-muted tabular-nums`}>
                {formatIstDateTime(order.created_at)}
              </td>
              <td className={`${cell} tabular-nums`}>
                <Waiting order={order} now={now} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

interface CardProps {
  order: OrderRow;
  tab: OrderTab;
  now: number;
  children?: ReactNode;
}

export function OrderCard({ order, tab, now, children }: CardProps) {
  const { name, city, items } = texts(order);
  return (
    <li className="flex items-start gap-gutter-md p-gutter-lg">
      {photo(order)}
      <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <OrderLink order={order} tab={tab} />
          <span className="text-headline-md tabular-nums">{formatPaise(order.total_paise)}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <span className="min-w-0 text-body-md">
            {name} · {city}
          </span>
          <PaymentTag status={order.payment_status} />
        </div>
        <span className="text-body-sm text-muted">
          {items} · {fulfillmentLabel(order.fulfillment_status)}
        </span>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm text-body-sm tabular-nums">
          <span className="text-muted">{formatIstDateTime(order.created_at)}</span>
          <Waiting order={order} now={now} />
        </div>
        {children}
      </div>
    </li>
  );
}
