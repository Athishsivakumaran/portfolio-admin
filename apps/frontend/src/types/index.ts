// ProfitKeeper — TypeScript Types

export type UserRole = 'owner' | 'accountant' | 'viewer' | 'admin';
export type BusinessUserRole = Exclude<UserRole, 'admin'>;
export type BusinessUserStatus = 'invited' | 'active' | 'disabled';
export type AccessRequestStatus = 'open' | 'reviewed';
export type GSTType = 'CGST+SGST' | 'IGST' | 'None';
export type PaymentMode = 'NEFT' | 'IMPS' | 'UPI' | 'Cash' | 'Cheque';
export type InvoiceStatus = 'Draft' | 'Pending' | 'Partial' | 'Paid' | 'Overdue';
export type BillStatus = 'Pending' | 'Partial' | 'Paid' | 'Overdue';
export type ReceiptType = 'invoice' | 'standalone';
export type PaymentType = 'bill' | 'standalone';
export type DurationType = 'month' | 'quarter' | 'year' | 'all';
export type AgingBucket = '0-30 days' | '31-60 days' | '61-90 days' | '90+ days';

export interface Company {
  id: string;
  name: string;
  gstin?: string;
  pan?: string;
  state: string;
  state_code?: string;
  address?: string;
  city?: string;
  pincode?: string;
  phone?: string;
  email?: string;
  website?: string;
  owner_name?: string;
  business_type?: string;
  msme_number?: string;
  financial_year_start?: string;
  logo_url?: string | null;
  bank_name?: string;
  bank_account?: string;
  bank_ifsc?: string;
  bank_branch?: string;
  invoice_declaration?: string;
  invoice_jurisdiction?: string;
  invoice_notes?: string;
  created_at: string;
}

export interface UserProfile {
  id: string;
  company_id: string;
  full_name?: string;
  email?: string;
  role: UserRole;
  status?: BusinessUserStatus;
  invited_by?: string | null;
  invited_at?: string;
  activated_at?: string | null;
  disabled_at?: string | null;
  last_login_at?: string | null;
  created_at: string;
}

