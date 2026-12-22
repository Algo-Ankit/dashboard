import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "dev/fake-backend/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
  },
});
