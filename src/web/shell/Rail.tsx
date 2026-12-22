import { useState, type KeyboardEvent } from "react";
import type { Session } from "../data/session.js";
import { AccountLinks } from "./AccountLinks.js";
import { icons } from "./icons.js";
import { NavLink } from "./NavLink.js";
import { openSections } from "./sections.js";
import { ThemeToggle } from "./ThemeToggle.js";

function Account({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);

  const closeOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || !open) return;
    setOpen(false);
    event.currentTarget.querySelector("button")?.focus();
  };

  return (
    <div
      className="flex flex-col gap-gutter-xs border-b border-nav-border pb-gutter-md"
      onKeyDown={closeOnEscape}
    >
      <button
        type="button"
        aria-expanded={open}
        className="nav-item flex w-full min-w-0 items-center justify-center gap-gutter-xs py-0.5 text-left lg:justify-between"
        onClick={() => {
          setOpen(!open);
        }}
      >
        <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
          <span className="sr-only text-headline-md leading-tight lg:not-sr-only">
            {session.store.name}
          </span>
          <span className="text-label-md text-nav-muted">
            <span className="sr-only lg:not-sr-only">PersAI · </span>Account
          </span>
        </span>
        {icons.expand}
      </button>
      {open ? <AccountLinks session={session} /> : null}
    </div>
  );
}

export function Rail({ session, toPack }: { session: Session; toPack: number | undefined }) {
  return (
    <aside className="glass-nav sticky top-gutter-lg hidden h-[calc(100dvh-32px)] w-24 shrink-0 flex-col justify-between gap-gutter-lg overflow-y-auto p-gutter-sm md:flex lg:w-56 lg:p-gutter-lg">
      <div className="flex flex-col gap-gutter-lg lg:gap-gutter-xl">
        <Account session={session} />
        <nav aria-label="Main navigation" className="flex flex-col gap-gutter-xs">
          {openSections().map((section) => (
            <NavLink key={section.screen} section={section} layout="rail" toPack={toPack} />
          ))}
        </nav>
      </div>
      <div className="border-t border-nav-border pt-gutter-md">
        <ThemeToggle compact />
      </div>
    </aside>
  );
}
