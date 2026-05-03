import type { UserRole } from "@profitkeeper/shared";
import type { FastifyRequest } from "fastify";
import { AppError } from "./errors";

const WRITER_ROLES: UserRole[] = ["owner", "accountant"];

export function requireAuth(request: FastifyRequest) {
  if (!request.auth) {
    throw new AppError(401, "UNAUTHENTICATED", "You must be signed in to perform this action.");
  }
  return request.auth;
}

export function requireAdmin(request: FastifyRequest) {
  const auth = requireAuth(request);
  if (auth.role !== "admin") {
    throw new AppError(403, "FORBIDDEN", "Admin access is required for this operation.");
  }
  return auth;
}

export function requireCompanyAccess(request: FastifyRequest, companyId: string) {
  const auth = requireAuth(request);
  if (auth.role === "admin") {
    return auth;
  }
  if (!auth.companyId || auth.companyId !== companyId) {
    throw new AppError(403, "FORBIDDEN", "You do not have access to this company.");
  }
  return auth;
}

export function requireCompanyWriter(request: FastifyRequest, companyId: string) {
  const auth = requireCompanyAccess(request, companyId);
  if (auth.role === "admin" || (auth.role && WRITER_ROLES.includes(auth.role))) {
    return auth;
  }
  throw new AppError(403, "FORBIDDEN", "Write access is not allowed for your role.");
}
