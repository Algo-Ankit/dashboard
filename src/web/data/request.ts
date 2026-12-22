import type { z } from "zod";
import { errorEnvelope } from "../../shared/api/errors.js";

export class ApiFailure extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

interface Options<T extends z.ZodType> {
  schema: T;
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
}

async function send(
  path: string,
  method: string,
  body: unknown,
  signal: AbortSignal,
): Promise<Response> {
  const init: RequestInit = { method, credentials: "same-origin", signal };
  if (method !== "GET") {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body ?? {});
  }
  try {
    return await fetch(`/api/dashboard${path}`, init);
  } catch {
    throw new ApiFailure("UNREACHABLE");
  }
}

const GIVE_UP_AFTER = 30_000;

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  try {
    return await response.json();
  } catch {
    throw new ApiFailure("BACKEND_ERROR");
  }
}

export async function request<T extends z.ZodType>(
  path: string,
  { schema, method = "GET", body }: Options<T>,
): Promise<z.output<T>> {
  const giveUp = new AbortController();
  const timer = setTimeout(() => {
    giveUp.abort();
  }, GIVE_UP_AFTER);
  try {
    const response = await send(path, method, body, giveUp.signal);
    const answer = await readBody(response);
    if (!response.ok) {
      const error = errorEnvelope.safeParse(answer);
      throw new ApiFailure(error.success ? error.data.error.code : "BACKEND_ERROR");
    }
    const parsed = schema.safeParse(answer);
    if (!parsed.success) throw new ApiFailure("BACKEND_ERROR");
    return parsed.data;
  } finally {
    clearTimeout(timer);
  }
}

export function failureCode(error: unknown): string {
  return error instanceof ApiFailure ? error.code : "BACKEND_ERROR";
}
