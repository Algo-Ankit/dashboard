import { useLayoutEffect, useRef, useState, type SyntheticEvent } from "react";
import { resolveBody } from "../../../shared/api/orders.js";
import { formatIstDateTime } from "../../../shared/clock.js";
import { formatPaise } from "../../../shared/money.js";
import { formatPhone, refundReason } from "../../../shared/order-text.js";
import { Button, CopyButton, Field, Tag } from "../../components/index.js";
import { readRefundsAgain, resolvePayment, type PaymentRow } from "../../data/orders.js";
import { useStoreIdentity } from "../../data/session.js";
import { useRefocus } from "../../useRefocus.js";
import { Checking } from "../../Checking.js";
import { textOf } from "./formText.js";
import { focusList } from "./listFocus.js";
import { TestPayment } from "./TestPayment.js";
import { useWrite } from "../../writeStore.js";

function ResolveForm({ sending, onBack, onConfirm }: ResolveProps) {
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    onConfirm(textOf(new FormData(event.currentTarget), "note").trim());
  };
  return (
    <form className="flex flex-col gap-gutter-sm" onSubmit={submit}>
      <Field label="Note (optional)" name="note" maxLength={500} />
      <p className="text-body-md text-muted">
        Only confirm after you have refunded it in Razorpay. This cannot be undone.
      </p>
      <div className="flex flex-wrap gap-gutter-md">
        <Button type="submit" variant="primary" pending={sending} pendingLabel="Saving">
          Confirm
        </Button>
        <Button variant="quiet" disabled={sending} onClick={onBack}>
          Back
        </Button>
      </div>
    </form>
  );
}

interface ResolveProps {
  sending: boolean;
  onBack: () => void;
  onConfirm: (note: string) => void;
}

function Resolve({ payment }: { payment: PaymentRow }) {
  const identity = useStoreIdentity();
  const [open, setOpen] = useState(false);
  const { state, notice, send, check } = useWrite({
    key: `${identity}:${payment.checkout_id}:${payment.razorpay_payment_id}`,
    what: "payment",
    reread: async () => {
      await readRefundsAgain(identity);
      return 0;
    },
  });
  const busy = state === "checking" || state === "unchecked";
  const content = useRefocus(busy ? state : String(open));
  const confirm = (note: string) => {
    const body = resolveBody.parse({
      razorpay_payment_id: payment.razorpay_payment_id,
      ...(note && { note }),
    });
    void send(0, () => resolvePayment(identity, payment.checkout_id, body));
  };
  return (
    <div
      ref={content}
      tabIndex={-1}
      className="flex flex-col gap-gutter-sm rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    >
      {busy ? (
        <Checking state={state} what="payment" onCheck={() => void check()} />
      ) : (
        <>
          {notice ? (
            <p role="alert" className="text-label-lg">
              {notice.text}
            </p>
          ) : null}
          {open ? (
            <ResolveForm
              sending={state === "sending"}
              onConfirm={confirm}
              onBack={() => {
                setOpen(false);
              }}
            />
          ) : (
            <div>
              <Button
                onClick={() => {
                  setOpen(true);
                }}
              >
                Mark refunded
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function useListFocusOnRemoval() {
  const ref = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    return () => {
      if (card?.contains(document.activeElement)) focusList();
    };
  }, []);
  return ref;
}

export function PaymentCard({ payment }: { payment: PaymentRow }) {
  const card = useListFocusOnRemoval();
  return (
    <li ref={card} className="flex flex-col gap-gutter-sm p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <Tag tone="warning">{refundReason(payment.reason)}</Tag>
        <span className="text-headline-md tabular-nums">{formatPaise(payment.amount_paise)}</span>
      </div>
      <span className="text-body-md">
        {payment.customer_name} · {formatPhone(payment.phone)}
      </span>
      <span className="text-body-sm text-muted tabular-nums break-all">
        Payment ID: {payment.razorpay_payment_id} · {formatIstDateTime(payment.detected_at)}
      </span>
      <div className="empty:hidden">
        <TestPayment mode={payment.mode} />
      </div>
      <div>
        <CopyButton label="Copy payment ID" value={payment.razorpay_payment_id} done="Copied." />
      </div>
      <Resolve payment={payment} />
    </li>
  );
}
