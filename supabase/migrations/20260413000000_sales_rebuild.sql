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
