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
