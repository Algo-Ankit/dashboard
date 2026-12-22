import { useLayoutEffect, useSyncExternalStore } from "react";
import { failureCode } from "./data/request.js";

export type WriteState = "idle" | "sending" | "checking" | "unchecked";

interface Notice {
  text: string;
  version: number;
}

interface Entry {
  state: WriteState;
  notice: Notice | null;
  failed: { code: string; version: number; reread: () => Promise<number> };
}

export interface Job {
  key: string;
  what: "order" | "payment" | "stock";
  notices?: Record<string, string>;
  reread: () => Promise<number>;
}

const fresh: Entry = {
  state: "idle",
  notice: null,
  failed: { code: "", version: 0, reread: () => Promise.resolve(0) },
};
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

export function clearNotice(key: string): void {
  if (read(key).notice) change(key, { notice: null });
}

export function useClearNoticeOnLeave(key: string): void {
  useLayoutEffect(
    () => () => {
      clearNotice(key);
    },
    [key],
  );
}

const notices: Record<string, string> = {
  INVALID_TRANSITION: "This order changed somewhere else. Here is how it looks now.",
  VERSION_CONFLICT: "This order changed somewhere else. Here is how it looks now.",
  ORDER_ON_HOLD: "This order is still on hold. Try again when the timer ends.",
  REFUND_ALREADY_RESOLVED: "This payment was already marked refunded.",
  VALIDATION_ERROR: "Some details were not accepted. Check them and try again.",
};

function noticeFor(job: Job, code: string, changed: boolean): string {
  const { what } = job;
  const known = job.notices?.[code] ?? notices[code];
  if (known) return known;
  return changed
    ? `We checked the ${what}. It has been updated.`
    : `We checked the ${what}. Nothing changed. You can try again.`;
}

async function check(job: Job): Promise<void> {
  const { key } = job;
  const { failed } = read(key);
  change(key, { state: "checking" });
  try {
    const version = await failed.reread();
    const text = noticeFor(job, failed.code, version !== failed.version);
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
    change(job.key, { failed: { code: failureCode(error), version, reread: job.reread } });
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
