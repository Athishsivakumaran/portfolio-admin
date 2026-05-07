import type { FastifyInstance, FastifyRequest } from "fastify";

type AuditEventInput = {
  actorUserId?: string | null;
  companyId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  requestId?: string | null;
  metadata?: Record<string, unknown>;
};

type AuditEventRow = {
  id: string;
  occurred_at: string;
  actor_user_id: string | null;
  company_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  request_id: string | null;
  metadata: Record<string, unknown> | null;
  actor_name: string | null;
  actor_email: string | null;
};

export function buildRequestAuditMetadata(
  request: FastifyRequest,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    method: request.method,
    path: request.url.split("?")[0],
    ip: request.ip,
    userAgent: request.headers["user-agent"] ?? null,
    ...extra,
  };
}

export async function recordAuditEvent(app: FastifyInstance, input: AuditEventInput) {
  await app.db.query(
    `
      insert into app_audit_events (
        actor_user_id,
        company_id,
        action,
        entity_type,
        entity_id,
        request_id,
        metadata
      )
      values ($1, $2, $3, $4, $5, $6, $7::jsonb)
    `,
    [
      input.actorUserId ?? null,
      input.companyId ?? null,
      input.action,
      input.entityType,
      input.entityId,
      input.requestId ?? null,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}

export async function listAuditEvents(app: FastifyInstance, companyId: string | null, limit: number) {
  const result = await app.db.query<AuditEventRow>(
    `
      select
        ae.id::text,
        ae.occurred_at::text,
        ae.actor_user_id::text,
        ae.company_id::text,
        ae.action,
        ae.entity_type,
        ae.entity_id,
        ae.request_id,
        ae.metadata,
        actor.full_name as actor_name,
        actor.email as actor_email
      from app_audit_events ae
      left join user_profiles actor on actor.id = ae.actor_user_id
      where ($1::uuid is null or ae.company_id = $1)
      order by ae.occurred_at desc
      limit $2
    `,
    [companyId, limit],
  );

  return result.rows.map((row) => ({
    id: row.id,
    occurredAt: row.occurred_at,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    companyId: row.company_id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    requestId: row.request_id,
    metadata: row.metadata ?? {},
  }));
}
