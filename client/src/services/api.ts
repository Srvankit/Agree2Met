// Agree2Met HTTP Client Adapter
// Enforces HttpOnly cookies, CSRF double-submit headers, standard response envelopes,
// and single-flight token refresh retry on 401.

import { sanitizeAuthErrorMessage } from '../lib/redirect';

export function resolveApiBaseUrl(): string {
  const configured =
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL;
  if (configured) return configured;

  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname } = window.location;
    if (hostname.startsWith('app.')) {
      return `${protocol}//api.${hostname.slice(4)}/api/v1`;
    }
    if (import.meta.env.PROD) {
      return '/api/v1';
    }
  }
  return import.meta.env.PROD ? '/api/v1' : 'http://localhost:5000/api/v1';
}

export const BASE_URL = resolveApiBaseUrl();

let sessionExpiredDispatched = false;
export function resetSessionExpiredFlag(): void {
  sessionExpiredDispatched = false;
}

export class ApiError extends Error {
  statusCode: number;
  code: string;
  details: unknown[];
  retryAfterSeconds: number | undefined;

  constructor(
    message: string,
    statusCode = 0,
    code = 'API_ERROR',
    details: unknown[] = [],
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function getCsrfToken(): string | null {
  return readCookie('csrf_token') || readCookie('XSRF-TOKEN');
}

/**
 * Returns true when the readable `csrf_token` cookie is present.
 * Verified backend invariant (server/src/utils/cookie.util.ts + auth.controller.ts):
 * `csrf_token` (HttpOnly: false, Path: /, Max-Age: 14d) is always issued on login,
 * rotated on refresh-token, and cleared alongside `access_token` and `refresh_token`
 * on logout and failed/revoked refresh responses.
 */
export function hasSessionCookieHint(): boolean {
  return readCookie('csrf_token') !== null;
}

function isNoRefreshEndpoint(endpoint: string): boolean {
  return (
    endpoint.includes('/auth/login') ||
    endpoint.includes('/auth/register') ||
    endpoint.includes('/auth/refresh-token') ||
    endpoint.includes('/auth/logout') ||
    endpoint.includes('/auth/verify-email') ||
    endpoint.includes('/auth/resend-verification') ||
    endpoint.includes('/auth/forgot-password') ||
    endpoint.includes('/auth/reset-password') ||
    endpoint.includes('/auth/registration-mode') ||
    endpoint.includes('/auth/registration-config') ||
    endpoint.includes('/signing/')
  );
}

type RefreshOutcome = 'ok' | 'unauthorized' | 'network_error';

// Single-flight refresh state
let isRefreshing = false;
let refreshPromise: Promise<RefreshOutcome> | null = null;

async function executeSingleFlightRefresh(): Promise<RefreshOutcome> {
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  isRefreshing = true;
  refreshPromise = (async (): Promise<RefreshOutcome> => {
    try {
      const csrfToken = getCsrfToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
      }

      const res = await fetch(`${resolveApiBaseUrl()}/auth/refresh-token`, {
        method: 'POST',
        credentials: 'include',
        headers,
      });

      if (res.ok) return 'ok';
      return 'unauthorized';
    } catch {
      return 'network_error';
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body' | 'headers'> {
  body?: unknown;
  headers?: Record<string, string>;
}

export async function request<T = any>(
  endpoint: string,
  options: ApiRequestOptions = {},
  isRetry = false
): Promise<T> {
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${resolveApiBaseUrl()}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  const csrfToken = getCsrfToken();
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(csrfToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(options.method?.toUpperCase() || '')
      ? { 'X-CSRF-Token': csrfToken }
      : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const normalizedBody =
    options.body !== undefined &&
    options.body !== null &&
    typeof options.body === 'object' &&
    !(options.body instanceof FormData)
      ? JSON.stringify(options.body)
      : (options.body as BodyInit | null | undefined);

  const config: RequestInit = {
    ...(options as RequestInit),
    headers,
    credentials: 'include',
    ...(normalizedBody !== undefined ? { body: normalizedBody } : {}),
  };

  try {
    const response = await fetch(url, config);
    const data = await response.json().catch(() => null);

    if (!response.ok) {
      // Automatic single-flight refresh on 401 (excluding auth initiation, logout, public signing, and anonymous /auth/me)
      const isAnonymousMeCheck = endpoint.includes('/auth/me') && !hasSessionCookieHint();
      if (response.status === 401 && !isRetry && !isNoRefreshEndpoint(endpoint) && !isAnonymousMeCheck) {
        const refreshOutcome = await executeSingleFlightRefresh();
        if (refreshOutcome === 'ok') {
          sessionExpiredDispatched = false;
          return request<T>(endpoint, options, true);
        }
        if (
          refreshOutcome === 'unauthorized' &&
          typeof window !== 'undefined' &&
          !endpoint.includes('/auth/me') &&
          !sessionExpiredDispatched
        ) {
          sessionExpiredDispatched = true;
          window.dispatchEvent(
            new CustomEvent('agree2met:session-expired', { detail: { endpoint } }),
          );
        }
      }

      const rawErrorMsg = data?.error?.message || `Request failed with status ${response.status}`;
      const errorMsg = sanitizeAuthErrorMessage(rawErrorMsg, response.status);
      const errorCode = data?.error?.code || 'HTTP_ERROR';
      const details = data?.error?.details || [];
      const retryHeader = response.headers?.get?.('Retry-After');
      const retryAfterSeconds = retryHeader && /^\d+$/.test(retryHeader.trim())
        ? Number(retryHeader.trim())
        : undefined;
      const formattedMsg =
        response.status === 429 && retryAfterSeconds && !/retry|second|minute/i.test(errorMsg)
          ? `${errorMsg} (Retry after ${retryAfterSeconds}s)`
          : errorMsg;
      throw new ApiError(formattedMsg, response.status, errorCode, details, retryAfterSeconds);
    }

    return data;
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err?.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(err?.message || 'Network request failed', 0, 'NETWORK_ERROR');
  }
}

export async function getWithEtag<T = any>(
  endpoint: string,
  headers: Record<string, string> = {},
  etag?: string | null,
  isRetry = false
): Promise<{ notModified: boolean; etag: string | null; data: T | null }> {
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${resolveApiBaseUrl()}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  const reqHeaders: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...headers,
  };
  if (etag) {
    reqHeaders['If-None-Match'] = etag;
  }

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: reqHeaders,
      credentials: 'include',
    });

    if (response.status === 304) {
      return {
        notModified: true,
        etag: response.headers.get('ETag') || etag || null,
        data: null,
      };
    }

    if (response.status === 401 && !isRetry && !isNoRefreshEndpoint(endpoint)) {
      const refreshOutcome = await executeSingleFlightRefresh();
      if (refreshOutcome === 'ok') {
        return getWithEtag<T>(endpoint, headers, etag, true);
      }
      if (refreshOutcome === 'unauthorized' && typeof window !== 'undefined' && !sessionExpiredDispatched) {
        sessionExpiredDispatched = true;
        window.dispatchEvent(
          new CustomEvent('agree2met:session-expired', { detail: { endpoint } }),
        );
      }
    }

    const json = await response.json().catch(() => null);
    if (!response.ok) {
      throw new ApiError(
        json?.error?.message || `Request failed with status ${response.status}`,
        response.status,
        json?.error?.code || 'HTTP_ERROR',
        json?.error?.details || []
      );
    }

    return {
      notModified: false,
      etag: response.headers.get('ETag') || null,
      data: (json?.data ?? json) as T,
    };
  } catch (err: any) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err?.message || 'Network request failed', 0, 'NETWORK_ERROR');
  }
}

