import { defineConfig } from "@playwright/test";

const port = Number(process.env["E2E_PORT"] ?? 4173);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${String(port)}`,
    channel: process.env["PW_CHANNEL"] ?? "chrome",
  },
  webServer: {
    command: "npm run build:e2e && node dist/server/main.js",
    url: `http://127.0.0.1:${String(port)}/health`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: { NODE_ENV: "test", ENABLE_PREVIEW: "1", PORT: String(port) },
  },
});
