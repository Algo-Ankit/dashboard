import { count } from "../../../shared/inventory-text.js";
import { Checking } from "../../Checking.js";
import type { InventoryItem } from "../../data/inventory.js";
import { useRefocus } from "../../useRefocus.js";
import { StockForm } from "./StockForm.js";
import { useStockForm } from "./useStockForm.js";

function NotPacked({ sold }: { sold: number | null }) {
  if (sold === 0) return null;
  return (
    <p className="text-body-md">
      {sold === null
        ? "Still counting sold orders that are not packed yet."
        : `${count(sold)} sold, not yet packed. Leave these out of your count.`}
    </p>
  );
}

export function StockCorrection({ identity, item }: { identity: string; item: InventoryItem }) {
  const form = useStockForm(identity, item);
  const { state } = form;
  const busy = state === "checking" || state === "unchecked";
  const content = useRefocus(busy ? state : "form");
  return (
    <div
      ref={content}
      tabIndex={-1}
      className="flex flex-col gap-gutter-md rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    >
      {item.track_inventory ? null : (
        <p className="rounded-md border border-outline-subtle p-gutter-md text-body-md text-muted">
          Not tracked. Stock counts are not recorded for this variant.
        </p>
      )}
      {form.message && !busy ? (
        <p role="alert" className="text-label-lg">
          {form.message}
        </p>
      ) : null}
      {busy ? (
        <Checking state={state} what="stock" onCheck={form.check} />
      ) : (
        <>
          <StockForm form={form} tracked={item.track_inventory}>
            <NotPacked sold={item.sold_not_packed} />
          </StockForm>
        </>
      )}
    </div>
  );
}
