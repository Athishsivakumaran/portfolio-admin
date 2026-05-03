# Production Schema Blueprint

Superseded if you choose an organizations-first model:

- [organizations-auth-rbac-blueprint.md](/Users/athishsivakumaran/portfolio-admin/docs/organizations-auth-rbac-blueprint.md)

This document remains useful for understanding the earlier companies-root recommendation, but the organizations blueprint is the better match for a full capability-driven RBAC product.

This document captures the production-ready schema direction for ProfitKeeper based on the current codebase as of May 2, 2026.

It is intentionally blunt:

- the accounting domain is already meaningful and worth preserving
- the identity and membership model is not yet production-grade
- the right move is not to invent a second tenant root if we do not need one

## Core conclusion

Use the existing `companies` table as the **organization / tenant root**.

Do **not** create a second top-level `organizations` table unless the product later needs:

- one client organization owning multiple legal entities
- branches / subsidiaries as first-class top-level tenants
- shared workspaces that are not the same as accounting companies

For the current app, the existing `companies` row already acts as the tenant, legal business, accounting owner, settings root, and document namespace. The production upgrade should therefore focus on:

- global user identity
- multi-membership access control
- platform admin separation
- role / permission modeling
- invitation lifecycle
- auditability
- same-tenant foreign key enforcement

## Current domain inventory from the codebase

Existing business/accounting entities already in use:

- `companies`
- `user_profiles`
- `customers`
- `vendors`
- `invoices`
- `invoice_line_items`
- `bills`
- `receipts`
- `payments`
- `credit_notes`
- `credit_note_line_items`
- `document_sequences`
- `numbering_settings`

Entities referenced by code but not fully represented in committed base schema:

- `gst_filings`
- some base `customers` DDL is not present in the committed migration trail

Current auth and access shape:

- Supabase Auth stores identity in `auth.users`
- `user_profiles` currently stores:
  - user id
  - one `company_id`
  - role
  - lifecycle fields
- `admin` is mixed into the same role column as business roles
- each user can belong to only one business

## Main production gaps

### 1. Identity is mixed with membership

`user_profiles` currently acts as all of these at once:

- the app user record
- the organization membership record
- the role assignment
- the invitation status

That prevents clean support for:

- one accountant working across multiple client businesses
- custom organization roles
- platform-only admins
- clean invitation / deactivation / transfer flows

### 2. Platform access and business access are mixed

`admin` is a platform concern.

`owner`, `accountant`, and `viewer` are organization-scoped concerns.

Those should not live in the same single-column role model.

### 3. Unknown authenticated users can currently bootstrap themselves

The current backend still has a self-bootstrap path through `ensureCompanyProfile(...)`, which creates a default company and owner record for a signed-in user who has no profile.

That is not acceptable for a controlled production product.

### 4. Foreign keys do not fully enforce same-tenant integrity

Examples of cross-table links that should be same-company constrained:

- `invoices.customer_id`
- `bills.vendor_id`
- `receipts.invoice_id`
- `receipts.customer_id`
- `payments.bill_id`
- `payments.vendor_id`
- `credit_notes.invoice_id`

Right now, some of these are nullable foreign keys by `id` only. Production schema should also guarantee that parent and child belong to the same `company_id`.

### 5. Missing audit trail

There is no durable audit/event log table for:

- team invitations
- role changes
- admin changes
- critical finance corrections

### 6. Missing committed schema coverage

The code references `gst_filings`, but the committed migrations do not currently create that table.

That is schema drift and should be corrected.

## Recommended production model

Keep `companies` as the tenant root and add a new identity/access layer around it.

### Identity

Supabase remains the identity system:

- `auth.users.id` is the canonical user identity key
- Google OAuth remains fine as the authentication provider
- backend must derive user identity from the verified access token

Add a global app-owned user record:

- `app_users`

This should store:

- `id` = `auth.users.id`
- primary email
- full name
- avatar URL
- app-level status
- default company
- last login metadata

### Platform access

Add:

- `platform_admins`

This separates platform operators from business membership logic.

### Organization membership

Add:

- `company_memberships`

This becomes the real source of truth for:

- which users belong to which business
- what role they have there
- whether they are invited / active / disabled / revoked

### Roles and capabilities

Add:

- `permissions`
- `company_roles`
- `company_role_permissions`

Use system roles seeded globally:

- `owner`
- `accountant`
- `viewer`

Allow per-company custom roles later by storing company-specific role definitions in the same `company_roles` table.

