import { useSyncExternalStore } from "react";
import { readOrderAgain, sendOrderWrite, type OrderWrite } from "../../data/orders.js";
import { failureCode } from "../../data/request.js";

export type WriteState = "idle" | "sending" | "checking" | "unchecked";

interface Notice {
  text: string;
  version: number;
}

interface Entry {
  state: WriteState;
  notice: Notice | null;
  failed: { code: string; version: number };
}

const fresh: Entry = { state: "idle", notice: null, failed: { code: "", version: 0 } };
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = (key: string) => entries.get(key) ?? fresh;

function change(key: string, next: Partial<Entry>): void {
  entries.set(key, { ...read(key), ...next });
  listeners.forEach((listener) => {
    listener();
  });
}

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

async function check(identity: string, orderId: string): Promise<void> {
  const key = `${identity}:${orderId}`;
  change(key, { state: "checking" });
  try {
    const { version } = await readOrderAgain(identity, orderId);
    const { failed } = read(key);
    const text = noticeFor(failed.code, version !== failed.version);
    change(key, { state: "idle", notice: { text, version } });
  } catch {
    change(key, { state: "unchecked" });
  }
}

async function send(identity: string, orderId: string, write: OrderWrite): Promise<boolean> {
  const key = `${identity}:${orderId}`;
  if (read(key).state !== "idle") return false;
  change(key, { state: "sending", notice: null });
  try {
    await sendOrderWrite(identity, orderId, write);
    change(key, { state: "idle" });
    return true;
  } catch (error) {
    change(key, { failed: { code: failureCode(error), version: write.body.expected_version } });
    await check(identity, orderId);
    return false;
  }
}

export function useOrderWrite(identity: string, orderId: string) {
  const { state, notice } = useSyncExternalStore(subscribe, () => read(`${identity}:${orderId}`));
  return {
    state,
    notice,
    send: (write: OrderWrite) => send(identity, orderId, write),
    check: () => check(identity, orderId),
  };
}
