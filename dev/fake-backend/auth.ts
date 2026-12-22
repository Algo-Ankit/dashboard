import type { Request } from "express";
import { z } from "zod";
import { FakeError, empty, fromMap, parse, type Register } from "./http.ts";
import type { State } from "./state.ts";

const cookieName = "admin_session";
const loginBody = z.strictObject({ email: z.email(), password: z.string().min(1) });
const SESSION_MS = 12 * 60 * 60 * 1000;

function cookie(req: Request): string {
  return (
    req
      .get("Cookie")
      ?.split(";")
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1) ?? ""
  );
}

function counter(now: () => number, duration: number, limit: number) {
  const visitors = new Map<string, { end: number; tries: number }>();
  return (id: string): void => {
    const time = now();
    for (const [key, value] of visitors) {
      if (value.end > time) break;
      visitors.delete(key);
    }
    const current = visitors.get(id) ?? { end: time + duration, tries: 0 };
    if (current.tries >= limit) {
      throw new FakeError(429, "RATE_LIMITED", {
        retry_after_seconds: Math.ceil((current.end - time) / 1000),
      });
    }
    current.tries += 1;
    visitors.set(id, current);
  };
}

export function createAuth(state: State) {
  const requestByAdmin = counter(state.now, 60_000, 600);
  const loginByIp = counter(state.now, 900_000, 30);
  const loginByEmail = counter(state.now, 900_000, 10);

  function account(req: Request) {
    const token = cookie(req);
    const session = state.sessions.get(token);
    if (session === undefined || session.expires <= state.now()) {
      state.sessions.delete(token);
      throw new FakeError(401, "ADMIN_UNAUTHENTICATED");
    }
    requestByAdmin(session.user.admin.id);
    return session.user;
  }

  function scoped(req: Request, active = false) {
    const user = account(req);
    const store = user.stores.find((candidate) => candidate.id === req.get("X-Store-Id"));
    if (store === undefined) throw new FakeError(403, "ADMIN_STORE_FORBIDDEN");
    if (active && store.status !== "active") throw new FakeError(409, "STORE_NOT_ACTIVE");
    return {
      store,
      shop: fromMap(state.shops, store.id, "ADMIN_STORE_FORBIDDEN"),
      actor: `admin:${user.admin.id}`,
    };
  }

  function mount(register: Register): void {
    register("post", "/admin/auth/login", (req, res) => {
      parse(empty, req.query, "query");
      const { email, password } = parse(loginBody, req.body, "body");
      loginByIp(req.ip ?? "unknown");
      const normalEmail = email.toLowerCase();
      loginByEmail(normalEmail);
      const user = state.accounts.get(normalEmail);
      if (user === undefined || password !== "fake-owner")
        throw new FakeError(401, "INVALID_CREDENTIALS");
      const session = state.newSession();
      state.sessions.set(session, { user, expires: state.now() + SESSION_MS });
      res.cookie(cookieName, session, {
        httpOnly: true,
        sameSite: "lax",
        maxAge: SESSION_MS,
        path: "/",
      });
      res.json(user);
    });
    register("get", "/admin/auth/me", (req, res) => {
      parse(empty, req.query, "query");
      res.json(account(req));
    });
    register("post", "/admin/auth/logout", (req, res) => {
      parse(empty, req.query, "query");
      parse(empty, req.body, "body");
      state.sessions.delete(cookie(req));
      res.clearCookie(cookieName, { path: "/" }).status(204).end();
    });
  }

  return { mount, scoped };
}

export const requestLimit = (now: () => number) => counter(now, 60_000, 600);
export type Auth = ReturnType<typeof createAuth>;
