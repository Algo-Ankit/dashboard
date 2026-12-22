import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorEnvelope } from "../../shared/api/errors.js";
import { sessionAnswer } from "../../shared/api/session.js";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";

const root = "/api/dashboard";
const publicOrigin = "https://dashboard.example";
const option = { webRoot: ".", ...loadConfig({ PUBLIC_ORIGIN: publicOrigin }) };
const identity = "a".repeat(24);
const token = "t".repeat(43);
const secondToken = "u".repeat(43);
const signIn = { email: "owner@example.test", password: "sample-value" };
const account = {
  admin: { id: identity, email: signIn.email, role: "store_owner" },
  stores: [{ id: identity, name: "Shop", slug: "shop", status: "active" }],
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

function fault(code: string, status: number) {
  return json({ error: { code, message: "example", details: null } }, status);
}

function fixture() {
  const log = vi.fn<(line: string) => void>();
  const fetcher = vi.fn<typeof fetch>().mockImplementation((url) => {
    const { pathname } = new URL(url instanceof Request ? url.url : url);
    if (pathname.endsWith("/login")) {
      return Promise.resolve(
        Response.json(account, {
          headers: { "Set-Cookie": `admin_session=${token}; HttpOnly` },
        }),
      );
    }
    if (pathname.endsWith("/logout")) return Promise.resolve(new Response(null, { status: 204 }));
    return Promise.resolve(json(account));
  });
  const now = vi.fn(() => Date.UTC(2026, 0, 1));
  const app = request(
    createApp({ ...option, fetcher, now, log, storefrontUrlTemplate: "https://{slug}.example" }),
  );
  return { app, fetcher, now, log };
}

describe("dashboard session routes", () => {
  it("rechecks the cached session after an authenticated orders request reports it ended", async () => {
    const { app, fetcher } = fixture();
    const cookie = `dashboard=${token}`;
    const session = () => app.get(`${root}/session`).set("Cookie", cookie);
    expect((await session()).status).toBe(200);
    fetcher.mockImplementation(() => Promise.resolve(fault("ADMIN_UNAUTHENTICATED", 401)));
    const orders = await app.get(`${root}/orders/summary`).set("Cookie", cookie);
    expect(orders.status).toBe(401);
    expect(errorEnvelope.parse(orders.body).error.code).toBe("SESSION_ENDED");
    const ended = await session();
    expect(ended.status).toBe(401);
    expect(errorEnvelope.parse(ended.body).error.code).toBe("SESSION_ENDED");
    expect(fetcher.mock.calls.at(-1)?.[0]).toEqual(new URL("http://localhost:4100/admin/auth/me"));
  });

  it("sets a host-only dashboard cookie and caches the account for 60 seconds per cookie", async () => {
    const { app, fetcher, now } = fixture();
    const loggedIn = await app.post(`${root}/session`).set("Origin", publicOrigin).send(signIn);
    expect(loggedIn.status).toBe(200);
    expect(loggedIn.body).toEqual({
      email: signIn.email,
      store: { name: "Shop", status: "active" },
      storefront_url: "https://shop.example",
      server_time: "2026-01-01T00:00:00.000Z",
    });
    expect(loggedIn.headers["set-cookie"]).toEqual([
      `dashboard=${token}; Path=/; HttpOnly; SameSite=Lax`,
    ]);
    expect(loggedIn.headers["cache-control"]).toBe("no-store");
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      new URL("http://localhost:4100/admin/auth/login"),
      new URL("http://localhost:4100/admin/auth/me"),
    ]);
    const cookie = `dashboard=${token}`;
    expect((await app.get(`${root}/session`).set("Cookie", cookie)).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockResolvedValueOnce(fault("ADMIN_UNAUTHENTICATED", 401));
    const changed = await app.get(`${root}/session`).set("Cookie", `dashboard=${secondToken}`);
    expect(errorEnvelope.parse(changed.body).error.code).toBe("SESSION_ENDED");
    now.mockImplementation(() => Date.UTC(2026, 0, 1) + 60_000);
    expect((await app.get(`${root}/session`).set("Cookie", cookie)).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(new Headers(fetcher.mock.calls[3]?.[1]?.headers).has("X-Store-Id")).toBe(false);
  });

  it("sets Secure on the production cookie and hides the unset storefront link", async () => {
    const { fetcher, log } = fixture();
    const app = request(createApp({ ...option, production: true, fetcher, log }));
    const response = await app.post(`${root}/session`).set("Origin", publicOrigin).send(signIn);
    expect(response.status).toBe(200);
    expect(response.headers["set-cookie"]).toEqual([
      `__Host-dashboard=${token}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    ]);
    expect(sessionAnswer.parse(response.body).storefront_url).toBeNull();
  });

  it.each([
    [401, "INVALID_CREDENTIALS"],
    [503, "AUTH_UNAVAILABLE"],
    [401, "ADMIN_UNAUTHENTICATED"],
  ])("preserves sign-in failure semantics for %s %s", async (status, code) => {
    const { app, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(fault(code, status));
    const response = await app.post(`${root}/session`).set("Origin", publicOrigin).send(signIn);
    expect(response.status).toBe(status);
    expect(errorEnvelope.parse(response.body).error.code).toBe(
      code === "ADMIN_UNAUTHENTICATED" ? "SESSION_ENDED" : code,
    );
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it.each([0, 2])("logs out a new backend session with %i stores", async (count) => {
    const { app, fetcher } = fixture();
    fetcher
      .mockImplementationOnce(() =>
        Promise.resolve(
          Response.json(account, {
            headers: { "Set-Cookie": `admin_session=${token}; HttpOnly` },
          }),
        ),
      )
      .mockResolvedValueOnce(
        json({ ...account, stores: Array.from({ length: count }, () => account.stores[0]) }),
      );
    const response = await app.post(`${root}/session`).set("Origin", publicOrigin).send(signIn);
    expect(response.status).toBe(409);
    expect(errorEnvelope.parse(response.body).error.code).toBe(
      count === 0 ? "NO_STORE" : "SEVERAL_STORES",
    );
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(fetcher.mock.calls[2]?.[0]).toEqual(new URL("http://localhost:4100/admin/auth/logout"));
    expect(new Headers(fetcher.mock.calls[2]?.[1]?.headers).get("Cookie")).toBe(
      `admin_session=${token}`,
    );
  });

  it("accepts a suspended store and ends the dashboard session even when backend logout fails", async () => {
    const { app, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(
      json({ ...account, stores: [{ ...account.stores[0], status: "suspended" }] }),
    );
    const cookie = `dashboard=${token}`;
    const session = await app.get(`${root}/session`).set("Cookie", cookie);
    expect(sessionAnswer.parse(session.body).store.status).toBe("suspended");
    fetcher.mockRejectedValueOnce(new Error("down"));
    const ended = await app
      .delete(`${root}/session`)
      .set("Cookie", cookie)
      .set("Origin", publicOrigin)
      .type("json");
    expect(ended.status).toBe(204);
    expect(ended.headers["set-cookie"]?.[0]).toMatch(/^dashboard=;/);
    fetcher.mockResolvedValueOnce(fault("ADMIN_UNAUTHENTICATED", 401));
    expect(
      errorEnvelope.parse((await app.get(`${root}/session`).set("Cookie", cookie)).body).error.code,
    ).toBe("SESSION_ENDED");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("blocks invalid writes, query fields and paths before a backend request and logs only the route pattern", async () => {
    const { app, fetcher, log } = fixture();
    const bad = "9876543210";
    const write = () => app.post(`${root}/session`).set("Origin", publicOrigin);
    const checks = [
      [app.post(`${root}/session`).send(signIn), 403, "ORIGIN_NOT_ALLOWED"],
      [
        app.post(`${root}/session`).set("Origin", "https://elsewhere.example").send(signIn),
        403,
        "ORIGIN_NOT_ALLOWED",
      ],
      [write().type("text").send("example"), 415, "UNSUPPORTED_MEDIA_TYPE"],
      [write().send({ ...signIn, store_id: identity }), 400, "VALIDATION_ERROR"],
      [write().send({ ...signIn, actor: "agent" }), 400, "VALIDATION_ERROR"],
      [write().send({ ...signIn, password: "x".repeat(65_536) }), 413, "PAYLOAD_TOO_LARGE"],
      [app.get(`${root}/session?phone=${bad}`), 400, "VALIDATION_ERROR"],
      [app.get(`${root}/%73ession?phone=${bad}`), 404, "ROUTE_NOT_FOUND"],
      [app.get(`${root}/a/%2e%2e/session`), 404, "ROUTE_NOT_FOUND"],
      [app.get(`${root}/session`), 401, "SESSION_ENDED"],
    ] as const;
    for (const [call, status, code] of checks) {
      const response = await call;
      expect(response.status).toBe(status);
      expect(errorEnvelope.parse(response.body).error.code).toBe(code);
      expect(response.headers["cache-control"]).toBe("no-store");
    }
    expect(fetcher).not.toHaveBeenCalled();
    const lines = log.mock.calls.map(([line]) => JSON.parse(line) as object);
    expect(lines).toHaveLength(checks.length);
    for (const line of lines)
      expect(Object.keys(line).sort()).toEqual(["method", "route", "status", "time_ms"]);
    expect(JSON.stringify(lines)).not.toContain(bad);
    expect(JSON.stringify(lines)).not.toContain(signIn.email);
  });

  it("limits sign-in to ten requests per visitor address in fifteen minutes", async () => {
    const { fetcher, now, log } = fixture();
    fetcher.mockImplementation(() => Promise.resolve(fault("INVALID_CREDENTIALS", 401)));
    const app = request(createApp({ ...option, fetcher, now, log, trustProxyHops: 1 }));
    const login = (address: string) =>
      app
        .post(`${root}/session`)
        .set("X-Forwarded-For", address)
        .set("Origin", publicOrigin)
        .send(signIn);
    for (let count = 0; count < 10; count += 1) expect((await login("192.0.2.1")).status).toBe(401);
    const limited = await login("192.0.2.1");
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBe("900");
    expect(errorEnvelope.parse(limited.body).error.details).toEqual({ retry_after_seconds: 900 });
    expect((await login("192.0.2.2")).status).toBe(401);
    now.mockImplementation(() => Date.UTC(2026, 0, 1) + 900_000);
    expect((await login("192.0.2.1")).status).toBe(401);
    expect(fetcher).toHaveBeenCalledTimes(12);
  });
});
