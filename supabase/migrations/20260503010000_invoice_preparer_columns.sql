-- ============================================================
-- ProfitKeeper — Invoice preparer / updater columns
-- ============================================================

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS prepared_by_name TEXT;

CREATE INDEX IF NOT EXISTS idx_invoices_updated_by ON invoices(updated_by);
