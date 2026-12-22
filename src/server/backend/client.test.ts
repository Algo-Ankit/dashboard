import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createBackendClient, readList, type ApiError } from "./client.js";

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

  const fail = (status: number, code: string, details: unknown, retryAfter?: string) =>
    createBackendClient(
      address,
      vi
        .fn<typeof fetch>()
        .mockImplementation(() =>
          Promise.resolve(
            Response.json(
              { error: { code, message: "host db-7.internal", details, trace: "stack" } },
              { status, headers: retryAfter === undefined ? {} : { "Retry-After": retryAfter } },
            ),
          ),
        ),
    )({ path: "/admin/orders", schema: item }).then(
      () => expect.unreachable(),
      (thrown: unknown) => thrown as ApiError,
    );

  it.each([
    [409, "VERSION_CONFLICT", { current_version: 3 }],
    [409, "SKU_TAKEN", { sku: "AB-1" }],
    [409, "STOCK_BELOW_RESERVED", { on_hand: 1, reserved: 2 }],
    [409, "OPTION_IN_USE", { variant_id: "red-s", option: "size", value: "s" }],
  ])("keeps only the documented details of %i %s", async (status, code, details) => {
    const thrown = await fail(status, code, { ...details, host: "db-7.internal" });
    expect(thrown).toMatchObject({ status, code });
    expect(thrown.details).toEqual(details);
    expect(thrown.message).not.toContain("internal");
  });

  it("never forwards upstream text in details or headers", async () => {
    await expect(fail(503, "AUTH_UNAVAILABLE", { host: "db-7" })).resolves.toMatchObject({
      status: 503,
      details: null,
    });
    await expect(fail(409, "VERSION_CONFLICT", { current_version: "db-7" })).resolves.toMatchObject(
      {
        details: null,
      },
    );
    const invalid = await fail(400, "VALIDATION_ERROR", {
      issues: [{ path: "body.sku", message: "owner@example.test", input: "secret" }],
    });
    expect(invalid.details).toEqual({ issues: [{ path: "body.sku", message: "Invalid value" }] });
    const limited = await fail(429, "RATE_LIMITED", { retry_after_seconds: 12 }, "db-7");
    expect(limited.retryAfter).toBeUndefined();
  });

  it("keeps the field errors it can read when another path is unreadable", async () => {
    const invalid = await fail(400, "VALIDATION_ERROR", {
      issues: [
        { path: "headers.x-store-id", message: "Must be a store id" },
        { path: "body.options.Sleeve length", message: "Too long" },
        { path: "body.sku", message: "Taken" },
      ],
    });
    expect(invalid.details).toEqual({
      issues: [
        { path: "headers.x-store-id", message: "Invalid value" },
        { path: "body.sku", message: "Invalid value" },
      ],
    });
  });

  it.each([
    [409, "SOMETHING_NEW"],
    [400, "VERSION_CONFLICT"],
    [500, "INTERNAL_ERROR"],
    [502, "VERSION_CONFLICT"],
  ])("treats the undocumented answer %i %s as a backend error", async (status, code) => {
    await expect(fail(status, code, null)).resolves.toMatchObject({
      status: 502,
      code: "BACKEND_ERROR",
      details: null,
    });
  });

  it.each([200, 503])(
    "stops reading an oversized %i answer, cancels it and does not retry",
    async (status) => {
      const cancel = vi.fn();
      const chunk = new Uint8Array(1_048_576).fill(32);
      const fetcher = vi.fn<typeof fetch>().mockImplementation(() =>
        Promise.resolve(
          new Response(
            new ReadableStream<Uint8Array>({
              pull(controller) {
                controller.enqueue(chunk);
              },
              cancel,
            }),
            { status },
          ),
        ),
      );
      await expect(
        createBackendClient(address, fetcher)({ path: "/admin/orders", schema: item }),
      ).rejects.toMatchObject({ status: 502, code: "BACKEND_ERROR" });
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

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
