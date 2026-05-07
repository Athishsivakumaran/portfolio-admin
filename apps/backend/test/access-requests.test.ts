import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import Fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import { registerAccessRequestRoutes } from "../src/modules/access-requests/routes";
import { isAppError } from "../src/lib/errors";
import type { AppConfig } from "../src/plugins/config";

type AccessRequestRecord = {
  id: string;
  requested_name: string | null;
  email: string;
  phone: string | null;
  status: "open" | "reviewed";
  reviewed_at: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
};

type AuditEventRecord = {
  id: string;
  actor_user_id: string | null;
  company_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  request_id: string | null;
  metadata: Record<string, unknown>;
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

function makeDb() {
  const requests: AccessRequestRecord[] = [];
  const auditEvents: AuditEventRecord[] = [];

  return {
    requests,
    auditEvents,
    async query<T extends Record<string, unknown>>(sql: string, params: unknown[] = []) {
      if (sql.includes("select id") && sql.includes("from access_requests")) {
        const email = String(params[0] ?? "").toLowerCase();
        const row = requests.find((request) => request.email.toLowerCase() === email && request.status === "open");
        return { rows: row ? [{ id: row.id } as T] : [] };
      }

      if (sql.includes("insert into access_requests")) {
        const now = new Date().toISOString();
        const row: AccessRequestRecord = {
          id: randomUUID(),
          requested_name: (params[0] as string | null) ?? null,
          email: String(params[1]),
          phone: (params[2] as string | null) ?? null,
          status: "open",
          reviewed_at: null,
          reviewed_by: null,
          created_at: now,
          updated_at: now,
        };
        requests.push(row);
        return { rows: [row as T] };
      }

      if (sql.includes("update access_requests") && sql.includes("requested_name = coalesce")) {
        const row = requests.find((request) => request.id === params[0]);
        if (!row) return { rows: [] };
        row.requested_name = (params[1] as string | null) ?? row.requested_name;
        row.phone = (params[2] as string | null) ?? row.phone;
        row.updated_at = new Date().toISOString();
        return { rows: [row as T] };
      }

      if (sql.includes("left join user_profiles reviewer")) {
        const status = params[0] as AccessRequestRecord["status"] | undefined;
        const rows = requests
          .filter((request) => !status || request.status === status)
          .sort((a, b) => {
            if (a.status !== b.status) return a.status === "open" ? -1 : 1;
            return b.updated_at.localeCompare(a.updated_at);
          })
          .map((request) => ({
            ...request,
            reviewed_by_name: request.reviewed_by ? "Admin User" : null,
          }));
        return { rows: rows as T[] };
      }

      if (sql.includes("select count(*)::text as count from access_requests")) {
        const count = requests.filter((request) => request.status === "open").length;
        return { rows: [{ count: String(count) } as T] };
      }

      if (sql.includes("update access_requests") && sql.includes("set status = $1")) {
        const row = requests.find((request) => request.id === params[3]);
        if (!row) return { rows: [] };
        row.status = params[0] as AccessRequestRecord["status"];
        row.reviewed_at = (params[1] as string | null) ?? null;
        row.reviewed_by = (params[2] as string | null) ?? null;
        row.updated_at = new Date().toISOString();
        return { rows: [row as T] };
      }

      if (sql.includes("delete from access_requests")) {
        const index = requests.findIndex((request) => request.id === params[0]);
        if (index === -1) return { rows: [] };
        const [deleted] = requests.splice(index, 1);
        return { rows: [{ id: deleted.id } as T] };
      }

      if (sql.includes("insert into app_audit_events")) {
        const row: AuditEventRecord = {
          id: randomUUID(),
          actor_user_id: (params[0] as string | null) ?? null,
          company_id: (params[1] as string | null) ?? null,
          action: String(params[2]),
          entity_type: String(params[3]),
          entity_id: String(params[4]),
          request_id: (params[5] as string | null) ?? null,
          metadata: JSON.parse(String(params[6] ?? "{}")) as Record<string, unknown>,
        };
        auditEvents.push(row);
        return { rows: [row as T] };
      }

      throw new Error(`Unhandled query in test double: ${sql}`);
    },
  };
}

async function makeApp() {
  const app = Fastify();
  const db = makeDb();

  app.decorate("config", makeConfig());
  app.decorate("db", db as never);
  app.decorateRequest("auth", null);
  app.decorate("authenticate", async (request) => {
    request.auth = {
      userId: "admin-user-id",
      email: "admin@example.com",
      fullName: "Admin User",
      companyId: null,
      role: "admin",
      status: "active",
      accessToken: "valid-token",
    };
  });

  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: 60000,
  });
  await registerAccessRequestRoutes(app);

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

