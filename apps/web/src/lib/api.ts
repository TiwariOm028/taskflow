/**
 * Fetch wrapper. Access token lives only in memory; the refresh token is an HttpOnly cookie.
 * On 401 it refreshes once (deduplicated across concurrent calls) and retries.
 */
const BASE = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let onSessionExpired: (() => void) | null = null;
export const setAccessToken = (t: string | null) => {
  accessToken = t;
};
export const getAccessToken = () => accessToken;
export const setSessionExpiredHandler = (fn: () => void) => {
  onSessionExpired = fn;
};

let refreshing: Promise<{ accessToken: string; user: unknown } | null> | null = null;

export function refreshSession(): Promise<{ accessToken: string; user: unknown } | null> {
  refreshing ??= (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-TaskFlow-Client': 'web' },
      });
      if (res.ok) {
        const { data } = await res.json();
        accessToken = data.accessToken;
        return data;
      }
      const body = await res.json().catch(() => null);
      // Another tab rotated the cookie at the same moment; the browser now holds the new one.
      if (body?.error?.message === 'REFRESH_RACE') {
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
        continue;
      }
      break;
    }
    accessToken = null;
    return null;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

async function request<T>(method: Method, path: string, body?: unknown, retry = true): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: 'include',
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      'X-TaskFlow-Client': 'web',
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await refreshSession()) return request<T>(method, path, body, false);
    onSessionExpired?.();
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = json?.error ?? {};
    throw new ApiError(
      res.status,
      err.code ?? 'INTERNAL',
      err.message ?? 'Request failed',
      err.details,
    );
  }
  return json as T;
}

/** Returns `data` from the { data } envelope. */
export const api = {
  get: async <T>(path: string) => (await request<{ data: T }>('GET', path)).data,
  page: <T>(path: string) =>
    request<{ data: T[]; meta: { nextCursor: string | null } }>('GET', path),
  post: async <T = void>(path: string, body?: unknown) =>
    (await request<{ data: T } | undefined>('POST', path, body ?? {}))?.data as T,
  patch: async <T = void>(path: string, body: unknown) =>
    (await request<{ data: T } | undefined>('PATCH', path, body))?.data as T,
  delete: (path: string) => request<void>('DELETE', path),
  upload: async <T>(path: string, form: FormData) =>
    (await request<{ data: T }>('POST', path, form)).data,
  /** Authorized file download (attachments are never served from public URLs). */
  async download(path: string, filename: string) {
    let res = await fetch(`${BASE}${path}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: 'include',
    });
    if (res.status === 401 && (await refreshSession())) {
      res = await fetch(`${BASE}${path}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        credentials: 'include',
      });
    }
    if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD_FAILED', 'Download failed');
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    a.click();
    URL.revokeObjectURL(url);
  },
};

export const errorMessage = (err: unknown) =>
  err instanceof ApiError
    ? err.message
    : err instanceof Error
      ? err.message
      : 'Something went wrong';

export const qs = (params: Record<string, string | number | undefined | null | string[]>) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    sp.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
};
