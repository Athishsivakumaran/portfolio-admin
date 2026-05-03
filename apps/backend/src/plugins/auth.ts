import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { AppError } from "../lib/errors";

function extractBearerToken(request: FastifyRequest): string {
  const header = request.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    throw new AppError(401, "UNAUTHENTICATED", "Missing bearer token.");
  }
  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    throw new AppError(401, "UNAUTHENTICATED", "Missing bearer token.");
  }
  return token;
}

export async function registerAuth(app: FastifyInstance) {
  app.decorateRequest("auth", null);

  app.decorate(
    "authenticate",
    async function authenticate(request: FastifyRequest, _reply: FastifyReply) {
      const token = extractBearerToken(request);
      const {
        data: { user },
        error,
      } = await app.supabaseAuth.auth.getUser(token);

      if (error || !user) {
        throw new AppError(401, "UNAUTHENTICATED", error?.message ?? "Invalid access token.");
      }

      const { data: profile, error: profileError } = await app.supabaseAdmin
        .from("user_profiles")
        .select("company_id, role, full_name, email, status")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) {
        throw new AppError(500, "PROFILE_LOOKUP_FAILED", profileError.message);
      }

      if (!profile) {
        throw new AppError(
          403,
          "ACCOUNT_NOT_PROVISIONED",
          "Your account is authenticated but has not been provisioned for this app. Contact an administrator.",
        );
      }

      const profileStatus = (profile?.status as "invited" | "active" | "disabled" | undefined) ?? null;
      if (profileStatus === "disabled") {
        throw new AppError(403, "ACCOUNT_DISABLED", "Your account has been disabled. Contact an administrator.");
      }

      if (profile) {
        const nowIso = new Date().toISOString();
        await app.supabaseAdmin
          .from("user_profiles")
          .update(
            profileStatus === "invited"
              ? {
                  status: "active",
                  activated_at: nowIso,
                  last_login_at: nowIso,
                  disabled_at: null,
                }
              : {
                  last_login_at: nowIso,
                },
          )
          .eq("id", user.id);
      }

      request.auth = {
        userId: user.id,
        email: user.email ?? null,
        fullName: (profile?.full_name as string | undefined) ?? (user.user_metadata?.full_name as string | undefined) ?? null,
        companyId: (profile?.company_id as string | undefined) ?? null,
        role: (profile?.role as "owner" | "accountant" | "viewer" | "admin" | undefined) ?? null,
        status: profileStatus === "invited" ? "active" : profileStatus,
        accessToken: token,
      };
    },
  );
}
