-- ============================================================
-- ProfitKeeper — Invoice line item GST rate
-- ============================================================

ALTER TABLE invoice_line_items
  ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18;
