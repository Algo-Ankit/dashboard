import { useState, type SyntheticEvent } from "react";
import { refundedBody } from "../../../shared/api/orders.js";
import { Button, Field } from "../../components/index.js";
import { textOf } from "./formText.js";
import type { FormStep, Pending, RefundEntered, Step } from "./steps.js";

function pendingRefund(version: number, entered: RefundEntered): Pending | null {
  const id = entered.refund.trim();
  const note = entered.note.trim();
  const body = refundedBody.safeParse({
    expected_version: version,
    ...(id && { razorpay_refund_id: id }),
    ...(note && { note }),
  });
  if (!body.success) return null;
  return {
    write: { action: "refunded", body: body.data },
    title: "Mark refunded",
    lines: [`Razorpay refund ID: ${id || "none"}`, `Note: ${note || "none"}`],
    note: "Only confirm after you have refunded it in Razorpay. This cannot be undone.",
  };
}

interface Props {
  step: Extract<FormStep, { kind: "refund" }>;
  onStep: (step: Step) => void;
}

export function RefundForm({ step, onStep }: Props) {
  const [problem, setProblem] = useState(false);
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const entered = { refund: textOf(form, "refund"), note: textOf(form, "note") };
    const pending = pendingRefund(step.version, entered);
    setProblem(!pending);
    if (pending) onStep({ kind: "confirm", pending, back: { ...step, entered } });
  };

  return (
    <form noValidate className="flex flex-col gap-gutter-md" onSubmit={submit}>
      <Field
        label="Razorpay refund ID (optional)"
        name="refund"
        autoComplete="off"
        maxLength={45}
        defaultValue={step.entered?.refund}
      />
      <Field
        label="Note (optional)"
        name="note"
        maxLength={500}
        defaultValue={step.entered?.note}
      />
      {problem ? (
        <p role="alert" className="text-label-md text-danger">
          A Razorpay refund ID is rfnd_ then at least 6 letters or numbers. Check it, or leave it
          empty.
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
