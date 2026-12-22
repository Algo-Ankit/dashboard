import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { CONTENT_SECURITY_POLICY } from "./security.js";

let webRoot = "";

beforeAll(() => {
  webRoot = mkdtempSync(path.join(tmpdir(), "dashboard-web-"));
  mkdirSync(path.join(webRoot, "assets"));
  writeFileSync(path.join(webRoot, "index.html"), "<!doctype html><title>PersAI</title>");
  writeFileSync(path.join(webRoot, "theme-boot.js"), "void 0;");
  writeFileSync(path.join(webRoot, "assets", "app-abc123.js"), "void 0;");
});

afterAll(() => {
  rmSync(webRoot, { recursive: true, force: true });
});

describe("health", () => {
  it("answers ok", async () => {
    const response = await request(createApp({ webRoot, previewEnabled: false })).get("/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });
});

describe("base path", () => {
  const app = () => createApp({ webRoot, previewEnabled: false });

  it("serves the app at /dashboard and /dashboard/", async () => {
    for (const url of ["/dashboard", "/dashboard/"]) {
      const response = await request(app()).get(url);
      expect(response.status).toBe(200);
      expect(response.type).toBe("text/html");
      expect(response.headers["cache-control"]).toBe("no-cache");
    }
  });

  it("serves files under /dashboard and nothing at the root", async () => {
    expect((await request(app()).get("/dashboard/theme-boot.js")).status).toBe(200);
    expect((await request(app()).get("/theme-boot.js")).status).toBe(404);
    expect((await request(app()).get("/")).status).toBe(404);
  });

  it("caches hashed assets for a year and revalidates the rest", async () => {
    const asset = await request(app()).get("/dashboard/assets/app-abc123.js");
    expect(asset.headers["cache-control"]).toContain("immutable");
    const boot = await request(app()).get("/dashboard/theme-boot.js");
    expect(boot.headers["cache-control"]).toBe("no-cache");
  });

  it("serves known app pages on refresh", async () => {
    for (const page of [
      "sign-in",
      "orders",
      "products",
      "categories",
      "inventory",
      "insights",
      "shipping",
    ]) {
      const response = await request(app()).get(`/dashboard/${page}`);
      expect(response.status).toBe(200);
      expect(response.type).toBe("text/html");
    }
  });

  it("serves the known page when the build is inside a hidden checkout directory", async () => {
    const hiddenRoot = path.join(webRoot, ".checkout", "web");
    mkdirSync(hiddenRoot, { recursive: true });
    writeFileSync(path.join(hiddenRoot, "index.html"), "<!doctype html><title>PersAI</title>");
    const hiddenApp = createApp({ webRoot: hiddenRoot, previewEnabled: false });
    const response = await request(hiddenApp).get("/dashboard/orders");
    expect(response.status).toBe(200);
    expect(response.type).toBe("text/html");
  });

  it("does not guess unknown or encoded pages", async () => {
    for (const page of ["unknown", "%6Frders", "%2e%2e/orders", "orders%2funknown"]) {
      expect((await request(app()).get(`/dashboard/${page}`)).status).toBe(404);
    }
  });
});

describe("security headers", () => {
  it("sends a strict content security policy on pages, files and errors", async () => {
    const app = createApp({ webRoot, previewEnabled: false });
    for (const url of ["/dashboard", "/dashboard/theme-boot.js", "/health", "/nope"]) {
      const response = await request(app).get(url);
      expect(response.headers["content-security-policy"]).toBe(CONTENT_SECURITY_POLICY);
    }
  });

  it("allows HTTPS product photos and keeps other CSP directives restricted", () => {
    expect(CONTENT_SECURITY_POLICY).toContain("img-src 'self' https:");
    expect(CONTENT_SECURITY_POLICY.replace("img-src 'self' https:", "")).not.toMatch(
      /unsafe-|\*|https?:|data:/,
    );
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
  });

  it("hides the framework and sets nosniff", async () => {
    const response = await request(createApp({ webRoot, previewEnabled: false })).get("/health");
    expect(response.headers["x-powered-by"]).toBeUndefined();
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });
});

describe("preview page", () => {
  it("is served only when preview is enabled", async () => {
    const off = await request(createApp({ webRoot, previewEnabled: false })).get(
      "/dashboard/preview",
    );
    expect(off.status).toBe(404);
    const on = await request(createApp({ webRoot, previewEnabled: true })).get(
      "/dashboard/preview",
    );
    expect(on.status).toBe(200);
  });
});

describe("loadConfig", () => {
  const production = {
    NODE_ENV: "production",
    BACKEND_URL: "https://backend.example",
    BACKEND_ORIGIN: "https://allowed.example",
    PUBLIC_ORIGIN: "https://dashboard.example",
    TRUST_PROXY_HOPS: "1",
  };

  it("never enables the preview in production", () => {
    expect(loadConfig({ ...production, ENABLE_PREVIEW: "1" }).previewEnabled).toBe(false);
    expect(loadConfig({ NODE_ENV: "test", ENABLE_PREVIEW: "1" }).previewEnabled).toBe(true);
    expect(loadConfig({ NODE_ENV: "test" }).previewEnabled).toBe(false);
  });

  it("reads the port and rejects nonsense", () => {
    expect(loadConfig({ PORT: "8080" }).port).toBe(8080);
    expect(loadConfig({}).port).toBe(4000);
    expect(() => loadConfig({ PORT: "abc" })).toThrow();
    expect(() => loadConfig({ NODE_ENV: "staging" })).toThrow();
  });

  it("makes production say how many proxies are in front of it", () => {
    for (const value of [undefined, "", "  "]) {
      expect(() => loadConfig({ ...production, TRUST_PROXY_HOPS: value })).toThrow(
        "TRUST_PROXY_HOPS is required in production",
      );
    }
    expect(loadConfig({ ...production, TRUST_PROXY_HOPS: "0" }).trustProxyHops).toBe(0);
    expect(loadConfig({}).trustProxyHops).toBe(0);
  });

  it("requires HTTPS production addresses and validates trusted proxy hops", () => {
    for (const key of ["BACKEND_URL", "BACKEND_ORIGIN", "PUBLIC_ORIGIN"]) {
      expect(() => loadConfig({ ...production, [key]: undefined })).toThrow();
      expect(() => loadConfig({ ...production, [key]: "http://example.com" })).toThrow();
    }
    expect(() =>
      loadConfig({ ...production, BACKEND_URL: "https://user:pw@example.com" }),
    ).toThrow();
    expect(() =>
      loadConfig({ ...production, PUBLIC_ORIGIN: "https://example.com/suffix" }),
    ).toThrow();
    expect(() => loadConfig({ TRUST_PROXY_HOPS: "-1" })).toThrow();
    expect(loadConfig({ TRUST_PROXY_HOPS: "2" }).trustProxyHops).toBe(2);
  });
});
