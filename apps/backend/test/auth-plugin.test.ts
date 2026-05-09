import assert from "node:assert/strict";
import test from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import type { AppConfig } from "../src/plugins/config";
import { registerAuthRoutes } from "../src/modules/auth/routes";
import { isAppError } from "../src/lib/errors";
import { registerAuth } from "../src/plugins/auth";

type ProfileStatus = "invited" | "active" | "disabled";

type ProfileRecord = {
  id?: string;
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

function makeDb(profile: ProfileRecord | null, profileId = "user-123") {
  const updates: Array<{ id: string; sql: string; params: unknown[] }> = [];
  const profileRow = profile ? { ...profile, id: profile.id ?? profileId } : null;

  return {
    updates,
    async query(sql: string, params: unknown[]) {
      const normalizedSql = sql.replace(/\s+/g, " ").trim().toLowerCase();

      if (normalizedSql.startsWith("select") && normalizedSql.includes("where id = $1")) {
        return {
          rows: profileRow && profileRow.id === params[0] ? [profileRow] : [],
        };
      }

      if (normalizedSql.startsWith("select") && normalizedSql.includes("where lower(email) = $1")) {
        const email = typeof params[0] === "string" ? params[0] : "";
        return {
          rows: profileRow?.email?.toLowerCase() === email ? [profileRow] : [],
        };
      }

      if (normalizedSql.startsWith("update user_profiles")) {
        updates.push({ id: params[0] as string, sql, params });
        return { rows: [], rowCount: 1 };
      }

      throw new Error(`Unexpected query: ${sql}`);
    },
  };
}

async function makeApp(
  profile: ProfileRecord | null,
  options: { authUserId?: string; authEmailConfirmed?: boolean; profileId?: string } = {},
) {
  const app = Fastify();
  const db = makeDb(profile, options.profileId);
  const authUserId = options.authUserId ?? "user-123";
  const authEmailConfirmed = options.authEmailConfirmed ?? true;

  app.decorate("config", makeConfig());
  app.decorate("db", db as FastifyInstance["db"]);
  app.decorate("supabaseAuth", {
    auth: {
      async getUser(token: string) {
        assert.equal(token, "valid-token");
        return {
          data: {
            user: {
              id: authUserId,
              email: "user@example.com",
              email_confirmed_at: authEmailConfirmed ? "2026-05-09T00:00:00.000Z" : null,
              user_metadata: { full_name: "Example User" },
            },
          },
          error: null,
        };
      },
    },
  } as FastifyInstance["supabaseAuth"]);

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

  return { app, db };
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
  const { app, db } = await makeApp({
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
  assert.equal(db.updates.length, 1);
  assert.equal(db.updates[0]?.id, "user-123");
  assert.match(db.updates[0]?.sql ?? "", /status = 'active'/);
  assert.ok(typeof db.updates[0]?.params[1] === "string");

  await app.close();
});

test("verified Google users can be authorized by provisioned email", async () => {
  const { app, db } = await makeApp(
    {
      company_id: null,
      role: "admin",
      full_name: "Google Admin",
      email: "user@example.com",
      status: "active",
    },
    {
      authUserId: "google-user-456",
      profileId: "invited-user-123",
    },
  );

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
      email: string;
      role: string;
      status: string;
    };
  };

  assert.equal(response.statusCode, 200);
  assert.equal(payload.ok, true);
  assert.equal(payload.data.userId, "invited-user-123");
  assert.equal(payload.data.email, "user@example.com");
  assert.equal(payload.data.role, "admin");
  assert.equal(payload.data.status, "active");
  assert.equal(db.updates[0]?.id, "invited-user-123");

  await app.close();
});

test("unconfirmed emails are not authorized by email fallback", async () => {
  const { app } = await makeApp(
    {
      company_id: null,
      role: "admin",
      full_name: "Unconfirmed Admin",
      email: "user@example.com",
      status: "active",
    },
    {
      authUserId: "different-user-456",
      authEmailConfirmed: false,
      profileId: "invited-user-123",
    },
  );

  const response = await app.inject({
    method: "GET",
    url: "/api/v1/auth/me",
    headers: {
      authorization: "Bearer valid-token",
    },
  });

  const payload = response.json() as {
    ok: false;
    error: { code: string };
  };

  assert.equal(response.statusCode, 403);
  assert.equal(payload.ok, false);
  assert.equal(payload.error.code, "ACCOUNT_NOT_PROVISIONED");

  await app.close();
});
