-- ============================================================
-- ProfitKeeper — Supabase Database Setup
-- Run this entire script in Supabase → SQL Editor → New Query
-- ============================================================

-- ── 1. COMPANIES ────────────────────────────────────────────
create table if not exists companies (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null default 'My Company',
  gstin                text,
  pan                  text,
  state                text not null default 'Maharashtra',
  address              text,
  city                 text,
  pincode              text,
  phone                text,
  email                text,
  website              text,
  owner_name           text,
  business_type        text,
  msme_number          text,
  financial_year_start text default '04-01',
  created_at           timestamptz not null default now()
);

-- Insert the demo company used by ensureProfile
insert into companies (id, name, state)
values ('a1b2c3d4-0000-0000-0000-000000000001', 'My Company', 'Maharashtra')
on conflict (id) do nothing;

-- ── 2. USER PROFILES ────────────────────────────────────────
create table if not exists user_profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  company_id uuid not null references companies(id),
  full_name  text,
  email      text,
  role       text not null default 'owner'
             check (role in ('owner','accountant','viewer')),
  created_at timestamptz not null default now()
);

-- ── 3. DOCUMENT SEQUENCES (for auto-numbering) ──────────────
create table if not exists document_sequences (
  company_id uuid  not null references companies(id),
  doc_type   text  not null,
  last_seq   int   not null default 0,
  primary key (company_id, doc_type)
);

-- ── 4. INVOICES ─────────────────────────────────────────────
create table if not exists invoices (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id),
  invoice_number   text not null,
  date             date not null,
  due_date         date,
  customer_name    text not null,
  customer_gstin   text,
  place_of_supply  text,
  gst_type         text not null default 'CGST+SGST'
                   check (gst_type in ('CGST+SGST','IGST','None')),
  gst_rate         numeric(5,2) not null default 18,
  taxable_amount   numeric(14,2) not null default 0,
  cgst_amount      numeric(14,2) not null default 0,
  sgst_amount      numeric(14,2) not null default 0,
  igst_amount      numeric(14,2) not null default 0,
  gst_amount       numeric(14,2) not null default 0,
  total_amount     numeric(14,2) not null default 0,
  received_amount  numeric(14,2) not null default 0,
  status           text not null default 'Pending'
                   check (status in ('Draft','Pending','Partial','Paid','Overdue')),
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ── 5. INVOICE LINE ITEMS ───────────────────────────────────
create table if not exists invoice_line_items (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references invoices(id) on delete cascade,
  description text not null,
  quantity    numeric(10,3) not null default 1,
  rate        numeric(14,2) not null default 0,
  amount      numeric(14,2) not null default 0,
  sort_order  int not null default 0
);

-- ── 6. BILLS ────────────────────────────────────────────────
create table if not exists bills (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references companies(id),
  bill_number    text not null,
  date           date not null,
  due_date       date,
  vendor_name    text not null,
  vendor_gstin   text,
  gl_account     text,
  gst_type       text not null default 'CGST+SGST'
                 check (gst_type in ('CGST+SGST','IGST','None')),
  gst_rate       numeric(5,2) not null default 18,
  taxable_amount numeric(14,2) not null default 0,
  cgst_amount    numeric(14,2) not null default 0,
  sgst_amount    numeric(14,2) not null default 0,
  igst_amount    numeric(14,2) not null default 0,
  gst_amount     numeric(14,2) not null default 0,
  total_amount   numeric(14,2) not null default 0,
  paid_amount    numeric(14,2) not null default 0,
  status         text not null default 'Pending'
                 check (status in ('Pending','Partial','Paid','Overdue')),
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ── 7. RECEIPTS ─────────────────────────────────────────────
create table if not exists receipts (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id),
  receipt_number   text not null,
  date             date not null,
  customer_name    text not null,
  receipt_type     text not null default 'standalone'
                   check (receipt_type in ('invoice','standalone')),
  invoice_id       uuid references invoices(id),
  invoice_number   text,
  narration        text,
  payment_mode     text not null
                   check (payment_mode in ('NEFT','IMPS','UPI','Cash','Cheque')),
  reference_number text,
  amount           numeric(14,2) not null default 0,
  tds_amount       numeric(14,2) not null default 0,
  net_received     numeric(14,2) not null default 0,
  created_at       timestamptz not null default now()
);

-- ── 8. PAYMENTS ─────────────────────────────────────────────
create table if not exists payments (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id),
  payment_number   text not null,
  date             date not null,
  vendor_name      text not null,
  payment_type     text not null default 'standalone'
                   check (payment_type in ('bill','standalone')),
  bill_id          uuid references bills(id),
  bill_number      text,
  narration        text,
  payment_mode     text not null
                   check (payment_mode in ('NEFT','IMPS','UPI','Cash','Cheque')),
  reference_number text,
  amount           numeric(14,2) not null default 0,
  tds_amount       numeric(14,2) not null default 0,
  net_paid         numeric(14,2) not null default 0,
  created_at       timestamptz not null default now()
);

-- ============================================================
-- FUNCTIONS & TRIGGERS
-- ============================================================

-- ── Auto-update updated_at ───────────────────────────────────
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace trigger invoices_updated_at
  before update on invoices
  for each row execute function set_updated_at();

create or replace trigger bills_updated_at
  before update on bills
  for each row execute function set_updated_at();

-- ── Auto-update invoice status ───────────────────────────────
create or replace function update_invoice_status()
returns trigger language plpgsql as $$
begin
  if new.received_amount >= new.total_amount then
    new.status = 'Paid';
  elsif new.received_amount > 0 then
    new.status = 'Partial';
  elsif new.due_date is not null and new.due_date < current_date then
    new.status = 'Overdue';
  else
    new.status = 'Pending';
  end if;
  return new;
end;
$$;

create or replace trigger invoices_status_trigger
  before update on invoices
  for each row execute function update_invoice_status();

-- ── Auto-update bill status ──────────────────────────────────
create or replace function update_bill_status()
returns trigger language plpgsql as $$
begin
  if new.paid_amount >= new.total_amount then
    new.status = 'Paid';
  elsif new.paid_amount > 0 then
    new.status = 'Partial';
  elsif new.due_date is not null and new.due_date < current_date then
    new.status = 'Overdue';
  else
    new.status = 'Pending';
  end if;
  return new;
end;
$$;

create or replace trigger bills_status_trigger
  before update on bills
  for each row execute function update_bill_status();

-- ── get_next_number RPC ──────────────────────────────────────
-- Called by all stores: get_next_number(p_company_id, p_type)
-- Returns formatted string: INV-001, BILL-042, etc.
create or replace function get_next_number(p_company_id uuid, p_type text)
returns text language plpgsql as $$
declare
  v_seq    int;
  v_prefix text;
begin
  -- Determine prefix
  v_prefix := case p_type
    when 'invoice' then 'INV'
    when 'bill'    then 'BILL'
    when 'receipt' then 'REC'
    when 'payment' then 'PAY'
    else upper(p_type)
  end;

  -- Upsert sequence row and increment
  insert into document_sequences (company_id, doc_type, last_seq)
  values (p_company_id, p_type, 1)
  on conflict (company_id, doc_type)
  do update set last_seq = document_sequences.last_seq + 1
  returning last_seq into v_seq;

  return v_prefix || '-' || lpad(v_seq::text, 4, '0');
