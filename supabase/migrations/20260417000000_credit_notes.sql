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
