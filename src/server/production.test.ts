import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "vite";
import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const root = path.resolve(import.meta.dirname, "../..");

describe("production storefront configuration", () => {
  const env = {
    NODE_ENV: "production",
    BACKEND_URL: "https://backend.example",
    BACKEND_ORIGIN: "https://dashboard.example",
    PUBLIC_ORIGIN: "https://dashboard.example",
    TRUST_PROXY_HOPS: "1",
  };

  it("accepts an unset storefront template and a valid HTTPS template", () => {
    expect(loadConfig(env).storefrontUrlTemplate).toBeNull();
    const template = "https://{slug}.example/shop";
    expect(loadConfig({ ...env, STOREFRONT_URL_TEMPLATE: template }).storefrontUrlTemplate).toBe(
      template,
    );
  });

  it.each(["https://[{slug}", "http://{slug}.example", "https://{slug}:secret@shop.example"])(
    "rejects the invalid storefront template %s at startup",
    (template) => {
      expect(() => loadConfig({ ...env, STOREFRONT_URL_TEMPLATE: template })).toThrow(
        /STOREFRONT_URL_TEMPLATE/,
      );
    },
  );
});

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

describe("fake backend production boundary", () => {
  it("does not compile or bundle fake backend code or fixtures into production", async () => {
    const output = mkdtempSync(path.join(tmpdir(), "dashboard-production-boundary-"));
    try {
      await build({
        configFile: path.join(root, "vite.config.ts"),
        mode: "production",
        logLevel: "silent",
        build: { outDir: path.join(output, "web") },
      });
      execFileSync(
        process.execPath,
        [
          path.join(root, "node_modules", "typescript", "bin", "tsc"),
          "-p",
          "tsconfig.server.json",
          "--outDir",
          output,
        ],
        { cwd: root },
      );
      const files = filesUnder(output);
      expect(files.some((file) => file.endsWith(path.join("server", "main.js")))).toBe(true);
      expect(files.some((file) => file.includes("fake-backend"))).toBe(false);
      const text = files
        .filter((file) => /\.(js|css|html)$/.test(file))
        .map((file) => readFileSync(file, "utf8"))
        .join("\n");
      expect(text).not.toMatch(/createFakeBackend|first@fake\.test|fake-owner|Cotton basket/);
    } finally {
      rmSync(output, { recursive: true, force: true });
    }
  });

  it("excludes dev source from the Docker context and installs only production application files", () => {
    const ignore = readFileSync(path.join(root, ".dockerignore"), "utf8").split(/\r?\n/);
    expect(ignore).toContain("dev/");
    const dockerfile = readFileSync(path.join(root, "Dockerfile"), "utf8");
    const finalStage = dockerfile.split(/^FROM /m).at(-1) ?? "";
    const copy = finalStage.split(/\r?\n/).filter((line) => line.startsWith("COPY "));
    expect(copy).toEqual([
      "COPY package.json ./",
      "COPY --from=build /app/node_modules ./node_modules",
      "COPY --from=build /app/dist ./dist",
    ]);
  });
});
