# ProfitKeeper Monorepo Architecture

## Structure

- `apps/frontend`: Next.js app router UI. Uses Supabase only for browser auth/session and calls the backend for protected business flows.
- `apps/backend`: Fastify API. Owns validation, tenant/role authorization, transactional accounting mutations, admin endpoints, reporting endpoints, and privileged Supabase access.
- `packages/shared`: shared TypeScript types, Zod schemas, and pure helpers used by both apps.
- `supabase`: SQL migrations, policies, helper functions, and seeds.
- `infra/docker`: Docker usage notes and env guidance.

## Runtime flow

1. Browser signs in with Supabase Auth.
2. Browser reads provider availability from the backend auth config surface.
3. Browser gets a Supabase access token.
4. Frontend calls backend REST endpoints with the bearer token.
5. Backend verifies the token with Supabase Auth.
6. Backend resolves tenant and role from `user_profiles`.
7. Backend performs validated reads/writes against Supabase/Postgres.

## Auth surface

- `GET /api/v1/auth/providers` is public and tells the frontend which sign-in methods are intentionally enabled for the current environment.
- `GET /api/v1/auth/me` is protected and remains the runtime identity source for the current `companies + user_profiles` model.
- Email magic-link is the default launch login path.
- Google remains optional per environment and should only be surfaced when provider credentials are actually configured.

## User and tenancy model

- `admin` is the master-admin role and is platform-wide.
- `owner`, `accountant`, and `viewer` are business-scoped roles.
- Master admin users create businesses, provision business users, and update business roles and statuses through backend admin routes.
- Invited users are stored with `status = invited` and become `active` on first successful login.
- Disabled users are rejected in backend auth before any domain route runs.
- The current implementation keeps one user attached to one business through `user_profiles.company_id`.

## Backend boundaries

- Critical writes are no longer orchestrated in the browser.
- Receipts, payments, credit notes, and full invoice edits run through transactional backend logic.
- Admin reporting and edits run through server routes instead of client-side table scans.
- Company logo uploads and numbering settings now go through backend endpoints.

## Database boundaries

- Supabase remains the system of record for Postgres, Auth, Storage, and migrations.
- RLS is still required as defense-in-depth.
- New backend-facing migrations should continue to land in `supabase/migrations`.
