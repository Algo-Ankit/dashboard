import express, { type Request, type RequestHandler, type Response, type Router } from "express";
import { z } from "zod";
import { signInBody } from "../../shared/api/session.js";
import { ApiError, createBackendClient } from "../backend/client.js";
import { productRoutes } from "./product-routes.js";
import { createDetailMemory } from "../backend/detail-memory.js";
import { createOrderReader } from "../backend/orders.js";
import type { ServerConfig } from "../config.js";
import { createSignInLimiter } from "../session/limit.js";
import { browserToken, createSessions, requireToken } from "../session/session.js";
import { orderRoutes, type SignedIn } from "./order-routes.js";
import type { Route } from "./route.js";
import { categoryRoutes } from "./category-routes.js";
import { shippingChargeRoutes } from "./shipping-charge.js";
import { stockRoute } from "./stock.js";

interface Dependencies {
  detailMemory?: ReturnType<typeof createDetailMemory>;
  fetcher?: typeof fetch;
  now?: () => number;
  log?: (line: string) => void;
}

const jsonBodies = new WeakSet();
const parseJson = express.json({
  limit: 65_536,
  verify(req, _res, bytes) {
    if (bytes.length > 0) jsonBodies.add(req);
  },
});
const empty = z.strictObject({});

function failure(status: number, code: string, message: string): ApiError {
  return new ApiError(status, { code, message, details: null });
}

function writeGuards(origin: string): RequestHandler {
  return (req, _res, next) => {
    if (req.get("Origin") !== origin) {
      next(failure(403, "ORIGIN_NOT_ALLOWED", "Origin is not allowed"));
      return;
    }
    if (!req.get("Content-Type")?.match(/^application\/json(?:\s*;|$)/i)) {
      next(failure(415, "UNSUPPORTED_MEDIA_TYPE", "JSON is required"));
      return;
    }
    next();
  };
}

function writeError(
  error: unknown,
  _req: Request,
  res: Response,
  next: express.NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }
  const failure = normaliseError(error);
  if (failure.status === 500) {
    res.locals["error"] = error instanceof Error ? error.constructor.name : typeof error;
  }
  if (failure.retryAfter !== undefined) res.setHeader("Retry-After", failure.retryAfter);
  res
    .status(failure.status)
    .json({ error: { code: failure.code, message: failure.message, details: failure.details } });
}

function normaliseError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof z.ZodError) return failure(400, "VALIDATION_ERROR", "Invalid request");
  const match = z.object({ status: z.number() }).safeParse(error).data;
  if (match?.status === 413) return failure(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  if (match?.status === 415) return failure(415, "UNSUPPORTED_MEDIA_TYPE", "JSON is required");
  if (match?.status === 400) return failure(400, "VALIDATION_ERROR", "Invalid request");
  return failure(500, "INTERNAL_ERROR", "Request failed");
}

function missing(): ApiError {
  return failure(404, "ROUTE_NOT_FOUND", "Route not found");
}

function ownPath(path: string): boolean {
  return !/(?:%|\\|\/\.{1,2}(?:\/|$))/.test(path);
}

function recordRoute(route: Route): RequestHandler {
  return (req, res, next) => {
    if (req.method !== route.method.toUpperCase()) {
      next(missing());
      return;
    }
    res.locals["route"] = route.path;
    next();
  };
}

function mount(router: Router, routes: Route[], origin: string): void {
  for (const route of routes) {
    const guards = route.method === "get" ? [] : [writeGuards(origin), parseJson];
    router[route.method](route.path, recordRoute(route), ...guards, async (req, res) => {
      if (route.allowQuery !== true) empty.parse(req.query);
      if (route.noBody === true && jsonBodies.has(req)) {
        throw failure(400, "VALIDATION_ERROR", "Invalid request");
      }
      await route.handle(req, res);
    });
  }
}

function audit(log: (line: string) => void): RequestHandler {
  return (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    const began = performance.now();
    res.on("finish", () => {
      log(
        JSON.stringify({
          method: req.method,
          route: z.string().safeParse(res.locals["route"]).data ?? null,
          status: res.statusCode,
          error: z.string().safeParse(res.locals["error"]).data,
          time_ms: Math.round(performance.now() - began),
        }),
      );
    });
    next(ownPath(req.path) ? undefined : missing());
  };
}

function stdout(line: string): void {
  process.stdout.write(`${line}\n`);
}

function dashboard(config: ServerConfig, dependencies: Dependencies) {
  const { now = Date.now, fetcher = fetch } = dependencies;
  const backend = createBackendClient(config, fetcher);
  const orders = createOrderReader(backend);
  const sessions = createSessions(backend, now, config.storefrontUrlTemplate);
  const checkSignIn = createSignInLimiter(now);
  const cookie = config.production ? "__Host-dashboard" : "dashboard";
  const cookieOptions = {
    httpOnly: true,
    secure: config.production,
    sameSite: "lax",
    path: "/",
  } as const;
  const token = (req: Request) => browserToken(req.get("Cookie"), cookie);
  const signedIn: SignedIn = async (req) => {
    const sessionId = requireToken(token(req));
    const { store, adminId } = await sessions.tenant(sessionId);
    return { scope: { sessionId, storeId: store.id }, adminId };
  };
  const memory = dependencies.detailMemory ?? createDetailMemory();
  const routes: Route[] = [
    {
      method: "post",
      path: "/session",
      async handle(req, res) {
        checkSignIn(req.ip ?? req.socket.remoteAddress ?? "unknown");
        const result = await sessions.login(signInBody.parse(req.body));
        res.cookie(cookie, result.sessionId, cookieOptions).status(200).json(result.body);
      },
    },
    {
      method: "get",
      path: "/session",
      async handle(req, res) {
        res.json(sessions.answer(await sessions.tenant(requireToken(token(req)))));
      },
    },
    {
      method: "delete",
      path: "/session",
      async handle(req, res) {
        empty.parse(req.body ?? {});
        const sessionId = token(req);
        if (sessionId !== undefined) await sessions.logout(sessionId);
        res.clearCookie(cookie, cookieOptions).status(204).end();
      },
    },
    ...orderRoutes({ reader: orders, memory, now }, signedIn),
    ...shippingChargeRoutes(backend, signedIn),
    ...productRoutes(backend, signedIn),
    ...categoryRoutes(backend, signedIn),
    stockRoute(backend, signedIn),
  ];
  return { routes, token, forget: sessions.forget };
}

export function createDashboardRoutes(config: ServerConfig, dependencies: Dependencies): Router {
  const router = express.Router({ caseSensitive: true, strict: true });
  router.use(audit(dependencies.log ?? stdout));
  const { routes, token, forget } = dashboard(config, dependencies);
  mount(router, routes, config.publicOrigin);
  router.use((_req, _res, next) => {
    next(missing());
  });
  const invalidateSession: express.ErrorRequestHandler = (error: unknown, req, res, next) => {
    const sessionId = token(req);
    if (sessionId !== undefined && error instanceof ApiError && error.code === "SESSION_ENDED") {
      forget(sessionId);
    }
    writeError(error, req, res, next);
  };
  router.use(invalidateSession);
  return router;
}
