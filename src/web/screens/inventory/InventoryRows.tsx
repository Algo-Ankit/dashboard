import { Link } from "@tanstack/react-router";
import { count, daysLeft, sellsPerDay, variantName } from "../../../shared/inventory-text.js";
import { cx, Photo, Tag } from "../../components/index.js";
import { itemKey, type InventoryItem } from "../../data/inventory.js";
import { useWide } from "../../useWide.js";

const NO_SKU = "No SKU";

function DaysLeft({ item }: { item: InventoryItem }) {
  const { text, tone } = daysLeft(item);
  if (tone === "neutral") {
    return (
      <span className={item.track_inventory ? "text-label-md" : "text-body-sm text-muted"}>
        {text}
      </span>
    );
  }
  return <Tag tone={tone}>{text}</Tag>;
}

function ItemLink({ item, shown }: { item: InventoryItem; shown: boolean }) {
  const key = itemKey(item);
  return (
    <Link
      to="/inventory"
      search={{ item: key }}
      resetScroll={false}
      data-item={key}
      aria-current={shown || undefined}
      className="text-title-md text-on-surface after:absolute after:inset-0"
    >
      {variantName(item)}
    </Link>
  );
}

const photo = (item: InventoryItem, size: string) => (
  <Photo url={item.image_url} alt={item.product_title} size={size} />
);

const rowStyle = (shown: boolean) =>
  cx("relative hover:bg-surface-subtle", shown && "bg-surface-subtle");

const columns = [
  "Photo",
  "Product & variant",
  "SKU",
  "On hand",
  "Reserved",
  "Available",
  "Sells / day",
  "Days left",
];
const untracked = new Set(["On hand", "Available", "Days left"]);
const cell = "px-gutter-sm py-gutter-md first:pl-gutter-lg last:pr-gutter-lg";
const figure = `${cell} text-right tabular-nums [overflow-wrap:break-word]`;

function Figures({ item }: { item: InventoryItem }) {
  if (!item.track_inventory) {
    return (
      <>
        {columns.slice(3).map((column) => (
          <td key={column} className={`${figure} text-muted`}>
            {untracked.has(column) ? "Not tracked" : "—"}
          </td>
        ))}
      </>
    );
  }
  return (
    <>
      <td className={`${figure} text-label-md underline underline-offset-4`}>
        {count(item.on_hand)}
      </td>
      <td className={figure}>{count(item.reserved)}</td>
      <td className={`${figure} text-title-md`}>{count(item.available)}</td>
      <td className={figure}>{sellsPerDay(item)}</td>
      <td className={figure}>
        <DaysLeft item={item} />
      </td>
    </>
  );
}

function Table({ items, shown }: Props) {
  return (
    <table className="w-full border-collapse text-left text-body-md">
      <thead>
        <tr className="border-b border-outline-subtle text-label-md text-muted">
          {columns.map((column, index) => (
            <th key={column} scope="col" className={index > 2 ? figure : cell}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-outline-subtle">
        {items.map((item) => {
          const key = itemKey(item);
          return (
            <tr key={key} className={rowStyle(key === shown)}>
              <td className={cell}>{photo(item, "size-10")}</td>
              <td className={cell}>
                <ItemLink item={item} shown={key === shown} />
              </td>
              <td className={`${cell} text-muted tabular-nums`}>{item.sku ?? NO_SKU}</td>
              <Figures item={item} />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function StackedRow({ item, shown }: { item: InventoryItem; shown: boolean }) {
  const { track_inventory, on_hand, reserved, available, sku, units_7d } = item;
  const pace = units_7d === null ? sellsPerDay(item) : `${sellsPerDay(item)} / day`;
  return (
    <li className={cx("flex items-start gap-gutter-md p-gutter-lg", rowStyle(shown))}>
      {photo(item, "size-11")}
      <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
        <div className="flex items-start justify-between gap-gutter-sm">
          <ItemLink item={item} shown={shown} />
          <span className="shrink-0">
            <DaysLeft item={item} />
          </span>
        </div>
        <span className="text-body-sm text-muted tabular-nums">
          {track_inventory ? `${sku ?? NO_SKU} · ${pace}` : (sku ?? NO_SKU)}
        </span>
        {track_inventory ? (
          <span className="text-body-sm tabular-nums">
            On hand {count(on_hand)} · Reserved {count(reserved)} · Available {count(available)}
          </span>
        ) : null}
      </div>
    </li>
  );
}

interface Props {
  items: InventoryItem[];
  shown: string;
}

export function InventoryRows({ items, shown }: Props) {
  if (useWide()) return <Table items={items} shown={shown} />;
  return (
    <ul className="divide-y divide-outline-subtle">
      {items.map((item) => (
        <StackedRow key={itemKey(item)} item={item} shown={itemKey(item) === shown} />
      ))}
    </ul>
  );
}
