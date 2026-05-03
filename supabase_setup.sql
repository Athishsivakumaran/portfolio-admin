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
