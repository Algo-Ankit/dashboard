import { useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import { editedRecord } from "../../shared/api/catalog.js";
import {
  adjustedStock,
  inventoryAnswer,
  type stockAdjustment,
} from "../../shared/api/inventory.js";
import { queryClient, useSessionEnded } from "./client.js";
import { request } from "./request.js";
import { storeKey } from "./session.js";

type Inventory = z.output<typeof inventoryAnswer>;
export type InventoryItem = Inventory["items"][number];
export type StockBody = z.input<typeof stockAdjustment>;

export interface StockChanged {
  ledgerId: string;
  productId: string;
  version: number;
  name: string;
  text: string;
}

const EVERY_MINUTE = 60_000;

function inventoryQuery(identity: string) {
  return {
    queryKey: storeKey(identity, "inventory"),
    queryFn: () => request("/inventory", { schema: inventoryAnswer }),
  };
}

export function useInventory(identity: string) {
  const ended = useSessionEnded();
  return useQuery({
    ...inventoryQuery(identity),
    enabled: !ended,
    refetchInterval: EVERY_MINUTE,
  });
}

export function itemKey(item: { product_id: string; variant_id: string }): string {
  return `${item.product_id}.${item.variant_id}`;
}

export function latestItem(identity: string, key: string): InventoryItem | undefined {
  return queryClient
    .getQueryData<Inventory>(inventoryQuery(identity).queryKey)
    ?.items.find((item) => itemKey(item) === key);
}

export async function readInventoryAgain(identity: string): Promise<Inventory> {
  const query = inventoryQuery(identity);
  await queryClient.cancelQueries({ queryKey: query.queryKey });
  return queryClient.query({ ...query, staleTime: 0 });
}

function refreshProducts(identity: string): void {
  void queryClient.invalidateQueries({ queryKey: storeKey(identity, "products") });
}

const changesKey = (identity: string) => storeKey(identity, "stock-changes");

export function useUndoable(identity: string, items: InventoryItem[]): StockChanged[] {
  const { data } = useQuery<StockChanged[]>({
    queryKey: changesKey(identity),
    queryFn: () => [],
    enabled: false,
    gcTime: Infinity,
    initialData: [],
  });
  return data.filter(({ productId, version }) =>
    items.some((item) => item.product_id === productId && item.version === version),
  );
}

function editChanges(identity: string, edit: (changes: StockChanged[]) => StockChanged[]): void {
  queryClient.setQueryData<StockChanged[]>(changesKey(identity), (now) => edit(now ?? []));
}

export function forgetChange(identity: string, ledgerId: string): void {
  editChanges(identity, (changes) => changes.filter((change) => change.ledgerId !== ledgerId));
}

export async function saveStock(
  identity: string,
  item: InventoryItem,
  body: StockBody,
  describe: (onHand: number) => Pick<StockChanged, "name" | "text">,
): Promise<void> {
  const { queryKey } = inventoryQuery(identity);
  const { product_id, variant_id } = item;
  const saved = await request(`/inventory/${product_id}/${encodeURIComponent(variant_id)}`, {
    method: "PATCH",
    body,
    schema: adjustedStock,
  });
  const { on_hand, reserved, available, track_inventory, version } = saved;
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData<Inventory>(queryKey, (now) => {
    if (!now) return now;
    const items = now.items.map((row) => {
      if (row.product_id !== product_id) return row;
      if (row.variant_id !== variant_id) return { ...row, version };
      return { ...row, version, on_hand, reserved, available, track_inventory };
    });
    return { ...now, items };
  });
  const change = {
    ledgerId: saved.ledger_entry_id,
    productId: product_id,
    version,
    ...describe(on_hand),
  };
  editChanges(identity, (changes) => [
    ...changes.filter(({ productId }) => productId !== product_id),
    change,
  ]);
  void queryClient.invalidateQueries({ queryKey });
  refreshProducts(identity);
}

export async function undoStock(identity: string, change: StockChanged): Promise<void> {
  await request(`/undo/${encodeURIComponent(change.ledgerId)}`, {
    method: "POST",
    schema: editedRecord,
  });
  refreshProducts(identity);
  await readInventoryAgain(identity).catch(() => undefined);
  forgetChange(identity, change.ledgerId);
}
