import { useState } from "react";
import { stockChange, type StockMode } from "../../../shared/inventory-text.js";
import { itemKey, latestItem, type InventoryItem } from "../../data/inventory.js";
import { ON_HAND_CHANGED } from "./notices.js";
import { useStockWrite, type SaveResult } from "./useStockWrite.js";

export function useStockForm(identity: string, item: InventoryItem) {
  const [chosen, setMode] = useState<StockMode>("change");
  const [text, setText] = useState("");
  const [seen, setSeen] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const { state, notice, save, check } = useStockWrite(identity, item);
  const mode = item.track_inventory ? chosen : "set";
  const typed = mode === chosen ? text : "";
  const change = stockChange(item, mode, typed);

  const type = (value: string) => {
    setText(value);
    setMode(mode);
    setProblem(null);
    setSeen(value === "" ? null : (seen ?? item.on_hand));
  };
  const pick = (next: StockMode) => {
    type("");
    setMode(next);
    setMoved(false);
  };
  const settle = (result: SaveResult) => {
    if (result === "saved" || (result === "unsure" && mode === "change")) type("");
    if (result === "saved" && !item.track_inventory) setMode("change");
    if (result !== "saved") setSeen(latestItem(identity, itemKey(item))?.on_hand ?? null);
  };
  const submit = async (): Promise<boolean> => {
    const sold = mode === "set" && seen !== null && seen !== item.on_hand;
    setMoved(sold);
    if (sold) {
      setSeen(item.on_hand);
      return false;
    }
    if ("problem" in change) {
      setProblem(change.problem);
      return false;
    }
    const result = await save(change.body);
    if (result !== "ignored") settle(result);
    return true;
  };
  const checked = notice?.version === item.version ? notice.text : null;

  return {
    mode,
    typed,
    problem,
    state,
    available: "problem" in change ? null : change.available,
    message: moved ? ON_HAND_CHANGED : checked,
    type,
    pick,
    submit,
    check: () => void check(),
  };
}

export type StockFormState = ReturnType<typeof useStockForm>;
