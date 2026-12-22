import { count, inventoryHeading } from "../../../shared/inventory-text.js";
import { Card } from "../../components/index.js";
import type { InventoryItem } from "../../data/inventory.js";
import { UndoBanner } from "./UndoBanner.js";

function Counted({ items }: { items: InventoryItem[] }) {
  const tracked = items.filter((item) => item.track_inventory);
  const counting = tracked.some((item) => item.units_7d === null);
  const variants = tracked.length === 1 ? "1 variant" : `${count(tracked.length)} variants`;
  return (
    <>
      <p className="text-body-md text-muted tabular-nums">
        {variants} tracked · Only On hand is editable
      </p>
      {counting ? (
        <p role="status" className="text-body-md">
          Still counting your orders. Sales and days left will show up here soon.
        </p>
      ) : null}
    </>
  );
}

export function InventoryHeader({ identity, items }: { identity: string; items: InventoryItem[] }) {
  return (
    <Card
      as="header"
      className="flex flex-col gap-gutter-md px-gutter-lg py-gutter-lg md:px-gutter-xl"
    >
      <div className="flex min-w-0 flex-col gap-gutter-xs">
        <h1 className="text-display-lg-mobile text-on-surface tabular-nums md:text-display-lg">
          {inventoryHeading(items)}
        </h1>
        {items.length > 0 ? <Counted items={items} /> : null}
      </div>
      <UndoBanner identity={identity} />
    </Card>
  );
}
