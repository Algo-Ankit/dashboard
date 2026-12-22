import { Checking } from "../../Checking.js";
import { Button } from "../../components/index.js";
import {
  forgetChange,
  readInventoryAgain,
  undoStock,
  useStockChanges,
  type StockChanged,
} from "../../data/inventory.js";
import { failureCode } from "../../data/request.js";
import { useRefocus } from "../../useRefocus.js";
import { useWrite } from "../../writeStore.js";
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
  notice: string | undefined;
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

function useUndo(identity: string, change: StockChanged | undefined) {
  return useWrite({
    key: undoKey(identity),
    what: "stock",
    notices,
    reread: async () => {
      const { items } = await readInventoryAgain(identity);
      return items.find((item) => item.product_id === change?.productId)?.version ?? 0;
    },
  });
}

export function UndoBanner({ identity }: { identity: string }) {
  const change = useStockChanges(identity).at(-1);
  const { state, notice, send, check } = useUndo(identity, change);
  const busy = state === "checking" || state === "unchecked";
  const content = useRefocus(busy ? state : (change?.ledgerId ?? "none"));
  if (!change && !notice && !busy) return null;
  const undo = (item: StockChanged) => void send(item.version, () => undoOnce(identity, item));
  return (
    <div
      ref={content}
      tabIndex={-1}
      className="flex flex-col gap-gutter-sm rounded-md border border-outline bg-surface-subtle p-gutter-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    >
      {busy ? (
        <Checking state={state} what="stock" onCheck={() => void check()} />
      ) : (
        <Offer notice={notice?.text} change={change} sending={state === "sending"} onUndo={undo} />
      )}
    </div>
  );
}
