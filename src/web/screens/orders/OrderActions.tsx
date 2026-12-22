import { useState } from "react";
import { waitingText } from "../../../shared/order-text.js";
import { Card } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import { useRefocus } from "../../useRefocus.js";
import { useServerNow } from "../../useServerNow.js";
import { CancelForm } from "./CancelForm.js";
import { Checking } from "../../Checking.js";
import { Choices } from "./Choices.js";
import { ConfirmStep } from "./ConfirmStep.js";
import { stepVersion, type Pending, type Step } from "./steps.js";
import { RefundForm } from "./RefundForm.js";
import { TrackingForm } from "./TrackingForm.js";
import { useOrderWrite } from "./useOrderWrite.js";
import type { WriteState } from "../../writeStore.js";

function useHeld(order: OrderDetail, receivedAt: number): string | null {
  const waiting = waitingText(order, useServerNow(order.server_time, receivedAt));
  return waiting?.held ? waiting.text : null;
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
    return <TrackingForm order={order} step={step} onStep={onStep} />;
  }
  if (step.kind === "cancel") {
    return <CancelForm order={order} step={step} onStep={onStep} />;
  }
  if (step.kind === "refund") return <RefundForm step={step} onStep={onStep} />;
  return (
    <ConfirmStep
      pending={step.pending}
      sending={sending}
      onConfirm={() => {
        onConfirm(step.pending);
      }}
      onBack={() => {
        onStep(step.back ?? { kind: "choose" });
      }}
    />
  );
}

const CHANGED = "This order changed somewhere else. Here is how it looks now.";

function isBusy(state: WriteState): boolean {
  return state === "checking" || state === "unchecked";
}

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
  const busy = isBusy(state);
  const stale = isStale(step, order);
  const current = notice?.version === order.version ? notice.text : null;
  const message = current ?? (stale && state === "idle" ? CHANGED : null);
  const shown: Step = stale ? { kind: "choose" } : step;
  const content = useRefocus(busy ? state : shown.kind);

  const confirm = async (pending: Pending) => {
    if (await send(pending.write)) setStep({ kind: "choose" });
  };

  return (
    <Card as="section" aria-label="Shipment" className="flex flex-col gap-gutter-md p-gutter-xl">
      <h2 className="text-headline-lg">Shipment</h2>
      <div
        ref={content}
        tabIndex={-1}
        className="flex flex-col gap-gutter-md rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
      >
        {message ? (
          <p role="alert" className="text-label-lg">
            {message}
          </p>
        ) : null}
        {busy ? (
          <Checking state={state} what="order" onCheck={() => void check()} />
        ) : (
          <Body
            order={order}
            step={shown}
            held={held}
            sending={state === "sending"}
            onStep={setStep}
            onConfirm={(pending) => void confirm(pending)}
          />
        )}
      </div>
    </Card>
  );
}
