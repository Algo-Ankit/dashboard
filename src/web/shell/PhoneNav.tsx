import { useRouter, useRouterState } from "@tanstack/react-router";
import type { KeyboardEvent } from "react";
import type { Session } from "../data/session.js";
import { AccountLinks } from "./AccountLinks.js";
import { icons } from "./icons.js";
import { NavLink } from "./NavLink.js";
import { openSections } from "./sections.js";
import { ThemeToggle } from "./ThemeToggle.js";

declare module "@tanstack/history" {
  interface HistoryState {
    more?: boolean;
  }
}

const IN_BAR = 4;

function focusFirst(sheet: HTMLElement | null): void {
  sheet?.querySelector<HTMLElement>("a, button")?.focus();
}

export function PhoneNav({ session, toPack }: { session: Session; toPack: number | undefined }) {
  const router = useRouter();
  const open = useRouterState({ select: (state) => state.location.state.more === true });
  const sections = openSections();

  const toggle = () => {
    if (open) router.history.back();
    else void router.navigate({ to: ".", search: true, state: { more: true } });
  };
  const closeOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || !open) return;
    event.currentTarget.querySelector<HTMLElement>("[data-more]")?.focus();
    router.history.back();
  };

  return (
    <div className="md:hidden" onKeyDown={closeOnEscape}>
      {open ? (
        <section
          aria-label="More"
          ref={focusFirst}
          className="glass-nav fixed right-3 bottom-[88px] left-3 z-40 flex max-h-[calc(100dvh-112px)] flex-col gap-gutter-xs overflow-y-auto p-gutter-md"
        >
          <div className="flex flex-col gap-gutter-xs border-b border-nav-border pb-gutter-sm [overflow-wrap:anywhere]">
            <span className="px-gutter-sm text-label-lg">{session.store.name}</span>
            <AccountLinks session={session} replace />
          </div>
          {sections.slice(IN_BAR).map((section) => (
            <NavLink key={section.screen} section={section} layout="row" replace />
          ))}
          <ThemeToggle />
        </section>
      ) : null}
      <nav
        aria-label="Main navigation"
        className="glass-nav fixed right-3 bottom-3 left-3 z-40 grid auto-cols-fr grid-flow-col gap-gutter-xs p-1.5"
      >
        {sections.slice(0, IN_BAR).map((section) => (
          <NavLink key={section.screen} section={section} layout="bar" toPack={toPack} />
        ))}
        <button
          type="button"
          data-more
          aria-expanded={open}
          className="nav-item flex flex-col items-center justify-center gap-0.5 py-1.5 text-label-md"
          onClick={toggle}
        >
          {icons.more}
          More
        </button>
      </nav>
    </div>
  );
}
