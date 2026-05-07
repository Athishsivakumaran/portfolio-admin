import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import type { AppConfig } from "../src/plugins/config";
import { registerAuditRoutes } from "../src/modules/audit/routes";
import { isAppError } from "../src/lib/errors";

const COMPANY_ID = "11111111-1111-4111-8111-111111111111";

type AuditRow = {
  id: string;
  occurred_at: string;
  actor_user_id: string | null;
  company_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  request_id: string | null;
  metadata: Record<string, unknown>;
  actor_name: string | null;
  actor_email: string | null;
};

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
    AUTH_EMAIL_ENABLED: "true",
    AUTH_GOOGLE_ENABLED: "false",
    pgSsl: false,
    authEmailEnabled: true,
    authGoogleEnabled: false,
    trustProxy: false,
    ...overrides,
  };
}

function makeDb(rows: AuditRow[]) {
  return {
    async query<T extends Record<string, unknown>>(_sql: string, params: unknown[]) {
      const companyId = (params[0] as string | null) ?? null;
      const limit = Number(params[1] ?? 50);
      const filtered = rows
        .filter((row) => !companyId || row.company_id === companyId)
        .slice(0, limit);
      return { rows: filtered as T[] };
    },
  };
}

async function makeApp(role: "admin" | "owner" | "viewer", companyId: string | null) {
  const app = Fastify();
  app.decorate("config", makeConfig());
  app.decorate("db", makeDb([
    {
      id: "audit-1",
      occurred_at: new Date().toISOString(),
      actor_user_id: "actor-1",
      company_id: COMPANY_ID,
      action: "company_user.updated",
      entity_type: "user_profile",
      entity_id: "user-1",
      request_id: "req-1",
      metadata: { role: "accountant" },
      actor_name: "Owner User",
      actor_email: "owner@example.com",
    },
  ]) as never);
  app.decorateRequest("auth", null);
  app.decorate("authenticate", async (request) => {
    request.auth = {
      userId: "auth-user-id",
      email: "user@example.com",
      fullName: "User Name",
      companyId,
      role,
      status: "active",
      accessToken: "valid-token",
    };
  });

  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: 60000,
  });
  await registerAuditRoutes(app);

  app.setErrorHandler((error, request, reply) => {
    if (isAppError(error)) {
      return reply.status(error.statusCode).send({
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          requestId: request.id,
        },
      });
    }

    return reply.status(500).send({
      ok: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: error instanceof Error ? error.message : "Unknown server error",
        requestId: request.id,
      },
    });
  });

  return app;
}

test("owners can read only their own company audit events", async () => {
  const app = await makeApp("owner", COMPANY_ID);

  const response = await app.inject({
    method: "GET",
    url: `/api/v1/audit-events?companyId=${COMPANY_ID}`,
    headers: {
      authorization: "Bearer valid-token",
    },
  });

  const payload = response.json() as {
    ok: true;
    data: Array<{ companyId: string | null; action: string }>;
  };

  assert.equal(response.statusCode, 200);
  assert.equal(payload.data.length, 1);
  assert.equal(payload.data[0]?.companyId, COMPANY_ID);

  await app.close();
});

test("viewers are blocked from reading the audit log", async () => {
  const app = await makeApp("viewer", COMPANY_ID);

  const response = await app.inject({
    method: "GET",
    url: `/api/v1/audit-events?companyId=${COMPANY_ID}`,
    headers: {
      authorization: "Bearer valid-token",
    },
  });

  const payload = response.json() as {
    ok: false;
    error: { code: string };
  };

  assert.equal(response.statusCode, 403);
  assert.equal(payload.error.code, "FORBIDDEN");

  await app.close();
});
