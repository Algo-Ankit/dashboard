import { createHash } from "node:crypto";
import { z } from "zod";
import { sessionAnswer, signInBody } from "../../shared/api/session.js";
import { ApiError, backendError, type createBackendClient } from "../backend/client.js";

const sessionToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const store = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i),
  name: z.string(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  status: z.string().min(1),
});
const account = z.object({
  admin: z.object({
    id: z.string(),
    email: z.email(),
    role: z.enum(["store_owner", "platform_admin"]),
  }),
  stores: z.array(store),
});

type Tenant = { email: string; store: z.output<typeof store> };
type Cached = { expires: number; lookup: Promise<Tenant> };
type Backend = ReturnType<typeof createBackendClient>;

const TTL = 60_000;
const MAX_SESSIONS = 10_000;

function readToken(values: string[], name: string): string | undefined {
  const matching = values.filter((value) => value.startsWith(`${name}=`));
  if (matching.length !== 1) return undefined;
  const parsed = sessionToken.safeParse(matching[0]?.slice(name.length + 1));
  return parsed.data;
}

function storeFor(stores: Tenant["store"][]): Tenant["store"] {
  const [found] = stores;
  if (found === undefined)
    throw new ApiError(409, { code: "NO_STORE", message: "No store", details: null });
  if (stores.length > 1) {
    throw new ApiError(409, { code: "SEVERAL_STORES", message: "Several stores", details: null });
  }
  return found;
}

function storefrontUrl(template: string | null, slug: string): string | null {
  if (template === null) return null;
  const url = new URL(template.replaceAll("{slug}", slug));
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Invalid storefront URL");
  return url.href.replace(/\/$/, "");
}

function key(sessionId: string): string {
  return createHash("sha256").update(sessionId).digest("hex");
}

function createTenantCache(backend: Backend, now: () => number) {
  const cache = new Map<string, Cached>();

  const fetchAccount = async (sessionId: string): Promise<Tenant> => {
    const { body } = await backend({
      path: "/admin/auth/me",
      scope: { sessionId },
      schema: account,
    });
    return { email: body.admin.email, store: storeFor(body.stores) };
  };

  function tenant(sessionId: string): Promise<Tenant> {
    const hash = key(sessionId);
    const cached = cache.get(hash);
    if (cached !== undefined && cached.expires > now()) return cached.lookup;
    cache.delete(hash);
    const lookup = fetchAccount(sessionId).catch((error: unknown) => {
      if (cache.get(hash)?.lookup === lookup) cache.delete(hash);
      throw error;
    });
    cache.set(hash, { expires: now() + TTL, lookup });
    const first = cache.keys().next().value;
    if (cache.size > MAX_SESSIONS && first !== undefined) cache.delete(first);
    return lookup;
  }

  return { tenant, forget: (sessionId: string) => cache.delete(key(sessionId)) };
}

export function createSessions(
  backend: Backend,
  now: () => number,
  storefrontTemplate: string | null,
) {
  const { tenant, forget } = createTenantCache(backend, now);

  function answer(value: Tenant) {
    return sessionAnswer.parse({
      email: value.email,
      store: { name: value.store.name, status: value.store.status },
      storefront_url: storefrontUrl(storefrontTemplate, value.store.slug),
      server_time: new Date(now()).toISOString(),
    });
  }

  async function logout(sessionId: string): Promise<void> {
    forget(sessionId);
    try {
      await backend({
        path: "/admin/auth/logout",
        method: "POST",
        body: {},
        scope: { sessionId },
        schema: z.undefined(),
      });
    } catch {
      return;
    } finally {
      forget(sessionId);
    }
  }

  return {
    tenant,
    answer,
    logout,
    async login(body: z.output<typeof signInBody>) {
      const result = await backend({
        path: "/admin/auth/login",
        method: "POST",
        schema: account,
        body,
      });
      const sessionId = readToken(
        result.headers.getSetCookie().map((cookie) => cookie.split(";")[0] ?? ""),
        "admin_session",
      );
      if (sessionId === undefined) throw backendError();
      try {
        return { sessionId, body: answer(await tenant(sessionId)) };
      } catch (error) {
        await logout(sessionId);
        throw error;
      }
    },
  };
}

export function requireToken(sessionId: string | undefined): string {
  if (sessionId === undefined) {
    throw new ApiError(401, { code: "SESSION_ENDED", message: "Session ended", details: null });
  }
  return sessionId;
}

export function browserToken(cookie: string | undefined, name: string): string | undefined {
  return readToken(cookie?.split(";").map((value) => value.trim()) ?? [], name);
}
