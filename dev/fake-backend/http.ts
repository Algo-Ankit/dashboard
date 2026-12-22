import express, { type Express, type NextFunction, type Request, type Response } from "express";
import type { IncomingMessage } from "node:http";
import { z } from "zod";

export class FakeError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, details: unknown = null) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const empty = z.strictObject({});
export const listFields = {
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(50)).optional(),
  cursor: z.string().min(1).max(256).optional(),
};
type Method = "get" | "post" | "patch" | "put" | "delete";
type Handler = (req: Request, res: Response) => void | Promise<void>;
const jsonBodies = new WeakSet<IncomingMessage>();

export function hasBody(req: Request): boolean {
  return jsonBodies.has(req);
}

export function registerRoutes(app: Express, origin: string) {
  const parser = express.json({
    limit: 65_536,
    verify(req, _res, bytes) {
      if (bytes.length > 0) jsonBodies.add(req);
    },
  });
  return (method: Method, path: string, handle: Handler) => {
    if (method === "get") {
      app.get(path, handle);
      return;
    }
    app[method](
      path,
      (req, _res, next) => {
        if (req.get("Origin") !== origin) throw new FakeError(403, "ADMIN_ORIGIN_NOT_ALLOWED");
        if (!req.get("Content-Type")?.match(/^application\/json(?:\s*;|$)/i)) {
          throw new FakeError(415, "UNSUPPORTED_MEDIA_TYPE");
        }
        next();
      },
      parser,
      handle,
    );
  };
}

export function parse<T extends z.ZodType>(
  schema: T,
  value: unknown,
  location: string,
): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issues = result.error.issues.map((issue) => ({
    path: [location, ...issue.path.map((part) => String(part))].join("."),
    message: issue.message,
  }));
  throw new FakeError(400, "VALIDATION_ERROR", { issues });
}

function errorFor(error: unknown): FakeError {
  if (error instanceof FakeError) return error;
  const status = z.object({ status: z.int() }).safeParse(error).data?.status;
  if (status === 400)
    return new FakeError(400, "VALIDATION_ERROR", {
      issues: [{ path: "body", message: "Invalid JSON" }],
    });
  if (status === 413) return new FakeError(413, "PAYLOAD_TOO_LARGE");
  if (status === 415) return new FakeError(415, "UNSUPPORTED_MEDIA_TYPE");
  return new FakeError(500, "INTERNAL_ERROR");
}

export function sendError(error: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, code, message, details } = errorFor(error);
  if (status === 429) {
    const retry = z.object({ retry_after_seconds: z.number() }).parse(details).retry_after_seconds;
    res.setHeader("Retry-After", String(retry));
  }
  res.status(status).json({ error: { code, message, details } });
}

export function notFound(): never {
  throw new FakeError(404, "ROUTE_NOT_FOUND");
}

export function fromMap<Item>(map: Map<string, Item>, id: string, code: string): Item {
  const item = map.get(id);
  if (item === undefined) throw new FakeError(404, code);
  return item;
}

export function paginate<Item>(
  items: Item[],
  query: z.output<z.ZodObject<typeof listFields>>,
  key: (item: Item) => string,
) {
  const limit = query.limit ?? 20;
  const cursorFor = (item: Item) => Buffer.from(key(item)).toString("base64url");
  const position =
    query.cursor === undefined ? -1 : items.findIndex((item) => cursorFor(item) === query.cursor);
  if (query.cursor !== undefined && position < 0) {
    throw new FakeError(400, "VALIDATION_ERROR", {
      issues: [{ path: "query.cursor", message: "Invalid cursor" }],
    });
  }
  const slice = items.slice(position + 1, position + 1 + limit);
  const last = slice.at(-1);
  return {
    items: slice,
    next_cursor: position + 1 + limit < items.length && last !== undefined ? cursorFor(last) : null,
  };
}

export type Register = ReturnType<typeof registerRoutes>;
