# ProfitKeeper Roles and Permissions

## Platform role

### `admin`

- Platform-wide master admin.
- Can create businesses.
- Can invite or link business users for any business.
- Can change business user roles and statuses.
- Can access admin dashboards, GST oversight, and cross-business entry review.
- Can perform audited admin edits through backend admin routes.

## Business roles

### `owner`

- Full access within one business.
- Can perform accounting writes through protected backend flows.
- Can access company settings, numbering, reports, and operational modules.
- Intended as the legal or primary business operator role.

### `accountant`

- Operational write access within one business.
- Can manage accounting workflows such as invoices, bills, receipts, payments, credit notes, and reports.
- Does not have platform-wide access.

### `viewer`

- Read-only access within one business.
- Can view dashboards, transactions, statements, and reports.
- Cannot perform protected writes.

## Account lifecycle

- `invited`: user has been provisioned and invited through Supabase Auth but has not completed first login.
- `active`: user can authenticate and use the backend according to their role.
- `disabled`: backend authentication rejects the account before protected routes run.

## Current model constraints

- Each business user belongs to one business in the current schema because `user_profiles` still stores a single `company_id`.
- A future `company_memberships` model would be needed if one person must work across multiple client businesses.
