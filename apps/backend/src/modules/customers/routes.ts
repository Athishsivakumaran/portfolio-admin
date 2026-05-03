import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireCompanyAccess, requireCompanyWriter } from "../../lib/authz";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";

const querySchema = z.object({
  companyId: z.string().uuid(),
});

const draftSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1),
  gstin: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  payment_terms_days: z.number().nullable().optional(),
});

export async function registerCustomerRoutes(app: FastifyInstance) {
  app.get("/api/v1/customers", { onRequest: [app.authenticate] }, async (request, reply) => {
    const { companyId } = querySchema.parse(request.query);
    requireCompanyAccess(request, companyId);

    const { data, error } = await app.supabaseAdmin
      .from("customers")
      .select("*")
      .eq("company_id", companyId)
      .eq("is_active", true)
      .order("name", { ascending: true });

    if (error) throw new AppError(500, "CUSTOMER_FETCH_FAILED", error.message);
    return ok(request, reply, data ?? []);
  });

  app.post("/api/v1/customers/upsert", { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = z.object({
      companyId: z.string().uuid(),
      draft: draftSchema,
    }).parse(request.body);
    requireCompanyWriter(request, body.companyId);

    const payload = {
      name: body.draft.name.trim(),
      gstin: body.draft.gstin?.trim() ? body.draft.gstin.trim().toUpperCase() : null,
      state: body.draft.state?.trim() || null,
      phone: body.draft.phone?.trim() || null,
      email: body.draft.email?.trim() || null,
      address: body.draft.address?.trim() || null,
      city: body.draft.city?.trim() || null,
      payment_terms_days: body.draft.payment_terms_days ?? null,
    };

    const query = body.draft.id
      ? app.supabaseAdmin.from("customers").update(payload).eq("id", body.draft.id)
      : app.supabaseAdmin.from("customers").insert({ ...payload, company_id: body.companyId, is_active: true });

    const { data, error } = await query.select("*").single();
    if (error) throw new AppError(500, "CUSTOMER_UPSERT_FAILED", error.message);

    return ok(request, reply, data);
  });

  app.delete("/api/v1/customers/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = querySchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);

    const { error } = await app.supabaseAdmin
      .from("customers")
      .update({ is_active: false })
      .eq("id", params.id);

    if (error) throw new AppError(500, "CUSTOMER_DELETE_FAILED", error.message);
    return ok(request, reply, { id: params.id });
  });
}
