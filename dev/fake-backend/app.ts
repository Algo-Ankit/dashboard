import { setTimeout } from "node:timers/promises";
import express from "express";
import { createAuth, requestLimit } from "./auth.ts";
import { mountCategories } from "./categories.ts";
import { FakeError, notFound, registerRoutes, sendError } from "./http.ts";
import { mountOrders } from "./orders.ts";
import { mountProducts } from "./products.ts";
import { mountShipping } from "./shipping.ts";
import { createState } from "./state.ts";

type Mode = "normal" | "slow" | "down" | "nonsense";

interface FakeOptions {
  now?: () => number;
  authNow?: () => number;
  origin?: string;
  delayMs?: number;
  mode?: Mode;
}

export function createFakeBackend(options: FakeOptions = {}) {
  const now = options.now ?? (() => Date.parse("2026-01-02T00:00:00.000Z"));
  const authNow = options.authNow ?? Date.now;
  const state = createState(now);
  const app = express();
  const limit = requestLimit(authNow);
  const delay = options.delayMs ?? 11_000;
  let mode = options.mode ?? "normal";
  app.disable("x-powered-by");
  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use(async (req, res, next) => {
    limit(req.ip ?? "unknown");
    if (mode === "down") {
      throw new FakeError(
        503,
        req.path.startsWith("/admin/auth/") ? "AUTH_UNAVAILABLE" : "INTERNAL_ERROR",
      );
    }
    if (mode === "nonsense") {
      res.json({ nonsense: true });
      return;
    }
    if (mode === "slow") await setTimeout(delay);
    next();
  });
  const register = registerRoutes(app, options.origin ?? "http://localhost:5173");
  const auth = createAuth(state, authNow);
  auth.mount(register);
  mountOrders(register, auth, now);
  mountProducts(register, auth, state);
  mountCategories(register, auth, state);
  mountShipping(register, auth);
  app.use(notFound);
  app.use(sendError);
  return {
    app,
    state,
    setMode: (value: Mode): void => {
      mode = value;
    },
  };
}
