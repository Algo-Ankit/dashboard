import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiFailure, request } from "./request.js";

const answer = z.object({ name: z.string() });

function answers(response: () => Promise<Response>) {
  const fetcher = vi.fn<typeof fetch>(response);
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

const failure = async (promise: Promise<unknown>) => {
  const error = await promise.catch((caught: unknown) => caught);
  if (!(error instanceof ApiFailure)) throw new Error("Expected an ApiFailure");
  return error.code;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("request", () => {
  it("calls our own server and returns the parsed answer", async () => {
    const fetcher = answers(() => Promise.resolve(Response.json({ name: "a" })));
    await expect(request("/session", { schema: answer })).resolves.toEqual({ name: "a" });
    expect(fetcher.mock.calls[0]?.[0]).toBe("/api/dashboard/session");
  });

  it("sends writes as JSON", async () => {
    const fetcher = answers(() => Promise.resolve(new Response(null, { status: 204 })));
    await request("/session", { method: "DELETE", body: {}, schema: z.undefined() });
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
  });

  it("keeps the code of an error answer", async () => {
    const error = { code: "SESSION_ENDED", message: "x", details: null };
    answers(() => Promise.resolve(Response.json({ error }, { status: 401 })));
    expect(await failure(request("/session", { schema: answer }))).toBe("SESSION_ENDED");
  });

  it("treats a wrong or unreadable answer as a backend error", async () => {
    answers(() => Promise.resolve(Response.json({ nonsense: true })));
    expect(await failure(request("/session", { schema: answer }))).toBe("BACKEND_ERROR");
    answers(() => Promise.resolve(new Response("<html>", { status: 500 })));
    expect(await failure(request("/session", { schema: answer }))).toBe("BACKEND_ERROR");
  });

  it("says when the server cannot be reached", async () => {
    answers(() => Promise.reject(new TypeError("Failed to fetch")));
    expect(await failure(request("/session", { schema: answer }))).toBe("UNREACHABLE");
  });
});
