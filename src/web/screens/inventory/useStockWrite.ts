import { count, variantName } from "../../../shared/inventory-text.js";
import {
  itemKey,
  latestItem,
  readInventoryAgain,
  saveStock,
  type InventoryItem,
  type StockBody,
} from "../../data/inventory.js";
import { failureCode } from "../../data/request.js";
import { clearNotice, useClearNoticeOnLeave, useWrite } from "../../writeStore.js";
import { stockNotices, undoKey } from "./notices.js";

export type SaveResult = "saved" | "refused" | "unsure" | "ignored";

function describe(item: InventoryItem, body: StockBody) {
  const name = variantName(item);
  const delta = "delta" in body ? body.delta : body.on_hand - body.seen_on_hand;
  return (onHand: number) => ({
    name,
    text: item.track_inventory
      ? `${name}: On hand changed from ${count(onHand - delta)} to ${count(onHand)}.`
      : `${name} is now tracked, with ${count(onHand)} on hand.`,
  });
}

export function useStockWrite(identity: string, item: InventoryItem) {
  const key = itemKey(item);
  const writeKey = `${identity}:stock:${key}`;
  useClearNoticeOnLeave(writeKey);
  const { send, ...rest } = useWrite({
    key: writeKey,
    what: "stock",
    notices: stockNotices,
    reread: async () => {
      await readInventoryAgain(identity);
      return latestItem(identity, key)?.version ?? 0;
    },
  });
  const save = async (body: StockBody): Promise<SaveResult> => {
    let result: SaveResult = "ignored";
    await send(body.expected_version, async () => {
      try {
        await saveStock(identity, item, body, describe(item, body));
        clearNotice(undoKey(identity));
        result = "saved";
      } catch (error) {
        result = failureCode(error) in stockNotices ? "refused" : "unsure";
        throw error;
      }
    });
    return result;
  };
  return { ...rest, save };
}
