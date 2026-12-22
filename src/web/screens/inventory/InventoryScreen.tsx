import { useLayoutEffect, useRef, useState } from "react";
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  RefreshFailed,
} from "../../components/index.js";
import { itemKey, useInventory, type InventoryItem } from "../../data/inventory.js";
import { useStoreIdentity } from "../../data/session.js";
import { useWide } from "../../useWide.js";
import { InventoryHeader } from "./InventoryHeader.js";
import { InventoryRows } from "./InventoryRows.js";
import { UndoBanner } from "./UndoBanner.js";
import { VariantPanel } from "./VariantPanel.js";

const LIST = "inventory-list";

function focusRow(key: string): void {
  const row = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(key)}"]`);
  (row ?? document.getElementById(LIST))?.focus();
}

function useReturnToRow(item: string | undefined): void {
  const last = useRef(item);
  useLayoutEffect(() => {
    if (last.current && !item) focusRow(last.current);
    last.current = item;
  }, [item]);
}

function useShownItem(
  item: string | undefined,
  items: InventoryItem[],
  loaded: boolean,
): string | undefined {
  const wide = useWide();
  const [first, setFirst] = useState<string>();
  const top = items[0];
  if (!first && top) setFirst(itemKey(top));
  if (!loaded) return undefined;
  return item ?? (wide ? first : undefined);
}

function List({ inventory, shown }: { inventory: ReturnType<typeof useInventory>; shown: string }) {
  const { data, isError, isFetching } = inventory;
  const retry = () => void inventory.refetch();
  if (!data) {
    return isError ? (
      <ErrorState
        title="Could not load inventory"
        description="Check your connection and try again."
        retrying={isFetching}
        onRetry={retry}
      />
    ) : (
      <LoadingState label="Loading inventory" />
    );
  }
  return (
    <>
      <RefreshFailed shown={isError} retrying={isFetching} onRetry={retry} />
      {data.items.length === 0 ? (
        <EmptyState
          title="No inventory items yet"
          description="Add variants to your products to track on-hand and reserved stock."
        />
      ) : (
        <InventoryRows items={data.items} shown={shown} />
      )}
    </>
  );
}

export function InventoryScreen({ item }: { item?: string | undefined }) {
  const identity = useStoreIdentity();
  const inventory = useInventory(identity);
  const { items } = inventory.data ?? { items: [] };
  const shown = useShownItem(item, items, inventory.data !== undefined);
  const wide = useWide();
  useReturnToRow(item);
  const undo = <UndoBanner identity={identity} items={items} />;
  return (
    <>
      <InventoryHeader items={items}>{wide || !shown ? undo : null}</InventoryHeader>
      <div className="flex flex-col gap-gutter-lg xl:grid xl:grid-cols-12 xl:items-start">
        <Card
          as="section"
          id={LIST}
          tabIndex={-1}
          aria-label="Inventory list"
          className="overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary xl:col-span-8"
        >
          <List inventory={inventory} shown={shown ?? ""} />
        </Card>
        {shown ? (
          <VariantPanel
            key={shown}
            identity={identity}
            item={items.find((candidate) => itemKey(candidate) === shown)}
            chosen={shown === item}
          >
            {wide ? null : undo}
          </VariantPanel>
        ) : null}
      </div>
    </>
  );
}
