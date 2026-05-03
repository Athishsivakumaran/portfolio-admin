import type { BusinessUserRole, BusinessUserStatus, BusinessUserSummary } from "@profitkeeper/shared";
import type { FastifyInstance } from "fastify";
import { AppError } from "./errors";
import { withTransaction } from "./db";

type ProvisionBusinessUserInput = {
  companyId: string;
  email: string;
  fullName: string;
  role: BusinessUserRole;
  invitedBy: string;
};

type UpdateBusinessUserInput = {
  companyId: string;
  userId: string;
  fullName?: string;
  role?: BusinessUserRole;
  status?: Extract<BusinessUserStatus, "active" | "disabled">;
};

type AuthUserRow = {
  id: string;
  email: string;
};

type ProfileRow = {
  id: string;
  company_id: string;
  full_name: string | null;
  email: string;
  role: BusinessUserRole;
  status: BusinessUserStatus;
  invited_by: string | null;
  invited_at: string;
  activated_at: string | null;
  disabled_at: string | null;
  last_login_at: string | null;
  created_at: string;
};

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function mapBusinessUser(row: ProfileRow): BusinessUserSummary {
  return {
    id: row.id,
    company_id: row.company_id,
    full_name: row.full_name,
    email: row.email,
    role: row.role,
    status: row.status,
    invited_by: row.invited_by,
    invited_at: row.invited_at,
    activated_at: row.activated_at,
    disabled_at: row.disabled_at,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
  };
}

async function findAuthUserByEmail(app: FastifyInstance, email: string) {
  const result = await app.db.query<AuthUserRow>(
    `
      select id::text, email
      from auth.users
      where lower(email) = lower($1)
      limit 1
    `,
    [normalizeEmail(email)],
  );

  return result.rows[0] ?? null;
}

async function countActiveOwners(app: FastifyInstance, companyId: string, excludingUserId?: string) {
  const params: string[] = [companyId];
  let sql = `
    select count(*)::int as owner_count
    from user_profiles
    where company_id = $1
      and role = 'owner'
      and status <> 'disabled'
  `;

  if (excludingUserId) {
    params.push(excludingUserId);
    sql += ` and id <> $${params.length}`;
  }

  const result = await app.db.query<{ owner_count: number }>(sql, params);
  return Number(result.rows[0]?.owner_count ?? 0);
}

export async function listBusinessUsers(app: FastifyInstance, companyId: string) {
  const result = await app.db.query<ProfileRow>(
    `
      select
        id::text,
        company_id::text,
        full_name,
        coalesce(email, '') as email,
        role,
        status,
        invited_by::text,
        invited_at::text,
        activated_at::text,
        disabled_at::text,
        last_login_at::text,
        created_at::text
      from user_profiles
      where company_id = $1
      order by
        case role when 'owner' then 0 when 'accountant' then 1 else 2 end,
        lower(coalesce(full_name, email)),
        created_at asc
    `,
    [companyId],
  );

  return result.rows.map(mapBusinessUser);
}

