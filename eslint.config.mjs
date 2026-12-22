import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default defineConfig(
  {
    ignores: [
      "dist/",
      "coverage/",
      "node_modules/",
      "design/",
      "playwright-report/",
      "test-results/",
      ".agent/",
      ".claude/",
      "scripts/agent/",
      "graphify-out/",
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ["eslint.config.mjs", "eslint.complexity.config.mjs"],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
    },
  },
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    rules: { "no-console": "error" },
  },
  {
    files: ["src/web/**/*.tsx", "src/web/**/*.ts"],
    extends: [reactHooks.configs.flat["recommended-latest"]],
  },
  {
    files: ["src/web/**/*.tsx", "src/web/**/*.ts"],
    ignores: ["src/web/data/**"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Requests live in src/web/data." },
      ],
    },
  },
  {
    files: ["public/**/*.js"],
    languageOptions: { globals: { window: "readonly", document: "readonly" } },
  },
  {
    files: ["**/*.mjs", "public/**/*.js"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
