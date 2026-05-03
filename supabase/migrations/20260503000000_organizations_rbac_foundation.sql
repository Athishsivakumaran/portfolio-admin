-- ============================================================
-- ProfitKeeper — organizations + capabilities foundation
--
-- This migration introduces the production target identity / RBAC
-- model while keeping the current companies + user_profiles based app
-- working. Existing writes are mirrored into the new schema through
-- compatibility triggers until the codebase fully cuts over.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 0. HARDEN CURRENT ROOT TABLES SO THEY MATCH THE APP CONTRACT
-- ============================================================

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS slug TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS legal_name TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS state_code TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS logo_url TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS bank_name TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS bank_account TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS bank_ifsc TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS bank_branch TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS invoice_declaration TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS invoice_jurisdiction TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS invoice_notes TEXT;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'archived'));

CREATE UNIQUE INDEX IF NOT EXISTS companies_slug_lower_uq
  ON companies (lower(slug))
  WHERE slug IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS companies_gstin_lower_uq
  ON companies (lower(gstin))
  WHERE gstin IS NOT NULL;

DROP TRIGGER IF EXISTS companies_updated_at ON companies;
CREATE TRIGGER companies_updated_at
  BEFORE UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE user_profiles
  ALTER COLUMN company_id DROP NOT NULL;

ALTER TABLE user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_admin_company_check;

ALTER TABLE user_profiles
  ADD CONSTRAINT user_profiles_admin_company_check
  CHECK (
    role = 'admin'
    OR company_id IS NOT NULL
  );

-- ============================================================
-- 1. ORGANIZATIONS (NEW TENANT ROOT)
-- ============================================================

