import { useNavigate } from "@tanstack/react-router";
import { count, variantName } from "../../../shared/inventory-text.js";
import { Button, Card } from "../../components/index.js";
import type { InventoryItem } from "../../data/inventory.js";
import { StockCorrection } from "./StockCorrection.js";

function CloseButton() {
  const navigate = useNavigate({ from: "/inventory" });
  return (
    <Button variant="quiet" onClick={() => void navigate({ search: {}, resetScroll: false })}>
      Close
    </Button>
  );
}

function reveal(element: HTMLElement | null): void {
  element?.scrollIntoView({ block: "nearest" });
}

function Summary({ item }: { item: InventoryItem }) {
  const { track_inventory, on_hand, reserved, available } = item;
  return (
    <div className="flex min-w-0 flex-col gap-gutter-xs">
      <span className="text-label-md text-muted tabular-nums">{item.sku ?? "No SKU"}</span>
      <h2 className="text-headline-md">{variantName(item)}</h2>
      <p className="text-body-sm text-muted tabular-nums">
        {track_inventory
          ? `On hand: ${count(on_hand)} · Reserved: ${count(reserved)} · Available: ${count(available)}`
          : "Not tracked"}
      </p>
    </div>
  );
}

interface Props {
  identity: string;
  item: InventoryItem | undefined;
  chosen: boolean;
}

export function VariantPanel({ identity, item, chosen }: Props) {
  return (
    <div
      ref={chosen ? reveal : null}
      className="scroll-mb-28 md:scroll-mb-gutter-lg xl:sticky xl:top-gutter-lg xl:col-span-4"
    >
      <Card
        as="aside"
        aria-label="Variant stock"
        className="flex flex-col gap-gutter-lg p-gutter-lg"
      >
        <div className="flex items-start justify-between gap-gutter-sm border-b border-outline-subtle pb-gutter-md">
          {item ? (
            <Summary item={item} />
          ) : (
            <p className="text-body-md">
              This variant is no longer in your inventory. Its product may have been archived.
            </p>
          )}
          {chosen ? (
            <div className="xl:hidden">
              <CloseButton />
            </div>
          ) : null}
        </div>
        {item ? <StockCorrection identity={identity} item={item} /> : null}
      </Card>
    </div>
  );
}
