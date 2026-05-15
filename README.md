# ProfitKeeper

Production-oriented monorepo for a multi-tenant bookkeeping and GST workflow app.

## Workspace layout

- `apps/frontend`: Next.js UI
- `apps/backend`: Fastify API
- `packages/shared`: shared contracts, types, and pure helpers
- `supabase`: migrations, policies, SQL helpers, seeds
- `infra/docker`: Docker notes
- `docs`: architecture and operational docs

## Local development

1. Copy env files:
   - `cp apps/frontend/.env.example apps/frontend/.env`
   - `cp apps/backend/.env.example apps/backend/.env`
2. Install dependencies:
   - `npm ci`
3. Start the monorepo:
   - `npm run dev`

Frontend runs on `http://localhost:3000`.
Backend runs on `http://localhost:4000`.

The backend dev script loads `apps/backend/.env` automatically, so a new terminal only needs `npm run dev` after the env files have been created.

## Verification

- `npm run lint`
- `npm run typecheck`
- `npm run test`
- `npm run build`
- `docker compose build`

## Deployment model

- Supabase hosts Postgres, Auth, and Storage.
- Frontend authenticates in the browser with Supabase.
- Backend verifies Supabase JWTs and owns protected business logic.
- Docker images are provided for frontend and backend deployment.

## Auth providers

- Email magic-link is the default launch path and should stay enabled for invite-only onboarding.
- Google sign-in is optional per environment and is controlled by backend env flags:
  - `AUTH_EMAIL_ENABLED=true|false`
  - `AUTH_GOOGLE_ENABLED=true|false`
- The login screen reads provider availability from `GET /api/v1/auth/providers`, so the UI only shows methods that are intentionally enabled.

## Master admin and business users

- Master admin users create businesses from the admin console.
- Master admin users can invite or link business users and assign `owner`, `accountant`, or `viewer` roles per business.
- Invited users are created in Supabase Auth and move from `invited` to `active` automatically on first sign-in.
- Disabled users are blocked at the backend even if they still hold an older browser session.

See `docs/architecture.md` for the current architecture and `docs/roles-and-permissions.md` for the role model.
See `docs/hosted-supabase-bootstrap.md` for the hosted Supabase bootstrap and first-admin runbook.
