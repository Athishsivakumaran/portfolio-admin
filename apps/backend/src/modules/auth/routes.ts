import type { FastifyInstance } from "fastify";
import { requireAuth } from "../../lib/authz";
import { ok } from "../../lib/http";

export async function registerAuthRoutes(app: FastifyInstance) {
  app.get("/api/v1/auth/providers", async (request, reply) =>
    ok(request, reply, {
      email: app.config.authEmailEnabled,
      google: app.config.authGoogleEnabled,
    }),
  );

  app.get("/api/v1/auth/me", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAuth(request);
    return ok(request, reply, {
      userId: auth.userId,
      email: auth.email,
      fullName: auth.fullName,
      companyId: auth.companyId,
      role: auth.role,
      status: auth.status,
    });
  });
}