end;
$$;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

alter table companies         enable row level security;
alter table user_profiles     enable row level security;
alter table document_sequences enable row level security;
alter table invoices          enable row level security;
alter table invoice_line_items enable row level security;
alter table bills             enable row level security;
alter table receipts          enable row level security;
alter table payments          enable row level security;

-- Helper: get the company_id of the current logged-in user
create or replace function my_company_id()
returns uuid language sql stable as $$
  select company_id from user_profiles where id = auth.uid()
$$;

-- Compatibility alias for older migrations/policies that still reference the
-- pre-rename helper name.
create or replace function get_my_company_id()
returns uuid language sql stable as $$
  select my_company_id()
$$;

-- companies: read/update own company only
create policy "company_select" on companies for select
  using (id = my_company_id());
create policy "company_update" on companies for update
  using (id = my_company_id());

-- user_profiles: own row only
create policy "profile_select" on user_profiles for select
  using (id = auth.uid());
create policy "profile_insert" on user_profiles for insert
  with check (id = auth.uid());
create policy "profile_update" on user_profiles for update
  using (id = auth.uid());

-- document_sequences: own company only
create policy "seq_all" on document_sequences for all
  using (company_id = my_company_id());

-- invoices: own company only
create policy "invoices_all" on invoices for all
  using (company_id = my_company_id());

-- invoice_line_items: via parent invoice's company
create policy "line_items_all" on invoice_line_items for all
  using (
    exists (
      select 1 from invoices
      where invoices.id = invoice_line_items.invoice_id
        and invoices.company_id = my_company_id()
    )
  );

-- bills: own company only
create policy "bills_all" on bills for all
  using (company_id = my_company_id());

-- receipts: own company only
create policy "receipts_all" on receipts for all
  using (company_id = my_company_id());

-- payments: own company only
create policy "payments_all" on payments for all
  using (company_id = my_company_id());

-- Allow the get_next_number function to bypass RLS on sequences
-- (it runs with definer rights — already safe via company_id param)



-- Customers table (referenced by invoices.customer_id)
CREATE TABLE IF NOT EXISTS customers (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         uuid NOT NULL REFERENCES companies(id),
  name               text NOT NULL,
  gstin              text,
  state              text,
  phone              text,
  email              text,
  address            text,
  city               text,
  is_active          boolean NOT NULL DEFAULT true,
  payment_terms_days int DEFAULT 30,
  created_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'customers' AND policyname = 'customers_all'
  ) THEN
    EXECUTE 'CREATE POLICY customers_all ON customers FOR ALL USING (company_id = my_company_id())';
  END IF;
END $$;

-- Allow NULL invoice_number for Draft invoices
ALTER TABLE invoices ALTER COLUMN invoice_number DROP NOT NULL;

-- Add new columns to invoices (safe: IF NOT EXISTS)
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_id         uuid REFERENCES customers(id);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_terms       text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS reference_number    text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS shipping_address    text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_note       text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS dispatched_through  text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS motor_vehicle_no    text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS destination         text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS terms_of_delivery   text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS buyers_order_no     text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by          uuid REFERENCES auth.users(id);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS updated_by          uuid REFERENCES auth.users(id);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS prepared_by_name    text;

-- Add missing columns to receipts and payments
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS invoice_number text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS bill_number    text;

