import { z } from "zod";

const paymentModeSchema = z.enum(["NEFT", "IMPS", "UPI", "Cash", "Cheque"]);
const receiptTypeSchema = z.enum(["invoice", "standalone"]);
const paymentTypeSchema = z.enum(["bill", "standalone"]);
const invoiceStatusSchema = z.enum(["Draft", "Pending", "Partial", "Paid", "Overdue"]);
const gstTypeSchema = z.enum(["CGST+SGST", "IGST", "None"]);

export const invoiceLineItemInputSchema = z.object({
  description: z.string().min(1),
  hsn_sac: z.string().optional(),
  unit: z.string().optional(),
  quantity: z.number().positive(),
  rate: z.number().nonnegative(),
  discount_percent: z.number().min(0).max(100).optional(),
  amount: z.number().nonnegative(),
  gst_rate: z.number().nonnegative(),
});

export const receiptCreateSchema = z.object({
  companyId: z.string().uuid(),
  form: z.object({
    receipt_type: receiptTypeSchema,
    date: z.string().min(1),
    customer_id: z.string().uuid().nullable().optional(),
    customer_name: z.string().min(1),
    customer_gstin: z.string().nullable().optional(),
    invoice_id: z.string().uuid().nullable().optional(),
    narration: z.string().nullable().optional(),
    amount: z.number().positive(),
    payment_mode: paymentModeSchema,
    reference_number: z.string().nullable().optional(),
    tds_amount: z.number().min(0).optional(),
  }),
});

export const receiptUpdateSchema = z.object({
  companyId: z.string().uuid(),
  patch: z.object({
    date: z.string().optional(),
    payment_mode: paymentModeSchema.optional(),
    reference_number: z.string().nullable().optional(),
    narration: z.string().nullable().optional(),
    amount: z.number().positive().optional(),
    tds_amount: z.number().min(0).optional(),
  }),
});

export const paymentCreateSchema = z.object({
  companyId: z.string().uuid(),
  form: z.object({
    payment_type: paymentTypeSchema,
    date: z.string().min(1),
    vendor_id: z.string().uuid().nullable().optional(),
    vendor_name: z.string().min(1),
    vendor_gstin: z.string().nullable().optional(),
    bill_id: z.string().uuid().nullable().optional(),
    narration: z.string().nullable().optional(),
    amount: z.number().positive(),
    payment_mode: paymentModeSchema,
    reference_number: z.string().nullable().optional(),
    tds_amount: z.number().min(0).optional(),
  }),
});

export const paymentUpdateSchema = z.object({
  companyId: z.string().uuid(),
  patch: z.object({
    date: z.string().optional(),
    payment_mode: paymentModeSchema.optional(),
    reference_number: z.string().nullable().optional(),
    narration: z.string().nullable().optional(),
    amount: z.number().positive().optional(),
    tds_amount: z.number().min(0).optional(),
  }),
});

export const billCreateSchema = z.object({
  companyId: z.string().uuid(),
  form: z.object({
    vendor_id: z.string().uuid().optional(),
    vendor_name: z.string().min(1),
    vendor_gstin: z.string().optional(),
    date: z.string().min(1),
    due_date: z.string().optional(),
    gl_account: z.string().min(1),
    gst_type: gstTypeSchema,
    gst_rate: z.number().nonnegative(),
    taxable_amount: z.number().nonnegative(),
    notes: z.string().optional(),
  }),
});

export const billUpdateSchema = z.object({
  companyId: z.string().uuid(),
  fields: z.object({
    date: z.string().optional(),
    due_date: z.string().nullable().optional(),
    vendor_id: z.string().uuid().nullable().optional(),
    vendor_name: z.string().min(1).optional(),
    vendor_gstin: z.string().nullable().optional(),
    gl_account: z.string().nullable().optional(),
    gst_type: gstTypeSchema.optional(),
    gst_rate: z.number().nonnegative().optional(),
    taxable_amount: z.number().nonnegative().optional(),
    cgst_amount: z.number().nonnegative().optional(),
    sgst_amount: z.number().nonnegative().optional(),
    igst_amount: z.number().nonnegative().optional(),
    gst_amount: z.number().nonnegative().optional(),
    total_amount: z.number().nonnegative().optional(),
    paid_amount: z.number().nonnegative().optional(),
    status: z.enum(["Pending", "Partial", "Paid", "Overdue"]).optional(),
    notes: z.string().nullable().optional(),
  }),
});

export const billDeleteSchema = z.object({
  companyId: z.string().uuid(),
});

export const invoiceCreateSchema = z.object({
  companyId: z.string().uuid(),
  companyState: z.string().optional(),
  form: z.object({
    customer_name: z.string().min(1),
    customer_id: z.string().uuid().optional(),
    customer_gstin: z.string().optional(),
    customer_phone: z.string().optional(),
    customer_email: z.string().optional(),
    invoice_number: z.string().optional(),
    date: z.string().min(1),
    due_date: z.string().optional(),
    payment_terms: z.string().optional(),
    place_of_supply: z.string().min(1),
    gst_rate: z.number().nonnegative().optional(),
    reference_number: z.string().optional(),
    line_items: z.array(invoiceLineItemInputSchema).min(1),
    notes: z.string().optional(),
    shipping_address: z.string().optional(),
    bank_details: z.string().optional(),
    status: invoiceStatusSchema.optional(),
    delivery_note: z.string().optional(),
    dispatched_through: z.string().optional(),
    motor_vehicle_no: z.string().optional(),
    destination: z.string().optional(),
    terms_of_delivery: z.string().optional(),
    buyers_order_no: z.string().optional(),
    prepared_by_name: z.string().optional(),
  }),
});

export const invoiceUpdateSchema = z.object({
  companyId: z.string().uuid(),
  fields: z.record(z.string(), z.unknown()),
});

export const invoiceFullUpdateSchema = z.object({
  companyId: z.string().uuid(),
  companyState: z.string().optional(),
  form: invoiceCreateSchema.shape.form,
});

export const invoiceApproveSchema = z.object({
  companyId: z.string().uuid(),
});

export const invoiceReceivedUpdateSchema = z.object({
  companyId: z.string().uuid(),
  received: z.number().nonnegative(),
});

export const invoiceBulkDeleteSchema = z.object({
  companyId: z.string().uuid(),
  ids: z.array(z.string().uuid()).min(1),
});

export const creditNoteCreateSchema = z.object({
  companyId: z.string().uuid(),
  companyState: z.string().optional(),
  form: z.object({
    invoice_id: z.string().uuid(),
    invoice_number: z.string().min(1),
    date: z.string().min(1),
    customer_name: z.string().min(1),
    customer_gstin: z.string().optional(),
    place_of_supply: z.string().min(1),
    reason: z.string().optional(),
    line_items: z.array(invoiceLineItemInputSchema).min(1),
    notes: z.string().optional(),
  }),
});

export const creditNoteUpdateSchema = z.object({
  companyId: z.string().uuid(),
  companyState: z.string().optional(),
  form: creditNoteCreateSchema.shape.form,
});

export const creditNoteDeleteSchema = z.object({
  companyId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  amount: z.number().nonnegative(),
});

export const salesQuerySchema = z.object({
  companyId: z.string().uuid(),
  search: z.string().optional(),
  status: z.enum(["All", "Draft", "Pending", "Partial", "Paid", "Overdue"]).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sortField: z.enum([
    "date",
    "invoice_number",
    "customer_name",
    "taxable_amount",
    "gst_amount",
    "total_amount",
    "received_amount",
    "balance",
  ]).default("date"),
  sortDirection: z.enum(["asc", "desc"]).default("desc"),
});
