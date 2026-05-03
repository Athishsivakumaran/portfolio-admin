-- ============================================================
-- ProfitKeeper — FY-scoped document numbering (v2)
--
-- Idempotent + collision-safe. Safe to run from a clean DB or
-- on top of a partially-applied earlier attempt.
--
-- Sections:
--   1. pk_fy_from_date() helper + generated `fiscal_year` columns.
--   2. Reconcile cross-FY duplicates by suffixing with /<FY>;
--      when multiple non-kept rows share an FY, also append -N.
--   3. Repartition document_sequences on (company_id, doc_type, fiscal_year).
--   4. Rewrite get_next_number(p_company_id, p_type, p_fiscal_year).
--   5. Defence-in-depth repair pass (any remaining
--      (company, FY, number) duplicates → append -DUPn).
--   6. Unique partial indexes.
-- ============================================================

-- ── 1. fiscal_year generated columns ────────────────────────
CREATE OR REPLACE FUNCTION pk_fy_from_date(d DATE)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN d IS NULL THEN NULL
    WHEN EXTRACT(MONTH FROM d) >= 4
      THEN EXTRACT(YEAR FROM d)::int::text || '-' || (EXTRACT(YEAR FROM d)::int + 1)::text
    ELSE (EXTRACT(YEAR FROM d)::int - 1)::text || '-' || EXTRACT(YEAR FROM d)::int::text
  END
$$;

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

ALTER TABLE receipts
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

ALTER TABLE credit_notes
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT
    GENERATED ALWAYS AS (pk_fy_from_date(date)) STORED;

-- ── 2. Reconcile cross-FY duplicates ────────────────────────
-- Within each (company_id, <number>) group:
--   * Keep the row with the most recent fiscal_year as the canonical.
--   * Suffix other rows with "/<fiscal_year>".
--   * If multiple non-kept rows share an FY, also append "-<N>" so they
--     don't collide with each other.
-- The `NOT LIKE '%/%'` filter skips rows that an earlier run already
-- suffixed — re-running this migration is a no-op for those rows.

-- Invoices
WITH ranked AS (
  SELECT id, company_id, invoice_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, invoice_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, invoice_number) AS cnt
    FROM invoices
   WHERE invoice_number IS NOT NULL
     AND invoice_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, invoice_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, invoice_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, invoice_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE invoices i
   SET invoice_number = t.invoice_number || '/' || t.fiscal_year ||
                        CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE i.id = t.id;

-- Bills
WITH ranked AS (
  SELECT id, company_id, bill_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, bill_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, bill_number) AS cnt
    FROM bills
   WHERE bill_number IS NOT NULL
     AND bill_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, bill_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, bill_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, bill_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE bills b
   SET bill_number = t.bill_number || '/' || t.fiscal_year ||
                     CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE b.id = t.id;

-- Receipts
WITH ranked AS (
  SELECT id, company_id, receipt_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, receipt_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, receipt_number) AS cnt
    FROM receipts
   WHERE receipt_number IS NOT NULL
     AND receipt_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, receipt_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, receipt_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, receipt_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE receipts r
   SET receipt_number = t.receipt_number || '/' || t.fiscal_year ||
                        CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE r.id = t.id;

-- Payments
WITH ranked AS (
  SELECT id, company_id, payment_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, payment_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, payment_number) AS cnt
    FROM payments
   WHERE payment_number IS NOT NULL
     AND payment_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, payment_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, payment_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, payment_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE payments p
   SET payment_number = t.payment_number || '/' || t.fiscal_year ||
                        CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE p.id = t.id;

-- Credit Notes
WITH ranked AS (
  SELECT id, company_id, credit_note_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, credit_note_number
           ORDER BY fiscal_year DESC, date DESC, created_at DESC
         ) AS rn,
         COUNT(*) OVER (PARTITION BY company_id, credit_note_number) AS cnt
    FROM credit_notes
   WHERE credit_note_number IS NOT NULL
     AND credit_note_number NOT LIKE '%/%'
),
to_rename AS (
  SELECT id, credit_note_number, fiscal_year,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, credit_note_number, fiscal_year
           ORDER BY id
         ) AS fy_rn,
         COUNT(*) OVER (
           PARTITION BY company_id, credit_note_number, fiscal_year
         ) AS fy_cnt
    FROM ranked
   WHERE rn > 1 AND cnt > 1
)
UPDATE credit_notes c
   SET credit_note_number = t.credit_note_number || '/' || t.fiscal_year ||
                            CASE WHEN t.fy_cnt > 1 THEN '-' || t.fy_rn ELSE '' END
  FROM to_rename t
 WHERE c.id = t.id;

-- ── 3. Repartition document_sequences ───────────────────────
ALTER TABLE document_sequences
  ADD COLUMN IF NOT EXISTS fiscal_year TEXT;

ALTER TABLE document_sequences DROP CONSTRAINT IF EXISTS document_sequences_pkey;
DELETE FROM document_sequences;

ALTER TABLE document_sequences ALTER COLUMN fiscal_year SET NOT NULL;
ALTER TABLE document_sequences
  ADD CONSTRAINT document_sequences_pkey
  PRIMARY KEY (company_id, doc_type, fiscal_year);

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'invoice', fiscal_year,
       MAX((regexp_match(invoice_number, '([0-9]+)$'))[1]::int)
  FROM invoices
 WHERE invoice_number IS NOT NULL
   AND invoice_number NOT LIKE '%/%'
   AND invoice_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'bill', fiscal_year,
       MAX((regexp_match(bill_number, '([0-9]+)$'))[1]::int)
  FROM bills
 WHERE bill_number IS NOT NULL
   AND bill_number NOT LIKE '%/%'
   AND bill_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'receipt', fiscal_year,
       MAX((regexp_match(receipt_number, '([0-9]+)$'))[1]::int)
  FROM receipts
 WHERE receipt_number IS NOT NULL
   AND receipt_number NOT LIKE '%/%'
   AND receipt_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'payment', fiscal_year,
       MAX((regexp_match(payment_number, '([0-9]+)$'))[1]::int)
  FROM payments
 WHERE payment_number IS NOT NULL
   AND payment_number NOT LIKE '%/%'
   AND payment_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
