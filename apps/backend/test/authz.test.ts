import assert from "node:assert/strict";
import test from "node:test";
import type { FastifyRequest } from "fastify";
import { requireAdmin, requireAuth, requireCompanyAccess, requireCompanyWriter } from "../src/lib/authz";
import { AppError } from "../src/lib/errors";

function makeRequest(auth: FastifyRequest["auth"]): FastifyRequest {
  return { auth } as FastifyRequest;
}

test("requireAuth rejects unauthenticated requests", () => {
  assert.throws(() => requireAuth(makeRequest(null)), (error: unknown) => {
    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 401);
    assert.equal(error.code, "UNAUTHENTICATED");
    return true;
  });
});

test("requireAdmin accepts admin requests", () => {
  const request = makeRequest({
    userId: "user-1",
    email: "admin@example.com",
    fullName: "Admin User",
    companyId: null,
    role: "admin",
    status: "active",
    accessToken: "token",
  });

  assert.equal(requireAdmin(request), request.auth);
});

test("requireCompanyAccess rejects cross-tenant requests", () => {
  const request = makeRequest({
    userId: "user-2",
    email: "acct@example.com",
    fullName: "Accountant User",
    companyId: "company-a",
    role: "accountant",
    status: "active",
    accessToken: "token",
  });

  assert.throws(() => requireCompanyAccess(request, "company-b"), (error: unknown) => {
    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 403);
    assert.equal(error.code, "FORBIDDEN");
    return true;
  });
});

test("requireCompanyWriter blocks viewer write attempts", () => {
  const request = makeRequest({
    userId: "user-3",
    email: "viewer@example.com",
    fullName: "Viewer User",
    companyId: "company-a",
    role: "viewer",
    status: "active",
    accessToken: "token",
  });

  assert.throws(() => requireCompanyWriter(request, "company-a"), (error: unknown) => {
    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 403);
    assert.equal(error.code, "FORBIDDEN");
    return true;
  });
});

test("requireCompanyWriter allows tenant writers and admins", () => {
  const accountantRequest = makeRequest({
    userId: "user-4",
    email: "owner@example.com",
    fullName: "Owner User",
    companyId: "company-a",
    role: "owner",
    status: "active",
    accessToken: "token",
  });

  const adminRequest = makeRequest({
    userId: "user-5",
    email: "admin@example.com",
    fullName: "Admin User",
    companyId: null,
    role: "admin",
    status: "active",
    accessToken: "token",
  });

  assert.equal(requireCompanyWriter(accountantRequest, "company-a"), accountantRequest.auth);
  assert.equal(requireCompanyWriter(adminRequest, "company-z"), adminRequest.auth);
});
