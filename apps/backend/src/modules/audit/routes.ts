import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireAuth } from "../../lib/authz";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";
import { listAuditEvents } from "../../lib/audit";

const auditEventQuerySchema = z.object({
  companyId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export async function registerAuditRoutes(app: FastifyInstance) {
  app.get(
    "/api/v1/audit-events",
    {
      onRequest: [app.authenticate],
      config: {
        rateLimit: {
          max: app.config.AUTH_ROUTE_RATE_LIMIT_MAX,
          timeWindow: app.config.AUTH_ROUTE_RATE_LIMIT_WINDOW_MS,
          hook: "preHandler",
          keyGenerator(request) {
            return `audit-events:${request.auth?.userId ?? request.ip}`;
          },
          groupId: "audit-events-read",
        },
      },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const query = auditEventQuerySchema.parse(request.query);

      let companyId: string | null = query.companyId ?? null;
      if (auth.role !== "admin") {
        if (auth.role !== "owner" || !auth.companyId) {
          throw new AppError(403, "FORBIDDEN", "Only business owners can review the audit log.");
        }
        if (companyId && companyId !== auth.companyId) {
          throw new AppError(403, "FORBIDDEN", "You can only review the audit log for your own business.");
        }
        companyId = auth.companyId;
      }

      const events = await listAuditEvents(app, companyId, query.limit);
      return ok(request, reply, events);
    },
  );
}
