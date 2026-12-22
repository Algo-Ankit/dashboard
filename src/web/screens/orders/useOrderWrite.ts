import { useRef, useState } from "react";
import { readOrderAgain, sendOrderWrite, type OrderWrite } from "../../data/orders.js";
import { failureCode } from "../../data/request.js";

export type WriteState = "idle" | "sending" | "checking" | "unchecked";

const notices: Record<string, string> = {
  INVALID_TRANSITION: "This order changed somewhere else. Here is how it looks now.",
  VERSION_CONFLICT: "This order changed somewhere else. Here is how it looks now.",
  ORDER_ON_HOLD: "This order is still on hold. Try again when the timer ends.",
  VALIDATION_ERROR: "Some details were not accepted. Check them and try again.",
};

function noticeFor(code: string, changed: boolean): string {
  const known = notices[code];
  if (known) return known;
  return changed
    ? "We checked the order. It has been updated."
    : "We checked the order. Nothing changed. You can try again.";
}

interface Failed {
  code: string;
  version: number;
}

export function useOrderWrite(identity: string, orderId: string) {
  const [state, setState] = useState<WriteState>("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const locked = useRef(false);
  const failed = useRef<Failed>({ code: "", version: 0 });

  const check = async () => {
    setState("checking");
    try {
      const order = await readOrderAgain(identity, orderId);
      setNotice(noticeFor(failed.current.code, order.version !== failed.current.version));
      setState("idle");
      locked.current = false;
    } catch {
      setState("unchecked");
    }
  };

  const send = async (write: OrderWrite): Promise<boolean> => {
    if (locked.current) return false;
    locked.current = true;
    setState("sending");
    setNotice(null);
    try {
      await sendOrderWrite(identity, orderId, write);
      setState("idle");
      locked.current = false;
      return true;
    } catch (error) {
      failed.current = { code: failureCode(error), version: write.body.expected_version };
      await check();
      return false;
    }
  };

  return { state, notice, send, check };
}
