import { Button } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import type { Step } from "./steps.js";

interface Props {
  order: OrderDetail;
  held: string | null;
  onStep: (step: Step) => void;
}

export function SendChoices({ order, held, onStep }: Props) {
  const off = held !== null;
  return (
    <>
      {held ? <p className="text-body-md text-muted">{held}</p> : null}
      <div className="flex flex-wrap gap-gutter-md">
        <Button
          variant="primary"
          disabled={off}
          onClick={() => {
            onStep({ kind: "form", version: order.version });
          }}
        >
          I already booked it elsewhere
        </Button>
        <Button
          disabled={off}
          onClick={() => {
            onStep({
              kind: "confirm",
              pending: {
                write: { action: "deliver", body: { expected_version: order.version } },
                title: "I delivered it myself",
                lines: [],
                note: "Only confirm after the customer has it.",
              },
            });
          }}
        >
          I delivered it myself
        </Button>
      </div>
    </>
  );
}
