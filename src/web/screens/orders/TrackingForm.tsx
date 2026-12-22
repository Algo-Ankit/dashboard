import { useState, type SyntheticEvent } from "react";
import { Button } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import type { Step } from "./steps.js";
import { TrackingFields } from "./TrackingFields.js";
import { trackingWrite } from "./trackingWrite.js";

function textOf(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

interface Props {
  order: OrderDetail;
  version: number;
  onStep: (step: Step) => void;
}

export function TrackingForm({ order, version, onStep }: Props) {
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const built = trackingWrite(order, version, {
      courier: textOf(form, "courier"),
      number: textOf(form, "number"),
      link: textOf(form, "link"),
    });
    if ("problem" in built) setProblem(built.problem);
    else onStep({ kind: "confirm", pending: built.pending });
  };

  return (
    <form noValidate className="flex flex-col gap-gutter-md" onSubmit={submit}>
      <TrackingFields current={order.tracking} />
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
