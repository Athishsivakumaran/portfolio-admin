-- ============================================================
-- ProfitKeeper — Seed Dummy Data + Apply Missing Migration
-- Run in: Supabase → SQL Editor → New Query
-- Safe to re-run (uses IF NOT EXISTS / ON CONFLICT DO NOTHING)
-- ============================================================

-- ── STEP 1: Apply missing schema additions ───────────────────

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

-- Add missing columns to receipts and payments
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS invoice_number text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS bill_number    text;

-- Add new columns to invoice_line_items
ALTER TABLE invoice_line_items ADD COLUMN IF NOT EXISTS hsn_sac          text;
ALTER TABLE invoice_line_items ADD COLUMN IF NOT EXISTS unit             text DEFAULT 'NOS';
ALTER TABLE invoice_line_items ADD COLUMN IF NOT EXISTS discount_percent numeric(5,2) DEFAULT 0;

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_invoices_company_date_desc    ON invoices(company_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_company_status       ON invoices(company_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_name_lower  ON invoices(company_id, lower(customer_name));
CREATE INDEX IF NOT EXISTS idx_invoices_invoice_number_lower ON invoices(company_id, lower(invoice_number));
CREATE INDEX IF NOT EXISTS idx_invoices_created_by           ON invoices(created_by);

-- ── STEP 2: Apply get_sales_summary RPC ─────────────────────

CREATE OR REPLACE FUNCTION get_sales_summary(
  p_company_id uuid,
  p_date_from  date DEFAULT NULL,
  p_date_to    date DEFAULT NULL,
  p_search     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_result jsonb;
BEGIN
  WITH scoped AS (
    SELECT *
    FROM invoices
    WHERE company_id = p_company_id
      AND (p_date_from IS NULL OR date >= p_date_from)
      AND (p_date_to   IS NULL OR date <= p_date_to)
      AND (
        p_search IS NULL
        OR lower(customer_name)  LIKE '%' || lower(p_search) || '%'
        OR lower(invoice_number) LIKE '%' || lower(p_search) || '%'
      )
  )
  SELECT jsonb_build_object(
    'kpis', jsonb_build_object(
      'total_invoiced', COALESCE(SUM(total_amount), 0),
      'collected',      COALESCE(SUM(received_amount), 0),
      'outstanding',    COALESCE(SUM(CASE WHEN status <> 'Paid' THEN total_amount - received_amount ELSE 0 END), 0),
      'overdue',        COALESCE(SUM(CASE WHEN status = 'Overdue' THEN total_amount - received_amount ELSE 0 END), 0),
      'overdue_count',  COALESCE(SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END), 0),
      'gst_output',     COALESCE(SUM(gst_amount), 0)
    ),
    'filter_counts', jsonb_build_object(
      'all',     COUNT(*),
      'draft',   COUNT(*) FILTER (WHERE status = 'Draft'),
      'pending', COUNT(*) FILTER (WHERE status = 'Pending'),
      'partial', COUNT(*) FILTER (WHERE status = 'Partial'),
      'paid',    COUNT(*) FILTER (WHERE status = 'Paid'),
      'overdue', COUNT(*) FILTER (WHERE status = 'Overdue')
    )
  ) INTO v_result
  FROM scoped;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION get_sales_summary TO authenticated;

-- ── STEP 3: Seed Dummy Data ──────────────────────────────────
-- Uses the first company_id found in user_profiles.
-- If your company_id differs, replace v_cid below.

DO $$
DECLARE
  v_cid uuid;

  -- Invoice IDs
  inv1  uuid := gen_random_uuid();
  inv2  uuid := gen_random_uuid();
  inv3  uuid := gen_random_uuid();
  inv4  uuid := gen_random_uuid();
  inv5  uuid := gen_random_uuid();
  inv6  uuid := gen_random_uuid();
  inv7  uuid := gen_random_uuid();
  inv8  uuid := gen_random_uuid();
  inv9  uuid := gen_random_uuid();
  inv10 uuid := gen_random_uuid();
  inv11 uuid := gen_random_uuid();
  inv12 uuid := gen_random_uuid();

  -- Bill IDs
  bill1 uuid := gen_random_uuid();
  bill2 uuid := gen_random_uuid();
  bill3 uuid := gen_random_uuid();
  bill4 uuid := gen_random_uuid();
  bill5 uuid := gen_random_uuid();
  bill6 uuid := gen_random_uuid();
  bill7 uuid := gen_random_uuid();

BEGIN
  -- Get company_id from first user_profiles row
  SELECT company_id INTO v_cid FROM user_profiles LIMIT 1;

  IF v_cid IS NULL THEN
    RAISE EXCEPTION 'No user_profiles found. Please log in to the app first, then re-run this script.';
  END IF;

  RAISE NOTICE 'Seeding data for company_id: %', v_cid;

  -- ── Seed document_sequences ──────────────────────────────
  INSERT INTO document_sequences (company_id, doc_type, last_seq) VALUES
    (v_cid, 'invoice', 12),
    (v_cid, 'bill',    7),
    (v_cid, 'receipt', 5),
    (v_cid, 'payment', 4)
  ON CONFLICT (company_id, doc_type) DO UPDATE SET last_seq = EXCLUDED.last_seq;

  -- ── Seed customers ───────────────────────────────────────
  INSERT INTO customers (id, company_id, name, gstin, state, phone, email, is_active, payment_terms_days) VALUES
    (gen_random_uuid(), v_cid, 'Tata Motors Ltd',        '27AAACT2727Q1ZW', 'Maharashtra',    '02261074000', 'accounts@tatamotors.com',  true, 30),
    (gen_random_uuid(), v_cid, 'Infosys BPM Ltd',        '29AAACI1681G1ZK', 'Karnataka',      '08022408400', 'billing@infosys.com',       true, 45),
    (gen_random_uuid(), v_cid, 'Wipro Technologies',     '29AAACW0867H1ZO', 'Karnataka',      '08028440011', 'vendor.payments@wipro.com', true, 30),
    (gen_random_uuid(), v_cid, 'HDFC Bank Ltd',          '24AAACH4750G1ZK', 'Gujarat',        '02266316000', 'corporate@hdfcbank.com',    true, 15),
    (gen_random_uuid(), v_cid, 'Mahindra & Mahindra',   '27AAACM3025K1ZE', 'Maharashtra',    '02224901441', 'ap@mahindra.com',           true, 30),
    (gen_random_uuid(), v_cid, 'Sun Pharma Industries',  '24AAACS4838M1ZZ', 'Gujarat',        '02240494000', 'finance@sunpharma.com',     true, 60),
    (gen_random_uuid(), v_cid, 'Bajaj Auto Ltd',         '27AAACB4150P1ZU', 'Maharashtra',    '02027472851', 'accounts@bajajauto.com',    true, 30)
  ON CONFLICT DO NOTHING;

  -- ── Seed invoices ────────────────────────────────────────
  -- INV-0001 to INV-0012, mix of Paid/Partial/Pending/Overdue/Draft
  INSERT INTO invoices (
    id, company_id, invoice_number, date, due_date,
    customer_name, customer_gstin, place_of_supply,
    gst_type, gst_rate,
    taxable_amount, cgst_amount, sgst_amount, igst_amount, gst_amount, total_amount,
    received_amount, status, notes
  ) VALUES
  -- Paid invoices
  (inv1,  v_cid, 'INV-0001', '2026-01-10', '2026-02-09', 'Tata Motors Ltd',       '27AAACT2727Q1ZW', 'Maharashtra', 'CGST+SGST', 18, 85000.00,  7650.00,  7650.00, 0,        15300.00, 100300.00, 100300.00, 'Paid',    'ERP consulting Q3'),
  (inv2,  v_cid, 'INV-0002', '2026-01-15', '2026-02-14', 'Infosys BPM Ltd',       '29AAACI1681G1ZK', 'Karnataka',  'IGST',      18, 120000.00, 0,        0,        21600.00, 21600.00, 141600.00, 141600.00, 'Paid',    'Software development retainer'),
  (inv3,  v_cid, 'INV-0003', '2026-02-01', '2026-03-03', 'Wipro Technologies',    '29AAACW0867H1ZO', 'Karnataka',  'IGST',      18, 75000.00,  0,        0,        13500.00, 13500.00,  88500.00,  88500.00, 'Paid',    'IT support Jan 2026'),

  -- Partial
  (inv4,  v_cid, 'INV-0004', '2026-02-10', '2026-03-12', 'HDFC Bank Ltd',         '24AAACH4750G1ZK', 'Gujarat',    'IGST',      18, 200000.00, 0,        0,        36000.00, 36000.00, 236000.00, 118000.00, 'Partial', 'Cloud infra setup Phase 1'),
  (inv5,  v_cid, 'INV-0005', '2026-02-20', '2026-03-22', 'Mahindra & Mahindra',  '27AAACM3025K1ZE', 'Maharashtra', 'CGST+SGST', 18, 45000.00,  4050.00,  4050.00, 0,         8100.00,  53100.00,  25000.00, 'Partial', 'Yearly AMC contract'),

  -- Pending (within due date)
  (inv6,  v_cid, 'INV-0006', '2026-03-05', '2026-04-30', 'Sun Pharma Industries', '24AAACS4838M1ZZ', 'Gujarat',    'IGST',      18, 95000.00,  0,        0,        17100.00, 17100.00, 112100.00,  0,        'Pending', 'Regulatory compliance tool'),
  (inv7,  v_cid, 'INV-0007', '2026-03-15', '2026-04-30', 'Bajaj Auto Ltd',        '27AAACB4150P1ZU', 'Maharashtra', 'CGST+SGST', 18, 60000.00,  5400.00,  5400.00, 0,        10800.00,  70800.00,  0,        'Pending', 'Logistics software license'),
  (inv8,  v_cid, 'INV-0008', '2026-03-20', '2026-04-30', 'Tata Motors Ltd',       '27AAACT2727Q1ZW', 'Maharashtra', 'CGST+SGST', 18, 150000.00, 13500.00, 13500.00, 0,        27000.00, 177000.00,  0,        'Pending', 'Dealer portal customisation'),
  (inv9,  v_cid, 'INV-0009', '2026-04-01', '2026-04-30', 'Infosys BPM Ltd',       '29AAACI1681G1ZK', 'Karnataka',  'IGST',      18, 80000.00,  0,        0,        14400.00, 14400.00,  94400.00,  0,        'Pending', 'April retainer'),

  -- Overdue
  (inv10, v_cid, 'INV-0010', '2026-01-05', '2026-02-04', 'Wipro Technologies',    '29AAACW0867H1ZO', 'Karnataka',  'IGST',      18, 55000.00,  0,        0,         9900.00,  9900.00,  64900.00,  0,        'Overdue', 'Dec 2025 services'),
  (inv11, v_cid, 'INV-0011', '2025-12-20', '2026-01-19', 'Mahindra & Mahindra',  '27AAACM3025K1ZE', 'Maharashtra', 'CGST+SGST', 18, 38000.00,  3420.00,  3420.00,  0,         6840.00,  44840.00,  0,        'Overdue', 'Support contract renewal'),

  -- Draft
  (inv12, v_cid, NULL,        '2026-04-10', '2026-05-10', 'Sun Pharma Industries', '24AAACS4838M1ZZ', 'Gujarat',    'IGST',      18, 110000.00, 0,        0,        19800.00, 19800.00, 129800.00,  0,        'Draft',   'Q1 FY27 proposal')
  ON CONFLICT (id) DO NOTHING;

  -- ── Seed invoice line items ──────────────────────────────
  INSERT INTO invoice_line_items (invoice_id, description, hsn_sac, unit, quantity, rate, discount_percent, amount, sort_order) VALUES
  -- INV-0001 (Tata Motors, ₹85,000 taxable)
  (inv1, 'ERP Consulting Services',        '998314', 'HRS', 50,   1200.00, 0,    60000.00, 0),
  (inv1, 'System Integration Support',     '998315', 'HRS', 25,   1000.00, 0,    25000.00, 1),

  -- INV-0002 (Infosys, ₹120,000 taxable)
  (inv2, 'Software Development Retainer',  '998313', 'MON', 1,  120000.00, 0,   120000.00, 0),

  -- INV-0003 (Wipro, ₹75,000 taxable)
  (inv3, 'IT Infrastructure Support',      '998316', 'HRS', 60,   1200.00, 4.17, 75000.00, 0),

  -- INV-0004 (HDFC, ₹200,000 taxable)
  (inv4, 'Cloud Migration — Phase 1',      '998319', 'NOS', 1,  120000.00, 0,   120000.00, 0),
  (inv4, 'Security Assessment',            '998318', 'NOS', 1,   80000.00, 0,    80000.00, 1),

  -- INV-0005 (Mahindra, ₹45,000 taxable)
  (inv5, 'Annual Maintenance Contract',    '998731', 'YRS', 1,   45000.00, 0,    45000.00, 0),

  -- INV-0006 (Sun Pharma, ₹95,000 taxable)
  (inv6, 'Regulatory Compliance Tool',     '998313', 'NOS', 1,   95000.00, 0,    95000.00, 0),

  -- INV-0007 (Bajaj, ₹60,000 taxable)
  (inv7, 'Logistics Software — Annual Lic','998313', 'NOS', 1,   60000.00, 0,    60000.00, 0),

  -- INV-0008 (Tata, ₹150,000 taxable)
  (inv8, 'Dealer Portal Customisation',    '998313', 'HRS', 100, 1500.00,  0,   150000.00, 0),

  -- INV-0009 (Infosys, ₹80,000 taxable)
  (inv9, 'April 2026 Retainer',            '998313', 'MON', 1,   80000.00, 0,    80000.00, 0),

  -- INV-0010 (Wipro, ₹55,000 taxable)
  (inv10,'Dec 2025 IT Services',           '998316', 'HRS', 55,  1000.00,  0,    55000.00, 0),

  -- INV-0011 (Mahindra, ₹38,000 taxable)
  (inv11,'Support Contract Renewal',       '998731', 'NOS', 1,   38000.00, 0,    38000.00, 0),

  -- INV-0012 Draft (Sun Pharma, ₹110,000 taxable)
  (inv12,'Q1 FY27 Managed Services',       '998313', 'MON', 3,   36000.00, 0.91, 110000.00, 0)
  ON CONFLICT DO NOTHING;

  -- ── Seed bills ───────────────────────────────────────────
  INSERT INTO bills (
    id, company_id, bill_number, date, due_date,
    vendor_name, vendor_gstin, gl_account,
    gst_type, gst_rate,
    taxable_amount, cgst_amount, sgst_amount, igst_amount, gst_amount, total_amount,
    paid_amount, status, notes
  ) VALUES
  (bill1, v_cid, 'BILL-0001', '2026-01-08',  '2026-02-07',  'Amazon Web Services',        NULL,              'Cloud & Hosting',        'IGST',      18,  32000.00, 0,       0,       5760.00,  5760.00,  37760.00,  37760.00, 'Paid',    'AWS Jan 2026 usage'),
  (bill2, v_cid, 'BILL-0002', '2026-01-20',  '2026-02-19',  'Office Depot India Pvt Ltd', '27AAAOO1234A1Z5', 'Office Supplies',        'CGST+SGST', 12,  8500.00,  510.00,  510.00,  0,         1020.00,   9520.00,   9520.00,  'Paid',    'Stationery & supplies'),
  (bill3, v_cid, 'BILL-0003', '2026-02-05',  '2026-03-07',  'QuickBooks India',            NULL,              'Software Subscriptions',  'IGST',      18,  15000.00, 0,       0,       2700.00,   2700.00,  17700.00,  17700.00, 'Paid',    'Accounting software annual'),
  (bill4, v_cid, 'BILL-0004', '2026-02-15',  '2026-03-17',  'Airtel Business',             '27AABCA1234B1ZC', 'Utilities',              'CGST+SGST', 18,  12000.00, 1080.00, 1080.00, 0,         2160.00,  14160.00,   7000.00,  'Partial', 'Leased line Feb 2026'),
  (bill5, v_cid, 'BILL-0005', '2026-03-01',  '2026-03-31',  'Amazon Web Services',         NULL,              'Cloud & Hosting',        'IGST',      18,  35000.00, 0,       0,       6300.00,   6300.00,  41300.00,  0,        'Pending', 'AWS Mar 2026 usage'),
  (bill6, v_cid, 'BILL-0006', '2026-03-10',  '2026-04-09',  'Zoho Corporation',            '33AACCZ1234C1ZE', 'Software Subscriptions',  'CGST+SGST', 18,  22000.00, 1980.00, 1980.00, 0,         3960.00,  25960.00,  0,        'Pending', 'Zoho CRM annual plan'),
  (bill7, v_cid, 'BILL-0007', '2025-12-15',  '2026-01-14',  'DHL Logistics India',         '27AABCD5678D1ZH', 'Courier & Freight',      'CGST+SGST', 18,  5500.00,  495.00,  495.00,  0,          990.00,   6490.00,  0,        'Overdue', 'Dec 2025 courier charges')
  ON CONFLICT (id) DO NOTHING;

  -- ── Seed receipts ─────────────────────────────────────────
  INSERT INTO receipts (
    company_id, receipt_number, date, customer_name,
    receipt_type, invoice_id, invoice_number,
    narration, payment_mode, reference_number,
    amount, tds_amount, net_received
  ) VALUES
  (v_cid, 'REC-0001', '2026-01-25', 'Tata Motors Ltd',
   'invoice', inv1, 'INV-0001', 'Payment for INV-0001', 'NEFT', 'NEFT2601250001',
   100300.00, 0, 100300.00),

  (v_cid, 'REC-0002', '2026-02-05', 'Infosys BPM Ltd',
   'invoice', inv2, 'INV-0002', 'Full settlement INV-0002', 'NEFT', 'NEFT2602050012',
   141600.00, 0, 141600.00),

  (v_cid, 'REC-0003', '2026-02-20', 'Wipro Technologies',
   'invoice', inv3, 'INV-0003', 'Payment for IT support Jan', 'UPI', 'UPI2602200034',
   88500.00, 0, 88500.00),

  (v_cid, 'REC-0004', '2026-03-01', 'HDFC Bank Ltd',
   'invoice', inv4, 'INV-0004', 'Advance — Phase 1', 'IMPS', 'IMPS2603010056',
   118000.00, 0, 118000.00),

  (v_cid, 'REC-0005', '2026-03-15', 'Mahindra & Mahindra',
   'invoice', inv5, 'INV-0005', 'Part payment AMC', 'Cheque', 'CHQ-009234',
   25000.00, 0, 25000.00)
  ON CONFLICT DO NOTHING;

  -- ── Seed payments ─────────────────────────────────────────
  INSERT INTO payments (
    company_id, payment_number, date, vendor_name,
    payment_type, bill_id, bill_number,
    narration, payment_mode, reference_number,
    amount, tds_amount, net_paid
  ) VALUES
  (v_cid, 'PAY-0001', '2026-01-28', 'Amazon Web Services',
   'bill', bill1, 'BILL-0001', 'AWS Jan settlement', 'NEFT', 'NEFT2601280099',
   37760.00, 0, 37760.00),

  (v_cid, 'PAY-0002', '2026-02-10', 'Office Depot India Pvt Ltd',
   'bill', bill2, 'BILL-0002', 'Office supplies Feb', 'Cash', NULL,
   9520.00, 0, 9520.00),

  (v_cid, 'PAY-0003', '2026-02-22', 'QuickBooks India',
   'bill', bill3, 'BILL-0003', 'QB annual subscription', 'UPI', 'UPI2602220078',
   17700.00, 0, 17700.00),

  (v_cid, 'PAY-0004', '2026-03-10', 'Airtel Business',
   'bill', bill4, 'BILL-0004', 'Partial leased line payment', 'NEFT', 'NEFT2603100045',
   7000.00, 0, 7000.00)
  ON CONFLICT DO NOTHING;

  RAISE NOTICE 'Dummy data seeded successfully for company_id: %', v_cid;
END $$;
