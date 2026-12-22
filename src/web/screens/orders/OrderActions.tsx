import { useState } from "react";
import { waitingText } from "../../../shared/order-text.js";
import { Button, Card } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import { useServerNow } from "../../useServerNow.js";
import { ConfirmStep } from "./ConfirmStep.js";
import { SendChoices } from "./SendChoices.js";
import { ShippedChoices } from "./ShippedChoices.js";
import { stepVersion, type Pending, type Step } from "./steps.js";
import { TrackingForm } from "./TrackingForm.js";
import { useOrderWrite, type WriteState } from "./useOrderWrite.js";

function useHeld(order: OrderDetail, receivedAt: number): string | null {
  const waiting = waitingText(order, useServerNow(order.server_time, receivedAt));
  return waiting?.held ? waiting.text : null;
}

function Checking({ state, onCheck }: { state: WriteState; onCheck: () => void }) {
  return (
    <>
      <p role="status" className="text-body-md">
        {state === "checking"
          ? "Checking what happened to the order"
          : "We could not check the order. Check your connection, then check again."}
      </p>
      {state === "unchecked" ? (
        <div>
          <Button onClick={onCheck}>Check again</Button>
        </div>
      ) : null}
    </>
  );
}

interface ChoicesProps {
  order: OrderDetail;
  held: string | null;
  onStep: (step: Step) => void;
}

function Choices({ order, held, onStep }: ChoicesProps) {
  if (order.fulfillment_status === "unfulfilled") {
    return <SendChoices order={order} held={held} onStep={onStep} />;
  }
  if (order.fulfillment_status === "shipped") {
    return <ShippedChoices order={order} onStep={onStep} />;
  }
  return (
    <p className="text-body-md">
      {order.fulfillment_status === "delivered"
        ? "Delivered. There is nothing left to send."
        : "Cancelled. There is nothing to send."}
    </p>
  );
}

interface BodyProps {
  order: OrderDetail;
  step: Step;
  held: string | null;
  sending: boolean;
  onStep: (step: Step) => void;
  onConfirm: (pending: Pending) => void;
}

function Body({ order, step, held, sending, onStep, onConfirm }: BodyProps) {
  if (step.kind === "choose") return <Choices order={order} held={held} onStep={onStep} />;
  if (step.kind === "form") {
    return <TrackingForm order={order} version={step.version} onStep={onStep} />;
  }
  return (
    <ConfirmStep
      pending={step.pending}
      sending={sending}
      onConfirm={() => {
        onConfirm(step.pending);
      }}
      onBack={() => {
        onStep({ kind: "choose" });
      }}
    />
  );
}

const CHANGED = "This order changed somewhere else. Here is how it looks now.";

function isStale(step: Step, order: OrderDetail): boolean {
  const version = stepVersion(step);
  return version !== null && version !== order.version;
}

interface Props {
  identity: string;
  order: OrderDetail;
  receivedAt: number;
}

export function OrderActions({ identity, order, receivedAt }: Props) {
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const { state, notice, send, check } = useOrderWrite(identity, order.order_id);
  const held = useHeld(order, receivedAt);
  const busy = state === "checking" || state === "unchecked";
  const stale = isStale(step, order);
  const current = notice?.version === order.version ? notice.text : null;
  const message = current ?? (stale && state === "idle" ? CHANGED : null);

  const confirm = async (pending: Pending) => {
    if (await send(pending.write)) setStep({ kind: "choose" });
  };

  return (
    <Card as="section" aria-label="Shipment" className="flex flex-col gap-gutter-md p-gutter-xl">
      <h2 className="text-headline-lg">Shipment</h2>
      {message ? (
        <p role="alert" className="text-label-lg">
          {message}
        </p>
      ) : null}
      {busy ? (
        <Checking state={state} onCheck={() => void check()} />
      ) : (
        <Body
          order={order}
          step={stale ? { kind: "choose" } : step}
          held={held}
          sending={state === "sending"}
          onStep={setStep}
          onConfirm={(pending) => void confirm(pending)}
        />
      )}
    </Card>
  );
}
