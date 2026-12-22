import { createRootRoute } from "@tanstack/react-router";
import { SessionGate } from "../session/SessionGate.js";
import { Shell } from "../shell/Shell.js";
import { NotFound } from "../screens/NotFound.js";

export const rootRoute = createRootRoute({
  component: () => <SessionGate>{(session) => <Shell session={session} />}</SessionGate>,
  notFoundComponent: NotFound,
});