test("public access requests can be created, reviewed, and deleted by admins", async () => {
  const { app, db } = await makeApp();

  const createResponse = await app.inject({
    method: "POST",
    url: "/api/v1/access-requests",
    payload: {
      requestedName: "Priya Nair",
      email: "Priya@example.com",
      phone: "9999988888",
    },
  });

  assert.equal(createResponse.statusCode, 201);
  const createdPayload = createResponse.json() as {
    ok: true;
    data: {
      request: AccessRequestRecord;
      duplicateOpenRequest: boolean;
    };
  };
  assert.equal(createdPayload.ok, true);
  assert.equal(createdPayload.data.request.email, "priya@example.com");
  assert.equal(createdPayload.data.duplicateOpenRequest, false);
  assert.equal(db.requests.length, 1);
  assert.equal(db.auditEvents.length, 1);
  assert.equal(db.auditEvents[0]?.action, "access_request.submitted");

  const updateExistingResponse = await app.inject({
    method: "POST",
    url: "/api/v1/access-requests",
    payload: {
      email: "PRIYA@example.com",
      phone: "9000011111",
    },
  });

  assert.equal(updateExistingResponse.statusCode, 200);
  const updatedPayload = updateExistingResponse.json() as {
    ok: true;
    data: {
      request: AccessRequestRecord;
      duplicateOpenRequest: boolean;
    };
  };
  assert.equal(updatedPayload.data.request.id, createdPayload.data.request.id);
  assert.equal(updatedPayload.data.request.phone, "9000011111");
  assert.equal(updatedPayload.data.duplicateOpenRequest, true);
  assert.equal(db.requests.length, 1);
  assert.equal(db.auditEvents.length, 2);
  assert.equal(db.auditEvents[1]?.action, "access_request.follow_up_updated");

  const listResponse = await app.inject({
    method: "GET",
    url: "/api/v1/admin/access-requests",
    headers: {
      authorization: "Bearer valid-token",
    },
  });

  assert.equal(listResponse.statusCode, 200);
  const listPayload = listResponse.json() as {
    ok: true;
    data: {
      requests: Array<AccessRequestRecord & { reviewed_by_name: string | null }>;
      openCount: number;
    };
  };
  assert.equal(listPayload.data.openCount, 1);
  assert.equal(listPayload.data.requests[0]?.email, "priya@example.com");

  const reviewResponse = await app.inject({
    method: "PATCH",
    url: `/api/v1/admin/access-requests/${createdPayload.data.request.id}`,
    headers: {
      authorization: "Bearer valid-token",
    },
    payload: {
      status: "reviewed",
    },
  });

  assert.equal(reviewResponse.statusCode, 200);
  const reviewPayload = reviewResponse.json() as {
    ok: true;
    data: AccessRequestRecord;
  };
  assert.equal(reviewPayload.data.status, "reviewed");
  assert.equal(reviewPayload.data.reviewed_by, "admin-user-id");
  assert.equal(db.auditEvents.length, 3);
  assert.equal(db.auditEvents[2]?.action, "access_request.review_updated");

  const deleteResponse = await app.inject({
    method: "DELETE",
    url: `/api/v1/admin/access-requests/${createdPayload.data.request.id}`,
    headers: {
      authorization: "Bearer valid-token",
    },
  });

  assert.equal(deleteResponse.statusCode, 200);
  assert.equal(db.requests.length, 0);
  assert.equal(db.auditEvents.length, 4);
  assert.equal(db.auditEvents[3]?.action, "access_request.deleted");

  await app.close();
});
