import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireAuth, requireCompanyWriter } from "../../lib/authz";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";

const companyUpdateSchema = z.object({
  name: z.string().optional(),
  gstin: z.string().nullable().optional(),
  pan: z.string().nullable().optional(),
  state: z.string().optional(),
  state_code: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  pincode: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
  owner_name: z.string().nullable().optional(),
  business_type: z.string().nullable().optional(),
  msme_number: z.string().nullable().optional(),
  financial_year_start: z.string().nullable().optional(),
  logo_url: z.string().nullable().optional(),
  bank_name: z.string().nullable().optional(),
  bank_account: z.string().nullable().optional(),
  bank_ifsc: z.string().nullable().optional(),
  bank_branch: z.string().nullable().optional(),
  invoice_declaration: z.string().nullable().optional(),
  invoice_jurisdiction: z.string().nullable().optional(),
  invoice_notes: z.string().nullable().optional(),
});

export async function registerCompanyRoutes(app: FastifyInstance) {
  app.get("/api/v1/company/me", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAuth(request);

    if (!auth.companyId) {
      throw new AppError(
        403,
        "ACCOUNT_NOT_ASSIGNED",
        "Your account is authenticated but is not assigned to any business. Contact an administrator.",
      );
    }
    const companyId = auth.companyId;

    const [{ data: profile, error: profileError }, { data: company, error: companyError }] = await Promise.all([
      app.supabaseAdmin.from("user_profiles").select("*").eq("id", auth.userId).single(),
      app.supabaseAdmin.from("companies").select("*").eq("id", companyId).single(),
    ]);

    if (profileError) throw new AppError(500, "PROFILE_FETCH_FAILED", profileError.message);
    if (companyError) throw new AppError(500, "COMPANY_FETCH_FAILED", companyError.message);

    return ok(request, reply, { profile, company });
  });

  app.patch("/api/v1/company/me", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAuth(request);
    if (!auth.companyId) {
      throw new AppError(400, "COMPANY_NOT_READY", "No company is linked to the current user.");
    }
    requireCompanyWriter(request, auth.companyId);

    const payload = companyUpdateSchema.parse(request.body);
    const { data, error } = await app.supabaseAdmin
      .from("companies")
      .update(payload)
      .eq("id", auth.companyId)
      .select("*")
      .single();

    if (error) throw new AppError(500, "COMPANY_UPDATE_FAILED", error.message);
    return ok(request, reply, data);
  });
}
