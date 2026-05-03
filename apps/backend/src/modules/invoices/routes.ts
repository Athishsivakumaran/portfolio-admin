import { calculateInvoiceStatus, invoiceApproveSchema, invoiceBulkDeleteSchema, invoiceCreateSchema, invoiceFullUpdateSchema, invoiceReceivedUpdateSchema, invoiceUpdateSchema, salesQuerySchema } from "@profitkeeper/shared";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireCompanyAccess, requireCompanyWriter } from "../../lib/authz";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";
import { approveInvoice, bulkDeleteInvoices, createInvoice, deleteInvoice, updateInvoiceFull } from "../../lib/transactions";

const chartsQuerySchema = z.object({
  companyId: z.string().uuid(),
});

function buildInvoiceBaseConditions(query: z.infer<typeof salesQuerySchema>) {
  const conditions = ["company_id = $1"];
  const params: Array<string | number> = [query.companyId];

  if (query.dateFrom) {
    params.push(query.dateFrom);
    conditions.push(`date >= $${params.length}`);
  }
  if (query.dateTo) {
    params.push(query.dateTo);
    conditions.push(`date <= $${params.length}`);
  }
  if (query.search) {
    params.push(`%${query.search.toLowerCase()}%`);
    conditions.push(`(lower(customer_name) like $${params.length} or lower(coalesce(invoice_number, '')) like $${params.length})`);
  }

  return { conditions, params };
}

async function fetchSalesSummary(app: FastifyInstance, query: z.infer<typeof salesQuerySchema>) {
  const base = buildInvoiceBaseConditions(query);
  const countSql = `
    select
      coalesce(count(*), 0) as all,
      coalesce(count(*) filter (where status = 'Draft'), 0) as draft,
      coalesce(count(*) filter (where status = 'Pending'), 0) as pending,
      coalesce(count(*) filter (where status = 'Partial'), 0) as partial,
      coalesce(count(*) filter (where status = 'Paid'), 0) as paid,
      coalesce(count(*) filter (where status = 'Overdue'), 0) as overdue
    from invoices
    where ${base.conditions.join(" and ")}
  `;

  const kpiConditions = [...base.conditions];
  const kpiParams = [...base.params];
  if (query.status && query.status !== "All") {
    kpiParams.push(query.status);
    kpiConditions.push(`status = $${kpiParams.length}`);
  }

  const kpiSql = `
    select
      coalesce(sum(total_amount), 0)::float8 as total_invoiced,
      coalesce(sum(received_amount), 0)::float8 as collected,
      coalesce(sum(case when status <> 'Paid' then total_amount - received_amount - coalesce(credited_amount, 0) else 0 end), 0)::float8 as outstanding,
      coalesce(sum(case when status = 'Overdue' then total_amount - received_amount - coalesce(credited_amount, 0) else 0 end), 0)::float8 as overdue,
      coalesce(sum(case when status = 'Overdue' then 1 else 0 end), 0)::float8 as overdue_count,
      coalesce(sum(gst_amount), 0)::float8 as gst_output,
      coalesce(sum(coalesce(credited_amount, 0)), 0)::float8 as credits_applied
    from invoices
    where ${kpiConditions.join(" and ")}
  `;

  const [countResult, kpiResult] = await Promise.all([
    app.db.query(countSql, base.params),
    app.db.query(kpiSql, kpiParams),
  ]);

  const counts = countResult.rows[0] ?? {};
  const kpis = kpiResult.rows[0] ?? {};

  return {
    kpis: {
      total_invoiced: Number(kpis.total_invoiced ?? 0),
      collected: Number(kpis.collected ?? 0),
      outstanding: Number(kpis.outstanding ?? 0),
      overdue: Number(kpis.overdue ?? 0),
      overdue_count: Number(kpis.overdue_count ?? 0),
      gst_output: Number(kpis.gst_output ?? 0),
      credits_applied: Number(kpis.credits_applied ?? 0),
    },
    filterCounts: {
      all: Number(counts.all ?? 0),
      draft: Number(counts.draft ?? 0),
      pending: Number(counts.pending ?? 0),
      partial: Number(counts.partial ?? 0),
      paid: Number(counts.paid ?? 0),
      overdue: Number(counts.overdue ?? 0),
    },
  };
}

