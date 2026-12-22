import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createFakeBackend } from "./app.ts";

const origin = "http://localhost:5173";
const account = z.object({ stores: z.array(z.object({ id: z.string(), status: z.string() })) });
const fault = z.object({ error: z.object({ code: z.string() }) });
const first = "first@fake.test";
const second = "second@fake.test";
const suspended = "suspended@fake.test";
const clock = Date.UTC(2026, 0, 2);

function fixture(fake = createFakeBackend({ now: () => clock, delayMs: 2 })) {
  const app = request(fake.app);
  const authenticate = async (email: string) => {
    const response = await app
      .post("/admin/auth/login")
      .set("Origin", origin)
      .send({ email, password: "fake-owner" });
    expect(response.status).toBe(200);
    const cookie =
      z.array(z.string()).parse(response.headers["set-cookie"])[0]?.split(";")[0] ?? "";
    return { cookie, stores: account.parse(response.body).stores };
  };
  return { ...fake, app, authenticate };
}

describe("fake backend transport and authentication", () => {
  it("resets login and global request limits and expires sessions on the default auth clock", async () => {
    const wall = vi.spyOn(Date, "now").mockReturnValue(clock);
    try {
      const { app, authenticate } = fixture(createFakeBackend());
      const owner = await authenticate(first);
      const badLogin = () =>
        app
          .post("/admin/auth/login")
          .set("Origin", origin)
          .send({ email: first, password: "wrong" });
      for (let count = 0; count < 9; count += 1) expect((await badLogin()).status).toBe(401);
      expect((await badLogin()).status).toBe(429);
      wall.mockReturnValue(clock + 15 * 60_000);
      expect((await badLogin()).status).toBe(401);

      const probe = () => app.get("/admin/unlisted");
      for (let count = 0; count < 599; count += 1) expect((await probe()).status).toBe(404);
      expect((await probe()).status).toBe(429);
      wall.mockReturnValue(clock + 16 * 60_000);
      expect((await probe()).status).toBe(404);

      const me = () => app.get("/admin/auth/me").set("Cookie", owner.cookie);
      expect((await me()).status).toBe(200);
      wall.mockReturnValue(clock + 12 * 60 * 60_000);
      const expired = await me();
      expect(expired.status).toBe(401);
      expect(fault.parse(expired.body).error.code).toBe("ADMIN_UNAUTHENTICATED");
    } finally {
      wall.mockRestore();
    }
  });

  it("scopes two accounts and a suspended one and allows idempotent logout", async () => {
    const { app, authenticate } = fixture();
    const owner = await authenticate(first);
    const another = await authenticate(second);
    const paused = await authenticate(suspended);
    expect(owner.stores[0]?.status).toBe("active");
    expect(paused.stores[0]?.status).toBe("suspended");
    expect(owner.stores[0]?.id).not.toBe(another.stores[0]?.id);
    expect(owner.cookie).toMatch(/^admin_session=[A-Za-z0-9_-]{43}$/);
    expect((await app.get("/admin/auth/me").set("Cookie", owner.cookie)).status).toBe(200);
    for (let count = 0; count < 2; count += 1) {
      const loggedOut = await app
        .post("/admin/auth/logout")
        .set("Cookie", owner.cookie)
        .set("Origin", origin)
        .send({});
      expect(loggedOut.status).toBe(204);
    }
    const expired = await app.get("/admin/auth/me").set("Cookie", owner.cookie);
    expect(expired.status).toBe(401);
    expect(fault.parse(expired.body).error.code).toBe("ADMIN_UNAUTHENTICATED");
  });

  it("serves zero-store and multiple-store accounts for dashboard sign-in rejection", async () => {
    const { authenticate } = fixture();
    expect((await authenticate("none@fake.test")).stores).toHaveLength(0);
    expect((await authenticate("multiple@fake.test")).stores).toHaveLength(2);
  });

  it("checks origin, media type, body size, credentials, fields and query strictness", async () => {
    const { app } = fixture();
    const login = () => app.post("/admin/auth/login").set("Origin", origin);
    const valid = { email: first, password: "fake-owner" };
    const cases = [
      [app.post("/admin/auth/login").send(valid), 403, "ADMIN_ORIGIN_NOT_ALLOWED"],
      [login().type("text").send("body"), 415, "UNSUPPORTED_MEDIA_TYPE"],
      [login().send({ ...valid, password: "x".repeat(65_536) }), 413, "PAYLOAD_TOO_LARGE"],
      [login().send({ ...valid, password: "wrong" }), 401, "INVALID_CREDENTIALS"],
      [login().send({ ...valid, unknown: 1 }), 400, "VALIDATION_ERROR"],
      [app.get("/admin/auth/me?extra=true"), 400, "VALIDATION_ERROR"],
      [app.get("/admin/unlisted"), 404, "ROUTE_NOT_FOUND"],
    ] as const;
    for (const [probe, status, code] of cases) {
      const response = await probe;
      expect(response.status).toBe(status);
      expect(fault.parse(response.body).error.code).toBe(code);
    }
  });

  it("simulates malformed replies, unavailability and a slow response on demand", async () => {
    const { app, authenticate, setMode } = fixture();
    setMode("slow");
    expect((await authenticate(first)).stores).toHaveLength(1);
    setMode("nonsense");
    expect((await app.get("/admin/auth/me")).body).toEqual({ nonsense: true });
    setMode("down");
    const unavailable = await app.get("/admin/auth/me");
    expect(unavailable.status).toBe(503);
    expect(fault.parse(unavailable.body).error.code).toBe("AUTH_UNAVAILABLE");
    setMode("normal");
    expect((await app.get("/admin/auth/me")).status).toBe(401);
  });
});
