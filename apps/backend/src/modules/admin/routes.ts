import {
  adminCompanyCreateSchema,
  adminCompanyUserInviteSchema,
  adminCompanyUserUpdateSchema,
  adminEntriesQuerySchema,
  adminEntryUpdateSchema,
  filingStatusSchema,
  gstOverviewQuerySchema,
  gstStatusUpdateSchema,
} from "@profitkeeper/shared";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireAdmin } from "../../lib/authz";
import { buildRequestAuditMetadata, recordAuditEvent } from "../../lib/audit";
import { listBusinessUsers, provisionBusinessUser, updateBusinessUser } from "../../lib/businessUsers";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";
import { ensureNumberingSettings } from "../../lib/numbering";
import { updatePayment, updateReceipt } from "../../lib/transactions";

const adminCompanyDeleteSchema = z.object({
  confirmName: z.string().min(1),
  deleteAuditEvents: z.boolean().optional().default(false),
});

function mapEntryRow(row: Record<string, unknown>) {
  return {
    id: row.id as string,
    date: row.date as string,
    businessName: row.business_name as string,
    companyId: row.company_id as string,
    type: row.type as string,
    category: row.category as string,
    amount: Number(row.amount ?? 0),
    notes: (row.notes as string | null) ?? undefined,
    lastEdited: row.last_edited as string,
    raw: row.raw as Record<string, unknown>,
  };
}

function buildEntryQuery(filters: {
  companyId?: string;
  dateFrom?: string;
  dateTo?: string;
  type?: string;
}) {
  const params: Array<string> = [];
  const conditions: string[] = [];
  if (filters.companyId) {
    params.push(filters.companyId);
    conditions.push(`company_id = $${params.length}`);
  }
  if (filters.dateFrom) {
    params.push(filters.dateFrom);
    conditions.push(`date >= $${params.length}`);
  }
  if (filters.dateTo) {
    params.push(filters.dateTo);
    conditions.push(`date <= $${params.length}`);
    }
  if (filters.type) {
    params.push(filters.type);
    conditions.push(`type = $${params.length}`);
  }

  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
  return { params, where };
}

