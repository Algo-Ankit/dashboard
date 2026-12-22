import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { failureCode } from "./request.js";

export const SESSION_KEY = ["session"];

let ended = false;
const listeners = new Set<() => void>();

function setEnded(next: boolean): void {
  if (ended === next) return;
  ended = next;
  listeners.forEach((listener) => {
    listener();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSessionEnded(): boolean {
  return useSyncExternalStore(subscribe, () => ended);
}

export function clearSessionEnded(): void {
  setEnded(false);
}

function onError(error: unknown): void {
  const signedIn = queryClient.getQueryData(SESSION_KEY) !== undefined;
  if (signedIn && failureCode(error) === "SESSION_ENDED") setEnded(true);
}

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError,
    onSuccess: (_data, query) => {
      if (query.queryKey[0] === SESSION_KEY[0]) setEnded(false);
    },
  }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: { retry: false, networkMode: "always" },
    mutations: { retry: false, networkMode: "always" },
  },
});
