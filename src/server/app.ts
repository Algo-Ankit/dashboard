import path from "node:path";
import express, { type Express, type Response } from "express";
import { BASE_PATH, HEALTH_PATH, PREVIEW_PATH } from "../shared/paths.js";
import { securityHeaders } from "./security.js";

export interface AppOptions {
  webRoot: string;
  previewEnabled: boolean;
}

const ONE_YEAR_SECONDS = 31_536_000;

function cacheControlFor(filePath: string): string {
  const normalized = filePath.replaceAll("\\", "/");
  return normalized.includes("/assets/")
    ? `public, max-age=${String(ONE_YEAR_SECONDS)}, immutable`
    : "no-cache";
}

export function createApp({ webRoot, previewEnabled }: AppOptions): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders);

  app.get(HEALTH_PATH, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "ok" });
  });

  const sendIndex = (_req: unknown, res: Response): void => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(webRoot, "index.html"));
  };

  app.get([BASE_PATH, `${BASE_PATH}/`], sendIndex);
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
