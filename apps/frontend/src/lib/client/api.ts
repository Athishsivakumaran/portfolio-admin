'use client';

interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly details?: unknown,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

type ApiResponse<T> =
  | { ok: true; data: T; meta?: { requestId?: string } }
  | { ok: false; error: ApiErrorPayload };

const SESSION_WAIT_MS = 4000;
const SESSION_POLL_MS = 150;

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function friendlyApiError(error: ApiErrorPayload) {
  if (error.code === "UNAUTHENTICATED" && /bearer token|access token|jwt/i.test(error.message)) {
    return new ApiRequestError(
      "Your sign-in session is not ready or has expired. Please sign in again.",
      "SESSION_REQUIRED",
      error.details,
      error.requestId,
    );
  }

  return new ApiRequestError(
    error.message,
    error.code,
    error.details,
    error.requestId,
  );
}

async function getAuthorizationHeader() {
  try {
    const { supabase } = await import("@/lib/supabaseClient");
    const deadline = Date.now() + SESSION_WAIT_MS;

    while (Date.now() <= deadline) {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (error) {
        throw error;
      }

      if (session?.access_token) {
        return `Bearer ${session.access_token}`;
      }

      await sleep(SESSION_POLL_MS);
    }

    return undefined;
  } catch {
    return undefined;
  }
}

function buildUrl(path: string, query?: Record<string, string | number | undefined | null>) {
  const url = new URL(path, window.location.origin);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  options?: {
    body?: unknown;
    query?: Record<string, string | number | undefined | null>;
  },
): Promise<T> {
  const authorization = await getAuthorizationHeader();
  if (!authorization) {
    throw new ApiRequestError(
      "Your sign-in session is not ready or has expired. Please sign in again.",
      "SESSION_REQUIRED",
    );
  }

  const response = await fetch(buildUrl(path, options?.query), {
    method,
    headers: {
      Authorization: authorization,
      ...(options?.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: options?.body === undefined ? undefined : JSON.stringify(options.body),
    cache: 'no-store',
  });

  const payload = (await response.json().catch(() => null)) as ApiResponse<T> | null;

  if (!response.ok || !payload?.ok) {
    if (payload && !payload.ok) {
      throw friendlyApiError(payload.error);
    }

    throw new ApiRequestError(`Request failed with status ${response.status}`, "HTTP_REQUEST_FAILED");
  }

  return payload.data;
}

export const apiClient = {
  get<T>(path: string, query?: Record<string, string | number | undefined | null>) {
    return request<T>('GET', path, { query });
  },
  post<T>(path: string, body?: unknown) {
    return request<T>('POST', path, { body });
  },
  patch<T>(path: string, body?: unknown) {
    return request<T>('PATCH', path, { body });
  },
  put<T>(path: string, body?: unknown) {
    return request<T>('PUT', path, { body });
  },
  delete<T>(path: string, body?: unknown) {
    return request<T>('DELETE', path, { body });
  },
};
