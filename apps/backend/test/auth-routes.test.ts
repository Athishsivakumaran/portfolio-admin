import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import type { AppConfig } from "../src/plugins/config";
import { registerAuthRoutes } from "../src/modules/auth/routes";

function makeConfig(overrides?: Partial<AppConfig>): AppConfig {
  return {
    NODE_ENV: "test",
    HOST: "127.0.0.1",
    PORT: 4000,
    LOG_LEVEL: "silent",
    APP_URL: "http://localhost:3000",
    CORS_ORIGIN: "http://localhost:3000",
    TRUST_PROXY: "false",
    RATE_LIMIT_MAX: 300,
    RATE_LIMIT_WINDOW_MS: 60000,
    AUTH_ROUTE_RATE_LIMIT_MAX: 60,
    AUTH_ROUTE_RATE_LIMIT_WINDOW_MS: 60000,
    ACCESS_REQUEST_RATE_LIMIT_MAX: 3,
    ACCESS_REQUEST_RATE_LIMIT_WINDOW_MS: 3600000,
    ADMIN_ACCESS_REQUEST_RATE_LIMIT_MAX: 30,
    ADMIN_ACCESS_REQUEST_RATE_LIMIT_WINDOW_MS: 60000,
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
    DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/postgres",
    PGSSL: "false",
    pgSsl: false,
    AUTH_EMAIL_ENABLED: "true",
    AUTH_GOOGLE_ENABLED: "false",
    authEmailEnabled: true,
    authGoogleEnabled: false,
    trustProxy: false,
    ...overrides,
  };
}

test("auth providers route reflects backend auth configuration", async () => {
  const app = Fastify();
  app.decorate("config", makeConfig({
    AUTH_GOOGLE_ENABLED: "true",
    authGoogleEnabled: true,
  }));
  app.decorate("authenticate", async () => undefined);

  await registerAuthRoutes(app);

  const response = await app.inject({
    method: "GET",
    url: "/api/v1/auth/providers",
  });
  const payload = response.json() as {
    ok: boolean;
    data: { email: boolean; google: boolean };
    meta: { requestId: string };
  };

  assert.equal(response.statusCode, 200);
  assert.deepEqual(payload, {
    ok: true,
    data: {
      email: true,
      google: true,
    },
    meta: {
      requestId: payload.meta.requestId,
    },
  });

  await app.close();
});
