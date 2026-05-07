# Hosted Supabase Bootstrap

This runbook is the production-safe path for bringing up a hosted Supabase project for ProfitKeeper on the current runtime model.

## 1. Apply the database bootstrap

Run the hosted bootstrap SQL in Supabase SQL Editor:

- `supabase/bootstrap_hosted_project.sql`

This creates the current app schema, the admin user-management additions, and the additive `organizations + capabilities` bridge layer.

Then apply the current runtime audit migration:

- `supabase/migrations/20260507163000_app_audit_events.sql`

## 2. Configure Auth

In Supabase Authentication:

- enable `Email`
- disable open self-signup
- keep `Confirm email` on
- add the correct redirect URLs for each environment

Recommended local redirect values:

- `Site URL`: `http://localhost:3000`
- redirect URL: `http://localhost:3000/auth/callback`

Recommended production redirect values:

- `Site URL`: your frontend origin
- redirect URL: `https://your-frontend-origin/auth/callback`

## 3. Match backend auth flags to the providers you actually configured

Set these in `apps/backend/.env` for each environment:

```env
TRUST_PROXY=true
AUTH_EMAIL_ENABLED=true
AUTH_GOOGLE_ENABLED=false
```

Turn `AUTH_GOOGLE_ENABLED=true` only after the Google provider is fully configured in Supabase and Google Cloud.

## 4. Create the first auth user

The first platform admin must exist in `auth.users` before you can promote them in the app database.

Use one of these paths:

- invite the email from Supabase Auth Users
- or sign in once via the enabled login method

For launch, email magic-link is the safest path because it does not depend on Google OAuth credentials.

## 5. Promote the first platform admin

After the auth user exists, edit:

- `supabase/provision_first_platform_admin.sql`

Replace the placeholder email, then run it in Supabase SQL Editor.

That script:

- creates or updates the matching `user_profiles` row
- sets `role = 'admin'`
- sets `status = 'active'`
- leaves `company_id = NULL`

## 6. Verify login

Expected behavior after login:

- `/api/v1/auth/me` returns `role = admin`
- the frontend redirects the user to `/admin`
- unprovisioned authenticated users are rejected with `ACCOUNT_NOT_PROVISIONED`
- disabled users are rejected with `ACCOUNT_DISABLED`

## 7. Verify storage

Create this public bucket if it does not already exist:

- `company-logos`

The settings flow and PDF/logo rendering assume that bucket exists and is readable.

## 8. Normal onboarding after first admin

Once the first admin is working:

- create businesses from the admin UI
- invite `owner`, `accountant`, or `viewer` users from the app
- those users can sign in only if their email has already been provisioned or invited

## Notes

- Current runtime auth still uses `user_profiles` and `companies`.
- Current runtime audit logging uses `app_audit_events`.
- The additive `organizations / app_users / memberships / capabilities` schema is present, but it is not yet the runtime source of truth.
- One user still belongs to one business in the current live model.
