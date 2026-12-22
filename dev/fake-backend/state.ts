import { randomBytes } from "node:crypto";

function uid(): string {
  return randomBytes(12).toString("hex");
}

export interface Store {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
}

function store(name: string, slug: string, status: Store["status"]): Store {
  return { id: uid(), name, slug, status };
}

function account(email: string, stores: Store[]) {
  return { admin: { id: uid(), email, role: "store_owner" }, stores };
}

export function createState(now: () => number) {
  const first = store("First shop", "first-shop", "active");
  const second = store("Second shop", "second-shop", "active");
  const suspended = store("Suspended shop", "suspended-shop", "suspended");
  const accounts = new Map([
    ["first@fake.test", account("first@fake.test", [first])],
    ["second@fake.test", account("second@fake.test", [second])],
    ["suspended@fake.test", account("suspended@fake.test", [suspended])],
    ["none@fake.test", account("none@fake.test", [])],
    ["multiple@fake.test", account("multiple@fake.test", [first, second])],
  ]);
  return {
    now,
    accounts,
    sessions: new Map<string, { user: Account; expires: number }>(),
    newSession: () => randomBytes(32).toString("base64url"),
    uid,
  };
}

type Account = ReturnType<typeof account>;
export type State = ReturnType<typeof createState>;