export async function provisionBusinessUser(app: FastifyInstance, input: ProvisionBusinessUserInput) {
  const email = normalizeEmail(input.email);
  const fullName = input.fullName.trim();
  if (!fullName) {
    throw new AppError(400, "INVALID_USER_NAME", "Full name is required.");
  }

  const existingAuthUser = await findAuthUserByEmail(app, email);
  if (existingAuthUser) {
    const updated = await withTransaction(app, async (client) => {
      const profileResult = await client.query<ProfileRow & { company_id: string }>(
        `
          select
            id::text,
            company_id::text,
            full_name,
            coalesce(email, '') as email,
            role,
            coalesce(status, 'active') as status,
            invited_by::text,
            invited_at::text,
            activated_at::text,
            disabled_at::text,
            last_login_at::text,
            created_at::text
          from user_profiles
          where id = $1
          for update
        `,
        [existingAuthUser.id],
      );

      const existingProfile = profileResult.rows[0] ?? null;
      if (existingProfile && existingProfile.company_id !== input.companyId) {
        throw new AppError(
          409,
          "USER_ALREADY_ASSIGNED",
          "This user already belongs to another business. One user can only belong to one business in the current model.",
        );
      }

      const status: BusinessUserStatus = "active";
      const result = await client.query<ProfileRow>(
        `
          insert into user_profiles (
            id,
            company_id,
            full_name,
            email,
            role,
            status,
            invited_by,
            invited_at,
            activated_at,
            disabled_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5, $6, $7, now(), now(), null, now())
          on conflict (id) do update
          set
            company_id = excluded.company_id,
            full_name = excluded.full_name,
            email = excluded.email,
            role = excluded.role,
            status = $6,
            invited_by = excluded.invited_by,
            activated_at = coalesce(user_profiles.activated_at, now()),
            disabled_at = null,
            updated_at = now()
          returning
            id::text,
            company_id::text,
            full_name,
            coalesce(email, '') as email,
            role,
            status,
            invited_by::text,
            invited_at::text,
            activated_at::text,
            disabled_at::text,
            last_login_at::text,
            created_at::text
        `,
        [existingAuthUser.id, input.companyId, fullName, email, input.role, status, input.invitedBy],
      );

      return result.rows[0];
    });

    const { error: authUpdateError } = await app.supabaseAdmin.auth.admin.updateUserById(existingAuthUser.id, {
      user_metadata: { full_name: fullName },
      ban_duration: "none",
    });

    if (authUpdateError) {
      throw new AppError(500, "AUTH_USER_UPDATE_FAILED", authUpdateError.message);
    }

    return {
      user: mapBusinessUser(updated),
      invitationSent: false,
      wasExistingAuthUser: true,
    };
  }

  const inviteResult = await app.supabaseAdmin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName },
    redirectTo: `${app.config.APP_URL.replace(/\/$/, "")}/auth/callback`,
  });

  if (inviteResult.error || !inviteResult.data.user) {
    throw new AppError(500, "USER_INVITE_FAILED", inviteResult.error?.message ?? "Could not invite user.");
  }

  const invitedUserId = inviteResult.data.user.id;
  try {
    const inserted = await withTransaction(app, async (client) => {
      const result = await client.query<ProfileRow>(
        `
          insert into user_profiles (
            id,
            company_id,
            full_name,
            email,
            role,
            status,
            invited_by,
            invited_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5, 'invited', $6, now(), now())
          returning
            id::text,
            company_id::text,
            full_name,
            coalesce(email, '') as email,
            role,
            status,
            invited_by::text,
            invited_at::text,
            activated_at::text,
            disabled_at::text,
            last_login_at::text,
            created_at::text
        `,
        [invitedUserId, input.companyId, fullName, email, input.role, input.invitedBy],
      );

      return result.rows[0];
    });

    return {
      user: mapBusinessUser(inserted),
      invitationSent: true,
      wasExistingAuthUser: false,
    };
  } catch (error) {
    await app.supabaseAdmin.auth.admin.deleteUser(invitedUserId).catch(() => null);
    throw error;
  }
}

export async function updateBusinessUser(app: FastifyInstance, input: UpdateBusinessUserInput) {
  const currentResult = await app.db.query<ProfileRow>(
    `
      select
        id::text,
        company_id::text,
        full_name,
        coalesce(email, '') as email,
        role,
        coalesce(status, 'active') as status,
        invited_by::text,
        invited_at::text,
        activated_at::text,
        disabled_at::text,
        last_login_at::text,
        created_at::text
      from user_profiles
      where id = $1
    `,
    [input.userId],
  );

  const current = currentResult.rows[0] ?? null;
  if (!current || current.company_id !== input.companyId) {
    throw new AppError(404, "BUSINESS_USER_NOT_FOUND", "Business user not found.");
  }

  const nextRole = input.role ?? current.role;
  const nextStatus = input.status ?? current.status;
  if ((current.role === "owner" && nextRole !== "owner") || (current.role === "owner" && nextStatus === "disabled")) {
    const ownerCount = await countActiveOwners(app, input.companyId, current.id);
    if (ownerCount === 0) {
      throw new AppError(400, "LAST_OWNER_REQUIRED", "Each business must keep at least one active owner.");
    }
  }

  const fullName = input.fullName?.trim() || current.full_name || current.email;

  const updated = await withTransaction(app, async (client) => {
    const result = await client.query<ProfileRow>(
      `
        update user_profiles
        set
          full_name = $3,
          role = $4,
          status = $5,
          activated_at = case
            when $5 = 'active' then coalesce(activated_at, now())
            else activated_at
          end,
          disabled_at = case
            when $5 = 'disabled' then now()
            else null
          end,
          updated_at = now()
        where id = $1
          and company_id = $2
        returning
          id::text,
          company_id::text,
          full_name,
          coalesce(email, '') as email,
          role,
          status,
          invited_by::text,
          invited_at::text,
          activated_at::text,
          disabled_at::text,
          last_login_at::text,
          created_at::text
      `,
      [input.userId, input.companyId, fullName, nextRole, nextStatus],
    );

    return result.rows[0];
  });

  const authUpdate = await app.supabaseAdmin.auth.admin.updateUserById(input.userId, {
    user_metadata: { full_name: fullName },
    ban_duration: nextStatus === "disabled" ? "876000h" : "none",
  });

  if (authUpdate.error) {
    throw new AppError(500, "AUTH_USER_UPDATE_FAILED", authUpdate.error.message);
  }

  return mapBusinessUser(updated);
}
