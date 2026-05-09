import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { AppError } from "../lib/errors";

type AuthProfile = {
  id: string;
  company_id: string | null;
  role: "owner" | "accountant" | "viewer" | "admin";
  full_name: string | null;
  email: string | null;
  status: "invited" | "active" | "disabled";
};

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

function isEmailVerified(user: { email_confirmed_at?: string | null; confirmed_at?: string | null }) {
  return Boolean(user.email_confirmed_at || user.confirmed_at);
}

async function findAuthorizedProfile(
  app: FastifyInstance,
  user: {
    id: string;
    email?: string | null;
    email_confirmed_at?: string | null;
    confirmed_at?: string | null;
  },
) {
  const byId = await app.db.query<AuthProfile>(
    `
      select
        id::text,
        company_id::text,
        role,
        full_name,
        email,
        coalesce(status, 'active') as status
      from user_profiles
      where id = $1
      limit 1
    `,
    [user.id],
  );

  if (byId.rows[0]) {
    return byId.rows[0];
  }

  const email = user.email?.trim().toLowerCase();
  if (!email || !isEmailVerified(user)) {
    return null;
  }

  const byVerifiedEmail = await app.db.query<AuthProfile>(
    `
      select
        id::text,
        company_id::text,
        role,
        full_name,
        email,
        coalesce(status, 'active') as status
      from user_profiles
      where lower(email) = $1
      order by
        case status
          when 'active' then 0
          when 'invited' then 1
          else 2
        end,
        updated_at desc,
        created_at desc
      limit 1
    `,
    [email],
  );

  return byVerifiedEmail.rows[0] ?? null;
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

      const profile = await findAuthorizedProfile(app, user);

      if (!profile) {
        throw new AppError(
          403,
          "ACCOUNT_NOT_PROVISIONED",
          "Your account is authenticated but has not been provisioned for this app. Contact an administrator.",
        );
      }

      const profileStatus = profile.status;
      if (profileStatus === "disabled") {
        throw new AppError(403, "ACCOUNT_DISABLED", "Your account has been disabled. Contact an administrator.");
      }

      const nowIso = new Date().toISOString();
      await app.db.query(
        profileStatus === "invited"
          ? `
              update user_profiles
                 set status = 'active',
                     activated_at = $2,
                     last_login_at = $2,
                     disabled_at = null,
                     updated_at = $2
               where id = $1
            `
          : `
              update user_profiles
                 set last_login_at = $2,
                     updated_at = $2
               where id = $1
            `,
        [profile.id, nowIso],
      );

      request.auth = {
        userId: profile.id,
        email: profile.email ?? user.email ?? null,
        fullName: profile.full_name ?? (user.user_metadata?.full_name as string | undefined) ?? null,
        companyId: profile.company_id ?? null,
        role: profile.role,
        status: profileStatus === "invited" ? "active" : profileStatus,
        accessToken: token,
      };
    },
  );
}
