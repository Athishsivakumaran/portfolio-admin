# Vercel + Render Production Rollout

This is the controlled-pilot production path for ProfitKeeper:

- landing site on Vercel from `docs/client-guide`
- app on Vercel from `apps/frontend`
- API on Render from `apps/backend`
- production auth/database/storage on a fresh Supabase project

## 1. Create the fresh production Supabase project

In Supabase:

1. Create a new hosted project for production only.
2. Run the main bootstrap SQL:
   - `supabase/bootstrap_hosted_project.sql`
3. Run the current post-bootstrap migration:
   - `supabase/migrations/20260507163000_app_audit_events.sql`
4. Create the public storage bucket:
   - `company-logos`

Auth configuration for launch:

- enable `Google`
- disable `Email`
- disable open self-signup
- keep access invite-only through `user_profiles`

Redirect configuration:

- production `Site URL`: your Vercel app origin
- production redirect: `https://your-app-origin/auth/callback`
- local redirect: `http://localhost:3000/auth/callback`
- preview redirect allowlist: `https://*-your-vercel-scope.vercel.app/auth/callback`

## 2. Create the Render API service

Use the repo's blueprint:

- file: `render.yaml`
- service name: `profitkeeper-api`
- runtime: Docker
- health check: `/ready`

Render should point to:

- `dockerfilePath: apps/backend/Dockerfile`
- `dockerContext: .`

Set these synced environment variables in Render:

- `APP_URL`
- `CORS_ORIGIN`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `DATABASE_URL`

The remaining runtime values are already defined in `render.yaml`.

## 3. Create the Vercel app project

Project settings:

- root directory: `apps/frontend`
- framework: Next.js
- config file: `apps/frontend/vercel.json`

Production environment variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_API_URL`
- `API_SERVER_URL`

Recommended values:

- `NEXT_PUBLIC_API_URL=https://your-render-api.onrender.com`
- `API_SERVER_URL=https://your-render-api.onrender.com`

Preview environment variables should point to the demo Supabase project, not production.

## 4. Create the Vercel landing project

Project settings:

- root directory: `docs/client-guide`
- framework preset: Other
- config file: `docs/client-guide/vercel.json`

This replaces the older GitHub Pages-only publishing path for the client-facing site.

## 5. Wire GitHub Actions deploy hooks

Create these secrets in GitHub Actions:

- `VERCEL_APP_DEPLOY_HOOK_URL`
- `RENDER_API_DEPLOY_HOOK_URL`
- `VERCEL_LANDING_DEPLOY_HOOK_URL` if the separate landing project is ready

The repo workflow:

- `.github/workflows/deploy-production.yml`

Behavior:

- waits for `CI` to succeed on `main`
- validates required deploy hook secrets in one preflight job
- skips landing deploy when the optional landing hook is not configured
- then POSTs to the Vercel landing hook when present
- then POSTs to the Vercel app hook
- then POSTs to the Render API hook

You can also trigger it manually with `workflow_dispatch`.

## 6. Bootstrap the first platform admin

After the auth user exists in Supabase Auth:

1. edit `supabase/provision_first_platform_admin.sql`
2. replace the placeholder email
3. run it in Supabase SQL Editor

That creates or updates the matching `user_profiles` row as:

- `role = admin`
- `status = active`
- `company_id = null`

## 7. Production acceptance checks

After the deploy is live:

1. landing loads publicly on Vercel
2. API `/ready` returns `200`
3. app `/api/health` returns `200`
4. `/api/v1/auth/providers` shows email disabled and Google enabled
5. unprovisioned user is rejected
6. invited user can sign in with Google
7. admin can create a business
8. admin can invite and update business users
9. access requests appear in the admin queue
10. audit events are written for admin/security changes
