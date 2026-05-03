# Organizations, Capabilities, and Auth Blueprint

This blueprint supersedes the earlier `companies`-root direction if you want the product model to be:

- `organizations` as the tenant root
- platform admins controlling which roles exist
- roles assigned by capability sets
- platform admins deciding which organizations can use which roles

## Blunt recommendation

If this is the product you want, then yes:

- use `organizations` as the top-level tenant table
- move accounting records to `organization_id`
- keep Supabase Auth only for identity
- keep app access in your own database
- use capability-based authorization, not hardcoded role checks

## What should exist

### Identity layer

- `auth.users`
  - owned by Supabase Auth
  - source of authenticated identity

- `app_users`
  - your app’s global user record
  - one row per `auth.users.id`

### Tenant layer

- `organizations`
  - top-level tenant / workspace / client account
  - replaces `companies` as the access root

### Membership and role layer

- `organization_memberships`
  - which users belong to which organizations

- `roles`
  - role definitions
  - supports system roles, platform-defined roles, and organization-defined roles

- `capabilities`
  - atomic permissions like `invoice.create`, `invoice.delete`, `receipt.create`

- `role_capabilities`
  - links roles to capabilities

- `organization_role_catalog`
  - which roles are allowed for which organizations
  - this is how platform admin can decide “Org A can use this role, Org B cannot”

- `membership_role_assignments`
  - which role(s) a given membership has

### Invitations and control layer

- `organization_invitations`
  - invite lifecycle

- `platform_admins`
  - platform-level master admins

- `audit_events`
  - immutable audit trail

## Deep domain capability list

This is the capability catalog I recommend for the current accounting domain.

### Platform capabilities

- `platform.dashboard.read`
- `platform.organization.create`
- `platform.organization.read`
- `platform.organization.update`
- `platform.organization.suspend`
- `platform.organization.archive`
- `platform.user.read`
- `platform.user.invite`
- `platform.user.disable`
- `platform.user.enable`
- `platform.role.create`
- `platform.role.update`
- `platform.role.delete`
- `platform.role.assign_to_organization`
- `platform.audit.read`
- `platform.gst.read_global`
- `platform.gst.update_global`
- `platform.entries.read_global`
- `platform.entries.correct_global`
- `platform.impersonation.start`
- `platform.impersonation.stop`

### Organization capabilities

- `organization.read`
- `organization.update_profile`
- `organization.update_compliance`
- `organization.update_bank_details`
- `organization.update_branding`
- `organization.numbering.read`
- `organization.numbering.write`

### Team capabilities

- `team.read`
- `team.invite`
- `team.update_role`
- `team.disable_member`
- `team.enable_member`
- `team.remove_member`

### Customer capabilities

- `customer.read`
- `customer.create`
- `customer.update`
- `customer.archive`

### Vendor capabilities

- `vendor.read`
- `vendor.create`
- `vendor.update`
- `vendor.archive`

### Invoice capabilities

- `invoice.read`
- `invoice.create`
- `invoice.update`
- `invoice.delete`
- `invoice.approve`
- `invoice.export`
- `invoice.download_pdf`

### Bill capabilities

- `bill.read`
- `bill.create`
- `bill.update`
- `bill.delete`
- `bill.export`

### Receipt capabilities

- `receipt.read`
- `receipt.create`
- `receipt.update`
- `receipt.delete`

### Payment capabilities

- `payment.read`
- `payment.create`
- `payment.update`
- `payment.delete`

### Credit note capabilities

- `credit_note.read`
- `credit_note.create`
- `credit_note.delete`

### Reporting capabilities

- `report.read`
- `report.export`
- `statement.read`
- `statement.export`
- `gst.read`

## What the current built-in roles should map to

### `owner`

Should have:

- all organization capabilities
- all team capabilities
- all customer/vendor capabilities
- all invoice/bill/receipt/payment/credit note capabilities
- all reporting capabilities

### `accountant`

Should have:

- `organization.read`
- `organization.numbering.read`
- customer/vendor read/create/update/archive
- invoice read/create/update/approve/export/download
- bill read/create/update/export
- receipt read/create/update/delete
- payment read/create/update/delete
- credit note read/create/delete
- report/statements/gst read and export

Should not have by default:

- team management
- platform access
- organization profile/compliance/bank editing
- role assignment

### `viewer`

Should have:

