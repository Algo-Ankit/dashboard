import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: ["dist/", "node_modules/", "design/", "playwright-report/", "test-results/"] },
  {
    files: [
      "src/**/*.ts",
      "src/**/*.tsx",
      "dev/fake-backend/**/*.ts",
      "e2e/**/*.ts",
      "scripts/**/*.mjs",
      "*.ts",
    ],
    languageOptions: { parser: tseslint.parser },
    rules: {
      complexity: ["error", 10],
      "max-params": ["error", 4],
    },
  },
  {
    files: ["src/**/*.ts", "src/**/*.tsx", "dev/fake-backend/**/*.ts", "scripts/**/*.mjs"],
    ignores: ["**/*.test.ts"],
    rules: {
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true }],
    },
  },
);
