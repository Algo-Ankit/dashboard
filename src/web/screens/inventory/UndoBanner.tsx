import { useState } from "react";
import { Checking } from "../../Checking.js";
import { Button } from "../../components/index.js";
import {
  forgetChange,
  readInventoryAgain,
  undoStock,
  useUndoable,
  type InventoryItem,
  type StockChanged,
} from "../../data/inventory.js";
import { failureCode } from "../../data/request.js";
import { useRefocus } from "../../useRefocus.js";
import { useClearNoticeOnLeave, useWrite } from "../../writeStore.js";
import { STORE_SUSPENDED, TOO_MANY, undoKey } from "./notices.js";

const GONE = "That change can no longer be undone. Correct the count instead.";
const notices = {
  ALREADY_UNDONE: "That change was already undone.",
  VERSION_CONFLICT:
    "This product changed after that, so it cannot be undone. Correct the count instead.",
  NOT_REVERSIBLE: GONE,
  LEDGER_ENTRY_NOT_FOUND: GONE,
  PRODUCT_NOT_FOUND: GONE,
  VARIANT_NOT_FOUND: GONE,
  STOCK_BELOW_RESERVED:
    "Undoing this would leave fewer than are reserved for shoppers. Correct the count instead.",
  STORE_NOT_ACTIVE: STORE_SUSPENDED,
  RATE_LIMITED: TOO_MANY,
};
const final = new Set([
  "ALREADY_UNDONE",
  "VERSION_CONFLICT",
  "NOT_REVERSIBLE",
  "LEDGER_ENTRY_NOT_FOUND",
  "PRODUCT_NOT_FOUND",
  "VARIANT_NOT_FOUND",
]);

async function undoOnce(identity: string, change: StockChanged): Promise<void> {
  try {
    await undoStock(identity, change);
  } catch (error) {
    if (final.has(failureCode(error))) forgetChange(identity, change.ledgerId);
    throw error;
  }
}

interface OfferProps {
  notice: string | null;
  change: StockChanged | undefined;
  sending: boolean;
  onUndo: (change: StockChanged) => void;
}

function Offer({ notice, change, sending, onUndo }: OfferProps) {
  return (
    <>
      {notice ? (
        <p role="alert" className="text-label-lg">
          {notice}
        </p>
      ) : null}
      {change ? (
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <p role="status" className="min-w-0 text-body-md tabular-nums">
            {change.text}
          </p>
          <Button
            pending={sending}
            pendingLabel="Undoing"
            onClick={() => {
              onUndo(change);
            }}
          >
            Undo
          </Button>
        </div>
      ) : null}
    </>
  );
}

interface Undone {
  text: string;
  next: string | undefined;
}

function useUndo(identity: string, items: InventoryItem[]) {
  const key = undoKey(identity);
  const changes = useUndoable(identity, items);
  const change = changes.at(-1);
  const [undone, setUndone] = useState<Undone | null>(null);
  useClearNoticeOnLeave(key);
  const { state, notice, send, check } = useWrite({
    key,
    what: "stock",
    notices,
    reread: async () => {
      const { items: latest } = await readInventoryAgain(identity);
      return latest.find((item) => item.product_id === change?.productId)?.version ?? 0;
    },
  });
  const undo = (item: StockChanged) => {
    setUndone(null);
    void send(item.version, async () => {
      await undoOnce(identity, item);
      setUndone({
        text: `The change to ${item.name} was undone.`,
        next: changes.at(-2)?.ledgerId,
      });
    });
  };
  const done = undone && undone.next === change?.ledgerId ? undone.text : null;
  return { state, notice: notice?.text ?? null, change, done, undo, check: () => void check() };
}

interface Props {
  identity: string;
  items: InventoryItem[];
}

export function UndoBanner({ identity, items }: Props) {
  const { state, notice, change, done, undo, check } = useUndo(identity, items);
  const busy = state === "checking" || state === "unchecked";
  const content = useRefocus(busy ? state : (change?.ledgerId ?? "none"));
  if (state === "idle" && ![change, notice, done].some(Boolean)) return null;
  return (
    <div
      ref={content}
      tabIndex={-1}
      className="flex flex-col gap-gutter-sm rounded-md border border-outline bg-surface-subtle p-gutter-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    >
      {done ? (
        <p role="status" className="text-label-lg">
          {done}
        </p>
      ) : null}
      {busy ? (
        <Checking state={state} what="stock" onCheck={check} />
      ) : (
        <Offer notice={notice} change={change} sending={state === "sending"} onUndo={undo} />
      )}
    </div>
  );
}
