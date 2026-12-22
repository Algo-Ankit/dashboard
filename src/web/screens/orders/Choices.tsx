import { Button } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import { CancelledChoices } from "./CancelledChoices.js";
import { SendChoices } from "./SendChoices.js";
import { ShippedChoices } from "./ShippedChoices.js";
import type { Step } from "./steps.js";

interface Props {
  order: OrderDetail;
  held: string | null;
  onStep: (step: Step) => void;
}

function CancelButton({ order, onStep }: Omit<Props, "held">) {
  return (
    <div>
      <Button
        variant="quiet"
        onClick={() => {
          onStep({ kind: "cancel", version: order.version });
        }}
      >
        Cancel order
      </Button>
    </div>
  );
}

export function Choices({ order, held, onStep }: Props) {
  if (order.fulfillment_status === "delivered") {
    return <p className="text-body-md">Delivered. There is nothing left to send.</p>;
  }
  if (order.fulfillment_status === "cancelled") {
    return <CancelledChoices order={order} onStep={onStep} />;
  }
  return (
    <>
      {order.fulfillment_status === "shipped" ? (
        <ShippedChoices order={order} onStep={onStep} />
      ) : (
        <SendChoices order={order} held={held} onStep={onStep} />
      )}
      <CancelButton order={order} onStep={onStep} />
    </>
  );
}
