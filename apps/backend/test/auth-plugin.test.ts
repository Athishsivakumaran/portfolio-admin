import assert from "node:assert/strict";
import test from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import type { AppConfig } from "../src/plugins/config";
import { registerAuthRoutes } from "../src/modules/auth/routes";
import { isAppError } from "../src/lib/errors";
import { registerAuth } from "../src/plugins/auth";

type ProfileStatus = "invited" | "active" | "disabled";

type ProfileRecord = {
  company_id: string | null;
  role: "owner" | "accountant" | "viewer" | "admin";
  full_name: string | null;
  email: string | null;
  status: ProfileStatus;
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
    pgSsl: false,
    AUTH_EMAIL_ENABLED: "true",
    AUTH_GOOGLE_ENABLED: "false",
    authEmailEnabled: true,
    authGoogleEnabled: false,
    trustProxy: false,
    ...overrides,
  };
}

function makeSupabaseAdmin(profile: ProfileRecord | null) {
  const updates: Array<{ id: string; values: Record<string, unknown> }> = [];

  return {
    updates,
    from(table: string) {
      assert.equal(table, "user_profiles");

      return {
        select(_columns: string) {
          return {
            eq(_column: string, _value: string) {
              return {
                maybeSingle: async () => ({
                  data: profile,
                  error: null,
                }),
              };
            },
          };
        },
        update(values: Record<string, unknown>) {
          return {
            async eq(_column: string, value: string) {
              updates.push({ id: value, values });
              return {
                data: null,
                error: null,
              };
            },
          };
        },
      };
    },
  };
}

async function makeApp(profile: ProfileRecord | null) {
  const app = Fastify();
  const supabaseAdmin = makeSupabaseAdmin(profile);

  app.decorate("config", makeConfig());
  app.decorate("supabaseAuth", {
    auth: {
      async getUser(token: string) {
        assert.equal(token, "valid-token");
        return {
          data: {
            user: {
              id: "user-123",
              email: "user@example.com",
              user_metadata: { full_name: "Example User" },
            },
          },
          error: null,
        };
      },
    },
  } as FastifyInstance["supabaseAuth"]);
  app.decorate("supabaseAdmin", supabaseAdmin as FastifyInstance["supabaseAdmin"]);

  await registerAuth(app);
  await registerAuthRoutes(app);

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

  return { app, supabaseAdmin };
}

test("authenticated but unprovisioned users are rejected", async () => {
  const { app } = await makeApp(null);

  const response = await app.inject({
    method: "GET",
    url: "/api/v1/auth/me",
    headers: {
      authorization: "Bearer valid-token",
    },
  });

  const payload = response.json() as {
    ok: false;
    error: { code: string; message: string };
  };

  assert.equal(response.statusCode, 403);
  assert.equal(payload.ok, false);
  assert.equal(payload.error.code, "ACCOUNT_NOT_PROVISIONED");

  await app.close();
});

test("disabled users are blocked before domain access", async () => {
  const { app } = await makeApp({
    company_id: "company-1",
    role: "viewer",
    full_name: "Blocked User",
    email: "user@example.com",
    status: "disabled",
  });

  const response = await app.inject({
    method: "GET",
    url: "/api/v1/auth/me",
    headers: {
      authorization: "Bearer valid-token",
    },
  });

  const payload = response.json() as {
    ok: false;
    error: { code: string; message: string };
  };

  assert.equal(response.statusCode, 403);
  assert.equal(payload.error.code, "ACCOUNT_DISABLED");

  await app.close();
});

test("invited users are activated on first authenticated request", async () => {
  const { app, supabaseAdmin } = await makeApp({
    company_id: "company-1",
    role: "accountant",
    full_name: "Invited User",
    email: "user@example.com",
    status: "invited",
  });

  const response = await app.inject({
    method: "GET",
    url: "/api/v1/auth/me",
    headers: {
      authorization: "Bearer valid-token",
    },
  });

  const payload = response.json() as {
    ok: true;
    data: {
      userId: string;
      role: string;
      status: string;
      companyId: string | null;
    };
  };

  assert.equal(response.statusCode, 200);
  assert.equal(payload.ok, true);
  assert.equal(payload.data.userId, "user-123");
  assert.equal(payload.data.companyId, "company-1");
  assert.equal(payload.data.role, "accountant");
  assert.equal(payload.data.status, "active");
  assert.equal(supabaseAdmin.updates.length, 1);
  assert.equal(supabaseAdmin.updates[0]?.id, "user-123");
  assert.equal(supabaseAdmin.updates[0]?.values.status, "active");
  assert.ok(typeof supabaseAdmin.updates[0]?.values.activated_at === "string");
  assert.ok(typeof supabaseAdmin.updates[0]?.values.last_login_at === "string");

  await app.close();
});