export interface BusinessUserSummary {
  id: string;
  company_id: string;
  full_name: string | null;
  email: string;
  role: BusinessUserRole;
  status: BusinessUserStatus;
  invited_by: string | null;
  invited_at: string;
  activated_at: string | null;
  disabled_at: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface AccessRequest {
  id: string;
  requested_name: string | null;
  email: string;
  phone: string | null;
  status: AccessRequestStatus;
  reviewed_at: string | null;
  reviewed_by: string | null;
  reviewed_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  company_id: string;
  name: string;
  gstin?: string;
  state?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  is_active: boolean;
  payment_terms_days?: number;
  created_at: string;
}

export interface NewCustomerForm {
  name: string;
  gstin?: string;
  state: string;
  phone?: string;
  email?: string;
}

export interface InvoiceLineItem {
  id?: string;
  invoice_id?: string;
  description: string;
  hsn_sac?: string;
  unit?: string;
  quantity: number;
  rate: number;
  discount_percent?: number;
  amount: number;
  gst_rate: number;  // PHASE 4: per-line GST rate (0, 5, 12, 18, 28)
  sort_order?: number;
}

export interface Invoice {
  id: string;
  company_id: string;
  invoice_number: string | null;  // BUG FIX v2 #4: null for drafts, set on Issue
  date: string;
  due_date?: string;
  customer_id?: string;
  customer_name: string;
  customer_gstin?: string;
  place_of_supply?: string;
  payment_terms?: string;
  reference_number?: string;
  gst_type: GSTType;
  gst_rate: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  gst_amount: number;
  total_amount: number;
  received_amount: number;
  credited_amount: number;  // sum of issued credit notes applied to this invoice
  status: InvoiceStatus;
  notes?: string;
  shipping_address?: string | null;  // BUG FIX v2 #5: Ship-to (consignee). NULL = same as Bill to.
  delivery_note?: string;
  dispatched_through?: string;
  motor_vehicle_no?: string;
  destination?: string;
  terms_of_delivery?: string;
  buyers_order_no?: string;
  line_items?: InvoiceLineItem[];
  created_at: string;
  updated_at: string;
  created_by?: string;
  updated_by?: string | null;
  prepared_by_name?: string | null;
}

export interface Bill {
  id: string;
  company_id: string;
  bill_number: string;
  date: string;
  due_date?: string;
  vendor_id?: string;
  vendor_name: string;
  vendor_gstin?: string;
  gl_account?: string;
  gst_type: GSTType;
  gst_rate: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  gst_amount: number;
  total_amount: number;
  paid_amount: number;
  status: BillStatus;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface Receipt {
  id: string;
  company_id: string;
  receipt_number: string;
  date: string;
  customer_id?: string;
  customer_name: string;
  receipt_type: ReceiptType;
  invoice_id?: string;
  invoice_number?: string;
  narration?: string;
  payment_mode: PaymentMode;
  reference_number?: string;
  amount: number;
  tds_amount: number;
  net_received: number;
  created_at: string;
}

export interface Payment {
  id: string;
  company_id: string;
  payment_number: string;
  date: string;
  vendor_id?: string;
  vendor_name: string;
  payment_type: PaymentType;
  bill_id?: string;
  bill_number?: string;
  narration?: string;
  payment_mode: PaymentMode;
  reference_number?: string;
  amount: number;
  tds_amount: number;
  net_paid: number;
  created_at: string;
}

// Form types
export interface NewInvoiceForm {
  customer_name: string;
  customer_id?: string;
  customer_gstin?: string;
  customer_phone?: string;
  customer_email?: string;
  invoice_number?: string;
  date: string;
  due_date?: string;
  payment_terms?: string;
  place_of_supply: string;
  gst_rate?: number;  // PHASE 4: deprecated at invoice level, kept for backward compat
  reference_number?: string;
  line_items: Omit<InvoiceLineItem, 'id' | 'invoice_id'>[];
  notes?: string;
  shipping_address?: string;  // BUG FIX v2 #5
  bank_details?: string;
  status?: InvoiceStatus;
  delivery_note?: string;
  dispatched_through?: string;
  motor_vehicle_no?: string;
  destination?: string;
  terms_of_delivery?: string;
  buyers_order_no?: string;
  prepared_by_name?: string;  // free-text name of the person who prepared the invoice
}

export interface NewBillForm {
  vendor_id?: string;
  vendor_name: string;
  vendor_gstin?: string;
  date: string;
  due_date?: string;
  gl_account: string;
  gst_type: GSTType;
  gst_rate: number;
  taxable_amount: number;
  notes?: string;
}

export interface NewReceiptForm {
  receipt_type: ReceiptType;
  date: string;
  customer_id?: string | null;
  customer_name: string;
  customer_gstin?: string | null;
  invoice_id?: string | null;
  narration?: string | null;
  amount: number;
  payment_mode: PaymentMode;
  reference_number?: string | null;
  tds_amount?: number;
}

export interface NewPaymentForm {
  payment_type: PaymentType;
  date: string;
  vendor_id?: string | null;
  vendor_name: string;
  vendor_gstin?: string | null;
  bill_id?: string | null;
  narration?: string | null;
  amount: number;
  payment_mode: PaymentMode;
  reference_number?: string | null;
  tds_amount?: number;
}

// Dashboard types
export interface DashboardKPIs {
  totalSales: number;
  totalExpenses: number;
  outstandingReceivables: number;
  outstandingPayables: number;
}

export interface DebtorSummary {
  customer_name: string;
  invoice_count: number;
  outstanding: number;
  oldest_days: number;
}

export interface CreditorSummary {
  vendor_name: string;
  bill_count: number;
  outstanding: number;
  days_since: number;
}

export interface GSTSummary {
  period: string;
  output: { igst: number; cgst: number; sgst: number; total: number };
  input: { igst: number; cgst: number; sgst: number; total: number };
  net: number;
}

export interface AgingBucketData {
  bucket: AgingBucket;
  total: number;
  count: number;
  color: string;
}

export interface AgingDetailRow {
  id: string;
  number: string;
  date: string;
  due_date?: string;
  party_name: string;
  total_amount: number;
  settled_amount: number;
  balance: number;
  days: number;
  bucket: AgingBucket;
}

// ============================================================================
// SALES REGISTER — pagination, filters, sort
// ============================================================================

export type SortDirection = 'asc' | 'desc';

export type SalesSortField =
  | 'date'
  | 'invoice_number'
  | 'customer_name'
  | 'taxable_amount'
  | 'gst_amount'
  | 'total_amount'
  | 'received_amount'
  | 'balance';

export interface SalesSort {
  field: SalesSortField;
  direction: SortDirection;
}

export interface SalesFilters {
  search: string;
  status: InvoiceStatus | 'All';
  dateFrom: string;
  dateTo: string;
  datePreset: DatePreset;
}

export type DatePreset =
  | 'today'
  | 'this_month'
  | 'last_month'
  | 'this_fy'
  | 'custom';

export interface SalesKPIs {
  total_invoiced: number;
  collected: number;
  outstanding: number;
  overdue: number;
  overdue_count: number;
  gst_output: number;
  credits_applied: number;
}

export interface SalesFilterCounts {
  all: number;
  draft: number;
  pending: number;
  partial: number;
  paid: number;
  overdue: number;
}

export interface SalesSummary {
  kpis: SalesKPIs;
  filter_counts: SalesFilterCounts;
}

export interface SalesPagination {
  page: number;
  pageSize: 25 | 50 | 100;
  totalCount: number;
}

// ============================================================================
// COLUMN VISIBILITY (per-register, persisted to user prefs)
// ============================================================================

export type SalesColumnKey =
  | 'invoice_number'
  | 'date'
  | 'due_date'
  | 'customer_name'
  | 'gst_type'
  | 'taxable_amount'
  | 'gst_amount'
  | 'total_amount'
  | 'received_amount'
  | 'balance'
  | 'status'
  | 'prepared_by'
  | 'actions';

export const SALES_REQUIRED_COLUMNS: SalesColumnKey[] = [
  'invoice_number',
  'date',
  'customer_name',
  'total_amount',
  'status',
  'actions',
];

export const SALES_DEFAULT_VISIBLE_COLUMNS: SalesColumnKey[] = [
  'invoice_number',
  'date',
  'customer_name',
  'gst_type',
  'taxable_amount',
  'gst_amount',
  'total_amount',
  'received_amount',
  'balance',
  'status',
  'actions',
];

// ============================================================================
// CREDIT NOTES
// ============================================================================

export interface CreditNoteLineItem {
  id?: string;
  credit_note_id?: string;
  description: string;
  hsn_sac?: string;
  unit?: string;
  quantity: number;
  rate: number;
  discount_percent?: number;
  amount: number;
  gst_rate: number;
  sort_order?: number;
}

export interface CreditNote {
  id: string;
  company_id: string;
  credit_note_number: string;
  date: string;
  invoice_id: string;
  invoice_number: string;
  customer_name: string;
  customer_gstin?: string | null;
  place_of_supply?: string | null;
  reason?: string | null;
  gst_type: GSTType;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  gst_amount: number;
  total_amount: number;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at?: string | null;
  line_items?: CreditNoteLineItem[];
}

export interface NewCreditNoteForm {
  invoice_id: string;
  invoice_number: string;
  date: string;
  customer_name: string;
  customer_gstin?: string;
  place_of_supply: string;
  reason?: string;
  line_items: {
    description: string;
    hsn_sac?: string;
    unit?: string;
    quantity: number;
    rate: number;
    discount_percent: number;
    amount: number;
    gst_rate: number;
  }[];
  notes?: string;
}
