import {
  adminAccessRequestUpdateSchema,
  publicAccessRequestCreateSchema,
} from "@profitkeeper/shared";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireAdmin } from "../../lib/authz";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";

const accessRequestListQuerySchema = z.object({
  status: z.enum(["open", "reviewed"]).optional(),
});

function mapAccessRequestRow(row: Record<string, unknown>) {
  return {
    id: row.id as string,
    requested_name: (row.requested_name as string | null) ?? null,
    email: row.email as string,
    phone: (row.phone as string | null) ?? null,
    status: row.status as "open" | "reviewed",
    reviewed_at: (row.reviewed_at as string | null) ?? null,
    reviewed_by: (row.reviewed_by as string | null) ?? null,
    reviewed_by_name: (row.reviewed_by_name as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

export async function registerAccessRequestRoutes(app: FastifyInstance) {
  app.post("/api/v1/access-requests", async (request, reply) => {
    const body = publicAccessRequestCreateSchema.parse(request.body);
    const normalizedEmail = body.email.trim().toLowerCase();
    const requestedName = body.requestedName?.trim() || null;
    const phone = body.phone?.trim() || null;

    const existing = await app.db.query<{ id: string }>(
      `
        select id
        from access_requests
        where lower(email) = lower($1)
          and status = 'open'
        order by updated_at desc
        limit 1
      `,
      [normalizedEmail],
    );

    let result;
    if (existing.rows[0]?.id) {
      result = await app.db.query(
        `
          update access_requests
             set requested_name = coalesce($2, requested_name),
                 phone = coalesce($3, phone),
                 updated_at = now()
           where id = $1
         returning *
        `,
        [existing.rows[0].id, requestedName, phone],
      );
    } else {
      result = await app.db.query(
        `
          insert into access_requests (requested_name, email, phone)
          values ($1, $2, $3)
          returning *
        `,
        [requestedName, normalizedEmail, phone],
      );
    }

    return ok(request, reply, mapAccessRequestRow(result.rows[0] as Record<string, unknown>), 201);
  });

  app.get("/api/v1/admin/access-requests", { onRequest: [app.authenticate] }, async (request, reply) => {
    requireAdmin(request);
    const query = accessRequestListQuerySchema.parse(request.query);
    const params: Array<string> = [];
    const where = query.status
      ? (() => {
          params.push(query.status);
          return `where ar.status = $${params.length}`;
        })()
      : "";

    const result = await app.db.query(
      `
        select
          ar.*,
          reviewer.full_name as reviewed_by_name
        from access_requests ar
        left join user_profiles reviewer on reviewer.id = ar.reviewed_by
        ${where}
        order by
          case when ar.status = 'open' then 0 else 1 end,
          ar.updated_at desc
      `,
      params,
    );

    const openCountResult = await app.db.query<{ count: string }>(
      `select count(*)::text as count from access_requests where status = 'open'`,
    );

    return ok(request, reply, {
      requests: result.rows.map((row) => mapAccessRequestRow(row as Record<string, unknown>)),
      openCount: Number(openCountResult.rows[0]?.count ?? 0),
    });
  });

  app.patch("/api/v1/admin/access-requests/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAdmin(request);
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = adminAccessRequestUpdateSchema.parse(request.body);

    const payload =
      body.status === "reviewed"
        ? [body.status, new Date().toISOString(), auth.userId, params.id]
        : [body.status, null, null, params.id];

    const result = await app.db.query(
      `
        update access_requests
           set status = $1,
               reviewed_at = $2,
               reviewed_by = $3,
               updated_at = now()
         where id = $4
         returning *
      `,
      payload,
    );

    if (!result.rows[0]) {
      throw new AppError(404, "ACCESS_REQUEST_NOT_FOUND", "Access request not found.");
    }

    return ok(request, reply, mapAccessRequestRow(result.rows[0] as Record<string, unknown>));
  });

  app.delete("/api/v1/admin/access-requests/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    requireAdmin(request);
    const params = z.object({ id: z.string().uuid() }).parse(request.params);

    const result = await app.db.query(
      `delete from access_requests where id = $1 returning id`,
      [params.id],
    );

    if (!result.rows[0]) {
      throw new AppError(404, "ACCESS_REQUEST_NOT_FOUND", "Access request not found.");
    }

    return ok(request, reply, { id: params.id });
  });
}