CREATE TABLE IF NOT EXISTS organizations (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                   TEXT,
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
  source_company_id      UUID UNIQUE REFERENCES companies(id) ON DELETE CASCADE,
  status                 TEXT NOT NULL DEFAULT 'active'
                           CHECK (status IN ('active', 'suspended', 'archived')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS organizations_slug_lower_uq
  ON organizations (lower(slug))
  WHERE slug IS NOT NULL;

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
  status                   TEXT NOT NULL DEFAULT 'pending'
                             CHECK (status IN ('pending', 'active', 'disabled')),
  default_organization_id  UUID REFERENCES organizations(id) ON DELETE SET NULL,
  last_login_at            TIMESTAMPTZ,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS app_users_email_lower_uq
  ON app_users (lower(primary_email));

CREATE INDEX IF NOT EXISTS app_users_default_org_idx
  ON app_users (default_organization_id);

-- ============================================================
-- 3. PLATFORM ADMINS
-- ============================================================

CREATE TABLE IF NOT EXISTS platform_admins (
  user_id      UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  granted_by   UUID REFERENCES app_users(id) ON DELETE SET NULL,
  granted_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 4. CAPABILITIES / ROLES / MEMBERSHIPS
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

CREATE TABLE IF NOT EXISTS organization_role_catalog (
  organization_id  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role_id          UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  enabled_by       UUID REFERENCES app_users(id) ON DELETE SET NULL,
  enabled_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, role_id)
);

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

CREATE INDEX IF NOT EXISTS organization_memberships_user_idx
  ON organization_memberships (user_id);

CREATE INDEX IF NOT EXISTS organization_memberships_org_status_idx
  ON organization_memberships (organization_id, membership_status);

CREATE TABLE IF NOT EXISTS membership_role_assignments (
  membership_id    UUID NOT NULL REFERENCES organization_memberships(id) ON DELETE CASCADE,
  role_id          UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_by      UUID REFERENCES app_users(id) ON DELETE SET NULL,
  assigned_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (membership_id, role_id)
);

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

CREATE TABLE IF NOT EXISTS audit_events (
  id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_user_id          UUID REFERENCES app_users(id) ON DELETE SET NULL,
  actor_is_impersonating BOOLEAN NOT NULL DEFAULT FALSE,
  target_user_id         UUID REFERENCES app_users(id) ON DELETE SET NULL,
  organization_id        UUID REFERENCES organizations(id) ON DELETE SET NULL,
  action                 TEXT NOT NULL,
  entity_type            TEXT NOT NULL,
  entity_id              TEXT NOT NULL,
  request_id             TEXT,
  metadata               JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS audit_events_org_time_idx
  ON audit_events (organization_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS audit_events_actor_time_idx
  ON audit_events (actor_user_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS audit_events_action_idx
  ON audit_events (action);

-- ============================================================
-- 5. HELPER FUNCTIONS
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
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_admins
    WHERE user_id = auth.uid()
  )
$$;

CREATE OR REPLACE FUNCTION has_any_active_membership()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships
    WHERE user_id = auth.uid()
      AND membership_status = 'active'
  )
$$;

CREATE OR REPLACE FUNCTION is_active_organization_member(target_organization_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships
    WHERE user_id = auth.uid()
      AND organization_id = target_organization_id
      AND membership_status = 'active'
  )
$$;

CREATE OR REPLACE FUNCTION has_organization_capability(target_organization_id UUID, capability_code TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.organization_memberships m
      JOIN public.membership_role_assignments mra
        ON mra.membership_id = m.id
      JOIN public.role_capabilities rc
        ON rc.role_id = mra.role_id
      JOIN public.capabilities c
        ON c.id = rc.capability_id
      WHERE m.user_id = auth.uid()
        AND m.organization_id = target_organization_id
        AND m.membership_status = 'active'
        AND c.code = capability_code
    )
$$;

GRANT EXECUTE ON FUNCTION current_app_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION has_any_active_membership() TO authenticated;
GRANT EXECUTE ON FUNCTION is_active_organization_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION has_organization_capability(UUID, TEXT) TO authenticated;

-- ============================================================
-- 6. VALIDATION / SYNC TRIGGERS
-- ============================================================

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

CREATE OR REPLACE FUNCTION pk_sync_auth_user_to_app_user()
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
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', NEW.email),
    NEW.raw_user_meta_data ->> 'avatar_url',
    'pending',
    COALESCE(NEW.created_at, now()),
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET
    primary_email = COALESCE(NULLIF(EXCLUDED.primary_email, ''), public.app_users.primary_email),
    full_name = COALESCE(EXCLUDED.full_name, public.app_users.full_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.app_users.avatar_url),
    updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_auth_user_to_app_user ON auth.users;
CREATE TRIGGER trg_sync_auth_user_to_app_user
  AFTER INSERT OR UPDATE
  ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.pk_sync_auth_user_to_app_user();

CREATE OR REPLACE FUNCTION pk_sync_company_to_organization()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM organizations WHERE id = OLD.id;
    RETURN OLD;
  END IF;

  INSERT INTO organizations (
    id,
    slug,
    name,
    legal_name,
    gstin,
    pan,
    state,
    state_code,
    address,
    city,
    pincode,
    phone,
    email,
    website,
    owner_name,
    business_type,
    msme_number,
    financial_year_start,
    logo_url,
    bank_name,
    bank_account,
    bank_ifsc,
    bank_branch,
    invoice_declaration,
    invoice_jurisdiction,
    invoice_notes,
    source_company_id,
    status,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.slug,
    NEW.name,
    COALESCE(NEW.legal_name, NEW.name),
    NEW.gstin,
    NEW.pan,
    NEW.state,
    NEW.state_code,
    NEW.address,
    NEW.city,
    NEW.pincode,
    NEW.phone,
    NEW.email,
    NEW.website,
    NEW.owner_name,
    NEW.business_type,
    NEW.msme_number,
    COALESCE(NEW.financial_year_start, '04-01'),
    NEW.logo_url,
    NEW.bank_name,
    NEW.bank_account,
    NEW.bank_ifsc,
    NEW.bank_branch,
    NEW.invoice_declaration,
    NEW.invoice_jurisdiction,
    NEW.invoice_notes,
    NEW.id,
    COALESCE(NEW.status, 'active'),
    COALESCE(NEW.created_at, now()),
    COALESCE(NEW.updated_at, NEW.created_at, now())
  )
  ON CONFLICT (id) DO UPDATE
  SET
    slug = EXCLUDED.slug,
    name = EXCLUDED.name,
    legal_name = EXCLUDED.legal_name,
    gstin = EXCLUDED.gstin,
    pan = EXCLUDED.pan,
    state = EXCLUDED.state,
    state_code = EXCLUDED.state_code,
    address = EXCLUDED.address,
    city = EXCLUDED.city,
    pincode = EXCLUDED.pincode,
    phone = EXCLUDED.phone,
    email = EXCLUDED.email,
    website = EXCLUDED.website,
    owner_name = EXCLUDED.owner_name,
    business_type = EXCLUDED.business_type,
    msme_number = EXCLUDED.msme_number,
    financial_year_start = EXCLUDED.financial_year_start,
    logo_url = EXCLUDED.logo_url,
    bank_name = EXCLUDED.bank_name,
    bank_account = EXCLUDED.bank_account,
    bank_ifsc = EXCLUDED.bank_ifsc,
    bank_branch = EXCLUDED.bank_branch,
    invoice_declaration = EXCLUDED.invoice_declaration,
    invoice_jurisdiction = EXCLUDED.invoice_jurisdiction,
    invoice_notes = EXCLUDED.invoice_notes,
    source_company_id = EXCLUDED.source_company_id,
    status = EXCLUDED.status,
    updated_at = EXCLUDED.updated_at;

  INSERT INTO organization_role_catalog (organization_id, role_id)
  SELECT NEW.id, r.id
  FROM roles r
  WHERE r.role_scope = 'system'
    AND r.role_key IN ('owner', 'accountant', 'viewer')
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION pk_sync_user_profile_to_org_model()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_membership_id UUID;
  v_role_id UUID;
  v_app_status TEXT;
  v_membership_status TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM platform_admins WHERE user_id = OLD.id;
    DELETE FROM membership_role_assignments
    WHERE membership_id IN (
      SELECT id FROM organization_memberships WHERE user_id = OLD.id
    );
    DELETE FROM organization_memberships WHERE user_id = OLD.id;
    UPDATE app_users
    SET default_organization_id = NULL,
        updated_at = now()
    WHERE id = OLD.id;
    RETURN OLD;
  END IF;

  v_app_status := CASE COALESCE(NEW.status, 'active')
    WHEN 'disabled' THEN 'disabled'
    WHEN 'invited' THEN 'pending'
    ELSE 'active'
  END;

  v_membership_status := CASE COALESCE(NEW.status, 'active')
    WHEN 'disabled' THEN 'disabled'
    WHEN 'invited' THEN 'invited'
    ELSE 'active'
  END;

  INSERT INTO app_users (
    id,
    primary_email,
    full_name,
    status,
    default_organization_id,
    last_login_at,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.full_name, NEW.email),
    v_app_status,
    CASE WHEN NEW.role IN ('owner', 'accountant', 'viewer') THEN NEW.company_id ELSE NULL END,
    NEW.last_login_at,
    COALESCE(NEW.created_at, now()),
    COALESCE(NEW.updated_at, now())
  )
  ON CONFLICT (id) DO UPDATE
  SET
    primary_email = COALESCE(NULLIF(EXCLUDED.primary_email, ''), app_users.primary_email),
    full_name = COALESCE(EXCLUDED.full_name, app_users.full_name),
    status = EXCLUDED.status,
    default_organization_id = EXCLUDED.default_organization_id,
    last_login_at = COALESCE(EXCLUDED.last_login_at, app_users.last_login_at),
    updated_at = now();

  IF NEW.role = 'admin' THEN
    INSERT INTO platform_admins (user_id, granted_at)
    VALUES (NEW.id, COALESCE(NEW.activated_at, NEW.created_at, now()))
    ON CONFLICT (user_id) DO NOTHING;

    DELETE FROM membership_role_assignments
    WHERE membership_id IN (
      SELECT id FROM organization_memberships WHERE user_id = NEW.id
    );
    DELETE FROM organization_memberships WHERE user_id = NEW.id;

    UPDATE app_users
    SET default_organization_id = NULL,
        updated_at = now()
    WHERE id = NEW.id;

    RETURN NEW;
  END IF;

  DELETE FROM platform_admins WHERE user_id = NEW.id;

  IF NEW.company_id IS NULL THEN
    DELETE FROM membership_role_assignments
    WHERE membership_id IN (
      SELECT id FROM organization_memberships WHERE user_id = NEW.id
    );
    DELETE FROM organization_memberships WHERE user_id = NEW.id;
    UPDATE app_users
    SET default_organization_id = NULL,
        updated_at = now()
    WHERE id = NEW.id;
    RETURN NEW;
  END IF;

  DELETE FROM membership_role_assignments
  WHERE membership_id IN (
    SELECT id
    FROM organization_memberships
    WHERE user_id = NEW.id
      AND organization_id <> NEW.company_id
  );

  DELETE FROM organization_memberships
  WHERE user_id = NEW.id
    AND organization_id <> NEW.company_id;

  INSERT INTO organization_memberships (
    organization_id,
    user_id,
    membership_status,
    invited_by,
    invited_at,
    activated_at,
    disabled_at,
    last_seen_at,
    created_at,
    updated_at
  )
  VALUES (
    NEW.company_id,
    NEW.id,
    v_membership_status,
    NEW.invited_by,
    COALESCE(NEW.invited_at, NEW.created_at, now()),
    NEW.activated_at,
    NEW.disabled_at,
    NEW.last_login_at,
    COALESCE(NEW.created_at, now()),
    COALESCE(NEW.updated_at, now())
  )
  ON CONFLICT (organization_id, user_id) DO UPDATE
  SET
    membership_status = EXCLUDED.membership_status,
    invited_by = EXCLUDED.invited_by,
    invited_at = EXCLUDED.invited_at,
    activated_at = EXCLUDED.activated_at,
    disabled_at = EXCLUDED.disabled_at,
    last_seen_at = EXCLUDED.last_seen_at,
    updated_at = COALESCE(EXCLUDED.updated_at, now())
  RETURNING id INTO v_membership_id;

  SELECT id INTO v_role_id
  FROM roles
  WHERE role_scope = 'system'
    AND role_key = NEW.role;

  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'System role % not found', NEW.role;
  END IF;

  INSERT INTO organization_role_catalog (organization_id, role_id, enabled_by, enabled_at)
  VALUES (NEW.company_id, v_role_id, NEW.invited_by, now())
  ON CONFLICT DO NOTHING;

  DELETE FROM membership_role_assignments
  WHERE membership_id = v_membership_id;

  INSERT INTO membership_role_assignments (membership_id, role_id, assigned_by, assigned_at)
  VALUES (v_membership_id, v_role_id, NEW.invited_by, now())
  ON CONFLICT DO NOTHING;

  UPDATE app_users
  SET default_organization_id = NEW.company_id,
      updated_at = now()
  WHERE id = NEW.id;

  RETURN NEW;
END;
$$;

-- ============================================================
-- 7. SEED CAPABILITIES / BUILT-IN ROLES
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

INSERT INTO roles (role_key, name, description, role_scope, is_assignable, is_mutable)
VALUES
  ('owner', 'Owner', 'Full organization access', 'system', TRUE, FALSE),
  ('accountant', 'Accountant', 'Operational accounting access', 'system', TRUE, FALSE),
  ('viewer', 'Viewer', 'Read-only organization access', 'system', TRUE, FALSE)
ON CONFLICT DO NOTHING;

WITH owner_role AS (
  SELECT id FROM roles WHERE role_scope = 'system' AND role_key = 'owner'
),
cap AS (
  SELECT id FROM capabilities
  WHERE code NOT LIKE 'platform.%'
)
INSERT INTO role_capabilities (role_id, capability_id)
SELECT owner_role.id, cap.id
FROM owner_role
CROSS JOIN cap
ON CONFLICT DO NOTHING;

WITH accountant_role AS (
  SELECT id FROM roles WHERE role_scope = 'system' AND role_key = 'accountant'
),
cap AS (
  SELECT id
  FROM capabilities
  WHERE code IN (
    'organization.read',
    'organization.numbering.read',
    'customer.read', 'customer.create', 'customer.update', 'customer.archive',
    'vendor.read', 'vendor.create', 'vendor.update', 'vendor.archive',
    'invoice.read', 'invoice.create', 'invoice.update', 'invoice.approve', 'invoice.export', 'invoice.download_pdf',
    'bill.read', 'bill.create', 'bill.update', 'bill.export',
    'receipt.read', 'receipt.create', 'receipt.update', 'receipt.delete',
    'payment.read', 'payment.create', 'payment.update', 'payment.delete',
    'credit_note.read', 'credit_note.create', 'credit_note.delete',
    'report.read', 'report.export',
    'statement.read', 'statement.export',
    'gst.read'
  )
)
INSERT INTO role_capabilities (role_id, capability_id)
SELECT accountant_role.id, cap.id
FROM accountant_role
CROSS JOIN cap
ON CONFLICT DO NOTHING;

WITH viewer_role AS (
  SELECT id FROM roles WHERE role_scope = 'system' AND role_key = 'viewer'
),
cap AS (
  SELECT id
  FROM capabilities
  WHERE code IN (
    'organization.read',
    'customer.read',
    'vendor.read',
    'invoice.read', 'invoice.export', 'invoice.download_pdf',
    'bill.read', 'bill.export',
    'receipt.read',
    'payment.read',
    'credit_note.read',
    'report.read', 'report.export',
    'statement.read', 'statement.export',
    'gst.read'
  )
)
INSERT INTO role_capabilities (role_id, capability_id)
SELECT viewer_role.id, cap.id
FROM viewer_role
CROSS JOIN cap
ON CONFLICT DO NOTHING;

-- ============================================================
-- 8. BACKFILL CURRENT APP DATA INTO NEW MODEL
-- ============================================================

INSERT INTO organizations (
  id,
  slug,
  name,
  legal_name,
  gstin,
  pan,
  state,
  state_code,
  address,
  city,
  pincode,
  phone,
  email,
  website,
  owner_name,
  business_type,
  msme_number,
  financial_year_start,
  logo_url,
  bank_name,
  bank_account,
  bank_ifsc,
  bank_branch,
  invoice_declaration,
  invoice_jurisdiction,
  invoice_notes,
  source_company_id,
  status,
  created_at,
  updated_at
)
SELECT
  c.id,
  c.slug,
  c.name,
  COALESCE(c.legal_name, c.name),
  c.gstin,
  c.pan,
  c.state,
  c.state_code,
  c.address,
  c.city,
  c.pincode,
  c.phone,
  c.email,
  c.website,
  c.owner_name,
  c.business_type,
  c.msme_number,
  COALESCE(c.financial_year_start, '04-01'),
  c.logo_url,
  c.bank_name,
  c.bank_account,
  c.bank_ifsc,
  c.bank_branch,
  c.invoice_declaration,
  c.invoice_jurisdiction,
  c.invoice_notes,
  c.id,
  COALESCE(c.status, 'active'),
  c.created_at,
  COALESCE(c.updated_at, c.created_at, now())
FROM companies c
ON CONFLICT (id) DO UPDATE
SET
  slug = EXCLUDED.slug,
  name = EXCLUDED.name,
  legal_name = EXCLUDED.legal_name,
  gstin = EXCLUDED.gstin,
  pan = EXCLUDED.pan,
  state = EXCLUDED.state,
  state_code = EXCLUDED.state_code,
  address = EXCLUDED.address,
  city = EXCLUDED.city,
  pincode = EXCLUDED.pincode,
  phone = EXCLUDED.phone,
  email = EXCLUDED.email,
  website = EXCLUDED.website,
  owner_name = EXCLUDED.owner_name,
  business_type = EXCLUDED.business_type,
  msme_number = EXCLUDED.msme_number,
  financial_year_start = EXCLUDED.financial_year_start,
  logo_url = EXCLUDED.logo_url,
  bank_name = EXCLUDED.bank_name,
  bank_account = EXCLUDED.bank_account,
  bank_ifsc = EXCLUDED.bank_ifsc,
  bank_branch = EXCLUDED.bank_branch,
  invoice_declaration = EXCLUDED.invoice_declaration,
  invoice_jurisdiction = EXCLUDED.invoice_jurisdiction,
  invoice_notes = EXCLUDED.invoice_notes,
  source_company_id = EXCLUDED.source_company_id,
  status = EXCLUDED.status,
  updated_at = EXCLUDED.updated_at;

INSERT INTO app_users (id, primary_email, full_name, status, last_login_at, created_at, updated_at)
SELECT
  au.id,
  COALESCE(au.email, ''),
  COALESCE(au.raw_user_meta_data ->> 'full_name', au.raw_user_meta_data ->> 'name', au.email),
  'pending',
  NULL,
  COALESCE(au.created_at, now()),
  now()
FROM auth.users au
ON CONFLICT (id) DO UPDATE
SET
  primary_email = COALESCE(NULLIF(EXCLUDED.primary_email, ''), app_users.primary_email),
  full_name = COALESCE(EXCLUDED.full_name, app_users.full_name),
  updated_at = now();

INSERT INTO app_users (id, primary_email, full_name, status, default_organization_id, last_login_at, created_at, updated_at)
SELECT
  up.id,
  COALESCE(up.email, au.email, ''),
  COALESCE(up.full_name, au.raw_user_meta_data ->> 'full_name', au.raw_user_meta_data ->> 'name', up.email, au.email),
  CASE
    WHEN COALESCE(up.status, 'active') = 'disabled' THEN 'disabled'
    WHEN COALESCE(up.status, 'active') = 'invited' THEN 'pending'
    ELSE 'active'
  END,
  CASE WHEN up.role IN ('owner', 'accountant', 'viewer') THEN up.company_id ELSE NULL END,
  up.last_login_at,
  COALESCE(up.created_at, now()),
  now()
FROM user_profiles up
LEFT JOIN auth.users au
  ON au.id = up.id
ON CONFLICT (id) DO UPDATE
SET
  primary_email = COALESCE(NULLIF(EXCLUDED.primary_email, ''), app_users.primary_email),
  full_name = COALESCE(EXCLUDED.full_name, app_users.full_name),
  status = EXCLUDED.status,
  default_organization_id = EXCLUDED.default_organization_id,
  last_login_at = COALESCE(EXCLUDED.last_login_at, app_users.last_login_at),
  updated_at = now();

INSERT INTO platform_admins (user_id, granted_at)
SELECT up.id, COALESCE(up.activated_at, up.created_at, now())
FROM user_profiles up
WHERE up.role = 'admin'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO organization_role_catalog (organization_id, role_id)
SELECT o.id, r.id
FROM organizations o
CROSS JOIN roles r
WHERE r.role_scope = 'system'
  AND r.role_key IN ('owner', 'accountant', 'viewer')
ON CONFLICT DO NOTHING;

INSERT INTO organization_memberships (
  organization_id,
  user_id,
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
  COALESCE(up.updated_at, now())
FROM user_profiles up
WHERE up.company_id IS NOT NULL
  AND up.role IN ('owner', 'accountant', 'viewer')
ON CONFLICT (organization_id, user_id) DO UPDATE
SET
  membership_status = EXCLUDED.membership_status,
  invited_by = EXCLUDED.invited_by,
  invited_at = EXCLUDED.invited_at,
  activated_at = EXCLUDED.activated_at,
  disabled_at = EXCLUDED.disabled_at,
  last_seen_at = EXCLUDED.last_seen_at,
  updated_at = COALESCE(EXCLUDED.updated_at, now());

INSERT INTO membership_role_assignments (membership_id, role_id, assigned_by, assigned_at)
SELECT
  om.id,
  r.id,
  up.invited_by,
  COALESCE(up.activated_at, up.invited_at, up.created_at, now())
FROM user_profiles up
JOIN organization_memberships om
  ON om.organization_id = up.company_id
 AND om.user_id = up.id
JOIN roles r
  ON r.role_scope = 'system'
 AND r.role_key = up.role
WHERE up.company_id IS NOT NULL
  AND up.role IN ('owner', 'accountant', 'viewer')
ON CONFLICT DO NOTHING;

-- ============================================================
-- 9. ENABLE RLS ON NEW TABLES
-- ============================================================

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_role_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS app_users_select_self_or_platform_admin ON app_users;
CREATE POLICY app_users_select_self_or_platform_admin
  ON app_users
  FOR SELECT
  USING (id = current_app_user_id() OR is_platform_admin());

DROP POLICY IF EXISTS organizations_select_member_or_platform_admin ON organizations;
CREATE POLICY organizations_select_member_or_platform_admin
  ON organizations
  FOR SELECT
  USING (is_platform_admin() OR is_active_organization_member(id));

DROP POLICY IF EXISTS organization_memberships_select_scoped ON organization_memberships;
CREATE POLICY organization_memberships_select_scoped
  ON organization_memberships
  FOR SELECT
  USING (
    user_id = current_app_user_id()
    OR is_platform_admin()
    OR has_organization_capability(organization_id, 'team.read')
  );

DROP POLICY IF EXISTS roles_select_for_active_users ON roles;
CREATE POLICY roles_select_for_active_users
  ON roles
  FOR SELECT
  USING (is_platform_admin() OR has_any_active_membership());

DROP POLICY IF EXISTS capabilities_select_for_active_users ON capabilities;
CREATE POLICY capabilities_select_for_active_users
  ON capabilities
  FOR SELECT
  USING (is_platform_admin() OR has_any_active_membership());

DROP POLICY IF EXISTS role_capabilities_select_for_active_users ON role_capabilities;
CREATE POLICY role_capabilities_select_for_active_users
  ON role_capabilities
  FOR SELECT
  USING (is_platform_admin() OR has_any_active_membership());

DROP POLICY IF EXISTS organization_role_catalog_select_scoped ON organization_role_catalog;
CREATE POLICY organization_role_catalog_select_scoped
  ON organization_role_catalog
  FOR SELECT
  USING (
    is_platform_admin()
    OR is_active_organization_member(organization_id)
    OR has_organization_capability(organization_id, 'team.read')
  );

DROP POLICY IF EXISTS membership_role_assignments_select_scoped ON membership_role_assignments;
CREATE POLICY membership_role_assignments_select_scoped
  ON membership_role_assignments
  FOR SELECT
  USING (
    is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM organization_memberships om
      WHERE om.id = membership_id
        AND (
          om.user_id = current_app_user_id()
          OR has_organization_capability(om.organization_id, 'team.read')
        )
    )
  );

DROP POLICY IF EXISTS organization_invitations_select_scoped ON organization_invitations;
CREATE POLICY organization_invitations_select_scoped
  ON organization_invitations
  FOR SELECT
  USING (
    is_platform_admin()
    OR has_organization_capability(organization_id, 'team.read')
  );

DROP POLICY IF EXISTS audit_events_select_platform_admin ON audit_events;
CREATE POLICY audit_events_select_platform_admin
  ON audit_events
  FOR SELECT
  USING (is_platform_admin());

DROP POLICY IF EXISTS platform_admins_select_platform_admin ON platform_admins;
CREATE POLICY platform_admins_select_platform_admin
  ON platform_admins
  FOR SELECT
  USING (is_platform_admin());

-- ============================================================
-- 10. REGISTER COMPATIBILITY TRIGGERS LAST
-- ============================================================

DROP TRIGGER IF EXISTS trg_sync_company_to_organization ON companies;
CREATE TRIGGER trg_sync_company_to_organization
  AFTER INSERT OR UPDATE OR DELETE
  ON companies
  FOR EACH ROW
  EXECUTE FUNCTION pk_sync_company_to_organization();

DROP TRIGGER IF EXISTS trg_sync_user_profile_to_org_model ON user_profiles;
CREATE TRIGGER trg_sync_user_profile_to_org_model
  AFTER INSERT OR UPDATE OR DELETE
  ON user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION pk_sync_user_profile_to_org_model();
