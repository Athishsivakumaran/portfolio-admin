import { receiptCreateSchema, receiptUpdateSchema } from "@profitkeeper/shared";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireCompanyAccess, requireCompanyWriter } from "../../lib/authz";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";
import { createReceipt, deleteReceipt, updateReceipt } from "../../lib/transactions";

const listQuerySchema = z.object({
  companyId: z.string().uuid(),
});

export async function registerReceiptRoutes(app: FastifyInstance) {
  app.get("/api/v1/receipts", { onRequest: [app.authenticate] }, async (request, reply) => {
    const { companyId } = listQuerySchema.parse(request.query);
    requireCompanyAccess(request, companyId);

    const { data, error } = await app.supabaseAdmin
      .from("receipts")
      .select("*")
      .eq("company_id", companyId)
      .order("date", { ascending: false });

    if (error) throw new AppError(500, "RECEIPT_FETCH_FAILED", error.message);
    return ok(request, reply, data ?? []);
  });

  app.post("/api/v1/receipts", { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = receiptCreateSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    const receiptId = await createReceipt(app, body.companyId, body.form);
    const { data, error } = await app.supabaseAdmin.from("receipts").select("*").eq("id", receiptId).single();
    if (error) throw new AppError(500, "RECEIPT_FETCH_FAILED", error.message);
    return ok(request, reply, data, 201);
  });

  app.patch("/api/v1/receipts/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = receiptUpdateSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    await updateReceipt(app, params.id, body.companyId, body.patch);
    const { data, error } = await app.supabaseAdmin.from("receipts").select("*").eq("id", params.id).single();
    if (error) throw new AppError(500, "RECEIPT_FETCH_FAILED", error.message);
    return ok(request, reply, data);
  });

  app.delete("/api/v1/receipts/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z.object({ companyId: z.string().uuid() }).parse(request.body);
    requireCompanyWriter(request, body.companyId);
    await deleteReceipt(app, params.id, body.companyId);
    return ok(request, reply, { id: params.id });
  });
}
