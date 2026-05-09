import { creditNoteCreateSchema, creditNoteDeleteSchema, creditNoteUpdateSchema, type NewCreditNoteForm } from "@profitkeeper/shared";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireCompanyAccess, requireCompanyWriter } from "../../lib/authz";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";
import { createCreditNote, deleteCreditNote, updateCreditNote } from "../../lib/transactions";

const listQuerySchema = z.object({
  companyId: z.string().uuid().optional(),
  invoiceId: z.string().uuid().optional(),
});

export async function registerCreditNoteRoutes(app: FastifyInstance) {
  app.get("/api/v1/credit-notes", { onRequest: [app.authenticate] }, async (request, reply) => {
    const query = listQuerySchema.parse(request.query);
    if (!query.companyId && !query.invoiceId) {
      throw new AppError(400, "INVALID_QUERY", "companyId or invoiceId is required.");
    }

    let companyId = query.companyId ?? null;
    if (!companyId && query.invoiceId) {
      const invoiceLookup = await app.supabaseAdmin.from("invoices").select("company_id").eq("id", query.invoiceId).single();
      if (invoiceLookup.error || !invoiceLookup.data) {
        throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
      }
      companyId = invoiceLookup.data.company_id;
    }

    requireCompanyAccess(request, companyId!);

    const queryBuilder = query.invoiceId
      ? app.supabaseAdmin
          .from("credit_notes")
          .select("*, line_items:credit_note_line_items(*)")
          .eq("invoice_id", query.invoiceId)
      : app.supabaseAdmin
          .from("credit_notes")
          .select("*, line_items:credit_note_line_items(*)")
          .eq("company_id", companyId!);

    const { data, error } = await queryBuilder.order("date", { ascending: false });
    if (error) throw new AppError(500, "CREDIT_NOTE_FETCH_FAILED", error.message);
    return ok(request, reply, data ?? []);
  });

  app.post("/api/v1/credit-notes", { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = creditNoteCreateSchema.parse(request.body);
    const auth = requireCompanyWriter(request, body.companyId);
    const normalizedLineItems = body.form.line_items.map((lineItem: (typeof body.form.line_items)[number]) => ({
      ...lineItem,
      discount_percent: lineItem.discount_percent ?? 0,
    }));
    const normalizedForm: NewCreditNoteForm = {
      ...body.form,
      line_items: normalizedLineItems as NewCreditNoteForm["line_items"],
    };
    const creditNoteId = await createCreditNote(
      app,
      body.companyId,
      auth.userId,
      normalizedForm,
      body.companyState,
    );
    const { data, error } = await app.supabaseAdmin
      .from("credit_notes")
      .select("*, line_items:credit_note_line_items(*)")
      .eq("id", creditNoteId)
      .single();
    if (error) throw new AppError(500, "CREDIT_NOTE_FETCH_FAILED", error.message);
    return ok(request, reply, data, 201);
  });

  app.patch("/api/v1/credit-notes/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = creditNoteUpdateSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    const normalizedLineItems = body.form.line_items.map((lineItem: (typeof body.form.line_items)[number]) => ({
      ...lineItem,
      discount_percent: lineItem.discount_percent ?? 0,
    }));
    const normalizedForm: NewCreditNoteForm = {
      ...body.form,
      line_items: normalizedLineItems as NewCreditNoteForm["line_items"],
    };
    await updateCreditNote(app, params.id, body.companyId, normalizedForm, body.companyState);
    const { data, error } = await app.supabaseAdmin
      .from("credit_notes")
      .select("*, line_items:credit_note_line_items(*)")
      .eq("id", params.id)
      .single();
    if (error) throw new AppError(500, "CREDIT_NOTE_FETCH_FAILED", error.message);
    return ok(request, reply, data);
  });

  app.delete("/api/v1/credit-notes/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = creditNoteDeleteSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    await deleteCreditNote(app, params.id, body.companyId, body.invoiceId, body.amount);
    return ok(request, reply, { id: params.id });
  });
}
