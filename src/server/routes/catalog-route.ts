import type { Request } from "express";
import type { z } from "zod";
import type { createBackendClient } from "../backend/client.js";
import type { SignedIn } from "./order-routes.js";
import type { Route } from "./route.js";

const methods = { get: "GET", post: "POST", patch: "PATCH", put: "PUT", delete: "DELETE" } as const;

type Config = Pick<Route, "method" | "path" | "noBody"> & {
  upstream: string | ((req: Request) => string);
  query?: (req: Request) => URLSearchParams;
  body?: z.ZodType;
  answer: z.ZodType | ((req: Request) => z.ZodType);
};

export function catalogRoute(
  backend: ReturnType<typeof createBackendClient>,
  signedIn: SignedIn,
  config: Config,
): Route {
  return {
    method: config.method,
    path: config.path,
    allowQuery: config.query !== undefined,
    ...(config.noBody === true ? { noBody: true } : {}),
    async handle(req, res) {
      const { scope } = await signedIn(req);
      const path = typeof config.upstream === "string" ? config.upstream : config.upstream(req);
      const query = config.query?.(req);
      const body = config.body?.parse(req.body);
      const answer = await backend({
        path,
        scope,
        method: methods[config.method],
        schema: typeof config.answer === "function" ? config.answer(req) : config.answer,
        ...(query === undefined ? {} : { query }),
        ...(body === undefined ? {} : { body }),
      });
      res.status(answer.status).json(answer.body);
    },
  };
}
