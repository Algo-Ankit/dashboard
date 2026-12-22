import { z } from "zod";
import type { errorEnvelope } from "../../shared/api/errors.js";

type UpstreamError = z.output<typeof errorEnvelope>["error"];

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: UpstreamError["details"];
  readonly retryAfter?: string;

  constructor(status: number, error: UpstreamError, retryAfter?: string) {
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

const forwarded: Record<number, readonly string[]> = {
  400: ["VALIDATION_ERROR"],
  401: ["INVALID_CREDENTIALS"],
  404: [
    "ROUTE_NOT_FOUND",
    "ORDER_NOT_FOUND",
    "PRODUCT_NOT_FOUND",
    "VARIANT_NOT_FOUND",
    "CATEGORY_NOT_FOUND",
    "LEDGER_ENTRY_NOT_FOUND",
    "REFUND_ISSUE_NOT_FOUND",
  ],
  409: [
    "VERSION_CONFLICT",
    "INVALID_TRANSITION",
    "STORE_NOT_ACTIVE",
    "PRODUCT_ARCHIVED",
    "SKU_TAKEN",
    "SLUG_TAKEN",
    "OPTION_IN_USE",
    "VARIANT_LIMIT_EXCEEDED",
    "STOCK_BELOW_RESERVED",
    "CATEGORY_CYCLE",
    "CATEGORY_DEPTH_EXCEEDED",
    "CATEGORY_TOO_LARGE",
    "ALREADY_UNDONE",
    "REFUND_ALREADY_RESOLVED",
  ],
  413: ["PAYLOAD_TOO_LARGE"],
  415: ["UNSUPPORTED_MEDIA_TYPE"],
  422: ["NOT_PUBLISHABLE", "NOT_REVERSIBLE"],
  429: ["RATE_LIMITED"],
  503: ["AUTH_UNAVAILABLE"],
};

const count = z.int().min(0);
const state = z.string().regex(/^[a-z_]{1,40}$/);
const name = z.string().regex(/^[A-Za-z0-9._/-]{1,220}$/);
const maximum = z.object({ max: count });
const issue = z
  .object({ path: z.string().regex(/^[A-Za-z0-9_.[\]-]{1,100}$/) })
  .transform(({ path }) => ({ path, message: "Invalid value" }));
const issues = z
  .array(z.unknown())
  .max(100)
  .transform((entries) =>
    entries.flatMap((entry) => {
      const readable = issue.safeParse(entry);
      return readable.success ? [readable.data] : [];
    }),
  );

const documented: Record<string, z.ZodType<UpstreamError["details"]>> = {
  VALIDATION_ERROR: z.object({ issues }),
  RATE_LIMITED: z.object({ retry_after_seconds: count }),
  VERSION_CONFLICT: z.object({ current_version: count }),
  INVALID_TRANSITION: z.object({
    status: state,
    fulfillment_status: state,
    payment_status: state,
    version: count,
  }),
  SKU_TAKEN: z.object({ sku: name }),
  SLUG_TAKEN: z.object({ slug: name }),
  OPTION_IN_USE: z.object({ variant_id: name, option: name, value: z.string().max(100) }),
  STOCK_BELOW_RESERVED: z.object({ on_hand: count, reserved: count }),
  VARIANT_LIMIT_EXCEEDED: maximum,
  CATEGORY_DEPTH_EXCEEDED: maximum,
  CATEGORY_TOO_LARGE: maximum,
};

function retryAfterOf(status: number, headers: Headers): string | undefined {
  const value = headers.get("Retry-After");
  return status === 429 && value !== null && /^\d{1,6}$/.test(value) ? value : undefined;
}

export function translateError(status: number, error: UpstreamError, headers: Headers): ApiError {
  if (status === 401 && error.code === "ADMIN_UNAUTHENTICATED") {
    return new ApiError(401, { code: "SESSION_ENDED", message: "Session ended", details: null });
  }
  if (forwarded[status]?.includes(error.code) !== true) return backendError();
  const details = documented[error.code]?.safeParse(error.details).data ?? null;
  return new ApiError(
    status,
    { code: error.code, message: "Request failed", details },
    retryAfterOf(status, headers),
  );
}
