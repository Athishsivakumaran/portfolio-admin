import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { createClient } from "@supabase/supabase-js";
import Fastify from "fastify";
import { setDefaultResultOrder } from "node:dns";
import { Pool } from "pg";
import { ZodError } from "zod";
import { AppError, isAppError } from "./lib/errors";
import { registerAuthRoutes } from "./modules/auth/routes";
import { registerAdminRoutes } from "./modules/admin/routes";
import { registerAccessRequestRoutes } from "./modules/access-requests/routes";
import { registerAuditRoutes } from "./modules/audit/routes";
import { registerBillRoutes } from "./modules/bills/routes";
import { registerCompanyRoutes } from "./modules/companies/routes";
import { registerCreditNoteRoutes } from "./modules/credit-notes/routes";
import { registerCustomerRoutes } from "./modules/customers/routes";
import { registerHealthRoutes } from "./modules/health/routes";
import { registerInvoiceRoutes } from "./modules/invoices/routes";
import { registerPaymentRoutes } from "./modules/payments/routes";
import { registerReceiptRoutes } from "./modules/receipts/routes";
import { registerSettingsRoutes } from "./modules/settings/routes";
import { registerVendorRoutes } from "./modules/vendors/routes";
import { loadConfig } from "./plugins/config";
import { registerAuth } from "./plugins/auth";

export async function buildApp() {
  const config = loadConfig();
  // Render's outbound network is IPv4-only on this pilot service, while the
  // hosted database can resolve IPv6 first. Prefer IPv4 before opening pools.
  setDefaultResultOrder("ipv4first");
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
    },
    trustProxy: config.trustProxy,
  });

  const db = new Pool({
    connectionString: config.DATABASE_URL,
    ssl: config.pgSsl ? { rejectUnauthorized: false } : false,
  });

  const supabaseAuth = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const supabaseAdmin = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  app.decorate("config", config);
  app.decorate("db", db);
  app.decorate("supabaseAuth", supabaseAuth);
  app.decorate("supabaseAdmin", supabaseAdmin);

  await app.register(helmet, {
    global: true,
    // The browser-facing CSP is enforced by Next.js. The API mostly returns
    // JSON/blob responses, so we keep Helmet's transport and clickjacking
    // protections here without adding a second conflicting document CSP.
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: false,
    hsts:
      config.NODE_ENV === "production"
        ? {
            maxAge: 31536000,
            includeSubDomains: true,
            preload: true,
          }
        : false,
    referrerPolicy: {
      policy: "no-referrer",
    },
  });

  await app.register(cors, {
    origin: config.CORS_ORIGIN === "*" ? true : config.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
    credentials: true,
  });

  await app.register(rateLimit, {
    global: true,
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW_MS,
  });

  await registerAuth(app);

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error }, "request failed");
    if (isAppError(error)) {
      return reply.status(error.statusCode).send({
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
          requestId: request.id,
        },
      });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        ok: false,
        error: {
          code: "INVALID_REQUEST",
          message: "The request payload was invalid.",
          details: error.flatten(),
          requestId: request.id,
        },
      });
    }

    return reply.status(500).send({
      ok: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: error instanceof Error ? error.message : "Unknown server error",
        requestId: request.id,
      },
    });
  });

  app.addHook("onClose", async () => {
    await db.end();
  });

  await registerHealthRoutes(app);
  await registerAuthRoutes(app);
  await registerAuditRoutes(app);
  await registerAccessRequestRoutes(app);
  await registerCompanyRoutes(app);
  await registerCustomerRoutes(app);
  await registerVendorRoutes(app);
  await registerBillRoutes(app);
  await registerReceiptRoutes(app);
  await registerPaymentRoutes(app);
  await registerInvoiceRoutes(app);
  await registerCreditNoteRoutes(app);
  await registerAdminRoutes(app);
  await registerSettingsRoutes(app);

  return app;
}
