import { z } from "zod";

export const filingStatusSchema = z.enum(["Filed", "Pending", "Overdue", "Not due"]);
export const businessUserRoleSchema = z.enum(["owner", "accountant", "viewer"]);
export const businessUserStatusSchema = z.enum(["invited", "active", "disabled"]);
export const accessRequestStatusSchema = z.enum(["open", "reviewed"]);

export const gstOverviewQuerySchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/),
});

export const gstStatusUpdateSchema = z.object({
  companyId: z.string().uuid(),
  period: z.string().regex(/^\d{4}-\d{2}$/),
  field: z.enum(["gstr1_status", "gstr3b_status"]),
  value: filingStatusSchema,
});

export const adminEntriesQuerySchema = z.object({
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  companyId: z.string().uuid().optional(),
  type: z.enum(["Invoice", "Bill", "Receipt", "Payment"]).optional(),
});

export const adminEntryUpdateSchema = z.object({
  notes: z.string().nullable().optional(),
  amount: z.number().positive().optional(),
});

export const adminCompanyCreateSchema = z.object({
  name: z.string().min(1),
  owner_name: z.string().nullable().optional(),
  business_type: z.string().nullable().optional(),
  gstin: z.string().nullable().optional(),
  state: z.string().min(1),
  phone: z.string().nullable().optional(),
  email: z.string().email().nullable().optional(),
});

export const adminCompanyUserInviteSchema = z.object({
  fullName: z.string().min(1),
  email: z.string().email(),
  role: businessUserRoleSchema,
});

export const adminCompanyUserUpdateSchema = z.object({
  fullName: z.string().min(1).optional(),
  role: businessUserRoleSchema.optional(),
  status: z.enum(["active", "disabled"]).optional(),
});

export const publicAccessRequestCreateSchema = z.object({
  requestedName: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email(),
  phone: z.string().trim().min(6).max(30).optional(),
});

export const adminAccessRequestUpdateSchema = z.object({
  status: accessRequestStatusSchema,
});
