import { useSyncExternalStore } from "react";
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

export interface Job {
  key: string;
  what: "order" | "payment";
  reread: () => Promise<number>;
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
  REFUND_ALREADY_RESOLVED: "This payment was already marked refunded.",
  VALIDATION_ERROR: "Some details were not accepted. Check them and try again.",
};

function noticeFor(what: Job["what"], code: string, changed: boolean): string {
  const known = notices[code];
  if (known) return known;
  return changed
    ? `We checked the ${what}. It has been updated.`
    : `We checked the ${what}. Nothing changed. You can try again.`;
}

async function check({ key, what, reread }: Job): Promise<void> {
  change(key, { state: "checking" });
  try {
    const version = await reread();
    const { failed } = read(key);
    const text = noticeFor(what, failed.code, version !== failed.version);
    change(key, { state: "idle", notice: { text, version } });
  } catch {
    change(key, { state: "unchecked" });
  }
}

async function send(job: Job, version: number, perform: () => Promise<unknown>): Promise<boolean> {
  if (read(job.key).state !== "idle") return false;
  change(job.key, { state: "sending", notice: null });
  try {
    await perform();
    change(job.key, { state: "idle" });
    return true;
  } catch (error) {
    change(job.key, { failed: { code: failureCode(error), version } });
    await check(job);
    return false;
  }
}

export function useWrite(job: Job) {
  const { state, notice } = useSyncExternalStore(subscribe, () => read(job.key));
  return {
    state,
    notice,
    send: (version: number, perform: () => Promise<unknown>) => send(job, version, perform),
    check: () => check(job),
  };
}