-- Add new columns to invoice_line_items
ALTER TABLE invoice_line_items ADD COLUMN IF NOT EXISTS hsn_sac          text;
ALTER TABLE invoice_line_items ADD COLUMN IF NOT EXISTS unit             text DEFAULT 'NOS';
ALTER TABLE invoice_line_items ADD COLUMN IF NOT EXISTS discount_percent numeric(5,2) DEFAULT 0;
ALTER TABLE invoice_line_items ADD COLUMN IF NOT EXISTS gst_rate         numeric(5,2) NOT NULL DEFAULT 18;

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_invoices_company_date_desc    ON invoices(company_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_company_status       ON invoices(company_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_name_lower  ON invoices(company_id, lower(customer_name));
CREATE INDEX IF NOT EXISTS idx_invoices_invoice_number_lower ON invoices(company_id, lower(invoice_number));
CREATE INDEX IF NOT EXISTS idx_invoices_created_by           ON invoices(created_by);



-- ===== MIGRATION: 20260413000000_sales_rebuild.sql =====
-- ============================================================
-- ProfitKeeper — Sales Register Rebuild Migration
-- ============================================================

-- 1.1 Add payment_terms_days to customers
ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS payment_terms_days INT DEFAULT 30;

COMMENT ON COLUMN customers.payment_terms_days IS
  'Default payment terms in days. Used to auto-compute invoice due_date on creation.';

-- 1.2 Add created_by to invoices
ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id);

CREATE INDEX IF NOT EXISTS idx_invoices_created_by ON invoices(created_by);
CREATE INDEX IF NOT EXISTS idx_invoices_updated_by ON invoices(updated_by);

-- 1.3 Indexes for paginated query performance
CREATE INDEX IF NOT EXISTS idx_invoices_company_date_desc
  ON invoices(company_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_invoices_company_status
  ON invoices(company_id, status);

CREATE INDEX IF NOT EXISTS idx_invoices_customer_name_lower
  ON invoices(company_id, lower(customer_name));

CREATE INDEX IF NOT EXISTS idx_invoices_invoice_number_lower
  ON invoices(company_id, lower(invoice_number));

-- 1.4 RPC: get_sales_summary (BUG-07: added p_status so KPI cards reflect status filter)
CREATE OR REPLACE FUNCTION get_sales_summary(
  p_company_id UUID,
  p_date_from  DATE DEFAULT NULL,
  p_date_to    DATE DEFAULT NULL,
  p_search     TEXT DEFAULT NULL,
  p_status     TEXT DEFAULT NULL  -- NULL = All statuses
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_result JSONB;
BEGIN
  WITH base AS (
    -- Date + search filter (used for filter_counts tab badges — always unfiltered by status)
    SELECT *
    FROM invoices
    WHERE company_id = p_company_id
      AND (p_date_from IS NULL OR date >= p_date_from)
      AND (p_date_to   IS NULL OR date <= p_date_to)
      AND (
        p_search IS NULL
        OR lower(customer_name) LIKE '%' || lower(p_search) || '%'
        OR lower(invoice_number) LIKE '%' || lower(p_search) || '%'
      )
  )
  SELECT jsonb_build_object(
    'kpis', (
      SELECT jsonb_build_object(
        'total_invoiced', COALESCE(SUM(total_amount), 0),
        'collected',      COALESCE(SUM(received_amount), 0),
        'outstanding',    COALESCE(SUM(CASE WHEN status <> 'Paid' THEN total_amount - received_amount ELSE 0 END), 0),
        'overdue',        COALESCE(SUM(CASE WHEN status = 'Overdue' THEN total_amount - received_amount ELSE 0 END), 0),
        'overdue_count',  COALESCE(SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END), 0),
        'gst_output',     COALESCE(SUM(gst_amount), 0)
      )
      FROM base
      WHERE (p_status IS NULL OR status = p_status)
    ),
    'filter_counts', (
      SELECT jsonb_build_object(
        'all',     COUNT(*),
        'draft',   COUNT(*) FILTER (WHERE status = 'Draft'),
        'pending', COUNT(*) FILTER (WHERE status = 'Pending'),
        'partial', COUNT(*) FILTER (WHERE status = 'Partial'),
        'paid',    COUNT(*) FILTER (WHERE status = 'Paid'),
        'overdue', COUNT(*) FILTER (WHERE status = 'Overdue')
      )
      FROM base  -- intentionally NOT filtered by p_status so badges always show correct counts
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION get_sales_summary TO authenticated;



-- ===== MIGRATION: 20260417000000_credit_notes.sql =====
-- ============================================================
-- ProfitKeeper — Credit Notes Migration
-- ============================================================

-- 1. Add credited_amount to invoices (mirrors received_amount pattern)
ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS credited_amount NUMERIC(14,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN invoices.credited_amount IS
  'Sum of all issued credit note amounts applied to this invoice. '
  'Updated by application code when a credit note is created or deleted.';

-- 2. credit_notes table
CREATE TABLE IF NOT EXISTS credit_notes (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          UUID          NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  credit_note_number  TEXT          NOT NULL,
  date                DATE          NOT NULL,
  invoice_id          UUID          NOT NULL REFERENCES invoices(id),
  invoice_number      TEXT          NOT NULL,
  customer_name       TEXT          NOT NULL,
  customer_gstin      TEXT,
  place_of_supply     TEXT,
  reason              TEXT,
  gst_type            TEXT          NOT NULL DEFAULT 'CGST+SGST'
                        CHECK (gst_type IN ('CGST+SGST','IGST','None')),
  taxable_amount      NUMERIC(14,2) NOT NULL DEFAULT 0,
  cgst_amount         NUMERIC(14,2) NOT NULL DEFAULT 0,
  sgst_amount         NUMERIC(14,2) NOT NULL DEFAULT 0,
  igst_amount         NUMERIC(14,2) NOT NULL DEFAULT 0,
  gst_amount          NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount        NUMERIC(14,2) NOT NULL DEFAULT 0,
  notes               TEXT,
  created_by          UUID          REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- 3. credit_note_line_items table
CREATE TABLE IF NOT EXISTS credit_note_line_items (
  id               UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_id   UUID           NOT NULL REFERENCES credit_notes(id) ON DELETE CASCADE,
  description      TEXT           NOT NULL,
  hsn_sac          TEXT,
  unit             TEXT           NOT NULL DEFAULT 'NOS',
  quantity         NUMERIC(10,3)  NOT NULL DEFAULT 0,
  rate             NUMERIC(14,2)  NOT NULL DEFAULT 0,
  discount_percent NUMERIC(5,2)   NOT NULL DEFAULT 0,
  amount           NUMERIC(14,2)  NOT NULL DEFAULT 0,
  gst_rate         NUMERIC(5,2)   NOT NULL DEFAULT 18,
  sort_order       INT            NOT NULL DEFAULT 0
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_credit_notes_company_date
  ON credit_notes(company_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_credit_notes_invoice_id
  ON credit_notes(invoice_id);

CREATE INDEX IF NOT EXISTS idx_credit_note_lines_cn_id
  ON credit_note_line_items(credit_note_id);

-- 5. RLS
ALTER TABLE credit_notes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_note_line_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "credit_notes_all" ON credit_notes;
CREATE POLICY "credit_notes_all" ON credit_notes FOR ALL
  USING (company_id = get_my_company_id());

DROP POLICY IF EXISTS "cn_line_items_all" ON credit_note_line_items;
CREATE POLICY "cn_line_items_all" ON credit_note_line_items FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM credit_notes
      WHERE credit_notes.id = credit_note_line_items.credit_note_id
        AND credit_notes.company_id = get_my_company_id()
    )
  );

-- 6. Add CN prefix to get_next_number RPC
--    Redefine the entire function so the CASE gets the CN branch.
CREATE OR REPLACE FUNCTION get_next_number(p_company_id UUID, p_type TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_seq    INT;
  v_prefix TEXT;
BEGIN
  v_prefix := CASE p_type
    WHEN 'invoice'     THEN 'INV'
    WHEN 'bill'        THEN 'BILL'
    WHEN 'receipt'     THEN 'REC'
    WHEN 'payment'     THEN 'PAY'
    WHEN 'credit_note' THEN 'CN'
    ELSE upper(p_type)
  END;

  INSERT INTO document_sequences (company_id, doc_type, last_seq)
    VALUES (p_company_id, p_type, 1)
  ON CONFLICT (company_id, doc_type)
    DO UPDATE SET last_seq = document_sequences.last_seq + 1
  RETURNING last_seq INTO v_seq;

  RETURN v_prefix || '-' || lpad(v_seq::TEXT, 4, '0');
END;
$$;

GRANT EXECUTE ON FUNCTION get_next_number TO authenticated;

-- 7. Update get_sales_summary to subtract credited_amount from outstanding/overdue
CREATE OR REPLACE FUNCTION get_sales_summary(
  p_company_id UUID,
  p_date_from  DATE DEFAULT NULL,
  p_date_to    DATE DEFAULT NULL,
  p_search     TEXT DEFAULT NULL,
  p_status     TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_result JSONB;
BEGIN
  WITH base AS (
    SELECT *
    FROM invoices
    WHERE company_id = p_company_id
      AND (p_date_from IS NULL OR date >= p_date_from)
      AND (p_date_to   IS NULL OR date <= p_date_to)
      AND (
        p_search IS NULL
        OR lower(customer_name) LIKE '%' || lower(p_search) || '%'
        OR lower(invoice_number) LIKE '%' || lower(p_search) || '%'
      )
  )
  SELECT jsonb_build_object(
    'kpis', (
      SELECT jsonb_build_object(
        'total_invoiced', COALESCE(SUM(total_amount), 0),
        'collected',      COALESCE(SUM(received_amount), 0),
        'outstanding',    COALESCE(SUM(
          CASE WHEN status <> 'Paid'
          THEN total_amount - received_amount - COALESCE(credited_amount, 0)
          ELSE 0 END), 0),
        'overdue',        COALESCE(SUM(
          CASE WHEN status = 'Overdue'
          THEN total_amount - received_amount - COALESCE(credited_amount, 0)
          ELSE 0 END), 0),
        'overdue_count',  COALESCE(SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END), 0),
        'gst_output',     COALESCE(SUM(gst_amount), 0)
      )
      FROM base
      WHERE (p_status IS NULL OR status = p_status)
    ),
    'filter_counts', (
      SELECT jsonb_build_object(
        'all',     COUNT(*),
        'draft',   COUNT(*) FILTER (WHERE status = 'Draft'),
        'pending', COUNT(*) FILTER (WHERE status = 'Pending'),
        'partial', COUNT(*) FILTER (WHERE status = 'Partial'),
        'paid',    COUNT(*) FILTER (WHERE status = 'Paid'),
        'overdue', COUNT(*) FILTER (WHERE status = 'Overdue')
      )
      FROM base
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION get_sales_summary TO authenticated;



-- ===== MIGRATION: 20260418000000_fy_scoped_numbering.sql =====
-- ============================================================
-- ProfitKeeper — FY-scoped document numbering (v2)
--
-- Idempotent + collision-safe. Safe to run from a clean DB or
-- on top of a partially-applied earlier attempt.
--
-- Sections:
--   1. pk_fy_from_date() helper + generated `fiscal_year` columns.
--   2. Reconcile cross-FY duplicates by suffixing with /<FY>;
--      when multiple non-kept rows share an FY, also append -N.
--   3. Repartition document_sequences on (company_id, doc_type, fiscal_year).
--   4. Rewrite get_next_number(p_company_id, p_type, p_fiscal_year).
--   5. Defence-in-depth repair pass (any remaining
--      (company, FY, number) duplicates → append -DUPn).
--   6. Unique partial indexes.
-- ============================================================

-- ── 1. fiscal_year generated columns ────────────────────────
CREATE OR REPLACE FUNCTION pk_fy_from_date(d DATE)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN d IS NULL THEN NULL
    WHEN EXTRACT(MONTH FROM d) >= 4
      THEN EXTRACT(YEAR FROM d)::int::text || '-' || (EXTRACT(YEAR FROM d)::int + 1)::text
    ELSE (EXTRACT(YEAR FROM d)::int - 1)::text || '-' || EXTRACT(YEAR FROM d)::int::text
  END
$$;

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

ALTER TABLE receipts
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

ALTER TABLE credit_notes
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

-- ── 2. Reconcile cross-FY duplicates ────────────────────────
-- Within each (company_id, <number>) group:
--   * Keep the row with the most recent fiscal_year as the canonical.
--   * Suffix other rows with "/<fiscal_year>".
--   * If multiple non-kept rows share an FY, also append "-<N>" so they
--     don't collide with each other.
-- The `NOT LIKE '%/%'` filter skips rows that an earlier run already
-- suffixed — re-running this migration is a no-op for those rows.

-- Invoices
WITH ranked AS (
  SELECT id, company_id, invoice_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, invoice_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, invoice_number) AS cnt
    FROM invoices
   WHERE invoice_number IS NOT NULL
     AND invoice_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, invoice_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, invoice_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, invoice_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE invoices i
   SET invoice_number = t.invoice_number || '/' || t.fiscal_year ||
                        CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE i.id = t.id;

-- Bills
WITH ranked AS (
  SELECT id, company_id, bill_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, bill_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, bill_number) AS cnt
    FROM bills
   WHERE bill_number IS NOT NULL
     AND bill_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, bill_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, bill_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, bill_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE bills b
   SET bill_number = t.bill_number || '/' || t.fiscal_year ||
                     CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE b.id = t.id;

-- Receipts
WITH ranked AS (
  SELECT id, company_id, receipt_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, receipt_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, receipt_number) AS cnt
    FROM receipts
   WHERE receipt_number IS NOT NULL
     AND receipt_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, receipt_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, receipt_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, receipt_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE receipts r
   SET receipt_number = t.receipt_number || '/' || t.fiscal_year ||
                        CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE r.id = t.id;

-- Payments
WITH ranked AS (
  SELECT id, company_id, payment_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, payment_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, payment_number) AS cnt
    FROM payments
   WHERE payment_number IS NOT NULL
     AND payment_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, payment_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, payment_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, payment_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE payments p
   SET payment_number = t.payment_number || '/' || t.fiscal_year ||
                        CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE p.id = t.id;

-- Credit Notes
WITH ranked AS (
  SELECT id, company_id, credit_note_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, credit_note_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, credit_note_number) AS cnt
    FROM credit_notes
   WHERE credit_note_number IS NOT NULL
     AND credit_note_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, credit_note_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, credit_note_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, credit_note_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE credit_notes c
   SET credit_note_number = t.credit_note_number || '/' || t.fiscal_year ||
                            CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE c.id = t.id;

-- ── 3. Repartition document_sequences ───────────────────────
ALTER TABLE document_sequences
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT;

ALTER TABLE document_sequences DROP CONSTRAINT IF EXISTS document_sequences_pkey;
DELETE FROM document_sequences;

ALTER TABLE document_sequences ALTER COLUMN fiscal_year SET NOT NULL;
ALTER TABLE document_sequences
  ADD CONSTRAINT document_sequences_pkey
  PRIMARY KEY (company_id, doc_type, fiscal_year);

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'invoice', fiscal_year,
       MAX((regexp_match(invoice_number, '([0-9]+)$'))[1]::int)
  FROM invoices
 WHERE invoice_number IS NOT NULL
   AND invoice_number NOT LIKE '%/%'
   AND invoice_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'bill', fiscal_year,
       MAX((regexp_match(bill_number, '([0-9]+)$'))[1]::int)
  FROM bills
 WHERE bill_number IS NOT NULL
   AND bill_number NOT LIKE '%/%'
   AND bill_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'receipt', fiscal_year,
       MAX((regexp_match(receipt_number, '([0-9]+)$'))[1]::int)
  FROM receipts
 WHERE receipt_number IS NOT NULL
   AND receipt_number NOT LIKE '%/%'
   AND receipt_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'payment', fiscal_year,
       MAX((regexp_match(payment_number, '([0-9]+)$'))[1]::int)
  FROM payments
 WHERE payment_number IS NOT NULL
   AND payment_number NOT LIKE '%/%'
   AND payment_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'credit_note', fiscal_year,
       MAX((regexp_match(credit_note_number, '([0-9]+)$'))[1]::int)
  FROM credit_notes
 WHERE credit_note_number IS NOT NULL
   AND credit_note_number NOT LIKE '%/%'
   AND credit_note_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

-- ── 4. get_next_number with FY parameter ────────────────────
DROP FUNCTION IF EXISTS get_next_number(UUID, TEXT);
DROP FUNCTION IF EXISTS get_next_number(UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION get_next_number(
  p_company_id  UUID,
  p_type        TEXT,
  p_fiscal_year TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_seq    INT;
  v_prefix TEXT;
BEGIN
  IF p_fiscal_year IS NULL OR p_fiscal_year = '' THEN
    RAISE EXCEPTION 'get_next_number: p_fiscal_year is required';
  END IF;

  v_prefix := CASE p_type
    WHEN 'invoice'     THEN 'INV'
    WHEN 'bill'        THEN 'BILL'
    WHEN 'receipt'     THEN 'REC'
    WHEN 'payment'     THEN 'PAY'
    WHEN 'credit_note' THEN 'CN'
    ELSE upper(p_type)
  END;

  INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
    VALUES (p_company_id, p_type, p_fiscal_year, 1)
  ON CONFLICT (company_id, doc_type, fiscal_year)
    DO UPDATE SET last_seq = document_sequences.last_seq + 1
  RETURNING last_seq INTO v_seq;

  RETURN v_prefix || '-' || lpad(v_seq::TEXT, 4, '0');
END;
$$;

GRANT EXECUTE ON FUNCTION get_next_number(UUID, TEXT, TEXT) TO authenticated;

-- ── 5. Catch-all repair pass ────────────────────────────────
-- Catches any remaining (company_id, fiscal_year, <number>) duplicates,
-- regardless of how they got there (e.g. leftover from a partial earlier
-- run). Renames the 2nd, 3rd, ... occurrence with -DUPn suffix.

WITH dupes AS (
  SELECT id, invoice_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, invoice_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, invoice_number
         ) AS cnt
    FROM invoices
   WHERE invoice_number IS NOT NULL
)
UPDATE invoices i
   SET invoice_number = d.invoice_number || '-DUP' || d.rn
  FROM dupes d
 WHERE i.id = d.id AND d.rn > 1 AND d.cnt > 1;

WITH dupes AS (
  SELECT id, bill_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, bill_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, bill_number
         ) AS cnt
    FROM bills
   WHERE bill_number IS NOT NULL
)
UPDATE bills b
   SET bill_number = d.bill_number || '-DUP' || d.rn
  FROM dupes d
 WHERE b.id = d.id AND d.rn > 1 AND d.cnt > 1;

WITH dupes AS (
  SELECT id, receipt_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, receipt_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, receipt_number
         ) AS cnt
    FROM receipts
   WHERE receipt_number IS NOT NULL
)
UPDATE receipts r
   SET receipt_number = d.receipt_number || '-DUP' || d.rn
  FROM dupes d
 WHERE r.id = d.id AND d.rn > 1 AND d.cnt > 1;

WITH dupes AS (
  SELECT id, payment_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, payment_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, payment_number
         ) AS cnt
    FROM payments
   WHERE payment_number IS NOT NULL
)
UPDATE payments p
   SET payment_number = d.payment_number || '-DUP' || d.rn
  FROM dupes d
 WHERE p.id = d.id AND d.rn > 1 AND d.cnt > 1;

WITH dupes AS (
  SELECT id, credit_note_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, credit_note_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, credit_note_number
         ) AS cnt
    FROM credit_notes
   WHERE credit_note_number IS NOT NULL
)
UPDATE credit_notes c
   SET credit_note_number = d.credit_note_number || '-DUP' || d.rn
  FROM dupes d
 WHERE c.id = d.id AND d.rn > 1 AND d.cnt > 1;

-- ── 6. Unique partial indexes ───────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS invoices_company_fy_number_unique
  ON invoices (company_id, fiscal_year, invoice_number)
  WHERE invoice_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS bills_company_fy_number_unique
  ON bills (company_id, fiscal_year, bill_number)
  WHERE bill_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS receipts_company_fy_number_unique
  ON receipts (company_id, fiscal_year, receipt_number)
  WHERE receipt_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payments_company_fy_number_unique
  ON payments (company_id, fiscal_year, payment_number)
  WHERE payment_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS credit_notes_company_fy_number_unique
  ON credit_notes (company_id, fiscal_year, credit_note_number)
  WHERE credit_note_number IS NOT NULL;



-- ===== MIGRATION: 20260421000000_cn_visibility_and_rls_fix.sql =====
-- ============================================================
-- ProfitKeeper — Credit-note visibility + RLS typo fix
--
-- Two changes:
--   1. The credit_notes RLS policies referenced get_my_company_id() but the
--      schema-defined helper is my_company_id(). Recreate both policies with
--      the correct function name.
--   2. Extend get_sales_summary to also return credits_applied so the Sales
--      page Outstanding KPI can show "₹X credits applied" alongside Overdue.
-- ============================================================

-- ── 1. Fix CN RLS policy function references ────────────────
DROP POLICY IF EXISTS "credit_notes_all" ON credit_notes;
CREATE POLICY "credit_notes_all" ON credit_notes FOR ALL
  USING (company_id = my_company_id());

DROP POLICY IF EXISTS "cn_line_items_all" ON credit_note_line_items;
CREATE POLICY "cn_line_items_all" ON credit_note_line_items FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM credit_notes
      WHERE credit_notes.id = credit_note_line_items.credit_note_id
        AND credit_notes.company_id = my_company_id()
    )
  );

-- ── 2. Extend get_sales_summary with credits_applied ────────
CREATE OR REPLACE FUNCTION get_sales_summary(
  p_company_id UUID,
  p_date_from  DATE DEFAULT NULL,
  p_date_to    DATE DEFAULT NULL,
  p_search     TEXT DEFAULT NULL,
  p_status     TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_result JSONB;
BEGIN
  WITH base AS (
    SELECT *
    FROM invoices
    WHERE company_id = p_company_id
      AND (p_date_from IS NULL OR date >= p_date_from)
      AND (p_date_to   IS NULL OR date <= p_date_to)
      AND (
        p_search IS NULL
        OR lower(customer_name) LIKE '%' || lower(p_search) || '%'
        OR lower(invoice_number) LIKE '%' || lower(p_search) || '%'
      )
  )
  SELECT jsonb_build_object(
    'kpis', (
      SELECT jsonb_build_object(
        'total_invoiced',  COALESCE(SUM(total_amount), 0),
        'collected',       COALESCE(SUM(received_amount), 0),
        'outstanding',     COALESCE(SUM(
          CASE WHEN status <> 'Paid'
          THEN total_amount - received_amount - COALESCE(credited_amount, 0)
          ELSE 0 END), 0),
        'overdue',         COALESCE(SUM(
          CASE WHEN status = 'Overdue'
          THEN total_amount - received_amount - COALESCE(credited_amount, 0)
          ELSE 0 END), 0),
        'overdue_count',   COALESCE(SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END), 0),
        'gst_output',      COALESCE(SUM(gst_amount), 0),
        'credits_applied', COALESCE(SUM(COALESCE(credited_amount, 0)), 0)
      )
      FROM base
      WHERE (p_status IS NULL OR status = p_status)
    ),
    'filter_counts', (
      SELECT jsonb_build_object(
        'all',     COUNT(*),
        'draft',   COUNT(*) FILTER (WHERE status = 'Draft'),
        'pending', COUNT(*) FILTER (WHERE status = 'Pending'),
        'partial', COUNT(*) FILTER (WHERE status = 'Partial'),
        'paid',    COUNT(*) FILTER (WHERE status = 'Paid'),
        'overdue', COUNT(*) FILTER (WHERE status = 'Overdue')
      )
      FROM base
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION get_sales_summary TO authenticated;



-- ===== MIGRATION: 20260424000000_vendors_table.sql =====
-- ============================================================
-- ProfitKeeper — Vendors table + backfill from bills/payments
--
-- Creates a first-class `vendors` table mirroring `customers`,
-- backfills one row per unique vendor_name per company from
-- existing bills, and adds nullable vendor_id FK to bills + payments.
--
-- Idempotent: safe to re-run.
-- ============================================================

-- ── 1. Create vendors table ─────────────────────────────────
CREATE TABLE IF NOT EXISTS vendors (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  gstin               TEXT,
  state               TEXT,
  phone               TEXT,
  email               TEXT,
  address             TEXT,
  city                TEXT,
  payment_terms_days  INT,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS vendors_company_id_idx ON vendors (company_id);
CREATE UNIQUE INDEX IF NOT EXISTS vendors_company_name_active_uq
  ON vendors (company_id, lower(name))
  WHERE is_active;

-- ── 2. Enable RLS + policies (mirror customers) ─────────────
ALTER TABLE vendors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vendors_all ON vendors;
CREATE POLICY vendors_all
  ON vendors
  USING (company_id = my_company_id())
  WITH CHECK (company_id = my_company_id());

-- ── 3. Backfill vendors from bills ──────────────────────────
-- One row per unique (company_id, vendor_name). When a name has
-- multiple GSTIN values across bills, prefer the most recent one.
INSERT INTO vendors (company_id, name, gstin)
SELECT company_id, vendor_name,
       (ARRAY_AGG(vendor_gstin ORDER BY date DESC NULLS LAST))[1] AS gstin
  FROM bills
 WHERE vendor_name IS NOT NULL
   AND btrim(vendor_name) <> ''
 GROUP BY company_id, vendor_name
ON CONFLICT (company_id, lower(name)) WHERE is_active DO NOTHING;

-- ── 4. Add vendor_id FK on bills ────────────────────────────
ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES vendors(id) ON DELETE SET NULL;

UPDATE bills b
   SET vendor_id = v.id
  FROM vendors v
 WHERE b.vendor_id IS NULL
   AND b.company_id = v.company_id
   AND lower(btrim(b.vendor_name)) = lower(btrim(v.name));

CREATE INDEX IF NOT EXISTS bills_vendor_id_idx ON bills (vendor_id);

-- ── 5. Add vendor_id FK on payments ─────────────────────────
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES vendors(id) ON DELETE SET NULL;

UPDATE payments p
   SET vendor_id = v.id
  FROM vendors v
 WHERE p.vendor_id IS NULL
   AND p.company_id = v.company_id
   AND lower(btrim(p.vendor_name)) = lower(btrim(v.name));

CREATE INDEX IF NOT EXISTS payments_vendor_id_idx ON payments (vendor_id);

-- ── 6. Reload PostgREST schema cache ────────────────────────
NOTIFY pgrst, 'reload schema';

-- ── Verification (run after) ────────────────────────────────
-- SELECT COUNT(*) AS vendors_created FROM vendors;
-- SELECT COUNT(*) AS bills_linked    FROM bills    WHERE vendor_id IS NOT NULL;
-- SELECT COUNT(*) AS payments_linked FROM payments WHERE vendor_id IS NOT NULL;



-- ===== MIGRATION: 20260425000000_receipts_customer_id.sql =====
-- ============================================================
-- ProfitKeeper — Add customer_id FK to receipts (mirror of vendor_id on payments)
--
-- Backfills from receipts.invoice_id → invoices.customer_id where present,
-- and from customer_name match where invoice_id is null.
--
-- Idempotent.
-- ============================================================

-- ── 1. Add nullable FK column ───────────────────────────────
ALTER TABLE receipts
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS receipts_customer_id_idx ON receipts (customer_id);

-- ── 2. Backfill from invoice link (preferred — exact FK chain) ──
UPDATE receipts r
   SET customer_id = i.customer_id
  FROM invoices i
 WHERE r.customer_id IS NULL
   AND r.invoice_id  = i.id
   AND i.customer_id IS NOT NULL;

-- ── 3. Backfill standalone receipts via customer_name match ──
UPDATE receipts r
   SET customer_id = c.id
  FROM customers c
 WHERE r.customer_id IS NULL
   AND r.company_id  = c.company_id
   AND c.is_active   = TRUE
   AND lower(btrim(r.customer_name)) = lower(btrim(c.name));

NOTIFY pgrst, 'reload schema';

-- ── Verification ───────────────────────────────────────────
SELECT
  COUNT(*) FILTER (WHERE customer_id IS NOT NULL) AS linked,
  COUNT(*) FILTER (WHERE customer_id IS NULL)     AS unlinked,
  COUNT(*)                                         AS total
FROM receipts;



-- ===== MIGRATION: 20260426000000_numbering_settings.sql =====
-- ============================================================
-- ProfitKeeper — Customizable document numbering per company
--
-- Adds a `numbering_settings` table so each company can choose
-- prefix, separator, FY inclusion, and zero-padding per doc type.
-- Rewrites `get_next_number` to build the number from the settings.
-- Idempotent.
-- ============================================================

-- ── 1. numbering_settings table ────────────────────────────
CREATE TABLE IF NOT EXISTS numbering_settings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  doc_type        TEXT NOT NULL CHECK (doc_type IN ('invoice','bill','receipt','payment','credit_note')),
  prefix          TEXT NOT NULL,
  separator       TEXT NOT NULL DEFAULT '-' CHECK (separator IN ('-', '/', '_')),
  include_fy      BOOLEAN NOT NULL DEFAULT FALSE,
  fy_format       TEXT NOT NULL DEFAULT 'YY-YY'   -- 'YY-YY' (25-26), 'YYYY-YY' (2025-26), 'YYYY-YYYY' (2025-2026), 'YYYY' (2025)
                    CHECK (fy_format IN ('YY-YY','YYYY-YY','YYYY-YYYY','YYYY')),
  padding         INT  NOT NULL DEFAULT 4 CHECK (padding BETWEEN 1 AND 8),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT numbering_settings_company_doc_uq UNIQUE (company_id, doc_type)
);

CREATE INDEX IF NOT EXISTS numbering_settings_company_idx ON numbering_settings (company_id);

ALTER TABLE numbering_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS numbering_settings_all ON numbering_settings;
CREATE POLICY numbering_settings_all ON numbering_settings
  USING (company_id = my_company_id())
  WITH CHECK (company_id = my_company_id());

-- ── 2. Seed default settings for every existing company ────
-- Default prefixes mirror the legacy hardcoded values.
INSERT INTO numbering_settings (company_id, doc_type, prefix, separator, include_fy, fy_format, padding)
SELECT c.id, t.doc_type, t.prefix, '-', FALSE, 'YY-YY', 4
  FROM companies c
  CROSS JOIN (VALUES
    ('invoice',     'INV'),
    ('bill',        'BILL'),
    ('receipt',     'REC'),
    ('payment',     'PAY'),
    ('credit_note', 'CN')
  ) AS t(doc_type, prefix)
ON CONFLICT (company_id, doc_type) DO NOTHING;

-- ── 3. Helper: format FY string given the chosen format ────
CREATE OR REPLACE FUNCTION pk_format_fy(p_fy TEXT, p_format TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  -- p_fy is always 'YYYY-YYYY' (e.g. '2025-2026')
  SELECT CASE p_format
    WHEN 'YY-YY'      THEN substring(p_fy, 3, 2) || '-' || substring(p_fy, 8, 2)
    WHEN 'YYYY-YY'    THEN substring(p_fy, 1, 4) || '-' || substring(p_fy, 8, 2)
    WHEN 'YYYY-YYYY'  THEN p_fy
    WHEN 'YYYY'       THEN substring(p_fy, 1, 4)
    ELSE substring(p_fy, 3, 2) || '-' || substring(p_fy, 8, 2)
  END
$$;

-- ── 4. Rewritten get_next_number using per-company settings ──
DROP FUNCTION IF EXISTS get_next_number(UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION get_next_number(
  p_company_id  UUID,
  p_type        TEXT,
  p_fiscal_year TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_seq        INT;
  v_settings   numbering_settings%ROWTYPE;
  v_padded     TEXT;
  v_fy_part    TEXT;
BEGIN
  IF p_fiscal_year IS NULL OR p_fiscal_year = '' THEN
    RAISE EXCEPTION 'get_next_number: p_fiscal_year is required';
  END IF;

  -- Load settings; if missing, fall back to defaults
  SELECT * INTO v_settings
    FROM numbering_settings
   WHERE company_id = p_company_id AND doc_type = p_type;

  IF NOT FOUND THEN
    -- Insert defaults on the fly so the next call doesn't repeat the work
    INSERT INTO numbering_settings (company_id, doc_type, prefix)
      VALUES (p_company_id, p_type, CASE p_type
        WHEN 'invoice'     THEN 'INV'
        WHEN 'bill'        THEN 'BILL'
        WHEN 'receipt'     THEN 'REC'
        WHEN 'payment'     THEN 'PAY'
        WHEN 'credit_note' THEN 'CN'
        ELSE upper(p_type)
      END)
    RETURNING * INTO v_settings;
  END IF;

  -- Bump the sequence
  INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
    VALUES (p_company_id, p_type, p_fiscal_year, 1)
  ON CONFLICT (company_id, doc_type, fiscal_year)
    DO UPDATE SET last_seq = document_sequences.last_seq + 1
  RETURNING last_seq INTO v_seq;

  -- Padding is a MINIMUM width — never truncate the sequence number
  v_padded := CASE
    WHEN length(v_seq::TEXT) >= v_settings.padding THEN v_seq::TEXT
    ELSE lpad(v_seq::TEXT, v_settings.padding, '0')
  END;

  IF v_settings.include_fy THEN
    v_fy_part := pk_format_fy(p_fiscal_year, v_settings.fy_format);
    RETURN v_settings.prefix || v_settings.separator || v_fy_part || v_settings.separator || v_padded;
  ELSE
    RETURN v_settings.prefix || v_settings.separator || v_padded;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION get_next_number(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION pk_format_fy(TEXT, TEXT)              TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Verification ──────────────────────────────────────────
-- SELECT * FROM numbering_settings ORDER BY company_id, doc_type;
-- SELECT get_next_number((SELECT id FROM companies LIMIT 1), 'invoice', '2026-2027');  -- preview



-- ===== MIGRATION: 20260502000000_security_hardening.sql =====
-- ============================================================
-- ProfitKeeper — production hardening
--
-- 1. Expand user role support to include admin.
-- 2. Add helper functions for role-aware authorization.
-- 3. Split broad tenant-wide ALL policies into read/write policies so
--    viewers can no longer mutate accounting data from the browser.
-- 4. Guard get_sales_summary against caller-supplied cross-tenant access.
-- ============================================================

ALTER TABLE IF EXISTS user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_role_check;

ALTER TABLE IF EXISTS user_profiles
  ADD CONSTRAINT user_profiles_role_check
  CHECK (role IN ('owner', 'accountant', 'viewer', 'admin'));

CREATE OR REPLACE FUNCTION my_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $$
  SELECT role FROM user_profiles WHERE id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION is_company_writer(target_company_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT my_company_id() = target_company_id
     AND my_role() IN ('owner', 'accountant')
$$;

DROP POLICY IF EXISTS "company_select" ON companies;
DROP POLICY IF EXISTS "company_update" ON companies;
CREATE POLICY "company_select" ON companies FOR SELECT
  USING (id = my_company_id());
CREATE POLICY "company_update" ON companies FOR UPDATE
  USING (is_company_writer(id))
  WITH CHECK (is_company_writer(id));

DROP POLICY IF EXISTS "seq_all" ON document_sequences;
CREATE POLICY "seq_select" ON document_sequences FOR SELECT
  USING (company_id = my_company_id());
CREATE POLICY "seq_write" ON document_sequences FOR ALL
  USING (is_company_writer(company_id))
  WITH CHECK (is_company_writer(company_id));

DROP POLICY IF EXISTS "invoices_all" ON invoices;
CREATE POLICY "invoices_select" ON invoices FOR SELECT
  USING (company_id = my_company_id());
CREATE POLICY "invoices_write" ON invoices FOR ALL
  USING (is_company_writer(company_id))
  WITH CHECK (is_company_writer(company_id));

DROP POLICY IF EXISTS "line_items_all" ON invoice_line_items;
CREATE POLICY "line_items_select" ON invoice_line_items FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM invoices
      WHERE invoices.id = invoice_line_items.invoice_id
        AND invoices.company_id = my_company_id()
    )
  );
CREATE POLICY "line_items_write" ON invoice_line_items FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM invoices
      WHERE invoices.id = invoice_line_items.invoice_id
        AND is_company_writer(invoices.company_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM invoices
      WHERE invoices.id = invoice_line_items.invoice_id
        AND is_company_writer(invoices.company_id)
    )
  );

DROP POLICY IF EXISTS "bills_all" ON bills;
CREATE POLICY "bills_select" ON bills FOR SELECT
  USING (company_id = my_company_id());
CREATE POLICY "bills_write" ON bills FOR ALL
  USING (is_company_writer(company_id))
  WITH CHECK (is_company_writer(company_id));

DROP POLICY IF EXISTS "receipts_all" ON receipts;
CREATE POLICY "receipts_select" ON receipts FOR SELECT
  USING (company_id = my_company_id());
CREATE POLICY "receipts_write" ON receipts FOR ALL
  USING (is_company_writer(company_id))
  WITH CHECK (is_company_writer(company_id));

DROP POLICY IF EXISTS "payments_all" ON payments;
CREATE POLICY "payments_select" ON payments FOR SELECT
  USING (company_id = my_company_id());
CREATE POLICY "payments_write" ON payments FOR ALL
  USING (is_company_writer(company_id))
  WITH CHECK (is_company_writer(company_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'customers') THEN
    EXECUTE 'DROP POLICY IF EXISTS customers_all ON customers';
    EXECUTE 'CREATE POLICY customers_select ON customers FOR SELECT USING (company_id = my_company_id())';
    EXECUTE 'CREATE POLICY customers_write ON customers FOR ALL USING (is_company_writer(company_id)) WITH CHECK (is_company_writer(company_id))';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'vendors') THEN
    EXECUTE 'DROP POLICY IF EXISTS vendors_all ON vendors';
    EXECUTE 'DROP POLICY IF EXISTS vendors_tenant_access ON vendors';
    EXECUTE 'CREATE POLICY vendors_select ON vendors FOR SELECT USING (company_id = my_company_id())';
    EXECUTE 'CREATE POLICY vendors_write ON vendors FOR ALL USING (is_company_writer(company_id)) WITH CHECK (is_company_writer(company_id))';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'credit_notes') THEN
    EXECUTE 'DROP POLICY IF EXISTS credit_notes_all ON credit_notes';
    EXECUTE 'CREATE POLICY credit_notes_select ON credit_notes FOR SELECT USING (company_id = my_company_id())';
    EXECUTE 'CREATE POLICY credit_notes_write ON credit_notes FOR ALL USING (is_company_writer(company_id)) WITH CHECK (is_company_writer(company_id))';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'credit_note_line_items') THEN
    EXECUTE 'DROP POLICY IF EXISTS cn_line_items_all ON credit_note_line_items';
    EXECUTE $sql$
      CREATE POLICY cn_line_items_select ON credit_note_line_items FOR SELECT
      USING (
        EXISTS (
          SELECT 1
          FROM credit_notes
          WHERE credit_notes.id = credit_note_line_items.credit_note_id
            AND credit_notes.company_id = my_company_id()
        )
      )
    $sql$;
    EXECUTE $sql$
      CREATE POLICY cn_line_items_write ON credit_note_line_items FOR ALL
      USING (
        EXISTS (
          SELECT 1
          FROM credit_notes
          WHERE credit_notes.id = credit_note_line_items.credit_note_id
            AND is_company_writer(credit_notes.company_id)
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1
          FROM credit_notes
          WHERE credit_notes.id = credit_note_line_items.credit_note_id
            AND is_company_writer(credit_notes.company_id)
        )
      )
    $sql$;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'numbering_settings') THEN
    EXECUTE 'DROP POLICY IF EXISTS numbering_settings_tenant_access ON numbering_settings';
    EXECUTE 'CREATE POLICY numbering_settings_select ON numbering_settings FOR SELECT USING (company_id = my_company_id())';
    EXECUTE 'CREATE POLICY numbering_settings_write ON numbering_settings FOR ALL USING (is_company_writer(company_id)) WITH CHECK (is_company_writer(company_id))';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION get_sales_summary(
  p_company_id UUID,
  p_date_from  DATE DEFAULT NULL,
  p_date_to    DATE DEFAULT NULL,
  p_search     TEXT DEFAULT NULL,
  p_status     TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF p_company_id IS DISTINCT FROM my_company_id() AND my_role() <> 'admin' THEN
    RAISE EXCEPTION 'Forbidden company access';
  END IF;

  WITH base AS (
    SELECT *
    FROM invoices
    WHERE company_id = p_company_id
      AND (p_date_from IS NULL OR date >= p_date_from)
      AND (p_date_to   IS NULL OR date <= p_date_to)
      AND (
        p_search IS NULL
        OR lower(customer_name) LIKE '%' || lower(p_search) || '%'
        OR lower(invoice_number) LIKE '%' || lower(p_search) || '%'
      )
  )
  SELECT jsonb_build_object(
    'kpis', (
      SELECT jsonb_build_object(
        'total_invoiced',  COALESCE(SUM(total_amount), 0),
        'collected',       COALESCE(SUM(received_amount), 0),
        'outstanding',     COALESCE(SUM(
          CASE WHEN status <> 'Paid'
          THEN total_amount - received_amount - COALESCE(credited_amount, 0)
          ELSE 0 END), 0),
        'overdue',         COALESCE(SUM(
          CASE WHEN status = 'Overdue'
          THEN total_amount - received_amount - COALESCE(credited_amount, 0)
          ELSE 0 END), 0),
        'overdue_count',   COALESCE(SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END), 0),
        'gst_output',      COALESCE(SUM(gst_amount), 0),
        'credits_applied', COALESCE(SUM(COALESCE(credited_amount, 0)), 0)
      )
      FROM base
      WHERE (p_status IS NULL OR status = p_status)
    ),
    'filter_counts', (
      SELECT jsonb_build_object(
        'all',     COUNT(*),
        'draft',   COUNT(*) FILTER (WHERE status = 'Draft'),
        'pending', COUNT(*) FILTER (WHERE status = 'Pending'),
        'partial', COUNT(*) FILTER (WHERE status = 'Partial'),
        'paid',    COUNT(*) FILTER (WHERE status = 'Paid'),
        'overdue', COUNT(*) FILTER (WHERE status = 'Overdue')
      )
      FROM base
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION get_sales_summary(UUID, DATE, DATE, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_sales_summary(UUID, DATE, DATE, TEXT, TEXT) TO authenticated;



-- ===== MIGRATION: 20260502010000_admin_user_management.sql =====
-- ============================================================
-- ProfitKeeper — business user lifecycle
--
-- Adds invite/activation/disable metadata so the platform can manage
-- users for each business directly from the master admin console.
-- ============================================================

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('invited', 'active', 'disabled'));

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS invited_by UUID REFERENCES auth.users(id);

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE user_profiles
SET
  status = COALESCE(status, 'active'),
  invited_at = COALESCE(invited_at, created_at, now()),
  activated_at = COALESCE(activated_at, created_at, now()),
  updated_at = COALESCE(updated_at, now())
WHERE true;

CREATE INDEX IF NOT EXISTS user_profiles_company_id_idx
  ON user_profiles (company_id);

CREATE INDEX IF NOT EXISTS user_profiles_status_idx
  ON user_profiles (status);

CREATE INDEX IF NOT EXISTS user_profiles_email_idx
  ON user_profiles (lower(email));



-- ===== EXTRA BOOTSTRAP: missing gst_filings table =====
CREATE TABLE IF NOT EXISTS gst_filings (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period         TEXT NOT NULL CHECK (period ~ '^\d{4}-\d{2}$'),
  gstr1_status   TEXT NOT NULL DEFAULT 'Pending' CHECK (gstr1_status IN ('Filed', 'Pending', 'Overdue', 'Not due')),
  gstr3b_status  TEXT NOT NULL DEFAULT 'Pending' CHECK (gstr3b_status IN ('Filed', 'Pending', 'Overdue', 'Not due')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT gst_filings_company_period_uq UNIQUE (company_id, period)
);

CREATE INDEX IF NOT EXISTS gst_filings_company_idx ON gst_filings (company_id, period DESC);
ALTER TABLE gst_filings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS gst_filings_select ON gst_filings;
DROP POLICY IF EXISTS gst_filings_write ON gst_filings;
CREATE POLICY gst_filings_select ON gst_filings FOR SELECT USING (company_id = my_company_id());
CREATE POLICY gst_filings_write ON gst_filings FOR ALL USING (is_company_writer(company_id)) WITH CHECK (is_company_writer(company_id));

-- ===== EXTRA BOOTSTRAP: public storage bucket for company logos =====
INSERT INTO storage.buckets (id, name, public)
VALUES ('company-logos', 'company-logos', true)
ON CONFLICT (id) DO NOTHING;
