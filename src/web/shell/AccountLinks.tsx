import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { signOut, type Session } from "../data/session.js";
import { isOn } from "../features.js";

const item = "nav-item block w-full px-gutter-sm py-gutter-xs text-left text-label-md";

export function AccountLinks({ session, replace }: { session: Session; replace?: boolean }) {
  const [problem, setProblem] = useState(false);

  const router = useRouter();

  const logOut = async () => {
    setProblem(false);
    try {
      await signOut();
      await router.navigate({ to: "/", replace: true });
    } catch {
      setProblem(true);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-gutter-xs [overflow-wrap:anywhere]">
      <span className="px-gutter-sm text-label-md text-nav-muted">{session.email}</span>
      {session.storefront_url ? (
        <a className={item} href={session.storefront_url} target="_blank" rel="noreferrer">
          View my store
        </a>
      ) : null}
      {isOn("shipping") ? (
        <Link className={item} to="/shipping" replace={replace ?? false}>
          Shipping settings
        </Link>
      ) : null}
      <button type="button" className={item} onClick={() => void logOut()}>
        Log out
      </button>
      {problem ? (
        <span role="alert" className="px-gutter-sm text-label-md">
          Could not log you out. Try again.
        </span>
      ) : null}
    </div>
  );
}
