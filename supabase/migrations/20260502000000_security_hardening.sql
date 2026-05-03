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