export async function registerInvoiceRoutes(app: FastifyInstance) {
  app.get("/api/v1/invoices/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const { data, error } = await app.supabaseAdmin
      .from("invoices")
      .select("*, line_items:invoice_line_items(*)")
      .eq("id", params.id)
      .single();

    if (error || !data) throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
    requireCompanyAccess(request, data.company_id);
    return ok(request, reply, data);
  });

  app.get("/api/v1/invoices/:id/summary", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const { data, error } = await app.supabaseAdmin
      .from("invoices")
      .select("company_id, total_amount, received_amount, credited_amount")
      .eq("id", params.id)
      .single();

    if (error || !data) throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
    requireCompanyAccess(request, data.company_id);

    return ok(request, reply, {
      total_amount: Number(data.total_amount ?? 0),
      received_amount: Number(data.received_amount ?? 0),
      credited_amount: Number(data.credited_amount ?? 0),
    });
  });

  app.get("/api/v1/invoices/:id/pdf-data", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const { data: invoice, error } = await app.supabaseAdmin
      .from("invoices")
      .select("*, line_items:invoice_line_items(*)")
      .eq("id", params.id)
      .single();

    if (error || !invoice) throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
    requireCompanyAccess(request, invoice.company_id);

    const [{ data: company, error: companyError }, customerResult] = await Promise.all([
      app.supabaseAdmin.from("companies").select("*").eq("id", invoice.company_id).single(),
      invoice.customer_id
        ? app.supabaseAdmin.from("customers").select("*").eq("id", invoice.customer_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (companyError || !company) {
      throw new AppError(500, "COMPANY_FETCH_FAILED", companyError?.message ?? "Company not found.");
    }
    if (customerResult.error) {
      throw new AppError(500, "CUSTOMER_FETCH_FAILED", customerResult.error.message);
    }

    return ok(request, reply, {
      invoice,
      company,
      customer: customerResult.data ?? null,
    });
  });

  app.get("/api/v1/invoices", { onRequest: [app.authenticate] }, async (request, reply) => {
    const query = salesQuerySchema.parse(request.query);
    requireCompanyAccess(request, query.companyId);

    const sortColumn = query.sortField === "balance" ? "total_amount" : query.sortField;
    const from = (query.page - 1) * query.pageSize;
    const to = from + query.pageSize - 1;

    let invoiceQuery = app.supabaseAdmin
      .from("invoices")
      .select("*, line_items:invoice_line_items(*)", { count: "exact" })
      .eq("company_id", query.companyId);

    if (query.dateFrom) invoiceQuery = invoiceQuery.gte("date", query.dateFrom);
    if (query.dateTo) invoiceQuery = invoiceQuery.lte("date", query.dateTo);
    if (query.status !== "All") invoiceQuery = invoiceQuery.eq("status", query.status);
    if (query.search) invoiceQuery = invoiceQuery.or(`customer_name.ilike.%${query.search}%,invoice_number.ilike.%${query.search}%`);

    const { data, error, count } = await invoiceQuery
      .order(sortColumn, { ascending: query.sortDirection === "asc" })
      .order("invoice_number", { ascending: false })
      .range(from, to);

    if (error) throw new AppError(500, "INVOICE_FETCH_FAILED", error.message);

    const summary = await fetchSalesSummary(app, query);

    return ok(request, reply, {
      invoices: data ?? [],
      totalCount: count ?? 0,
      kpis: summary.kpis,
      filterCounts: summary.filterCounts,
    });
  });

  app.get("/api/v1/invoices/charts", { onRequest: [app.authenticate] }, async (request, reply) => {
    const { companyId } = chartsQuerySchema.parse(request.query);
    requireCompanyAccess(request, companyId);

    const { data, error } = await app.supabaseAdmin
      .from("invoices")
      .select("*")
      .eq("company_id", companyId)
      .order("date", { ascending: false });

    if (error) throw new AppError(500, "INVOICE_FETCH_FAILED", error.message);
    return ok(request, reply, data ?? []);
  });

  app.post("/api/v1/invoices", { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = invoiceCreateSchema.parse(request.body);
    const auth = requireCompanyWriter(request, body.companyId);
    const invoiceId = await createInvoice(app, body.companyId, auth.userId, body.form, body.companyState);
    const { data, error } = await app.supabaseAdmin
      .from("invoices")
      .select("*, line_items:invoice_line_items(*)")
      .eq("id", invoiceId)
      .single();
    if (error) throw new AppError(500, "INVOICE_FETCH_FAILED", error.message);
    return ok(request, reply, data, 201);
  });

  app.patch("/api/v1/invoices/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = invoiceUpdateSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);

    const { data, error } = await app.supabaseAdmin
      .from("invoices")
      .update(body.fields)
      .eq("id", params.id)
      .eq("company_id", body.companyId)
      .select("*")
      .single();

    if (error) throw new AppError(500, "INVOICE_UPDATE_FAILED", error.message);
    return ok(request, reply, data);
  });

  app.put("/api/v1/invoices/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = invoiceFullUpdateSchema.parse(request.body);
    const auth = requireCompanyWriter(request, body.companyId);
    await updateInvoiceFull(app, params.id, body.companyId, auth.userId, body.form, body.companyState);
    const { data, error } = await app.supabaseAdmin
      .from("invoices")
      .select("*, line_items:invoice_line_items(*)")
      .eq("id", params.id)
      .single();
    if (error) throw new AppError(500, "INVOICE_FETCH_FAILED", error.message);
    return ok(request, reply, data);
  });

  app.post("/api/v1/invoices/:id/approve", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = invoiceApproveSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    await approveInvoice(app, params.id, body.companyId);
    const { data, error } = await app.supabaseAdmin
      .from("invoices")
      .select("*")
      .eq("id", params.id)
      .single();
    if (error) throw new AppError(500, "INVOICE_FETCH_FAILED", error.message);
    return ok(request, reply, data);
  });

  app.delete("/api/v1/invoices/:id", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z.object({ companyId: z.string().uuid() }).parse(request.body);
    requireCompanyWriter(request, body.companyId);
    await deleteInvoice(app, params.id, body.companyId);
    return ok(request, reply, { id: params.id });
  });

  app.post("/api/v1/invoices/bulk-delete", { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = invoiceBulkDeleteSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);
    await bulkDeleteInvoices(app, body.ids, body.companyId);
    return ok(request, reply, { ids: body.ids });
  });

  app.patch("/api/v1/invoices/:id/received", { onRequest: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = invoiceReceivedUpdateSchema.parse(request.body);
    requireCompanyWriter(request, body.companyId);

    const { data: existing, error: existingError } = await app.supabaseAdmin
      .from("invoices")
      .select("total_amount, due_date, status, credited_amount")
      .eq("id", params.id)
      .eq("company_id", body.companyId)
      .single();
    if (existingError || !existing) throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");

    const status = calculateInvoiceStatus(
      Number(existing.total_amount),
      body.received,
      existing.due_date ?? undefined,
      existing.status,
      Number(existing.credited_amount ?? 0),
    );
    const { data, error } = await app.supabaseAdmin
      .from("invoices")
      .update({ received_amount: body.received, status })
      .eq("id", params.id)
      .eq("company_id", body.companyId)
      .select("*")
      .single();

    if (error) throw new AppError(500, "INVOICE_UPDATE_FAILED", error.message);
    return ok(request, reply, data);
  });
}