export async function registerAdminRoutes(app: FastifyInstance) {
  app.post("/api/v1/admin/companies", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAdmin(request);
    const body = adminCompanyCreateSchema.parse(request.body);

    const payload = {
      name: body.name.trim(),
      owner_name: body.owner_name?.trim() || null,
      business_type: body.business_type?.trim() || null,
      gstin: body.gstin?.trim() || null,
      state: body.state.trim(),
      phone: body.phone?.trim() || null,
      email: body.email?.trim() || null,
    };

    const { data, error } = await app.supabaseAdmin
      .from("companies")
      .insert(payload)
      .select("id, name")
      .single();

    if (error) throw new AppError(500, "COMPANY_CREATE_FAILED", error.message);

    await ensureNumberingSettings(app, data.id);

    let businessUser = null;
    let invitationSent = false;
    if (payload.email) {
      const provisioned = await provisionBusinessUser(app, {
        companyId: data.id,
        email: payload.email,
        fullName: payload.owner_name || payload.email,
        role: "owner",
        invitedBy: auth.userId,
      });
      businessUser = provisioned.user;
      invitationSent = provisioned.invitationSent;
    }

    await recordAuditEvent(app, {
      actorUserId: auth.userId,
      companyId: data.id,
      action: "company.created",
      entityType: "company",
      entityId: data.id,
      requestId: request.id,
      metadata: buildRequestAuditMetadata(request, {
        name: data.name,
        ownerEmail: payload.email,
        ownerName: payload.owner_name,
        businessType: payload.business_type,
        invitationSent,
        businessUserId: businessUser?.id ?? null,
      }),
    });

    return ok(
      request,
      reply,
      {
        company: data,
        businessUser,
        invitationSent,
      },
      201,
    );
  });

  app.get("/api/v1/admin/company-stats", { onRequest: [app.authenticate] }, async (request, reply) => {
    requireAdmin(request);
    const recentSince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const result = await app.db.query(
      `
        select
          c.*,
          coalesce(inv.total_revenue, 0)::float8 as total_revenue,
          coalesce(bill.total_expenses, 0)::float8 as total_expenses,
          (coalesce(inv.gst_out, 0) - coalesce(bill.gst_in, 0))::float8 as gst_payable,
          coalesce(rec.inflow, 0)::float8 as inflow,
          coalesce(pay.outflow, 0)::float8 as outflow,
          (coalesce(rec.inflow, 0) - coalesce(pay.outflow, 0))::float8 as cashflow,
          greatest(
            coalesce(inv.last_activity, to_timestamp(0)),
            coalesce(bill.last_activity, to_timestamp(0)),
            coalesce(rec.last_activity, to_timestamp(0)),
            coalesce(pay.last_activity, to_timestamp(0))
          ) as last_activity,
          (
            coalesce(inv.recent_count, 0) +
            coalesce(bill.recent_count, 0) +
            coalesce(rec.recent_count, 0) +
            coalesce(pay.recent_count, 0)
          )::int as recent_count
        from companies c
        left join (
          select company_id, sum(total_amount) as total_revenue, sum(gst_amount) as gst_out, max(updated_at) as last_activity,
                 count(*) filter (where updated_at >= $1) as recent_count
          from invoices
          group by company_id
        ) inv on inv.company_id = c.id
        left join (
          select company_id, sum(total_amount) as total_expenses, sum(gst_amount) as gst_in, max(updated_at) as last_activity,
                 count(*) filter (where updated_at >= $1) as recent_count
          from bills
          group by company_id
        ) bill on bill.company_id = c.id
        left join (
          select company_id, sum(net_received) as inflow, max(created_at) as last_activity,
                 count(*) filter (where created_at >= $1) as recent_count
          from receipts
          group by company_id
        ) rec on rec.company_id = c.id
        left join (
          select company_id, sum(net_paid) as outflow, max(created_at) as last_activity,
                 count(*) filter (where created_at >= $1) as recent_count
          from payments
          group by company_id
        ) pay on pay.company_id = c.id
        order by c.name
      `,
      [recentSince],
    );

    const companies = result.rows.map((row) => {
      const lastActivity = row.last_activity ? new Date(row.last_activity as string).toISOString() : null;
      return {
        company: {
          id: row.id,
          name: row.name,
          gstin: row.gstin,
          pan: row.pan,
          state: row.state,
          state_code: row.state_code,
          address: row.address,
          city: row.city,
          pincode: row.pincode,
          phone: row.phone,
          email: row.email,
          website: row.website,
          owner_name: row.owner_name,
          business_type: row.business_type,
          msme_number: row.msme_number,
          financial_year_start: row.financial_year_start,
          logo_url: row.logo_url,
          bank_name: row.bank_name,
          bank_account: row.bank_account,
          bank_ifsc: row.bank_ifsc,
          bank_branch: row.bank_branch,
          invoice_declaration: row.invoice_declaration,
          invoice_jurisdiction: row.invoice_jurisdiction,
          invoice_notes: row.invoice_notes,
          created_at: row.created_at,
        },
        lastActivity: lastActivity?.startsWith("1970-01-01") ? null : lastActivity,
        recentCount: Number(row.recent_count ?? 0),
        totalRevenue: Number(row.total_revenue ?? 0),
        totalExpenses: Number(row.total_expenses ?? 0),
        gstPayable: Number(row.gst_payable ?? 0),
        inflow: Number(row.inflow ?? 0),
        outflow: Number(row.outflow ?? 0),
        cashflow: Number(row.cashflow ?? 0),
      };
    });

    return ok(request, reply, companies);
  });

  app.get("/api/v1/admin/gst", { onRequest: [app.authenticate] }, async (request, reply) => {
    requireAdmin(request);
    const { period } = gstOverviewQuerySchema.parse(request.query);
    const [year, month] = period.split("-").map(Number);
    const periodStart = `${period}-01`;
    const periodEnd = `${period}-${new Date(year, month, 0).getDate()}`;

    const result = await app.db.query(
      `
        select
          c.id as company_id,
          c.name as company_name,
          c.gstin,
          coalesce(inv.output_tax, 0)::float8 as output_tax,
          coalesce(bill.itc, 0)::float8 as itc,
          greatest(coalesce(inv.output_tax, 0) - coalesce(bill.itc, 0), 0)::float8 as net_payable,
          coalesce(f.gstr1_status, 'Pending') as gstr1_status,
          coalesce(f.gstr3b_status, 'Pending') as gstr3b_status,
          f.id as filing_id
        from companies c
        left join (
          select company_id, sum(gst_amount) as output_tax
          from invoices
          where date >= $1 and date <= $2
          group by company_id
        ) inv on inv.company_id = c.id
        left join (
          select company_id, sum(gst_amount) as itc
          from bills
          where date >= $1 and date <= $2
          group by company_id
        ) bill on bill.company_id = c.id
        left join gst_filings f on f.company_id = c.id and f.period = $3
        where c.gstin is not null
        order by c.name
      `,
      [periodStart, periodEnd, period],
    );

    const rows = result.rows.map((row) => ({
      companyId: row.company_id as string,
      companyName: row.company_name as string,
      gstin: row.gstin as string,
      outputTax: Number(row.output_tax ?? 0),
      itc: Number(row.itc ?? 0),
      netPayable: Number(row.net_payable ?? 0),
      gstr1Status: row.gstr1_status as z.infer<typeof filingStatusSchema>,
      gstr3bStatus: row.gstr3b_status as z.infer<typeof filingStatusSchema>,
      filingId: (row.filing_id as string | null) ?? null,
    }));

    return ok(request, reply, rows);
  });

  app.patch("/api/v1/admin/gst/status", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAdmin(request);
    const body = gstStatusUpdateSchema.parse(request.body);

    const { data: existing } = await app.supabaseAdmin
      .from("gst_filings")
      .select("id, gstr1_status, gstr3b_status")
      .eq("company_id", body.companyId)
      .eq("period", body.period)
      .maybeSingle();

    const payload = body.field === "gstr1_status"
      ? { gstr1_status: body.value, gstr3b_status: existing?.gstr3b_status ?? "Pending" }
      : { gstr1_status: existing?.gstr1_status ?? "Pending", gstr3b_status: body.value };

    const query = existing?.id
      ? app.supabaseAdmin.from("gst_filings").update(payload).eq("id", existing.id)
      : app.supabaseAdmin.from("gst_filings").insert({ company_id: body.companyId, period: body.period, ...payload });

    const { data, error } = await query.select("*").single();
    if (error) throw new AppError(500, "GST_STATUS_UPDATE_FAILED", error.message);

    await recordAuditEvent(app, {
      actorUserId: auth.userId,
      companyId: body.companyId,
      action: "gst.status_updated",
      entityType: "gst_filing",
      entityId: String(data.id ?? `${body.companyId}:${body.period}`),
      requestId: request.id,
      metadata: buildRequestAuditMetadata(request, {
        period: body.period,
        field: body.field,
        previousValue:
          body.field === "gstr1_status"
            ? existing?.gstr1_status ?? "Pending"
            : existing?.gstr3b_status ?? "Pending",
        nextValue: body.value,
      }),
    });

    return ok(request, reply, data);
  });

  app.get("/api/v1/admin/entries", { onRequest: [app.authenticate] }, async (request, reply) => {
    requireAdmin(request);
    const query = adminEntriesQuerySchema.parse(request.query);
    const companiesResult = await app.supabaseAdmin.from("companies").select("id, name").order("name");
    if (companiesResult.error) throw new AppError(500, "COMPANY_FETCH_FAILED", companiesResult.error.message);

    const built = buildEntryQuery(query);
    const entriesResult = await app.db.query(
      `
        with entries as (
          select i.id, i.date, c.name as business_name, i.company_id, 'Invoice'::text as type, i.customer_name as category, i.total_amount::float8 as amount, i.notes, coalesce(i.updated_at, i.created_at) as last_edited, row_to_json(i) as raw
          from invoices i
          join companies c on c.id = i.company_id
          union all
          select b.id, b.date, c.name as business_name, b.company_id, 'Bill'::text as type, b.vendor_name as category, b.total_amount::float8 as amount, b.notes, coalesce(b.updated_at, b.created_at) as last_edited, row_to_json(b) as raw
          from bills b
          join companies c on c.id = b.company_id
          union all
          select r.id, r.date, c.name as business_name, r.company_id, 'Receipt'::text as type, r.customer_name as category, r.net_received::float8 as amount, r.narration as notes, r.created_at as last_edited, row_to_json(r) as raw
          from receipts r
          join companies c on c.id = r.company_id
          union all
          select p.id, p.date, c.name as business_name, p.company_id, 'Payment'::text as type, p.vendor_name as category, p.net_paid::float8 as amount, p.narration as notes, p.created_at as last_edited, row_to_json(p) as raw
          from payments p
          join companies c on c.id = p.company_id
        )
        select *
        from entries
        ${built.where}
        order by date desc
      `,
      built.params,
    );

    return ok(request, reply, {
      companies: companiesResult.data ?? [],
      entries: entriesResult.rows.map((row) => mapEntryRow(row)),
    });
  });

  app.patch("/api/v1/admin/entries/:type/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAdmin(request);
    const params = z.object({
      id: z.string().uuid(),
      type: z.enum(["invoice", "bill", "receipt", "payment"]),
    }).parse(request.params);
    const body = adminEntryUpdateSchema.parse(request.body);

    if (params.type === "receipt") {
      const lookup = await app.supabaseAdmin.from("receipts").select("company_id").eq("id", params.id).single();
      if (lookup.error || !lookup.data) throw new AppError(404, "RECEIPT_NOT_FOUND", "Receipt not found.");
      await updateReceipt(app, params.id, lookup.data.company_id, {
        amount: body.amount,
        narration: body.notes ?? undefined,
      });
      const { data, error } = await app.supabaseAdmin.from("receipts").select("*").eq("id", params.id).single();
      if (error) throw new AppError(500, "RECEIPT_FETCH_FAILED", error.message);
      await recordAuditEvent(app, {
        actorUserId: auth.userId,
        companyId: data.company_id,
        action: "admin.entry_updated",
        entityType: "receipt",
        entityId: params.id,
        requestId: request.id,
        metadata: buildRequestAuditMetadata(request, {
          amount: body.amount,
          notes: body.notes ?? null,
        }),
      });
      return ok(request, reply, data);
    }

    if (params.type === "payment") {
      const lookup = await app.supabaseAdmin.from("payments").select("company_id").eq("id", params.id).single();
      if (lookup.error || !lookup.data) throw new AppError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
      await updatePayment(app, params.id, lookup.data.company_id, {
        amount: body.amount,
        narration: body.notes ?? undefined,
      });
      const { data, error } = await app.supabaseAdmin.from("payments").select("*").eq("id", params.id).single();
      if (error) throw new AppError(500, "PAYMENT_FETCH_FAILED", error.message);
      await recordAuditEvent(app, {
        actorUserId: auth.userId,
        companyId: data.company_id,
        action: "admin.entry_updated",
        entityType: "payment",
        entityId: params.id,
        requestId: request.id,
        metadata: buildRequestAuditMetadata(request, {
          amount: body.amount,
          notes: body.notes ?? null,
        }),
      });
      return ok(request, reply, data);
    }

    const table = params.type === "invoice" ? "invoices" : "bills";
    const { data, error } = await app.supabaseAdmin
      .from(table)
      .update({ notes: body.notes ?? null })
      .eq("id", params.id)
      .select("*")
      .single();

    if (error) throw new AppError(500, "ENTRY_UPDATE_FAILED", error.message);

    await recordAuditEvent(app, {
      actorUserId: auth.userId,
      companyId: (data.company_id as string | null) ?? null,
      action: "admin.entry_updated",
      entityType: params.type,
      entityId: params.id,
      requestId: request.id,
      metadata: buildRequestAuditMetadata(request, {
        notes: body.notes ?? null,
      }),
    });

    return ok(request, reply, data);
  });

  app.get("/api/v1/admin/companies/:companyId", { onRequest: [app.authenticate] }, async (request, reply) => {
    requireAdmin(request);
    const params = z.object({ companyId: z.string().uuid() }).parse(request.params);

    const [companyResult, entriesResult, kpiResult] = await Promise.all([
      app.supabaseAdmin.from("companies").select("*").eq("id", params.companyId).single(),
      app.db.query(
        `
          with entries as (
            select i.id, i.date, 'Invoice'::text as type, i.customer_name as category, i.total_amount::float8 as amount, i.notes, row_to_json(i) as raw
            from invoices i
            where i.company_id = $1
            union all
            select b.id, b.date, 'Bill'::text as type, b.vendor_name as category, b.total_amount::float8 as amount, b.notes, row_to_json(b) as raw
            from bills b
            where b.company_id = $1
            union all
            select r.id, r.date, 'Receipt'::text as type, r.customer_name as category, r.net_received::float8 as amount, r.narration as notes, row_to_json(r) as raw
            from receipts r
            where r.company_id = $1
            union all
            select p.id, p.date, 'Payment'::text as type, p.vendor_name as category, p.net_paid::float8 as amount, p.narration as notes, row_to_json(p) as raw
            from payments p
            where p.company_id = $1
          )
          select *
          from entries
          order by date desc
        `,
        [params.companyId],
      ),
      app.db.query(
        `
          select
            coalesce((select sum(total_amount) from invoices where company_id = $1), 0)::float8 as total_revenue,
            coalesce((select sum(total_amount) from bills where company_id = $1), 0)::float8 as total_expenses,
            (
              coalesce((select sum(gst_amount) from invoices where company_id = $1), 0) -
              coalesce((select sum(gst_amount) from bills where company_id = $1), 0)
            )::float8 as gst_payable,
            coalesce((select sum(net_received) from receipts where company_id = $1), 0)::float8 as inflow,
            coalesce((select sum(net_paid) from payments where company_id = $1), 0)::float8 as outflow
        `,
        [params.companyId],
      ),
    ]);

    if (companyResult.error || !companyResult.data) {
      throw new AppError(404, "COMPANY_NOT_FOUND", companyResult.error?.message ?? "Company not found.");
    }

    const kpis = kpiResult.rows[0];
    return ok(request, reply, {
      company: companyResult.data,
      entries: entriesResult.rows.map((row) => ({
        id: row.id as string,
        date: row.date as string,
        type: row.type as string,
        category: row.category as string,
        amount: Number(row.amount ?? 0),
        notes: (row.notes as string | null) ?? undefined,
        raw: row.raw as Record<string, unknown>,
      })),
      totals: {
        totalRevenue: Number(kpis.total_revenue ?? 0),
        totalExpenses: Number(kpis.total_expenses ?? 0),
        gstPayable: Number(kpis.gst_payable ?? 0),
        inflow: Number(kpis.inflow ?? 0),
        outflow: Number(kpis.outflow ?? 0),
      },
    });
  });

  app.get("/api/v1/admin/companies/:companyId/users", { onRequest: [app.authenticate] }, async (request, reply) => {
    requireAdmin(request);
    const params = z.object({ companyId: z.string().uuid() }).parse(request.params);
    const users = await listBusinessUsers(app, params.companyId);
    return ok(request, reply, users);
  });

  app.post("/api/v1/admin/companies/:companyId/users", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAdmin(request);
    const params = z.object({ companyId: z.string().uuid() }).parse(request.params);
    const body = adminCompanyUserInviteSchema.parse(request.body);
    const provisioned = await provisionBusinessUser(app, {
      companyId: params.companyId,
      email: body.email,
      fullName: body.fullName,
      role: body.role,
      invitedBy: auth.userId,
    });

    await recordAuditEvent(app, {
      actorUserId: auth.userId,
      companyId: params.companyId,
      action: "company_user.provisioned",
      entityType: "user_profile",
      entityId: provisioned.user.id,
      requestId: request.id,
      metadata: buildRequestAuditMetadata(request, {
        email: provisioned.user.email,
        role: provisioned.user.role,
        status: provisioned.user.status,
        invitationSent: provisioned.invitationSent,
        wasExistingAuthUser: provisioned.wasExistingAuthUser,
      }),
    });

    return ok(request, reply, provisioned, 201);
  });

  app.patch("/api/v1/admin/companies/:companyId/users/:userId", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAdmin(request);
    const params = z.object({
      companyId: z.string().uuid(),
      userId: z.string().uuid(),
    }).parse(request.params);
    const body = adminCompanyUserUpdateSchema.parse(request.body);

    const user = await updateBusinessUser(app, {
      companyId: params.companyId,
      userId: params.userId,
      fullName: body.fullName,
      role: body.role,
      status: body.status,
    });

    await recordAuditEvent(app, {
      actorUserId: auth.userId,
      companyId: params.companyId,
      action: "company_user.updated",
      entityType: "user_profile",
      entityId: params.userId,
      requestId: request.id,
      metadata: buildRequestAuditMetadata(request, {
        requestedChanges: body,
        resultingRole: user.role,
        resultingStatus: user.status,
        fullName: user.full_name,
      }),
    });

    return ok(request, reply, user);
  });

  app.delete("/api/v1/admin/companies/:companyId", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAdmin(request);
    const params = z.object({ companyId: z.string().uuid() }).parse(request.params);
    const body = adminCompanyDeleteSchema.parse(request.body);

    const companyResult = await app.supabaseAdmin
      .from("companies")
      .select("id, name")
      .eq("id", params.companyId)
      .single();

    if (companyResult.error || !companyResult.data) {
      throw new AppError(404, "COMPANY_NOT_FOUND", companyResult.error?.message ?? "Company not found.");
    }

    if (companyResult.data.name !== body.confirmName) {
      throw new AppError(400, "COMPANY_DELETE_CONFIRMATION_MISMATCH", "Company name confirmation did not match.");
    }

    const client = await app.db.connect();
    try {
      await client.query("begin");
      await client.query(
        `
          delete from credit_note_line_items
           where credit_note_id in (select id from credit_notes where company_id = $1)
        `,
        [params.companyId],
      );
      await client.query("delete from credit_notes where company_id = $1", [params.companyId]);
      await client.query("delete from receipts where company_id = $1", [params.companyId]);
      await client.query("delete from payments where company_id = $1", [params.companyId]);
      await client.query(
        `
          delete from invoice_line_items
           where invoice_id in (select id from invoices where company_id = $1)
        `,
        [params.companyId],
      );
      await client.query("delete from invoices where company_id = $1", [params.companyId]);
      await client.query("delete from bills where company_id = $1", [params.companyId]);
      await client.query("delete from customers where company_id = $1", [params.companyId]);
      await client.query("delete from vendors where company_id = $1", [params.companyId]);
      await client.query("delete from gst_filings where company_id = $1", [params.companyId]);
      await client.query("delete from document_sequences where company_id = $1", [params.companyId]);
      await client.query("delete from numbering_settings where company_id = $1", [params.companyId]);
      await client.query("delete from user_profiles where company_id = $1", [params.companyId]);

      if (body.deleteAuditEvents) {
        await client.query("delete from app_audit_events where company_id = $1", [params.companyId]);
      }

      await client.query("delete from companies where id = $1", [params.companyId]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }

    if (!body.deleteAuditEvents) {
      await recordAuditEvent(app, {
        actorUserId: auth.userId,
        companyId: null,
        action: "company.deleted",
        entityType: "company",
        entityId: params.companyId,
        requestId: request.id,
        metadata: buildRequestAuditMetadata(request, {
          name: companyResult.data.name,
        }),
      });
    }

    return ok(request, reply, {
      id: params.companyId,
      name: companyResult.data.name,
    });
  });
}
