import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireAuth, requireCompanyAccess, requireCompanyWriter } from "../../lib/authz";
import { buildRequestAuditMetadata, recordAuditEvent } from "../../lib/audit";
import { AppError } from "../../lib/errors";
import { ok } from "../../lib/http";
import { ensureNumberingSettings } from "../../lib/numbering";

const uploadCompanyLogoSchema = z.object({
  fileName: z.string().min(1),
  contentType: z.string().min(1),
  base64Data: z.string().min(1),
});

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/jpg"]);

const docTypeSchema = z.enum(["invoice", "bill", "receipt", "payment", "credit_note"]);
const fyFormatSchema = z.enum(["YY-YY", "YYYY-YY", "YYYY-YYYY", "YYYY"]);
const separatorSchema = z.enum(["-", "/", "_"]);

const numberingSettingSchema = z.object({
  id: z.string().uuid(),
  doc_type: docTypeSchema,
  prefix: z.string().min(1),
  separator: separatorSchema,
  include_fy: z.boolean(),
  fy_format: fyFormatSchema,
  padding: z.number().int().min(1).max(8),
});

const numberingQuerySchema = z.object({
  companyId: z.string().uuid(),
  fiscalYear: z.string().regex(/^\d{4}-\d{4}$/),
});

const numberingCollisionBodySchema = z.object({
  companyId: z.string().uuid(),
  fiscalYear: z.string().regex(/^\d{4}-\d{4}$/),
  rows: z.array(numberingSettingSchema),
});

const numberingSaveBodySchema = z.object({
  companyId: z.string().uuid(),
  rows: z.array(numberingSettingSchema),
});

const DOC_ORDER = ["invoice", "bill", "receipt", "payment", "credit_note"] as const;
const DOC_TABLE: Record<z.infer<typeof docTypeSchema>, { table: string; col: string }> = {
  invoice: { table: "invoices", col: "invoice_number" },
  bill: { table: "bills", col: "bill_number" },
  receipt: { table: "receipts", col: "receipt_number" },
  payment: { table: "payments", col: "payment_number" },
  credit_note: { table: "credit_notes", col: "credit_note_number" },
};

function formatFiscalYear(fiscalYear: string, format: z.infer<typeof fyFormatSchema>) {
  const a = fiscalYear.slice(0, 4);
  const b = fiscalYear.slice(5, 9);
  switch (format) {
    case "YY-YY":
      return `${a.slice(2)}-${b.slice(2)}`;
    case "YYYY-YY":
      return `${a}-${b.slice(2)}`;
    case "YYYY-YYYY":
      return fiscalYear;
    case "YYYY":
      return a;
  }
}

function buildPreviewNumber(setting: z.infer<typeof numberingSettingSchema>, fiscalYear: string, nextSeq: number) {
  const padded = String(nextSeq).padStart(setting.padding, "0");
  return setting.include_fy
    ? `${setting.prefix}${setting.separator}${formatFiscalYear(fiscalYear, setting.fy_format)}${setting.separator}${padded}`
    : `${setting.prefix}${setting.separator}${padded}`;
}

function inferExtension(fileName: string, contentType: string) {
  const fromName = fileName.split(".").pop()?.toLowerCase();
  if (fromName === "png" || fromName === "jpg" || fromName === "jpeg") {
    return fromName === "jpeg" ? "jpg" : fromName;
  }
  if (contentType === "image/png") return "png";
  return "jpg";
}

