import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  ENABLE_PREVIEW: z.enum(["0", "1"]).default("0"),
  BACKEND_URL: z.url().optional(),
  BACKEND_ORIGIN: z.url().optional(),
  PUBLIC_ORIGIN: z.url().optional(),
  STOREFRONT_URL_TEMPLATE: z.string().includes("{slug}").optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),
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

export function loadConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const parsed = envSchema.parse(env);
  const production = parsed.NODE_ENV === "production";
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
    storefrontUrlTemplate: parsed.STOREFRONT_URL_TEMPLATE ?? null,
    trustProxyHops: parsed.TRUST_PROXY_HOPS,
  };
}