- `organization.read`
- customer/vendor read
- invoice/bill/receipt/payment/credit note read
- report/statements/gst read
- optionally export if you want read-only users to export

Should not have:

- any create/update/delete capability
- any team capability
- any organization settings write capability

### `admin`

This should stop being a business role.

It should become a **platform admin flag** or a platform role assignment through `platform_admins`.

## Role model for “admin can create new roles”

This is the production-grade shape:

### Role types

- `system`
  - built-in roles like `owner`, `accountant`, `viewer`
- `platform_managed`
  - created by master admin globally
  - can be enabled for selected organizations
- `organization_managed`
  - created by an organization owner if you want that in future

### How assignment should work

1. Master admin creates a new role.
2. Master admin chooses capabilities for that role.
3. Master admin decides which organizations can use that role.
4. Only those organizations can assign that role to their members.

That is exactly what `organization_role_catalog` is for.

## Auth flow: your proposed idea vs what should really happen

You suggested this:

- frontend signs in with Supabase
- Supabase authenticates the user
- Supabase should somehow use email or user mapping and “contact the backend”
- frontend should not really be connected to backend

## Brutally honest answer

That is **not** the best architecture.

It is also **not** how this is usually done.

### Standard real-world pattern

The standard pattern is:

1. Frontend authenticates user with Auth provider
2. Frontend gets session / cookie / access token
3. Frontend calls backend
4. Backend verifies the session token
5. Backend maps `auth user id` to app user / membership / role / capabilities
6. Backend allows or denies the request

So the normal connection is still:

`frontend -> backend`

not:

`frontend -> supabase -> backend`

Supabase is not meant to be your API gateway that forwards business requests to your backend.

## The correct trust key

Do **not** use email as the main lookup key after login.

Use:

- `auth.users.id`
- or the JWT `sub` claim

Why:

- email can change
- email casing varies
- identity must be stable

So the correct model is:

1. Supabase authenticates the user.
2. JWT contains the user id.
3. Backend verifies JWT.
4. Backend uses that verified user id to load `app_users` and `organization_memberships`.

## Can frontend know the user id?

Yes.

That is completely normal.

The frontend can know:

- `session.user.id`
- email
- metadata

That is fine.

What is **not** fine is trusting frontend-supplied user id for authorization.

The backend must always derive the actor from the verified JWT, not from a request body field.

## Better patterns than your proposed “Supabase contacts backend”

### Pattern A: SPA + bearer token

- frontend signs in with Supabase
- frontend gets access token
- frontend sends bearer token to backend
- backend verifies token

This is standard and good.

### Pattern B: BFF / cookie session

- frontend signs in through a server-managed flow
- session is stored in HTTP-only cookies
- browser calls backend with cookies
- backend verifies session / refreshes when needed

This is also standard and often stronger than a JS-managed bearer-token SPA.

If you want the cleanest enterprise-style feel, Pattern B is the better target.

## Impersonation

### Can we do it?

Yes.

### Can we do “true auth impersonation” cleanly with Supabase alone?

Not really.

Supabase does not give you a first-class, polished “become this user” enterprise feature out of the box.

### What I recommend instead

Do **app-level impersonation**, not auth-level impersonation.

Meaning:

1. Platform admin starts impersonation from backend.
2. Backend creates a short-lived impersonation session:
   - actor admin id
   - target app user id
   - target organization id
   - reason
   - expiry
3. Frontend receives that support session context.
4. Backend continues to know:
   - who the real actor is
   - who they are impersonating
5. Every action is written to audit logs with both values.

This is much safer than trying to actually become the target user in Supabase Auth.

### Brutally honest warning

If you implement impersonation without:

- audit logs
- reason capture
- short expiry
- visible impersonation banner
- restricted write policy

you are building a future security incident.

## What I recommend now

1. Use `organizations` as the tenant root.
2. Keep Supabase Auth for identity only.
3. Use `app_users` + `organization_memberships` + `roles` + `capabilities` for access control.
4. Stop using email as the lookup key after authentication.
5. Use verified auth user id from JWT as the backend identity key.
6. If you want a more enterprise pattern, move to backend-managed HTTP-only session cookies.
7. Implement app-level impersonation later with full auditability.

## Concrete artifact

See:

- [supabase/proposals/production_organizations_rbac.sql](/Users/athishsivakumaran/portfolio-admin/supabase/proposals/production_organizations_rbac.sql)

That file captures the target schema direction for this organizations-first model.
