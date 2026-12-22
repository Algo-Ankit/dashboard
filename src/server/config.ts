import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  ENABLE_PREVIEW: z.enum(["0", "1"]).default("0"),
  BACKEND_URL: z.url().optional(),
  BACKEND_ORIGIN: z.url().optional(),
  PUBLIC_ORIGIN: z.url().optional(),
  STOREFRONT_URL_TEMPLATE: z.string().includes("{slug}").optional(),
  TRUST_PROXY_HOPS: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().int().nonnegative().optional(),
  ),
});

export interface ServerConfig {
  port: number;
  previewEnabled: boolean;
  production: boolean;
  backendUrl: string;
  backendOrigin: string;
  publicOrigin: string;
  storefrontUrlTemplate: string | null;
  trustProxyHops: number;
}

function address(
  name: string,
  value: string | undefined,
  local: string,
  production: boolean,
): string {
  if (value === undefined) {
    if (production) throw new Error(`${name} is required in production`);
    return local;
  }
  const url = new URL(value);
  if (url.protocol !== "https:" && (production || url.protocol !== "http:")) {
    throw new Error(`${name} requires a valid HTTP(S) origin`);
  }
  if (value !== url.origin && value !== `${url.origin}/`) {
    throw new Error(`${name} requires an origin without credentials, path or query`);
  }
  return url.origin;
}

function proxyHops(value: number | undefined, production: boolean): number {
  if (value === undefined && production) {
    throw new Error("TRUST_PROXY_HOPS is required in production");
  }
  return value ?? 0;
}

export function loadConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const parsed = envSchema.parse(env);
  const production = parsed.NODE_ENV === "production";
  const storefrontUrlTemplate = parsed.STOREFRONT_URL_TEMPLATE ?? null;
  storefrontUrl(storefrontUrlTemplate, "sample-store");
  return {
    port: parsed.PORT,
    production,
    previewEnabled: parsed.ENABLE_PREVIEW === "1" && !production,
    backendUrl: address("BACKEND_URL", parsed.BACKEND_URL, "http://localhost:4100", production),
    backendOrigin: address(
      "BACKEND_ORIGIN",
      parsed.BACKEND_ORIGIN,
      "http://localhost:5173",
      production,
    ),
    publicOrigin: address(
      "PUBLIC_ORIGIN",
      parsed.PUBLIC_ORIGIN,
      "http://localhost:5173",
      production,
    ),
    storefrontUrlTemplate,
    trustProxyHops: proxyHops(parsed.TRUST_PROXY_HOPS, production),
  };
}

export function storefrontUrl(template: string | null, slug: string): string | null {
  if (template === null) return null;
  const url = URL.parse(template.replaceAll("{slug}", slug));
  if (url === null || url.protocol !== "https:" || url.username || url.password) {
    throw new Error("STOREFRONT_URL_TEMPLATE requires an HTTPS URL without credentials");
  }
  return url.href.replace(/\/$/, "");
}
