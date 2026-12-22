import { Button, CopyButton } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import type { Step } from "./steps.js";

interface Props {
  order: OrderDetail;
  onStep: (step: Step) => void;
}

export function ShippedChoices({ order, onStep }: Props) {
  const link = order.tracking?.tracking_url;
  const deliver: Step = {
    kind: "confirm",
    pending: {
      write: { action: "deliver", body: { expected_version: order.version } },
      title: "Mark delivered",
      lines: [],
      note: "Only confirm after the customer has it.",
    },
  };
  return (
    <div className="flex flex-wrap items-center gap-gutter-md">
      <Button
        variant="primary"
        onClick={() => {
          onStep(deliver);
        }}
      >
        Mark delivered
      </Button>
      <Button
        onClick={() => {
          onStep({ kind: "form", version: order.version });
        }}
      >
        Edit tracking
      </Button>
      {link ? <CopyButton label="Copy tracking link" value={link} done="Link copied." /> : null}
    </div>
  );
}
