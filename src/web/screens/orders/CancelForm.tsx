import { useState, type SyntheticEvent } from "react";
import { cancelBody } from "../../../shared/api/orders.js";
import { formatPaise } from "../../../shared/money.js";
import { Button, Field } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import { textOf } from "./formText.js";
import type { CancelEntered, FormStep, Pending, Step } from "./steps.js";

const reasons = [
  { value: "out_of_stock", label: "Out of stock" },
  { value: "customer_request", label: "Customer asked" },
  { value: "cannot_deliver", label: "Cannot deliver there" },
  { value: "other", label: "Other" },
];

function pendingCancel(
  order: OrderDetail,
  version: number,
  entered: CancelEntered,
): Pending | null {
  const note = entered.note.trim();
  const body = cancelBody.safeParse({
    expected_version: version,
    reason: entered.reason,
    restock: entered.restock,
    ...(note && { note }),
  });
  if (!body.success) return null;
  const reason = reasons.find((item) => item.value === body.data.reason)?.label ?? "";
  return {
    write: { action: "cancel", body: body.data },
    title: "Cancel this order",
    lines: [
      `Reason: ${reason}`,
      `Private note: ${note || "none"}`,
      body.data.restock ? "The items go back in stock." : "The items stay out of stock.",
    ],
    note: `This does not send the money back. Refund ${formatPaise(order.pricing.total_paise)} in Razorpay, then mark it refunded here.`,
  };
}

interface Props {
  order: OrderDetail;
  step: Extract<FormStep, { kind: "cancel" }>;
  onStep: (step: Step) => void;
}

function ReasonSelect({ chosen }: { chosen: string }) {
  return (
    <label className="flex flex-col gap-gutter-xs text-label-md">
      Reason
      <select
        name="reason"
        defaultValue={chosen}
        className="min-h-11 rounded-md border border-outline bg-surface px-gutter-md text-body-md text-on-surface"
      >
        <option value="" disabled>
          Choose a reason
        </option>
        {reasons.map((reason) => (
          <option key={reason.value} value={reason.value}>
            {reason.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CancelForm({ order, step, onStep }: Props) {
  const [problem, setProblem] = useState(false);
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const entered = {
      reason: textOf(form, "reason"),
      note: textOf(form, "note"),
      restock: form.has("restock"),
    };
    const pending = pendingCancel(order, step.version, entered);
    setProblem(!pending);
    if (pending) onStep({ kind: "confirm", pending, back: { ...step, entered } });
  };

  return (
    <form noValidate className="flex flex-col gap-gutter-md" onSubmit={submit}>
      <ReasonSelect chosen={step.entered?.reason ?? ""} />
      <Field
        label="Note (optional)"
        name="note"
        maxLength={500}
        hint="Only you see this."
        defaultValue={step.entered?.note}
      />
      <label className="flex min-h-11 items-center gap-gutter-sm text-body-md">
        <input
          type="checkbox"
          name="restock"
          className="size-5"
          defaultChecked={step.entered?.restock ?? order.fulfillment_status === "unfulfilled"}
        />
        Put the items back in stock
      </label>
      {problem ? (
        <p role="alert" className="text-label-md text-danger">
          Choose a reason.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-gutter-md">
        <Button type="submit" variant="primary">
          Review
        </Button>
        <Button
          variant="quiet"
          onClick={() => {
            onStep({ kind: "choose" });
          }}
        >
          Back
        </Button>
      </div>
    </form>
  );
}
