import type { FastifyInstance } from "fastify";
import { ok } from "../../lib/http";

export async function registerHealthRoutes(app: FastifyInstance) {
  app.get("/health", async (request, reply) => ok(request, reply, { status: "ok" }));
  app.get("/ready", async (request, reply) => {
    await app.db.query("select 1");
    return ok(request, reply, { status: "ready" });
  });
}
