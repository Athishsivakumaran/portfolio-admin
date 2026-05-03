-- ============================================================
-- ProfitKeeper — Customizable document numbering per company
--
-- Adds a `numbering_settings` table so each company can choose
-- prefix, separator, FY inclusion, and zero-padding per doc type.
-- Rewrites `get_next_number` to build the number from the settings.
-- Idempotent.
-- ============================================================

-- ── 1. numbering_settings table ────────────────────────────
CREATE TABLE IF NOT EXISTS numbering_settings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  doc_type        TEXT NOT NULL CHECK (doc_type IN ('invoice','bill','receipt','payment','credit_note')),
  prefix          TEXT NOT NULL,
  separator       TEXT NOT NULL DEFAULT '-' CHECK (separator IN ('-', '/', '_')),
  include_fy      BOOLEAN NOT NULL DEFAULT FALSE,
  fy_format       TEXT NOT NULL DEFAULT 'YY-YY'   -- 'YY-YY' (25-26), 'YYYY-YY' (2025-26), 'YYYY-YYYY' (2025-2026), 'YYYY' (2025)
                    CHECK (fy_format IN ('YY-YY','YYYY-YY','YYYY-YYYY','YYYY')),
  padding         INT  NOT NULL DEFAULT 4 CHECK (padding BETWEEN 1 AND 8),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT numbering_settings_company_doc_uq UNIQUE (company_id, doc_type)
);

CREATE INDEX IF NOT EXISTS numbering_settings_company_idx ON numbering_settings (company_id);

ALTER TABLE numbering_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS numbering_settings_all ON numbering_settings;
CREATE POLICY numbering_settings_all ON numbering_settings
  USING (company_id = my_company_id())
  WITH CHECK (company_id = my_company_id());

-- ── 2. Seed default settings for every existing company ────
-- Default prefixes mirror the legacy hardcoded values.
INSERT INTO numbering_settings (company_id, doc_type, prefix, separator, include_fy, fy_format, padding)
SELECT c.id, t.doc_type, t.prefix, '-', FALSE, 'YY-YY', 4
  FROM companies c
  CROSS JOIN (VALUES
    ('invoice',     'INV'),
    ('bill',        'BILL'),
    ('receipt',     'REC'),
    ('payment',     'PAY'),
    ('credit_note', 'CN')
  ) AS t(doc_type, prefix)
ON CONFLICT (company_id, doc_type) DO NOTHING;

-- ── 3. Helper: format FY string given the chosen format ────
CREATE OR REPLACE FUNCTION pk_format_fy(p_fy TEXT, p_format TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  -- p_fy is always 'YYYY-YYYY' (e.g. '2025-2026')
  SELECT CASE p_format
    WHEN 'YY-YY'      THEN substring(p_fy, 3, 2) || '-' || substring(p_fy, 8, 2)
    WHEN 'YYYY-YY'    THEN substring(p_fy, 1, 4) || '-' || substring(p_fy, 8, 2)
    WHEN 'YYYY-YYYY'  THEN p_fy
    WHEN 'YYYY'       THEN substring(p_fy, 1, 4)
    ELSE substring(p_fy, 3, 2) || '-' || substring(p_fy, 8, 2)
  END
$$;

-- ── 4. Rewritten get_next_number using per-company settings ──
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
  v_seq        INT;
  v_settings   numbering_settings%ROWTYPE;
  v_padded     TEXT;
  v_fy_part    TEXT;
BEGIN
  IF p_fiscal_year IS NULL OR p_fiscal_year = '' THEN
    RAISE EXCEPTION 'get_next_number: p_fiscal_year is required';
  END IF;

  -- Load settings; if missing, fall back to defaults
  SELECT * INTO v_settings
    FROM numbering_settings
   WHERE company_id = p_company_id AND doc_type = p_type;

  IF NOT FOUND THEN
    -- Insert defaults on the fly so the next call doesn't repeat the work
    INSERT INTO numbering_settings (company_id, doc_type, prefix)
      VALUES (p_company_id, p_type, CASE p_type
        WHEN 'invoice'     THEN 'INV'
        WHEN 'bill'        THEN 'BILL'
        WHEN 'receipt'     THEN 'REC'
        WHEN 'payment'     THEN 'PAY'
        WHEN 'credit_note' THEN 'CN'
        ELSE upper(p_type)
      END)
    RETURNING * INTO v_settings;
  END IF;

  -- Bump the sequence
  INSERT INTO document_sequences (company_id, doc_type, fiscal_year, last_seq)
    VALUES (p_company_id, p_type, p_fiscal_year, 1)
  ON CONFLICT (company_id, doc_type, fiscal_year)
    DO UPDATE SET last_seq = document_sequences.last_seq + 1
  RETURNING last_seq INTO v_seq;

  -- Padding is a MINIMUM width — never truncate the sequence number
  v_padded := CASE
    WHEN length(v_seq::TEXT) >= v_settings.padding THEN v_seq::TEXT
    ELSE lpad(v_seq::TEXT, v_settings.padding, '0')
  END;

  IF v_settings.include_fy THEN
    v_fy_part := pk_format_fy(p_fiscal_year, v_settings.fy_format);
    RETURN v_settings.prefix || v_settings.separator || v_fy_part || v_settings.separator || v_padded;
  ELSE
    RETURN v_settings.prefix || v_settings.separator || v_padded;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION get_next_number(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION pk_format_fy(TEXT, TEXT)              TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Verification ──────────────────────────────────────────
-- SELECT * FROM numbering_settings ORDER BY company_id, doc_type;
-- SELECT get_next_number((SELECT id FROM companies LIMIT 1), 'invoice', '2026-2027');  -- preview