SELECT company_id, 'credit_note', fiscal_year,
       MAX((regexp_match(credit_note_number, '([0-9]+)$'))[1]::int)
  FROM credit_notes
 WHERE credit_note_number IS NOT NULL
   AND credit_note_number NOT LIKE '%/%'
   AND credit_note_number NOT LIKE '%-DUP%'
 GROUP BY company_id, fiscal_year
ON CONFLICT DO NOTHING;

-- ── 4. get_next_number with FY parameter ────────────────────
DROP FUNCTION IF EXISTS get_next_number(UUID, TEXT);
DROP FUNCTION IF EXISTS get_next_number(UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION get_next_number(
  p_company_id  UUID,
  p_type        TEXT,
  p_fiscal_year TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_seq    INT;
  v_prefix TEXT;
BEGIN
  IF p_fiscal_year IS NULL OR p_fiscal_year = '' THEN
    RAISE EXCEPTION 'get_next_number: p_fiscal_year is required';
  END IF;

  v_prefix := CASE p_type
    WHEN 'invoice'     THEN 'INV'
    WHEN 'bill'        THEN 'BILL'
    WHEN 'receipt'     THEN 'REC'
    WHEN 'payment'     THEN 'PAY'
    WHEN 'credit_note' THEN 'CN'
    ELSE upper(p_type)
  END;

  INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
    VALUES (p_company_id, p_type, p_fiscal_year, 1)
  ON CONFLICT (company_id, doc_type, fiscal_year)
    DO UPDATE SET last_seq = document_sequences.last_seq + 1
  RETURNING last_seq INTO v_seq;

  RETURN v_prefix || '-' || lpad(v_seq::TEXT, 4, '0');
END;
$$;

GRANT EXECUTE ON FUNCTION get_next_number(UUID, TEXT, TEXT) TO authenticated;

-- ── 5. Catch-all repair pass ────────────────────────────────
-- Catches any remaining (company_id, fiscal_year, <number>) duplicates,
-- regardless of how they got there (e.g. leftover from a partial earlier
-- run). Renames the 2nd, 3rd, ... occurrence with -DUPn suffix.

WITH dupes AS (
  SELECT id, invoice_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, invoice_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, invoice_number
         ) AS cnt
    FROM invoices
   WHERE invoice_number IS NOT NULL
)
UPDATE invoices i
   SET invoice_number = d.invoice_number || '-DUP' || d.rn
  FROM dupes d
 WHERE i.id = d.id AND d.rn > 1 AND d.cnt > 1;

WITH dupes AS (
  SELECT id, bill_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, bill_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, bill_number
         ) AS cnt
    FROM bills
   WHERE bill_number IS NOT NULL
)
UPDATE bills b
   SET bill_number = d.bill_number || '-DUP' || d.rn
  FROM dupes d
 WHERE b.id = d.id AND d.rn > 1 AND d.cnt > 1;

WITH dupes AS (
  SELECT id, receipt_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, receipt_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, receipt_number
         ) AS cnt
    FROM receipts
   WHERE receipt_number IS NOT NULL
)
UPDATE receipts r
   SET receipt_number = d.receipt_number || '-DUP' || d.rn
  FROM dupes d
 WHERE r.id = d.id AND d.rn > 1 AND d.cnt > 1;

WITH dupes AS (
  SELECT id, payment_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, payment_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, payment_number
         ) AS cnt
    FROM payments
   WHERE payment_number IS NOT NULL
)
UPDATE payments p
   SET payment_number = d.payment_number || '-DUP' || d.rn
  FROM dupes d
 WHERE p.id = d.id AND d.rn > 1 AND d.cnt > 1;

WITH dupes AS (
  SELECT id, credit_note_number,
         ROW_NUMBER() OVER (
           PARTITION BY company_id, fiscal_year, credit_note_number
           ORDER BY date, created_at, id
         ) AS rn,
         COUNT(*) OVER (
           PARTITION BY company_id, fiscal_year, credit_note_number
         ) AS cnt
    FROM credit_notes
   WHERE credit_note_number IS NOT NULL
)
UPDATE credit_notes c
   SET credit_note_number = d.credit_note_number || '-DUP' || d.rn
  FROM dupes d
 WHERE c.id = d.id AND d.rn > 1 AND d.cnt > 1;

-- ── 6. Unique partial indexes ───────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS invoices_company_fy_number_unique
  ON invoices (company_id, fiscal_year, invoice_number)
  WHERE invoice_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS bills_company_fy_number_unique
  ON bills (company_id, fiscal_year, bill_number)
  WHERE bill_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS receipts_company_fy_number_unique
  ON receipts (company_id, fiscal_year, receipt_number)
  WHERE receipt_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payments_company_fy_number_unique
  ON payments (company_id, fiscal_year, payment_number)
  WHERE payment_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS credit_notes_company_fy_number_unique
  ON credit_notes (company_id, fiscal_year, credit_note_number)
  WHERE credit_note_number IS NOT NULL;
