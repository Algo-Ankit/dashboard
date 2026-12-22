import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { sessionAnswer, signInBody } from "../../shared/api/session.js";
import { clearSessionEnded, queryClient, SESSION_KEY } from "./client.js";
import { request } from "./request.js";

export type Session = z.output<typeof sessionAnswer>;

const STORE_KEY = "store";
const tabs = new BroadcastChannel("persai-dashboard-session");

tabs.onmessage = () => {
  void queryClient.resetQueries({ queryKey: SESSION_KEY });
  queryClient.removeQueries({ queryKey: [STORE_KEY] });
};

export function identityOf(session: Session): string {
  return JSON.stringify([session.email, session.store.name]);
}

export function storeKey(identity: string, ...parts: string[]): string[] {
  return [STORE_KEY, identity, ...parts];
}

function keepOnly(session: Session): Session {
  const previous = queryClient.getQueryData<Session>(SESSION_KEY);
  if (previous && identityOf(previous) !== identityOf(session)) {
    queryClient.removeQueries({ queryKey: [STORE_KEY] });
  }
  return session;
}

export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: async ({ signal }) => {
      const session = await request("/session", { schema: sessionAnswer });
      signal.throwIfAborted();
      return keepOnly(session);
    },
    refetchOnWindowFocus: "always",
  });
}

export async function signIn(body: z.input<typeof signInBody>): Promise<void> {
  const session = await request("/session", { method: "POST", body, schema: sessionAnswer });
  await queryClient.cancelQueries();
  queryClient.setQueryData(SESSION_KEY, keepOnly(session));
  clearSessionEnded();
  tabs.postMessage("changed");
  void queryClient.invalidateQueries({ queryKey: [STORE_KEY] });
}

export async function signOut(): Promise<void> {
  await request("/session", { method: "DELETE", schema: z.undefined() });
  tabs.postMessage("changed");
  await queryClient.cancelQueries();
  queryClient.removeQueries({ queryKey: [STORE_KEY] });
  await queryClient.resetQueries({ queryKey: SESSION_KEY });
}