export async function registerSettingsRoutes(app: FastifyInstance) {
  app.get("/api/v1/settings/numbering", { onRequest: [app.authenticate] }, async (request, reply) => {
    const query = numberingQuerySchema.parse(request.query);
    requireCompanyAccess(request, query.companyId);
    await ensureNumberingSettings(app, query.companyId);

    const [settingsRes, sequenceRes, counts] = await Promise.all([
      app.supabaseAdmin
        .from("numbering_settings")
        .select("id, doc_type, prefix, separator, include_fy, fy_format, padding")
        .eq("company_id", query.companyId),
      app.supabaseAdmin
        .from("document_sequences")
        .select("doc_type, last_seq")
        .eq("company_id", query.companyId)
        .eq("fiscal_year", query.fiscalYear),
      Promise.all(
        DOC_ORDER.map(async (docType) => {
          const { table } = DOC_TABLE[docType];
          const { count, error } = await app.supabaseAdmin
            .from(table)
            .select("*", { count: "exact", head: true })
            .eq("company_id", query.companyId)
            .eq("fiscal_year", query.fiscalYear);
          if (error) throw new AppError(500, "NUMBERING_COUNT_FAILED", error.message);
          return count ?? 0;
        }),
      ),
    ]);

    if (settingsRes.error) throw new AppError(500, "NUMBERING_FETCH_FAILED", settingsRes.error.message);
    if (sequenceRes.error) throw new AppError(500, "SEQUENCE_FETCH_FAILED", sequenceRes.error.message);

    const rows = DOC_ORDER
      .map((docType) => settingsRes.data?.find((row) => row.doc_type === docType))
      .filter(Boolean);

    const lastSeqByType = DOC_ORDER.reduce<Record<string, number>>((acc, docType) => {
      acc[docType] = 0;
      return acc;
    }, {});
    for (const row of sequenceRes.data ?? []) {
      lastSeqByType[row.doc_type] = Number(row.last_seq ?? 0);
    }

    return ok(request, reply, {
      rows,
      lastSeqByType,
      docsInCurrentFY: counts.reduce((sum, count) => sum + count, 0),
    });
  });

  app.post("/api/v1/settings/numbering/collisions", { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = numberingCollisionBodySchema.parse(request.body);
    requireCompanyAccess(request, body.companyId);
    await ensureNumberingSettings(app, body.companyId);

    const { data: sequences, error: sequenceError } = await app.supabaseAdmin
      .from("document_sequences")
      .select("doc_type, last_seq")
      .eq("company_id", body.companyId)
      .eq("fiscal_year", body.fiscalYear);

    if (sequenceError) throw new AppError(500, "SEQUENCE_FETCH_FAILED", sequenceError.message);

    const lastSeqByType = DOC_ORDER.reduce<Record<string, number>>((acc, docType) => {
      acc[docType] = 0;
      return acc;
    }, {});
    for (const row of sequences ?? []) {
      lastSeqByType[row.doc_type] = Number(row.last_seq ?? 0);
    }

    const collisionByType: Record<string, boolean> = {};
    for (const row of body.rows) {
      const next = buildPreviewNumber(row, body.fiscalYear, (lastSeqByType[row.doc_type] ?? 0) + 1);
      const { table, col } = DOC_TABLE[row.doc_type];
      const { data, error } = await app.supabaseAdmin
        .from(table)
        .select("id")
        .eq("company_id", body.companyId)
        .eq("fiscal_year", body.fiscalYear)
        .eq(col, next)
        .limit(1);

      if (error) throw new AppError(500, "COLLISION_CHECK_FAILED", error.message);
      collisionByType[row.doc_type] = Boolean(data && data.length > 0);
    }

    return ok(request, reply, collisionByType);
  });

  app.put("/api/v1/settings/numbering", { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = numberingSaveBodySchema.parse(request.body);
    const auth = requireCompanyWriter(request, body.companyId);
    await ensureNumberingSettings(app, body.companyId);

    for (const row of body.rows) {
      const { error } = await app.supabaseAdmin
        .from("numbering_settings")
        .update({
          prefix: row.prefix.trim(),
          separator: row.separator,
          include_fy: row.include_fy,
          fy_format: row.fy_format,
          padding: row.padding,
        })
        .eq("id", row.id);

      if (error) throw new AppError(500, "NUMBERING_UPDATE_FAILED", error.message);
    }

    await recordAuditEvent(app, {
      actorUserId: auth.userId,
      companyId: body.companyId,
      action: "numbering.updated",
      entityType: "numbering_settings",
      entityId: body.companyId,
      requestId: request.id,
      metadata: buildRequestAuditMetadata(request, {
        rows: body.rows.map((row) => ({
          id: row.id,
          docType: row.doc_type,
          prefix: row.prefix.trim(),
          separator: row.separator,
          includeFy: row.include_fy,
          fyFormat: row.fy_format,
          padding: row.padding,
        })),
      }),
    });

    return ok(request, reply, { saved: true });
  });

  app.post("/api/v1/settings/company-logo", { onRequest: [app.authenticate] }, async (request, reply) => {
    const auth = requireAuth(request);
    if (!auth.companyId) {
      throw new AppError(400, "COMPANY_NOT_READY", "No company is linked to the current user.");
    }
    requireCompanyWriter(request, auth.companyId);

    const body = uploadCompanyLogoSchema.parse(request.body);
    if (!ALLOWED_LOGO_TYPES.has(body.contentType)) {
      throw new AppError(400, "INVALID_LOGO_TYPE", "Only PNG and JPG logos are supported.");
    }

    const bytes = Buffer.from(body.base64Data, "base64");
    if (!bytes.length || bytes.length > MAX_LOGO_BYTES) {
      throw new AppError(400, "INVALID_LOGO_SIZE", "Logo must be smaller than 2MB.");
    }

    const extension = inferExtension(body.fileName, body.contentType);
    const path = `${auth.companyId}/logo.${extension}`;

    const { error: uploadError } = await app.supabaseAdmin.storage
      .from("company-logos")
      .upload(path, bytes, {
        upsert: true,
        contentType: body.contentType,
      });

    if (uploadError) {
      throw new AppError(500, "COMPANY_LOGO_UPLOAD_FAILED", uploadError.message);
    }

    const { data } = app.supabaseAdmin.storage.from("company-logos").getPublicUrl(path);

    await recordAuditEvent(app, {
      actorUserId: auth.userId,
      companyId: auth.companyId,
      action: "company.logo_uploaded",
      entityType: "company_logo",
      entityId: path,
      requestId: request.id,
      metadata: buildRequestAuditMetadata(request, {
        fileName: body.fileName,
        contentType: body.contentType,
        bytes: bytes.length,
      }),
    });

    return ok(request, reply, {
      path,
      logoUrl: data.publicUrl,
    });
  });
}
