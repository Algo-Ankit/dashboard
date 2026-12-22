import { useState, type SyntheticEvent } from "react";
import { Button } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import { textOf } from "./formText.js";
import type { FormStep, Step } from "./steps.js";
import { TrackingFields } from "./TrackingFields.js";
import { trackingWrite } from "./trackingWrite.js";

interface Props {
  order: OrderDetail;
  step: Extract<FormStep, { kind: "form" }>;
  onStep: (step: Step) => void;
}

export function TrackingForm({ order, step, onStep }: Props) {
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const entered = {
      courier: textOf(form, "courier"),
      number: textOf(form, "number"),
      link: textOf(form, "link"),
    };
    const built = trackingWrite(order, step.version, entered);
    if ("problem" in built) setProblem(built.problem);
    else onStep({ kind: "confirm", pending: built.pending, back: { ...step, entered } });
  };

  return (
    <form noValidate className="flex flex-col gap-gutter-md" onSubmit={submit}>
      <TrackingFields current={order.tracking} entered={step.entered} />
      {problem ? (
        <p role="alert" className="text-label-md text-danger">
          {problem}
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
