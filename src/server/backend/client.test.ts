import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createBackendClient, readList } from "./client.js";

const address = { backendUrl: "https://backend.example", backendOrigin: "https://allowed.example" };
const scope = { sessionId: "a".repeat(43), storeId: "b".repeat(24) };
const item = z.object({ name: z.string() });
const success = () => Response.json({ name: "sample" });
const error = (status: number, code: string, retryAfter?: string) =>
  Response.json(
    { error: { code, message: "example", details: { retry_after_seconds: 12 } } },
    { status, headers: retryAfter === undefined ? {} : { "Retry-After": retryAfter } },
  );

describe("backend client", () => {
  it("sends cookie, store and configured origin, and strips unrelated response fields", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ name: "sample", other: true }));
    const backend = createBackendClient(address, fetcher);
    await expect(backend({ path: "/admin/orders", scope, schema: item })).resolves.toMatchObject({
      status: 200,
      body: { name: "sample" },
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toEqual(new URL("https://backend.example/admin/orders"));
    expect(new Headers(init?.headers).get("Cookie")).toBe(`admin_session=${scope.sessionId}`);
    expect(new Headers(init?.headers).get("X-Store-Id")).toBe(scope.storeId);
    expect(new Headers(init?.headers).get("Origin")).toBe(address.backendOrigin);
    expect(init?.redirect).toBe("manual");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("retries an unreadable read once and never retries a write", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ name: 7 }))
      .mockResolvedValueOnce(success())
      .mockResolvedValueOnce(error(500, "INTERNAL_ERROR"));
    const backend = createBackendClient(address, fetcher);
    await expect(backend({ path: "/admin/orders", schema: item })).resolves.toMatchObject({
      status: 200,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(
      backend({ path: "/admin/auth/login", method: "POST", body: {}, schema: item }),
    ).rejects.toMatchObject({ status: 502, code: "BACKEND_ERROR" });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(new Headers(fetcher.mock.calls[2]?.[1]?.headers).get("Content-Type")).toBe(
      "application/json",
    );
  });

  it("sets a 10 second signal, retries timed-out reads and fails closed", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    try {
      await expect(
        createBackendClient(address, fetcher)({ path: "/admin/orders", schema: item }),
      ).rejects.toMatchObject({ status: 502, code: "BACKEND_ERROR" });
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(timeout.mock.calls).toEqual([[10_000], [10_000]]);
    } finally {
      timeout.mockRestore();
    }
  });

  it("refuses redirects, unsafe paths and invalid responses", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.redirect("https://elsewhere.example"));
    const backend = createBackendClient(address, fetcher);
    await expect(backend({ path: "/admin/orders", schema: item })).rejects.toMatchObject({
      status: 502,
      code: "BACKEND_ERROR",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    for (const path of ["//elsewhere.example/admin", "/admin/../orders", "/admin/%2e%2e/orders"]) {
      await expect(backend({ path, schema: item })).rejects.toMatchObject({ status: 502 });
    }
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    [401, "ADMIN_UNAUTHENTICATED", 401, "SESSION_ENDED"],
    [401, "INVALID_CREDENTIALS", 401, "INVALID_CREDENTIALS"],
    [503, "AUTH_UNAVAILABLE", 503, "AUTH_UNAVAILABLE"],
    [403, "ADMIN_STORE_FORBIDDEN", 502, "BACKEND_ERROR"],
    [403, "ADMIN_ORIGIN_NOT_ALLOWED", 502, "BACKEND_ERROR"],
    [429, "RATE_LIMITED", 429, "RATE_LIMITED"],
  ])("maps %i %s to %i %s", async (status, code, mappedStatus, mappedCode) => {
    const retryAfter = status === 429 ? "12" : undefined;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(error(status, code, retryAfter));
    await expect(
      createBackendClient(address, fetcher)({ path: "/admin/auth/me", schema: item }),
    ).rejects.toMatchObject({ status: mappedStatus, code: mappedCode, retryAfter });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reads forty completed pages, and rejects extra or repeated cursors", async () => {
    for (const length of [1, 40, 41]) {
      let page = 0;
      const read = vi.fn((_cursor: string | null) => {
        page += 1;
        return Promise.resolve({ items: [page], next_cursor: page < length ? String(page) : null });
      });
      const result = readList(read);
      if (length <= 40) await expect(result).resolves.toHaveLength(length);
      else await expect(result).rejects.toMatchObject({ status: 502 });
      expect(read).toHaveBeenCalledTimes(Math.min(40, length));
      expect(read.mock.calls[0]).toEqual([null]);
    }
    const repeated = vi.fn(() => Promise.resolve({ items: [1], next_cursor: "again" }));
    await expect(readList(repeated)).rejects.toMatchObject({ code: "BACKEND_ERROR" });
    expect(repeated).toHaveBeenCalledTimes(2);
  });
});
