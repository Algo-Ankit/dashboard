import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "vite";
import { afterAll, describe, expect, it } from "vitest";

const outDir = mkdtempSync(path.join(tmpdir(), "dashboard-prod-"));

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

describe("production build", () => {
  it("contains no preview page", async () => {
    await build({
      configFile: path.resolve(import.meta.dirname, "../../vite.config.ts"),
      mode: "production",
      logLevel: "silent",
      build: { outDir, emptyOutDir: true },
    });
    const text = filesUnder(outDir)
      .filter((file) => /\.(js|css|html)$/.test(file))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(text).not.toContain("data-preview-page");
    expect(text).not.toContain("Component preview");
    expect(filesUnder(outDir).some((file) => file.includes("PreviewPage"))).toBe(false);
  });

  it("loads fonts, images and styles only from our own files", () => {
    const css = filesUnder(outDir)
      .filter((file) => file.endsWith(".css"))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(css).not.toMatch(/(url\(|@import)\s*["']?(https?:|\/\/|data:)/);
  });
});
