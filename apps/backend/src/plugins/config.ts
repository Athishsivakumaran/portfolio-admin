import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  PGSSL: z.enum(["true", "false"]).default("true"),
  AUTH_EMAIL_ENABLED: z.enum(["true", "false"]).default("true"),
  AUTH_GOOGLE_ENABLED: z.enum(["true", "false"]).default("false"),
});

export type AppConfig = z.infer<typeof envSchema> & {
  pgSsl: boolean;
  authEmailEnabled: boolean;
  authGoogleEnabled: boolean;
};

export function loadConfig(): AppConfig {
  const parsed = envSchema.parse(process.env);
  return {
    ...parsed,
    pgSsl: parsed.PGSSL === "true",
    authEmailEnabled: parsed.AUTH_EMAIL_ENABLED === "true",
    authGoogleEnabled: parsed.AUTH_GOOGLE_ENABLED === "true",
  };
}
