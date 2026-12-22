import type { z } from "zod";
import { errorEnvelope } from "../../shared/api/errors.js";

interface BackendAddress {
  backendUrl: string;
  backendOrigin: string;
}

interface BackendScope {
  sessionId: string;
  storeId?: string;
}

interface BackendRequest<Schema extends z.ZodType> {
  path: string;
  schema: Schema;
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  scope?: BackendScope;
  query?: URLSearchParams;
  body?: unknown;
}

interface BackendAnswer<Body> {
  status: number;
  body: Body;
  headers: Headers;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: z.output<typeof errorEnvelope>["error"]["details"];
  readonly retryAfter?: string;

  constructor(status: number, error: z.output<typeof errorEnvelope>["error"], retryAfter?: string) {
    super(error.message);
    this.status = status;
    this.code = error.code;
    this.details = error.details;
    if (retryAfter !== undefined) this.retryAfter = retryAfter;
  }
}

export function backendError(): ApiError {
  return new ApiError(502, {
    code: "BACKEND_ERROR",
    message: "Backend request failed",
    details: null,
  });
}

function translateError(
  status: number,
  error: z.output<typeof errorEnvelope>["error"],
  headers: Headers,
): ApiError {
  switch (error.code) {
    case "ADMIN_UNAUTHENTICATED":
      return new ApiError(401, { code: "SESSION_ENDED", message: "Session ended", details: null });
    case "AUTH_UNAVAILABLE":
      return new ApiError(503, error);
    case "ADMIN_STORE_FORBIDDEN":
    case "ADMIN_ORIGIN_NOT_ALLOWED":
    case "INTERNAL_ERROR":
      return backendError();
    default:
      if (status >= 500) return backendError();
      return new ApiError(
        status,
        error,
        status === 429 ? (headers.get("Retry-After") ?? undefined) : undefined,
      );
  }
}

function requestUrl(origin: string, path: string, query: URLSearchParams | undefined): URL {
  if (!/^\/admin(?:\/[A-Za-z0-9_-]+)+$/.test(path)) throw backendError();
  const url = new URL(path, origin);
  if (query !== undefined) url.search = query.toString();
  return url;
}

function requestOptions(origin: string, request: BackendRequest<z.ZodType>): RequestInit {
  const method = request.method ?? "GET";
  const headers = new Headers({ Origin: origin });
  if (request.scope !== undefined)
    headers.set("Cookie", `admin_session=${request.scope.sessionId}`);
  if (request.scope?.storeId !== undefined) headers.set("X-Store-Id", request.scope.storeId);
  if (method !== "GET") headers.set("Content-Type", "application/json");
  return {
    method,
    headers,
    redirect: "manual",
    body: request.body === undefined ? null : JSON.stringify(request.body),
    signal: AbortSignal.timeout(10_000),
  };
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  return response.json();
}

function parsedAnswer<Schema extends z.ZodType>(
  response: Response,
  body: unknown,
  schema: Schema,
): BackendAnswer<z.output<Schema>> {
  if (response.ok) {
    return { status: response.status, body: schema.parse(body), headers: response.headers };
  }
  const { error } = errorEnvelope.parse(body);
  throw translateError(response.status, error, response.headers);
}

function canRetry(response: Response | undefined, error: unknown): boolean {
  if (response === undefined) return true;
  if (response.status >= 300 && response.status < 400) return false;
  if (!(error instanceof ApiError)) return true;
  return response.status >= 500 && error.status === 502;
}

export function createBackendClient(address: BackendAddress, fetcher: typeof fetch = fetch) {
  return async function callBackend<Schema extends z.ZodType>(
    request: BackendRequest<Schema>,
  ): Promise<BackendAnswer<z.output<Schema>>> {
    const url = requestUrl(address.backendUrl, request.path, request.query);
    const attempts = (request.method ?? "GET") === "GET" ? 2 : 1;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      let response: Response | undefined;
      try {
        response = await fetcher(url, requestOptions(address.backendOrigin, request));
        if (response.status >= 300 && response.status < 400) throw backendError();
        return parsedAnswer(response, await parseBody(response), request.schema);
      } catch (error) {
        if (attempt === attempts || !canRetry(response, error)) {
          throw error instanceof ApiError ? error : backendError();
        }
      }
    }
    throw backendError();
  };
}

export async function readList<Item>(
  read: (cursor: string | null) => Promise<{ items: Item[]; next_cursor: string | null }>,
): Promise<Item[]> {
  const items: Item[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < 40; page += 1) {
    const answer = await read(cursor);
    items.push(...answer.items);
    cursor = answer.next_cursor;
    if (cursor === null) return items;
    if (seen.has(cursor)) throw backendError();
    seen.add(cursor);
  }
  throw backendError();
}
