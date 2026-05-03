-- ============================================================
-- ProfitKeeper — Production Identity / Organization / RBAC Blueprint
-- ============================================================
--
-- IMPORTANT:
-- This file is a reviewable proposal, not an auto-applied migration.
-- It is designed to be additive and to coexist with the current schema
-- while the backend is migrated from `user_profiles` to the new model.
--
-- Design choice:
-- Use the existing `companies` table as the organization / tenant root.
-- Do not create a second top-level `organizations` table unless the
-- product later needs parent orgs with multiple legal entities.
--
-- Supabase Auth remains the identity provider.
-- `auth.users.id` is the canonical user identity key.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. GLOBAL APP USERS
-- ============================================================

CREATE TABLE IF NOT EXISTS app_users (
  id                  UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  primary_email       TEXT NOT NULL,
  full_name           TEXT,
  avatar_url          TEXT,
  status              TEXT NOT NULL DEFAULT 'active'
                        CHECK (status IN ('pending', 'active', 'disabled')),
  default_company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
  last_login_at       TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS app_users_primary_email_lower_uq
  ON app_users (lower(primary_email));

CREATE INDEX IF NOT EXISTS app_users_default_company_idx
  ON app_users (default_company_id);

COMMENT ON TABLE app_users IS
  'Global application user profile. One row per auth.users identity.';

-- Keep app_users synchronized with auth.users.
CREATE OR REPLACE FUNCTION public.sync_app_user_from_auth()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  INSERT INTO public.app_users (
    id,
    primary_email,
    full_name,
    avatar_url,
    status,
    last_login_at,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(
      NEW.raw_user_meta_data ->> 'full_name',
      NEW.raw_user_meta_data ->> 'name',
      NEW.email
    ),
    NEW.raw_user_meta_data ->> 'avatar_url',
    CASE
      WHEN NEW.banned_until IS NOT NULL AND NEW.banned_until > now() THEN 'disabled'
      ELSE 'active'
    END,
    NULL,
    COALESCE(NEW.created_at, now()),
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET
    primary_email = EXCLUDED.primary_email,
    full_name = COALESCE(EXCLUDED.full_name, app_users.full_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, app_users.avatar_url),
    status = CASE
      WHEN NEW.banned_until IS NOT NULL AND NEW.banned_until > now() THEN 'disabled'
      ELSE app_users.status
    END,
    updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_app_user_from_auth ON auth.users;
CREATE TRIGGER trg_sync_app_user_from_auth
AFTER INSERT OR UPDATE OF email, raw_user_meta_data, banned_until
ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.sync_app_user_from_auth();

-- ============================================================
-- 2. PLATFORM ADMINS
-- ============================================================

CREATE TABLE IF NOT EXISTS platform_admins (
  user_id     UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  granted_by  UUID REFERENCES app_users(id) ON DELETE SET NULL,
  granted_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE platform_admins IS
  'Users with master-admin privileges across all companies.';

-- ============================================================
-- 3. PERMISSIONS AND COMPANY ROLES
-- ============================================================

CREATE TABLE IF NOT EXISTS permissions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code         TEXT NOT NULL UNIQUE,
  resource     TEXT NOT NULL,
  action       TEXT NOT NULL,
  description  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS company_roles (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID REFERENCES companies(id) ON DELETE CASCADE,
  role_key       TEXT NOT NULL,
  name           TEXT NOT NULL,
  description    TEXT,
  is_system      BOOLEAN NOT NULL DEFAULT FALSE,
  is_assignable  BOOLEAN NOT NULL DEFAULT TRUE,
  created_by     UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT company_roles_scope_check
    CHECK (
      (company_id IS NULL AND is_system = TRUE)
      OR company_id IS NOT NULL
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS company_roles_system_key_uq
  ON company_roles (lower(role_key))
  WHERE company_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS company_roles_company_key_uq
  ON company_roles (company_id, lower(role_key))
  WHERE company_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS company_role_permissions (
  role_id        UUID NOT NULL REFERENCES company_roles(id) ON DELETE CASCADE,
  permission_id  UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  granted_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

COMMENT ON TABLE company_roles IS
  'System roles when company_id is null, custom company roles when company_id is set.';

-- ============================================================
-- 4. COMPANY MEMBERSHIPS AND INVITATIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS company_memberships (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  role_id         UUID NOT NULL REFERENCES company_roles(id) ON DELETE RESTRICT,
  membership_status TEXT NOT NULL DEFAULT 'invited'
                    CHECK (membership_status IN ('invited', 'active', 'disabled', 'revoked')),
  invited_by      UUID REFERENCES app_users(id) ON DELETE SET NULL,
  invited_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  activated_at    TIMESTAMPTZ,
  disabled_at     TIMESTAMPTZ,
  revoked_at      TIMESTAMPTZ,
  last_seen_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT company_membership_company_user_uq UNIQUE (company_id, user_id)
);

CREATE INDEX IF NOT EXISTS company_memberships_user_idx
  ON company_memberships (user_id);

CREATE INDEX IF NOT EXISTS company_memberships_company_status_idx
  ON company_memberships (company_id, membership_status);

CREATE OR REPLACE FUNCTION public.validate_company_role_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_role_company UUID;
BEGIN
  SELECT company_id
    INTO v_role_company
    FROM company_roles
   WHERE id = NEW.role_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Role % does not exist', NEW.role_id;
  END IF;

  IF v_role_company IS NOT NULL AND v_role_company <> NEW.company_id THEN
    RAISE EXCEPTION 'Role % does not belong to company %', NEW.role_id, NEW.company_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_company_role_scope_memberships ON company_memberships;
CREATE TRIGGER trg_validate_company_role_scope_memberships
BEFORE INSERT OR UPDATE OF company_id, role_id
ON company_memberships
FOR EACH ROW
EXECUTE FUNCTION public.validate_company_role_scope();

CREATE TABLE IF NOT EXISTS company_invitations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  email               TEXT NOT NULL,
  role_id             UUID NOT NULL REFERENCES company_roles(id) ON DELETE RESTRICT,
  invited_by          UUID REFERENCES app_users(id) ON DELETE SET NULL,
  supabase_auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  app_user_id         UUID REFERENCES app_users(id) ON DELETE SET NULL,
  invite_status       TEXT NOT NULL DEFAULT 'pending'
                        CHECK (invite_status IN ('pending', 'accepted', 'cancelled', 'expired')),
  provider            TEXT NOT NULL DEFAULT 'supabase-auth',
  invite_token_hash   TEXT,
  expires_at          TIMESTAMPTZ,
  accepted_at         TIMESTAMPTZ,
  cancelled_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS company_invitations_company_idx
  ON company_invitations (company_id, invite_status);

CREATE UNIQUE INDEX IF NOT EXISTS company_invitations_pending_email_uq
  ON company_invitations (company_id, lower(email))
  WHERE invite_status = 'pending';

DROP TRIGGER IF EXISTS trg_validate_company_role_scope_invitations ON company_invitations;
CREATE TRIGGER trg_validate_company_role_scope_invitations
BEFORE INSERT OR UPDATE OF company_id, role_id
ON company_invitations
FOR EACH ROW
EXECUTE FUNCTION public.validate_company_role_scope();

-- ============================================================
-- 5. AUDIT EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS audit_events (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_user_id    UUID REFERENCES app_users(id) ON DELETE SET NULL,
  company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
  action           TEXT NOT NULL,
  entity_type      TEXT NOT NULL,
  entity_id        TEXT NOT NULL,
  request_id       TEXT,
  ip_address       INET,
  user_agent       TEXT,
  metadata         JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS audit_events_company_time_idx
  ON audit_events (company_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS audit_events_actor_time_idx
  ON audit_events (actor_user_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS audit_events_action_idx
  ON audit_events (action);

-- ============================================================
-- 6. COMPANY HARDENING
-- ============================================================

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'archived'));

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS slug TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS companies_slug_lower_uq
  ON companies (lower(slug))
  WHERE slug IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS companies_gstin_lower_uq
  ON companies (lower(gstin))
  WHERE gstin IS NOT NULL;

-- Missing table used by the backend admin GST routes.
CREATE TABLE IF NOT EXISTS gst_filings (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period         TEXT NOT NULL CHECK (period ~ '^\d{4}-\d{2}$'),
  gstr1_status   TEXT NOT NULL DEFAULT 'Pending'
                   CHECK (gstr1_status IN ('Filed', 'Pending', 'Overdue', 'Not due')),
  gstr3b_status  TEXT NOT NULL DEFAULT 'Pending'
                   CHECK (gstr3b_status IN ('Filed', 'Pending', 'Overdue', 'Not due')),
  filed_by       UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT gst_filings_company_period_uq UNIQUE (company_id, period)
);

CREATE INDEX IF NOT EXISTS gst_filings_company_idx
  ON gst_filings (company_id, period DESC);

-- ============================================================
-- 7. SAME-COMPANY FOREIGN KEY HARDENING
-- ============================================================

-- Add composite uniqueness to support same-company FKs.
CREATE UNIQUE INDEX IF NOT EXISTS customers_company_id_id_uq
  ON customers (company_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS vendors_company_id_id_uq
  ON vendors (company_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS invoices_company_id_id_uq
  ON invoices (company_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS bills_company_id_id_uq
  ON bills (company_id, id);

-- Customer / vendor ownership
ALTER TABLE invoices
  DROP CONSTRAINT IF EXISTS invoices_customer_company_fk;
ALTER TABLE invoices
  ADD CONSTRAINT invoices_customer_company_fk
  FOREIGN KEY (company_id, customer_id)
  REFERENCES customers (company_id, id)
  ON DELETE SET NULL;

ALTER TABLE bills
  DROP CONSTRAINT IF EXISTS bills_vendor_company_fk;
ALTER TABLE bills
  ADD CONSTRAINT bills_vendor_company_fk
  FOREIGN KEY (company_id, vendor_id)
  REFERENCES vendors (company_id, id)
  ON DELETE SET NULL;

-- Receipt / payment ownership
ALTER TABLE receipts
  DROP CONSTRAINT IF EXISTS receipts_invoice_company_fk;
ALTER TABLE receipts
  ADD CONSTRAINT receipts_invoice_company_fk
  FOREIGN KEY (company_id, invoice_id)
  REFERENCES invoices (company_id, id)
  ON DELETE SET NULL;

ALTER TABLE receipts
  DROP CONSTRAINT IF EXISTS receipts_customer_company_fk;
ALTER TABLE receipts
  ADD CONSTRAINT receipts_customer_company_fk
  FOREIGN KEY (company_id, customer_id)
  REFERENCES customers (company_id, id)
  ON DELETE SET NULL;

ALTER TABLE payments
  DROP CONSTRAINT IF EXISTS payments_bill_company_fk;
ALTER TABLE payments
  ADD CONSTRAINT payments_bill_company_fk
  FOREIGN KEY (company_id, bill_id)
  REFERENCES bills (company_id, id)
  ON DELETE SET NULL;

ALTER TABLE payments
  DROP CONSTRAINT IF EXISTS payments_vendor_company_fk;
ALTER TABLE payments
  ADD CONSTRAINT payments_vendor_company_fk
  FOREIGN KEY (company_id, vendor_id)
  REFERENCES vendors (company_id, id)
  ON DELETE SET NULL;

ALTER TABLE credit_notes
  DROP CONSTRAINT IF EXISTS credit_notes_invoice_company_fk;
ALTER TABLE credit_notes
  ADD CONSTRAINT credit_notes_invoice_company_fk
  FOREIGN KEY (company_id, invoice_id)
  REFERENCES invoices (company_id, id)
  ON DELETE RESTRICT;

-- ============================================================
-- 8. PERMISSION HELPERS
-- ============================================================

CREATE OR REPLACE FUNCTION current_app_user_id()
RETURNS UUID
LANGUAGE SQL
STABLE
AS $$
  SELECT auth.uid()
$$;

CREATE OR REPLACE FUNCTION is_platform_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM platform_admins
    WHERE user_id = current_app_user_id()
  )
$$;

CREATE OR REPLACE FUNCTION has_company_permission(target_company_id UUID, permission_code TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT
    is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM company_memberships m
      JOIN company_roles r
        ON r.id = m.role_id
      JOIN company_role_permissions rp
        ON rp.role_id = r.id
      JOIN permissions p
        ON p.id = rp.permission_id
      WHERE m.user_id = current_app_user_id()
        AND m.company_id = target_company_id
        AND m.membership_status = 'active'
        AND p.code = permission_code
    )
$$;

-- ============================================================
-- 9. SEED PERMISSIONS
-- ============================================================

INSERT INTO permissions (code, resource, action, description) VALUES
  ('company.read', 'company', 'read', 'View company profile and settings'),
  ('company.manage', 'company', 'manage', 'Update company profile and business settings'),
  ('team.read', 'team', 'read', 'View team members'),
  ('team.invite', 'team', 'invite', 'Invite team members'),
  ('team.manage', 'team', 'manage', 'Change roles, disable members, transfer access'),
  ('customer.read', 'customer', 'read', 'View customers'),
  ('customer.write', 'customer', 'write', 'Create, update, archive customers'),
  ('vendor.read', 'vendor', 'read', 'View vendors'),
  ('vendor.write', 'vendor', 'write', 'Create, update, archive vendors'),
  ('invoice.read', 'invoice', 'read', 'View invoices'),
  ('invoice.write', 'invoice', 'write', 'Create and update invoices'),
  ('invoice.approve', 'invoice', 'approve', 'Approve or issue invoices'),
  ('bill.read', 'bill', 'read', 'View bills'),
  ('bill.write', 'bill', 'write', 'Create and update bills'),
  ('receipt.read', 'receipt', 'read', 'View receipts'),
  ('receipt.write', 'receipt', 'write', 'Create and update receipts'),
  ('payment.read', 'payment', 'read', 'View payments'),
  ('payment.write', 'payment', 'write', 'Create and update payments'),
  ('credit_note.read', 'credit_note', 'read', 'View credit notes'),
  ('credit_note.write', 'credit_note', 'write', 'Create and delete credit notes'),
  ('report.read', 'report', 'read', 'View reports, statements, and exports'),
  ('gst.read', 'gst', 'read', 'View GST reports and filing status'),
  ('admin.entries.review', 'admin_entries', 'review', 'Perform cross-tenant admin review actions')
ON CONFLICT (code) DO NOTHING;

-- Seed system roles.
INSERT INTO company_roles (company_id, role_key, name, description, is_system, is_assignable)
VALUES
  (NULL, 'owner', 'Owner', 'Full business access including settings and team management', TRUE, TRUE),
  (NULL, 'accountant', 'Accountant', 'Operational accounting access without platform privileges', TRUE, TRUE),
  (NULL, 'viewer', 'Viewer', 'Read-only business access', TRUE, TRUE)
ON CONFLICT DO NOTHING;

-- Grant system role permissions.
WITH owner_role AS (
  SELECT id FROM company_roles WHERE company_id IS NULL AND role_key = 'owner'
),
accountant_role AS (
  SELECT id FROM company_roles WHERE company_id IS NULL AND role_key = 'accountant'
),
viewer_role AS (
  SELECT id FROM company_roles WHERE company_id IS NULL AND role_key = 'viewer'
),
perm AS (
  SELECT id, code FROM permissions
)
INSERT INTO company_role_permissions (role_id, permission_id)
SELECT owner_role.id, perm.id
FROM owner_role
CROSS JOIN perm
ON CONFLICT DO NOTHING;

WITH accountant_role AS (
  SELECT id FROM company_roles WHERE company_id IS NULL AND role_key = 'accountant'
),
perm AS (
  SELECT id, code FROM permissions
  WHERE code IN (
    'company.read',
    'customer.read', 'customer.write',
    'vendor.read', 'vendor.write',
    'invoice.read', 'invoice.write', 'invoice.approve',
    'bill.read', 'bill.write',
    'receipt.read', 'receipt.write',
    'payment.read', 'payment.write',
    'credit_note.read', 'credit_note.write',
    'report.read',
    'gst.read'
  )
)
INSERT INTO company_role_permissions (role_id, permission_id)
SELECT accountant_role.id, perm.id
FROM accountant_role
CROSS JOIN perm
ON CONFLICT DO NOTHING;

WITH viewer_role AS (
  SELECT id FROM company_roles WHERE company_id IS NULL AND role_key = 'viewer'
),
perm AS (
  SELECT id, code FROM permissions
  WHERE code IN (
    'company.read',
    'customer.read',
    'vendor.read',
    'invoice.read',
    'bill.read',
    'receipt.read',
    'payment.read',
    'credit_note.read',
    'report.read',
    'gst.read'
  )
)
INSERT INTO company_role_permissions (role_id, permission_id)
SELECT viewer_role.id, perm.id
FROM viewer_role
CROSS JOIN perm
ON CONFLICT DO NOTHING;

-- ============================================================
-- 10. BACKFILL FROM CURRENT user_profiles
-- ============================================================

INSERT INTO app_users (id, primary_email, full_name, status, created_at, updated_at, last_login_at)
SELECT
  up.id,
  COALESCE(up.email, au.email, ''),
  COALESCE(up.full_name, au.raw_user_meta_data ->> 'full_name', au.raw_user_meta_data ->> 'name', up.email, au.email),
  CASE
    WHEN COALESCE(up.status, 'active') = 'disabled' THEN 'disabled'
    ELSE 'active'
  END,
  COALESCE(up.created_at, now()),
  now(),
  up.last_login_at
FROM user_profiles up
LEFT JOIN auth.users au
  ON au.id = up.id
ON CONFLICT (id) DO UPDATE
SET
  primary_email = EXCLUDED.primary_email,
  full_name = COALESCE(EXCLUDED.full_name, app_users.full_name),
  updated_at = now();

INSERT INTO platform_admins (user_id, granted_at)
SELECT up.id, COALESCE(up.activated_at, up.created_at, now())
FROM user_profiles up
WHERE up.role = 'admin'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO company_memberships (
  company_id,
  user_id,
  role_id,
  membership_status,
  invited_by,
  invited_at,
  activated_at,
  disabled_at,
  last_seen_at,
  created_at,
  updated_at
)
SELECT
  up.company_id,
  up.id,
  r.id,
  CASE
    WHEN COALESCE(up.status, 'active') = 'disabled' THEN 'disabled'
    WHEN COALESCE(up.status, 'active') = 'invited' THEN 'invited'
    ELSE 'active'
  END,
  up.invited_by,
  COALESCE(up.invited_at, up.created_at, now()),
  up.activated_at,
  up.disabled_at,
  up.last_login_at,
  COALESCE(up.created_at, now()),
  now()
FROM user_profiles up
JOIN company_roles r
  ON r.company_id IS NULL
 AND r.role_key = up.role
WHERE up.company_id IS NOT NULL
  AND up.role IN ('owner', 'accountant', 'viewer')
ON CONFLICT (company_id, user_id) DO NOTHING;

UPDATE app_users au
SET default_company_id = membership.company_id
FROM (
  SELECT DISTINCT ON (m.user_id)
    m.user_id,
    m.company_id
  FROM company_memberships m
  WHERE m.membership_status = 'active'
  ORDER BY m.user_id, m.created_at ASC
) AS membership
WHERE au.id = membership.user_id
  AND au.default_company_id IS NULL;

-- ============================================================
-- END
-- ============================================================
