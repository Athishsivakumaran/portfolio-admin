import type { UserRole } from "@profitkeeper/shared";
import type { AppConfig } from "./plugins/config";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import type { SupabaseClient } from "@supabase/supabase-js";

declare module "fastify" {
  interface FastifyInstance {
    config: AppConfig;
    db: Pool;
    supabaseAuth: SupabaseClient;
    supabaseAdmin: SupabaseClient;
    authenticate(request: FastifyRequest, reply: FastifyReply): Promise<void>;
  }

  interface FastifyRequest {
    auth: {
      userId: string;
      email: string | null;
      fullName: string | null;
      companyId: string | null;
      role: UserRole | null;
      status: "invited" | "active" | "disabled" | null;
      accessToken: string;
    } | null;
  }
}
