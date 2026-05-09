import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { requireSupabaseConfig } from "@/lib/supabase/env";

type CookieToSet = {
  name: string;
  value: string;
  options: CookieOptions;
};

type AuthMeResponse =
  | {
      ok: true;
      data: {
        role: string | null;
        email?: string | null;
      };
    }
  | {
      ok: false;
      error: {
        code: string;
        message: string;
      };
    };

function getBackendApiBaseUrl() {
  const raw =
    process.env.API_SERVER_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://localhost:4000";

  return raw.replace(/\/$/, "");
}

function buildAccessRequestUrl(request: NextRequest, code: string, message: string, email?: string | null) {
  const url = new URL("/", request.url);
  url.searchParams.set("code", code);
  url.searchParams.set("error", message);
  if (email) {
    url.searchParams.set("email", email);
  }
  return url;
}

function redirectWithCookies(url: URL, cookiesToSet: CookieToSet[]) {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  cookiesToSet.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options);
  });
  return response;
}

async function loadRole(accessToken: string): Promise<AuthMeResponse | null> {
  const response = await fetch(`${getBackendApiBaseUrl()}/api/v1/auth/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  return (await response.json().catch(() => null)) as AuthMeResponse | null;
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const cookiesToSet: CookieToSet[] = [];

  const oauthError = requestUrl.searchParams.get("error_description") || requestUrl.searchParams.get("error");
  if (oauthError) {
    return redirectWithCookies(
      buildAccessRequestUrl(
        request,
        "ACCOUNT_NOT_PROVISIONED",
        oauthError.toLowerCase().includes("signup")
          ? "This Google account is not set up yet. Send an access request and an admin can review it."
          : oauthError,
      ),
      cookiesToSet,
    );
  }

  const code = requestUrl.searchParams.get("code");
  if (!code) {
    return redirectWithCookies(
      buildAccessRequestUrl(request, "SESSION_REQUIRED", "Please sign in again to continue."),
      cookiesToSet,
    );
  }

  const { supabaseUrl, supabaseAnonKey } = requireSupabaseConfig();
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookieBatch) {
        cookiesToSet.push(...cookieBatch);
      },
    },
  });

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) {
    return redirectWithCookies(
      buildAccessRequestUrl(
        request,
        "SESSION_REQUIRED",
        error?.message ?? "We could not finish signing you in. Please try again.",
      ),
      cookiesToSet,
    );
  }

  const roleResponse = await loadRole(data.session.access_token);
  if (!roleResponse?.ok) {
    const code = roleResponse?.error.code ?? "ACCOUNT_NOT_PROVISIONED";
    const message =
      code === "UNAUTHENTICATED"
        ? "Please sign in again to continue."
        : roleResponse?.error.message ?? "Your account is not set up yet. Send an access request and an admin can review it.";

    return redirectWithCookies(
      buildAccessRequestUrl(request, code, message, data.session.user.email),
      cookiesToSet,
    );
  }

  const target = new URL(roleResponse.data.role === "admin" ? "/admin" : "/dashboard", request.url);
  return redirectWithCookies(target, cookiesToSet);
}