### Invitation lifecycle

Add:

- `company_invitations`

This should track:

- invited email
- target role
- who invited them
- whether Supabase Auth user already existed
- whether invite was accepted / cancelled / expired

### Auditability

Add:

- `audit_events`

This should log:

- actor
- company
- action
- entity type
- entity id
- request id
- metadata

## Auth flow that should be considered production-correct

The correct rule is:

`Google verified` is **not** the same as `allowed business user`.

### Recommended flow

1. User signs in with Google through Supabase Auth.
2. Supabase creates or resolves `auth.users`.
3. Frontend receives the session.
4. Frontend may read `session.user.id` for UI state, but it must not be trusted as authorization input.
5. Frontend sends the access token to the backend.
6. Backend verifies the token with Supabase.
7. Backend derives the user id from the verified token.
8. Backend loads:
   - `app_users`
   - `platform_admins`
   - `company_memberships`
9. Backend denies access if:
   - no valid membership exists
   - account is disabled
   - invite is pending but not yet usable
10. Backend authorizes actions using permissions attached to the resolved membership role.

### Important security rule

The backend should **not** trust a `userId` sent from the frontend request body.

It can return user id to the frontend for display or state, but the backend must always derive the true actor from the verified access token.

## Recommended roles and default capabilities

### Platform

`platform_admin`

- create businesses
- invite and manage business users
- suspend or archive businesses
- view global dashboards
- edit GST filing status
- perform controlled admin review operations
- view audit events

### Company roles

`owner`

- full business access
- settings management
- user invite and role management for that business
- accounting writes
- reporting and exports

`accountant`

- accounting writes
- customer/vendor management
- reporting and exports
- no platform access
- preferably no team-management access

`viewer`

- read-only business access
- no accounting writes
- no settings writes
- no team-management writes

## Production foreign key hardening

The schema should enforce same-company relations with composite uniqueness + composite foreign keys.

Examples:

- `invoices (company_id, customer_id)` must reference `customers (company_id, id)`
- `bills (company_id, vendor_id)` must reference `vendors (company_id, id)`
- `receipts (company_id, invoice_id)` must reference `invoices (company_id, id)`
- `receipts (company_id, customer_id)` must reference `customers (company_id, id)`
- `payments (company_id, bill_id)` must reference `bills (company_id, id)`
- `payments (company_id, vendor_id)` must reference `vendors (company_id, id)`
- `credit_notes (company_id, invoice_id)` must reference `invoices (company_id, id)`

This matters because UUID-only foreign keys do not prove tenant consistency.

## What the SQL blueprint file adds

See:

- [production_identity_org_rbac.sql](/Users/athishsivakumaran/portfolio-admin/supabase/proposals/production_identity_org_rbac.sql)

That file provides an additive proposal for:

- `app_users`
- `platform_admins`
- `permissions`
- `company_roles`
- `company_role_permissions`
- `company_memberships`
- `company_invitations`
- `audit_events`
- `gst_filings`
- same-company foreign key hardening
- helper functions for permission checks
- backfill from the current `user_profiles`

## Recommended migration order

1. Add the new identity/access tables.
2. Backfill `app_users`, `platform_admins`, and `company_memberships` from `user_profiles`.
3. Add helper functions and backend reads against the new tables.
4. Remove auto-bootstrap access for unknown authenticated users.
5. Switch authorization logic from `user_profiles.role/company_id` to memberships + permissions.
6. Add composite same-company foreign keys.
7. Add audit-event writes around admin and finance mutations.
8. Deprecate `user_profiles` after the backend no longer depends on it.

## Recommended backend contract after migration

The backend auth payload should resolve to something like:

```json
{
  "userId": "auth-user-uuid",
  "email": "user@example.com",
  "platformAdmin": false,
  "memberships": [
    {
      "companyId": "company-uuid",
      "roleKey": "owner",
      "status": "active"
    }
  ],
  "activeCompanyId": "company-uuid"
}
```

That gives the frontend enough context to route the user, while keeping the backend as the only trusted permission resolver.

## Supabase-specific answer

Yes, this model is fully compatible with Supabase.

Supabase can:

- authenticate the user via Google
- create and store the auth identity in `auth.users`
- issue the access token
- let your backend verify the access token
- allow server-side creation/invitation of auth users through admin APIs

What Supabase should **not** be expected to do by itself:

- decide whether the user is allowed in your product
- decide which business the user belongs to
- decide which app role/capabilities they have

That part should come from your own schema.
