import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  ENABLE_PREVIEW: z.enum(["0", "1"]).default("0"),
});

export interface ServerConfig {
  port: number;
  previewEnabled: boolean;
  production: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const parsed = envSchema.parse(env);
  const production = parsed.NODE_ENV === "production";
  return {
    port: parsed.PORT,
    production,
    previewEnabled: parsed.ENABLE_PREVIEW === "1" && !production,
  };
}
