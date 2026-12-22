import path from "node:path";
import express, { type Express, type Response } from "express";
import { BASE_PATH, HEALTH_PATH, PREVIEW_PATH } from "../shared/paths.js";
import type { createDetailMemory } from "./backend/detail-memory.js";
import { loadConfig, type ServerConfig } from "./config.js";
import { createDashboardRoutes } from "./routes/dashboard.js";
import { securityHeaders } from "./security.js";

export interface AppOptions extends Partial<ServerConfig> {
  webRoot: string;
  previewEnabled: boolean;
  fetcher?: typeof fetch;
  detailMemory?: ReturnType<typeof createDetailMemory>;
  now?: () => number;
  log?: (line: string) => void;
}

const ONE_YEAR_SECONDS = 31_536_000;
const APP_PAGES = [
  "sign-in",
  "orders",
  "products",
  "categories",
  "inventory",
  "insights",
  "shipping",
];

function cacheControlFor(filePath: string): string {
  const normalized = filePath.replaceAll("\\", "/");
  return normalized.includes("/assets/")
    ? `public, max-age=${String(ONE_YEAR_SECONDS)}, immutable`
    : "no-cache";
}

export function createApp(options: AppOptions): Express {
  const { webRoot, previewEnabled, trustProxyHops = 0 } = options;
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxyHops);
  app.use(securityHeaders);
  app.use("/api/dashboard", createDashboardRoutes({ ...loadConfig({}), ...options }, options));

  app.get(HEALTH_PATH, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "ok" });
  });

  const sendIndex = (_req: unknown, res: Response): void => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile("index.html", { root: path.resolve(webRoot) });
  };

  app.get([BASE_PATH, ...APP_PAGES.map((page) => `${BASE_PATH}/${page}`)], sendIndex);
  if (previewEnabled) {
    app.get(PREVIEW_PATH, sendIndex);
  }

  app.use(
    BASE_PATH,
    express.static(webRoot, {
      index: false,
      setHeaders: (res, filePath) => {
        res.setHeader("Cache-Control", cacheControlFor(filePath));
      },
    }),
  );

  app.use((_req, res) => {
    res.status(404).type("text/plain").send("Not found");
  });

  return app;
}
