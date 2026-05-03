import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import Fastify from "fastify";
import { registerAccessRequestRoutes } from "../src/modules/access-requests/routes";
import { isAppError } from "../src/lib/errors";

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

function makeDb() {
  const requests: AccessRequestRecord[] = [];

  return {
    requests,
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

      throw new Error(`Unhandled query in test double: ${sql}`);
    },
  };
}

async function makeApp() {
  const app = Fastify();
  const db = makeDb();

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
    data: AccessRequestRecord;
  };
  assert.equal(createdPayload.ok, true);
  assert.equal(createdPayload.data.email, "priya@example.com");
  assert.equal(db.requests.length, 1);

  const updateExistingResponse = await app.inject({
    method: "POST",
    url: "/api/v1/access-requests",
    payload: {
      email: "PRIYA@example.com",
      phone: "9000011111",
    },
  });

  assert.equal(updateExistingResponse.statusCode, 201);
  const updatedPayload = updateExistingResponse.json() as {
    ok: true;
    data: AccessRequestRecord;
  };
  assert.equal(updatedPayload.data.id, createdPayload.data.id);
  assert.equal(updatedPayload.data.phone, "9000011111");
  assert.equal(db.requests.length, 1);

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
    url: `/api/v1/admin/access-requests/${createdPayload.data.id}`,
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

  const deleteResponse = await app.inject({
    method: "DELETE",
    url: `/api/v1/admin/access-requests/${createdPayload.data.id}`,
    headers: {
      authorization: "Bearer valid-token",
    },
  });

  assert.equal(deleteResponse.statusCode, 200);
  assert.equal(db.requests.length, 0);

  await app.close();
});
