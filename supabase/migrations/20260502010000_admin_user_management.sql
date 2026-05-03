-- ============================================================
-- ProfitKeeper — business user lifecycle
--
-- Adds invite/activation/disable metadata so the platform can manage
-- users for each business directly from the master admin console.
-- ============================================================

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('invited', 'active', 'disabled'));

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS invited_by UUID REFERENCES auth.users(id);

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS user_profiles
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE user_profiles
SET
  status = COALESCE(status, 'active'),
  invited_at = COALESCE(invited_at, created_at, now()),
  activated_at = COALESCE(activated_at, created_at, now()),
  updated_at = COALESCE(updated_at, now())
WHERE true;

CREATE INDEX IF NOT EXISTS user_profiles_company_id_idx
  ON user_profiles (company_id);

CREATE INDEX IF NOT EXISTS user_profiles_status_idx
  ON user_profiles (status);

CREATE INDEX IF NOT EXISTS user_profiles_email_idx
  ON user_profiles (lower(email));