export const apiClient = {
  get: <T = any>(endpoint: string, headers?: Record<string, string>) =>
    request<T>(endpoint, headers ? { method: 'GET', headers } : { method: 'GET' }),
  getWithEtag: <T = any>(endpoint: string, headers?: Record<string, string>, etag?: string | null) =>
    getWithEtag<T>(endpoint, headers, etag),
  post: <T = any>(endpoint: string, body?: unknown, headers?: Record<string, string>, signal?: AbortSignal) =>
    request<T>(endpoint, { method: 'POST', body, ...(headers ? { headers } : {}), ...(signal ? { signal } : {}) }),
  put: <T = any>(endpoint: string, body?: unknown, headers?: Record<string, string>) =>
    request<T>(endpoint, { method: 'PUT', body, ...(headers ? { headers } : {}) }),
  patch: <T = any>(endpoint: string, body?: unknown, headers?: Record<string, string>) =>
    request<T>(endpoint, { method: 'PATCH', body, ...(headers ? { headers } : {}) }),
  delete: <T = any>(endpoint: string, optionsOrHeaders?: Record<string, any>) => {
    if (optionsOrHeaders && ('body' in optionsOrHeaders || 'headers' in optionsOrHeaders)) {
      return request<T>(endpoint, {
        method: 'DELETE',
        ...(optionsOrHeaders['body'] !== undefined ? { body: optionsOrHeaders['body'] } : {}),
        ...(optionsOrHeaders['headers'] ? { headers: optionsOrHeaders['headers'] } : {}),
      });
    }
    return request<T>(endpoint, optionsOrHeaders ? { method: 'DELETE', headers: optionsOrHeaders } : { method: 'DELETE' });
  },
  getHealth: () => request('/health'),
};

export const httpAdapter = apiClient;
