import { defineConfig } from "@playwright/test";

const port = Number(process.env["E2E_PORT"] ?? 4173);
const backendPort = Number(process.env["E2E_BACKEND_PORT"] ?? 4174);
const origin = `http://127.0.0.1:${String(port)}`;
const backendUrl = `http://127.0.0.1:${String(backendPort)}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: origin,
    channel: process.env["PW_CHANNEL"] ?? "chrome",
  },
  webServer: [
    {
      command: "node --experimental-strip-types dev/fake-backend/main.ts",
      url: `${backendUrl}/health`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        FAKE_BACKEND_PORT: String(backendPort),
        BACKEND_ORIGIN: origin,
        FAKE_BACKEND_MODE: "normal",
      },
    },
    {
      command: "npm run build:e2e && node dist/server/main.js",
      url: `${origin}/health`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        NODE_ENV: "test",
        ENABLE_PREVIEW: "1",
        PORT: String(port),
        BACKEND_URL: backendUrl,
        BACKEND_ORIGIN: origin,
        PUBLIC_ORIGIN: origin,
      },
    },
  ],
});
