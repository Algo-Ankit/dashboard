import { Outlet } from "@tanstack/react-router";
import { Card, FabricBackground } from "../components/index.js";
import { useOrdersSummary } from "../data/orders.js";
import { identityOf, type Session } from "../data/session.js";
import { isOn } from "../features.js";
import { icons } from "./icons.js";
import { PhoneNav } from "./PhoneNav.js";
import { Rail } from "./Rail.js";

export function Shell({ session }: { session: Session }) {
  const summary = useOrdersSummary(identityOf(session), isOn("orders"));
  const toPack = summary.data?.to_pack;

  return (
    <>
      <FabricBackground />
      <div className="flex min-h-dvh w-full flex-col gap-gutter-lg p-gutter-lg pb-28 md:flex-row md:items-stretch md:pb-gutter-lg">
        <header className="glass-nav flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md md:hidden">
          <div className="flex min-w-0 items-center gap-gutter-sm">
            <span className="text-nav-muted">{icons.shipping}</span>
            <span className="text-headline-md">PersAI</span>
            <span className="truncate text-label-md text-nav-muted">· {session.store.name}</span>
          </div>
          <span className="text-label-md text-nav-muted">Dispatch</span>
        </header>
        <Rail session={session} toPack={toPack} />
        <main className="flex min-w-0 flex-1 flex-col gap-gutter-lg">
          {session.store.status === "active" ? null : (
            <Card className="px-gutter-lg py-gutter-md text-body-md text-danger">
              Your store is suspended. Changes are blocked, but paid orders can still be sent.
            </Card>
          )}
          <Outlet />
        </main>
        <PhoneNav session={session} toPack={toPack} />
      </div>
    </>
  );
}
