-- ============================================================
-- ProfitKeeper — Organizations + Capabilities + RBAC Proposal
-- ============================================================
--
-- This proposal is the organizations-first version of the production schema.
-- It is intentionally not wired into live migrations yet because:
--
-- 1. current code still reads/writes `companies`
-- 2. this is a cross-cutting migration touching auth, permissions, and FKs
-- 3. the safe path is: review -> migrate backend reads/writes -> backfill -> cut over
--
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. ORGANIZATIONS (tenant root)
-- ============================================================

CREATE TABLE IF NOT EXISTS organizations (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                   TEXT NOT NULL,
  name                   TEXT NOT NULL,
  legal_name             TEXT,
  gstin                  TEXT,
  pan                    TEXT,
  state                  TEXT NOT NULL,
  state_code             TEXT,
  address                TEXT,
  city                   TEXT,
  pincode                TEXT,
  phone                  TEXT,
  email                  TEXT,
  website                TEXT,
  owner_name             TEXT,
  business_type          TEXT,
  msme_number            TEXT,
  financial_year_start   TEXT DEFAULT '04-01',
  logo_url               TEXT,
  bank_name              TEXT,
  bank_account           TEXT,
  bank_ifsc              TEXT,
  bank_branch            TEXT,
  invoice_declaration    TEXT,
  invoice_jurisdiction   TEXT,
  invoice_notes          TEXT,
  status                 TEXT NOT NULL DEFAULT 'active'
                           CHECK (status IN ('active', 'suspended', 'archived')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS organizations_slug_lower_uq
  ON organizations (lower(slug));

CREATE UNIQUE INDEX IF NOT EXISTS organizations_gstin_lower_uq
  ON organizations (lower(gstin))
  WHERE gstin IS NOT NULL;

-- ============================================================
-- 2. GLOBAL APP USERS
-- ============================================================

CREATE TABLE IF NOT EXISTS app_users (
  id                       UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  primary_email            TEXT NOT NULL,
  full_name                TEXT,
  avatar_url               TEXT,
  status                   TEXT NOT NULL DEFAULT 'active'
                             CHECK (status IN ('pending', 'active', 'disabled')),
  default_organization_id  UUID REFERENCES organizations(id) ON DELETE SET NULL,
  last_login_at            TIMESTAMPTZ,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS app_users_email_lower_uq
  ON app_users (lower(primary_email));

-- ============================================================
-- 3. PLATFORM ADMINS
-- ============================================================

CREATE TABLE IF NOT EXISTS platform_admins (
  user_id      UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  granted_by   UUID REFERENCES app_users(id) ON DELETE SET NULL,
  granted_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 4. CAPABILITIES AND ROLES
-- ============================================================

CREATE TABLE IF NOT EXISTS capabilities (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code         TEXT NOT NULL UNIQUE,
  domain       TEXT NOT NULL,
  action       TEXT NOT NULL,
  description  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roles (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_key                 TEXT NOT NULL,
  name                     TEXT NOT NULL,
  description              TEXT,
  role_scope               TEXT NOT NULL
                             CHECK (role_scope IN ('system', 'platform_managed', 'organization_managed')),
  owning_organization_id   UUID REFERENCES organizations(id) ON DELETE CASCADE,
  created_by_user_id       UUID REFERENCES app_users(id) ON DELETE SET NULL,
  is_assignable            BOOLEAN NOT NULL DEFAULT TRUE,
  is_mutable               BOOLEAN NOT NULL DEFAULT TRUE,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT roles_scope_org_check
    CHECK (
      (role_scope = 'organization_managed' AND owning_organization_id IS NOT NULL)
      OR (role_scope IN ('system', 'platform_managed') AND owning_organization_id IS NULL)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS roles_system_key_uq
  ON roles (lower(role_key))
  WHERE role_scope IN ('system', 'platform_managed') AND owning_organization_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS roles_org_key_uq
  ON roles (owning_organization_id, lower(role_key))
  WHERE owning_organization_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS role_capabilities (
  role_id         UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  capability_id   UUID NOT NULL REFERENCES capabilities(id) ON DELETE CASCADE,
  granted_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, capability_id)
);

-- Which roles an organization is allowed to assign.
CREATE TABLE IF NOT EXISTS organization_role_catalog (
  organization_id  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role_id          UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  enabled_by       UUID REFERENCES app_users(id) ON DELETE SET NULL,
  enabled_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, role_id)
);

-- ============================================================
-- 5. MEMBERSHIPS
-- ============================================================

CREATE TABLE IF NOT EXISTS organization_memberships (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id            UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  membership_status  TEXT NOT NULL DEFAULT 'invited'
                       CHECK (membership_status IN ('invited', 'active', 'disabled', 'revoked')),
  invited_by         UUID REFERENCES app_users(id) ON DELETE SET NULL,
  invited_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  activated_at       TIMESTAMPTZ,
  disabled_at        TIMESTAMPTZ,
  revoked_at         TIMESTAMPTZ,
  last_seen_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT organization_memberships_org_user_uq UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS membership_role_assignments (
  membership_id    UUID NOT NULL REFERENCES organization_memberships(id) ON DELETE CASCADE,
  role_id          UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_by      UUID REFERENCES app_users(id) ON DELETE SET NULL,
  assigned_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (membership_id, role_id)
);

-- Ensure assigned role is actually enabled for the membership organization
-- unless it is an organization-managed role owned by the same org.
CREATE OR REPLACE FUNCTION validate_membership_role_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_org_id UUID;
  v_role_scope TEXT;
  v_role_org UUID;
  v_allowed BOOLEAN;
BEGIN
  SELECT organization_id INTO v_org_id
  FROM organization_memberships
  WHERE id = NEW.membership_id;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Membership % not found', NEW.membership_id;
  END IF;

  SELECT role_scope, owning_organization_id
    INTO v_role_scope, v_role_org
  FROM roles
  WHERE id = NEW.role_id;

  IF v_role_scope IS NULL THEN
    RAISE EXCEPTION 'Role % not found', NEW.role_id;
  END IF;

  IF v_role_scope = 'organization_managed' THEN
    v_allowed := (v_role_org = v_org_id);
  ELSE
    SELECT EXISTS (
      SELECT 1
      FROM organization_role_catalog
      WHERE organization_id = v_org_id
        AND role_id = NEW.role_id
    ) INTO v_allowed;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Role % is not allowed for organization %', NEW.role_id, v_org_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_membership_role_assignment ON membership_role_assignments;
CREATE TRIGGER trg_validate_membership_role_assignment
BEFORE INSERT OR UPDATE
ON membership_role_assignments
FOR EACH ROW
EXECUTE FUNCTION validate_membership_role_assignment();

-- ============================================================
-- 6. INVITATIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS organization_invitations (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id       UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email                 TEXT NOT NULL,
  role_id               UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  invited_by            UUID REFERENCES app_users(id) ON DELETE SET NULL,
  auth_user_id          UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  app_user_id           UUID REFERENCES app_users(id) ON DELETE SET NULL,
  invitation_status     TEXT NOT NULL DEFAULT 'pending'
                           CHECK (invitation_status IN ('pending', 'accepted', 'cancelled', 'expired')),
  expires_at            TIMESTAMPTZ,
  accepted_at           TIMESTAMPTZ,
  cancelled_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS organization_invitations_pending_email_uq
  ON organization_invitations (organization_id, lower(email))
  WHERE invitation_status = 'pending';

-- ============================================================
-- 7. AUDIT
-- ============================================================

CREATE TABLE IF NOT EXISTS audit_events (
  id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_user_id        UUID REFERENCES app_users(id) ON DELETE SET NULL,
  actor_is_impersonating BOOLEAN NOT NULL DEFAULT FALSE,
  target_user_id       UUID REFERENCES app_users(id) ON DELETE SET NULL,
  organization_id      UUID REFERENCES organizations(id) ON DELETE SET NULL,
  action               TEXT NOT NULL,
  entity_type          TEXT NOT NULL,
  entity_id            TEXT NOT NULL,
  request_id           TEXT,
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- ============================================================
-- 8. ORGANIZATION-SCOPED ACCOUNTING TABLE EXAMPLES
-- ============================================================
--
-- The existing tables should ultimately use organization_id instead of company_id.
-- Example shape:
--
-- invoices.organization_id -> organizations.id
-- bills.organization_id -> organizations.id
-- receipts.organization_id -> organizations.id
-- payments.organization_id -> organizations.id
-- customers.organization_id -> organizations.id
-- vendors.organization_id -> organizations.id
-- credit_notes.organization_id -> organizations.id
--
-- and child links should be same-organization composite FKs.

-- ============================================================
-- 9. PERMISSION HELPER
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

CREATE OR REPLACE FUNCTION has_organization_capability(target_organization_id UUID, capability_code TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT
    is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM organization_memberships m
      JOIN membership_role_assignments mra
        ON mra.membership_id = m.id
      JOIN role_capabilities rc
        ON rc.role_id = mra.role_id
      JOIN capabilities c
        ON c.id = rc.capability_id
      WHERE m.user_id = current_app_user_id()
        AND m.organization_id = target_organization_id
        AND m.membership_status = 'active'
        AND c.code = capability_code
    )
$$;

-- ============================================================
-- 10. SEED CAPABILITIES
-- ============================================================

INSERT INTO capabilities (code, domain, action, description) VALUES
  ('platform.dashboard.read', 'platform', 'read', 'Read global platform dashboard'),
  ('platform.organization.create', 'platform_organization', 'create', 'Create organizations'),
  ('platform.organization.read', 'platform_organization', 'read', 'Read organizations'),
  ('platform.organization.update', 'platform_organization', 'update', 'Update organizations'),
  ('platform.organization.suspend', 'platform_organization', 'suspend', 'Suspend organizations'),
  ('platform.organization.archive', 'platform_organization', 'archive', 'Archive organizations'),
  ('platform.user.read', 'platform_user', 'read', 'Read platform users'),
  ('platform.user.invite', 'platform_user', 'invite', 'Invite users'),
  ('platform.user.disable', 'platform_user', 'disable', 'Disable users'),
  ('platform.user.enable', 'platform_user', 'enable', 'Enable users'),
  ('platform.role.create', 'platform_role', 'create', 'Create roles'),
  ('platform.role.update', 'platform_role', 'update', 'Update roles'),
  ('platform.role.delete', 'platform_role', 'delete', 'Delete roles'),
  ('platform.role.assign_to_organization', 'platform_role', 'assign', 'Enable roles for organizations'),
  ('platform.audit.read', 'platform_audit', 'read', 'Read audit events'),
  ('platform.gst.read_global', 'platform_gst', 'read', 'Read cross-organization GST data'),
  ('platform.gst.update_global', 'platform_gst', 'update', 'Update filing status globally'),
  ('platform.entries.read_global', 'platform_entries', 'read', 'Read cross-organization entries'),
  ('platform.entries.correct_global', 'platform_entries', 'correct', 'Correct entries globally'),
  ('platform.impersonation.start', 'platform_impersonation', 'start', 'Start impersonation'),
  ('platform.impersonation.stop', 'platform_impersonation', 'stop', 'Stop impersonation'),
  ('organization.read', 'organization', 'read', 'Read organization'),
  ('organization.update_profile', 'organization', 'update_profile', 'Update organization profile'),
  ('organization.update_compliance', 'organization', 'update_compliance', 'Update compliance settings'),
  ('organization.update_bank_details', 'organization', 'update_bank_details', 'Update bank details'),
  ('organization.update_branding', 'organization', 'update_branding', 'Update branding and logo'),
  ('organization.numbering.read', 'organization_numbering', 'read', 'Read numbering settings'),
  ('organization.numbering.write', 'organization_numbering', 'write', 'Update numbering settings'),
  ('team.read', 'team', 'read', 'Read organization team'),
  ('team.invite', 'team', 'invite', 'Invite organization members'),
  ('team.update_role', 'team', 'update_role', 'Change organization member roles'),
  ('team.disable_member', 'team', 'disable_member', 'Disable organization members'),
  ('team.enable_member', 'team', 'enable_member', 'Enable organization members'),
  ('team.remove_member', 'team', 'remove_member', 'Remove organization members'),
  ('customer.read', 'customer', 'read', 'Read customers'),
  ('customer.create', 'customer', 'create', 'Create customers'),
  ('customer.update', 'customer', 'update', 'Update customers'),
  ('customer.archive', 'customer', 'archive', 'Archive customers'),
  ('vendor.read', 'vendor', 'read', 'Read vendors'),
  ('vendor.create', 'vendor', 'create', 'Create vendors'),
  ('vendor.update', 'vendor', 'update', 'Update vendors'),
  ('vendor.archive', 'vendor', 'archive', 'Archive vendors'),
  ('invoice.read', 'invoice', 'read', 'Read invoices'),
  ('invoice.create', 'invoice', 'create', 'Create invoices'),
  ('invoice.update', 'invoice', 'update', 'Update invoices'),
  ('invoice.delete', 'invoice', 'delete', 'Delete invoices'),
  ('invoice.approve', 'invoice', 'approve', 'Approve or issue invoices'),
  ('invoice.export', 'invoice', 'export', 'Export invoices'),
  ('invoice.download_pdf', 'invoice', 'download_pdf', 'Download invoice PDFs'),
  ('bill.read', 'bill', 'read', 'Read bills'),
  ('bill.create', 'bill', 'create', 'Create bills'),
  ('bill.update', 'bill', 'update', 'Update bills'),
  ('bill.delete', 'bill', 'delete', 'Delete bills'),
  ('bill.export', 'bill', 'export', 'Export bills'),
  ('receipt.read', 'receipt', 'read', 'Read receipts'),
  ('receipt.create', 'receipt', 'create', 'Create receipts'),
  ('receipt.update', 'receipt', 'update', 'Update receipts'),
  ('receipt.delete', 'receipt', 'delete', 'Delete receipts'),
  ('payment.read', 'payment', 'read', 'Read payments'),
  ('payment.create', 'payment', 'create', 'Create payments'),
  ('payment.update', 'payment', 'update', 'Update payments'),
  ('payment.delete', 'payment', 'delete', 'Delete payments'),
  ('credit_note.read', 'credit_note', 'read', 'Read credit notes'),
  ('credit_note.create', 'credit_note', 'create', 'Create credit notes'),
  ('credit_note.delete', 'credit_note', 'delete', 'Delete credit notes'),
  ('report.read', 'report', 'read', 'Read reports'),
  ('report.export', 'report', 'export', 'Export reports'),
  ('statement.read', 'statement', 'read', 'Read statements'),
  ('statement.export', 'statement', 'export', 'Export statements'),
  ('gst.read', 'gst', 'read', 'Read GST data')
ON CONFLICT (code) DO NOTHING;

-- ============================================================
-- 11. SEED BUILT-IN ROLES
-- ============================================================

INSERT INTO roles (role_key, name, description, role_scope, is_assignable, is_mutable)
VALUES
  ('owner', 'Owner', 'Full organization access', 'system', TRUE, FALSE),
  ('accountant', 'Accountant', 'Operational accounting access', 'system', TRUE, FALSE),
  ('viewer', 'Viewer', 'Read-only organization access', 'system', TRUE, FALSE)
ON CONFLICT DO NOTHING;

-- The exact role-to-capability mapping should be applied in a follow-up migration
-- after backend enforcement is switched to capability checks.

-- ============================================================
-- END
-- ============================================================
