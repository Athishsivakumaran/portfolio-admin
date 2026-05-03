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
