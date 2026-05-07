# Demo vs Production Environments

ProfitKeeper now supports two separate runtime modes without changing code:

- `demo`: for your own testing, screenshots, seeded sample data, and walkthroughs
- `production`: for the real customer database
- `preview`: Vercel preview deployments should reuse the `demo` data source, never the production project

## How it works

The app does **not** switch databases from inside the UI.

Instead, each mode uses a different pair of env files:

- frontend env file
- backend env file

Those env files point to different Supabase projects and database URLs.

## Recommended setup

Use two Supabase projects:

1. **Demo project**
   - safe sample businesses
   - demo admin users
   - screenshots and walkthrough testing

2. **Production project**
   - real client data
   - real invited users
   - real business activity

Preview deploys should point at the demo project with provider-specific preview env vars, not at production.

## Env file templates

Available templates:

- [apps/frontend/.env.demo.example](/Users/athishsivakumaran/portfolio-admin-private/apps/frontend/.env.demo.example)
- [apps/frontend/.env.production.example](/Users/athishsivakumaran/portfolio-admin-private/apps/frontend/.env.production.example)
- [apps/backend/.env.demo.example](/Users/athishsivakumaran/portfolio-admin-private/apps/backend/.env.demo.example)
- [apps/backend/.env.production.example](/Users/athishsivakumaran/portfolio-admin-private/apps/backend/.env.production.example)

Create real files from those examples:

- `apps/frontend/.env.demo`
- `apps/frontend/.env.production`
- `apps/backend/.env.demo`
- `apps/backend/.env.production`

## Commands

Run with demo data:

```bash
npm run docker:up:demo
```

Run against the production project:

```bash
npm run docker:up:prod
```

Build only:

```bash
npm run docker:build:demo
npm run docker:build:prod
```

## Demo helpers

Seed demo businesses and users using the currently selected backend env file:

```bash
BACKEND_ENV_FILE=./apps/backend/.env.demo npm run demo:seed
```

Capture the client guide screenshots/videos from the selected env files:

```bash
FRONTEND_ENV_FILE=./apps/frontend/.env.demo BACKEND_ENV_FILE=./apps/backend/.env.demo npm run guide:capture
```

## Important rule

Keep demo and production in **different Supabase projects**.

That is the clean production-safe way to ensure local testing and screenshots never touch the customer database.
