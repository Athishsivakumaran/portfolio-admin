import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { requireSupabaseConfig } from "@/lib/supabase/env";

const passthroughResponseHeaders = [
  "cache-control",
  "content-disposition",
  "content-type",
  "etag",
  "last-modified",
] as const;

function getBackendApiBaseUrl() {
  const raw =
    process.env.API_SERVER_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://localhost:4000";

  return raw.replace(/\/$/, "");
}

function copyRequestHeaders(request: NextRequest) {
  const headers = new Headers();

  const accept = request.headers.get("accept");
  if (accept) {
    headers.set("accept", accept);
  }

  const contentType = request.headers.get("content-type");
  if (contentType) {
    headers.set("content-type", contentType);
  }

  return headers;
}

async function getAuthorizationHeader(request: NextRequest, response: NextResponse) {
  const explicitAuthorization = request.headers.get("authorization");
  if (explicitAuthorization) {
    return explicitAuthorization;
  }

  try {
    const { supabaseUrl, supabaseAnonKey } = requireSupabaseConfig();
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    });

    await supabase.auth.getClaims();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    return session?.access_token ? `Bearer ${session.access_token}` : null;
  } catch {
    return null;
  }
}

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const targetUrl = new URL(`/api/v1/${path.join("/")}`, getBackendApiBaseUrl());
  request.nextUrl.searchParams.forEach((value, key) => {
    targetUrl.searchParams.append(key, value);
  });

  const response = new NextResponse(null);
  const headers = copyRequestHeaders(request);
  const authorization = await getAuthorizationHeader(request, response);
  if (authorization) {
    headers.set("authorization", authorization);
  }

  const body =
    request.method === "GET" || request.method === "HEAD"
      ? undefined
      : await request.text();

  const upstream = await fetch(targetUrl, {
    method: request.method,
    headers,
    body,
    cache: "no-store",
    redirect: "manual",
  });

  const proxiedResponse = new NextResponse(upstream.body, {
    status: upstream.status,
  });

  passthroughResponseHeaders.forEach((headerName) => {
    const value = upstream.headers.get(headerName);
    if (value) {
      proxiedResponse.headers.set(headerName, value);
    }
  });

  response.cookies.getAll().forEach((cookie) => {
    proxiedResponse.cookies.set(cookie);
  });

  return proxiedResponse;
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function PUT(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context);
}
