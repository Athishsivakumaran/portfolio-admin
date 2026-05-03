'use client';

import { getReadySession } from '@/lib/authSession';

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

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

async function getAccessToken(): Promise<string> {
  const session = await getReadySession();
  const token = session?.access_token;
  if (!token) {
    throw new Error('You must be signed in to continue.');
  }
  return token;
}

function buildUrl(path: string, query?: Record<string, string | number | undefined | null>) {
  const url = new URL(`${apiBaseUrl}${path}`);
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
  const token = await getAccessToken();
  const response = await fetch(buildUrl(path, options?.query), {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: options?.body === undefined ? undefined : JSON.stringify(options.body),
  });

  const payload = (await response.json().catch(() => null)) as ApiResponse<T> | null;

  if (!response.ok || !payload?.ok) {
    if (payload && !payload.ok) {
      throw new ApiRequestError(
        payload.error.message,
        payload.error.code,
        payload.error.details,
        payload.error.requestId,
      );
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
