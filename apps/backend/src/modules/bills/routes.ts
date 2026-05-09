import { calculateBillGST, billCreateSchema, billDeleteSchema, billUpdateSchema, calculateBillStatus } from "@profitkeeper/shared";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireCompanyAccess, requireCompanyWriter } from "../../lib/authz";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";
import { createBill, deleteBill } from "../../lib/transactions";

const listQuerySchema = z.object({
  companyId: z.string().uuid(),
});

export async function registerBillRoutes(app: FastifyInstance) {
  app.get("/api/v1/bills/:id/summary", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const { data, error } = await app.supabaseAdmin
      .from("bills")
      .select("company_id, total_amount, paid_amount")
      .eq("id", params.id)
      .single();

    if (error || !data) throw new AppError(404, "BILL_NOT_FOUND", "Bill not found.");
    requireCompanyAccess(request, data.company_id);

    return ok(request, reply, {
      total_amount: Number(data.total_amount ?? 0),
      paid_amount: Number(data.paid_amount ?? 0),
    });
  });

  app.get("/api/v1/bills", { onRequest: [app.authenticate] }, async (request, reply) => {
    const { companyId } = listQuerySchema.parse(request.query);
    requireCompanyAccess(request, companyId);

    const { data, error } = await app.supabaseAdmin
      .from("bills")
      .select("*")
      .eq("company_id", companyId)
      .order("date", { ascending: false });

    if (error) throw new AppError(500, "BILL_FETCH_FAILED", error.message);
    return ok(request, reply, data ?? []);
  });

  app.post("/api/v1/bills", { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = billCreateSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    const billId = await createBill(app, body.companyId, body.form);
    const { data, error } = await app.supabaseAdmin.from("bills").select("*").eq("id", billId).single();
    if (error) throw new AppError(500, "BILL_FETCH_FAILED", error.message);
    return ok(request, reply, data, 201);
  });

  app.patch("/api/v1/bills/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = billUpdateSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);

    const fields = { ...body.fields };
    if (
      fields.taxable_amount !== undefined ||
      fields.gst_rate !== undefined ||
      fields.gst_type !== undefined
    ) {
      const existing = await app.supabaseAdmin.from("bills").select("taxable_amount, gst_rate, gst_type").eq("id", params.id).single();
      if (existing.error || !existing.data) {
        throw new AppError(404, "BILL_NOT_FOUND", "Bill not found.");
      }
      const taxableAmount = Number(fields.taxable_amount ?? existing.data.taxable_amount);
      const gstRate = Number(fields.gst_rate ?? existing.data.gst_rate);
      const gstType = fields.gst_type ?? existing.data.gst_type;
      const gst = calculateBillGST(taxableAmount, gstRate, gstType);
      Object.assign(fields, {
        taxable_amount: taxableAmount,
        gst_rate: gstRate,
        gst_type: gstType,
        cgst_amount: gst.cgst,
        sgst_amount: gst.sgst,
        igst_amount: gst.igst,
        gst_amount: gst.total,
        total_amount: gst.grandTotal,
      });
    }

    const { data, error } = await app.supabaseAdmin
      .from("bills")
      .update(fields)
      .eq("id", params.id)
      .eq("company_id", body.companyId)
      .select("*")
      .single();

    if (error) throw new AppError(500, "BILL_UPDATE_FAILED", error.message);
    return ok(request, reply, data);
  });

  app.patch("/api/v1/bills/:id/paid", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z.object({
      companyId: z.string().uuid(),
      paid: z.number().nonnegative(),
    }).parse(request.body);
    requireCompanyWriter(request, body.companyId);

    const { data: existing, error: existingError } = await app.supabaseAdmin
      .from("bills")
      .select("total_amount, due_date")
      .eq("id", params.id)
      .eq("company_id", body.companyId)
      .single();

    if (existingError || !existing) throw new AppError(404, "BILL_NOT_FOUND", "Bill not found.");

    const status = calculateBillStatus(Number(existing.total_amount), body.paid, existing.due_date ?? undefined);
    const { data, error } = await app.supabaseAdmin
      .from("bills")
      .update({ paid_amount: body.paid, status })
      .eq("id", params.id)
      .eq("company_id", body.companyId)
      .select("*")
      .single();

    if (error) throw new AppError(500, "BILL_PAID_UPDATE_FAILED", error.message);
    return ok(request, reply, data);
  });

  app.delete("/api/v1/bills/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = billDeleteSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    await deleteBill(app, params.id, body.companyId);
    return ok(request, reply, { id: params.id });
  });
}
