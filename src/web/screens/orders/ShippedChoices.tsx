import { useState } from "react";
import { Button } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import type { Step } from "./steps.js";

async function copy(link: string): Promise<string> {
  try {
    await navigator.clipboard.writeText(link);
    return "Link copied.";
  } catch {
    return "Could not copy. Select the link above and copy it.";
  }
}

export function ShippedChoices({
  order,
  onStep,
}: {
  order: OrderDetail;
  onStep: (step: Step) => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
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
    <>
      <div className="flex flex-wrap gap-gutter-md">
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
        {link ? (
          <Button onClick={() => void copy(link).then(setCopied)}>Copy tracking link</Button>
        ) : null}
      </div>
      {copied ? (
        <p role="status" className="text-body-md">
          {copied}
        </p>
      ) : null}
    </>
  );
}
