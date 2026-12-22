import { FigureReadLimitError } from "./client.js";
import type { Scope } from "./orders.js";

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 550;

export function createFigureReadScope(now: () => number) {
  const attemptsByStore = new Map<string, number[]>();
  let sweepAt = 0;

  function claim(storeId: string) {
    const time = now();
    const cutoff = time - WINDOW_MS;
    if (time >= sweepAt) {
      sweepAt = time + WINDOW_MS;
      for (const [id, attempts] of attemptsByStore) {
        if ((attempts.at(-1) ?? cutoff) <= cutoff) attemptsByStore.delete(id);
      }
    }
    const attempts = attemptsByStore.get(storeId) ?? [];
    while (attempts[0] !== undefined && attempts[0] <= cutoff) attempts.shift();
    if (attempts.length >= MAX_ATTEMPTS) throw new FigureReadLimitError();
    attempts.push(time);
    attemptsByStore.set(storeId, attempts);
  }

  return (scope: Scope): Scope => ({
    ...scope,
    claimFigureRead: () => {
      claim(scope.storeId);
    },
  });
}
