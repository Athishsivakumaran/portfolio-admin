import { paymentCreateSchema, paymentUpdateSchema } from "@profitkeeper/shared";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireCompanyAccess, requireCompanyWriter } from "../../lib/authz";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";
import { createPayment, deletePayment, updatePayment } from "../../lib/transactions";

const listQuerySchema = z.object({
  companyId: z.string().uuid(),
});

export async function registerPaymentRoutes(app: FastifyInstance) {
  app.get("/api/v1/payments", { onRequest: [app.authenticate] }, async (request, reply) => {
    const { companyId } = listQuerySchema.parse(request.query);
    requireCompanyAccess(request, companyId);

    const { data, error } = await app.supabaseAdmin
      .from("payments")
      .select("*")
      .eq("company_id", companyId)
      .order("date", { ascending: false });

    if (error) throw new AppError(500, "PAYMENT_FETCH_FAILED", error.message);
    return ok(request, reply, data ?? []);
  });

  app.post("/api/v1/payments", { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = paymentCreateSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    const paymentId = await createPayment(app, body.companyId, body.form);
    const { data, error } = await app.supabaseAdmin.from("payments").select("*").eq("id", paymentId).single();
    if (error) throw new AppError(500, "PAYMENT_FETCH_FAILED", error.message);
    return ok(request, reply, data, 201);
  });

  app.patch("/api/v1/payments/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = paymentUpdateSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    await updatePayment(app, params.id, body.companyId, body.patch);
    const { data, error } = await app.supabaseAdmin.from("payments").select("*").eq("id", params.id).single();
    if (error) throw new AppError(500, "PAYMENT_FETCH_FAILED", error.message);
    return ok(request, reply, data);
  });

  app.delete("/api/v1/payments/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z.object({ companyId: z.string().uuid() }).parse(request.body);
    requireCompanyWriter(request, body.companyId);
    await deletePayment(app, params.id, body.companyId);
    return ok(request, reply, { id: params.id });
  });
}
