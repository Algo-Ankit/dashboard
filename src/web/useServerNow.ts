import { useSyncExternalStore } from "react";

const SECOND = 1000;

const toSecond = (time: number) => Math.floor(time / SECOND) * SECOND;

function subscribe(listener: () => void): () => void {
  const timer = window.setInterval(listener, SECOND);
  return () => {
    window.clearInterval(timer);
  };
}

export function useServerNow(serverTime: string, receivedAt: number): number {
  const local = useSyncExternalStore(subscribe, () => toSecond(Date.now()));
  return local + Date.parse(serverTime) - toSecond(receivedAt);
}
