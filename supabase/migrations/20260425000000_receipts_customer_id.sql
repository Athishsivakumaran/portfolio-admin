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
