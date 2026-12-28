/**
 * Strict same-origin API client for Agree2Met Public Beta v1.0.
 * Zero mock data, zero demo fallbacks, zero local storage tokens.
 */

export class BetaApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'BetaApiError';
    this.status = status;
    this.code = code;
  }
}

function readCsrfCookie(): string {
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : '';
}

export async function betaFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  const isSafe = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';

  if (!isSafe) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
    const csrf = readCsrfCookie();
    if (csrf) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    method,
    headers,
    credentials: 'include',
  });

  let payload: Record<string, any> | null = null;
  try {
    payload = (await res.json()) as Record<string, any>;
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const errObj = payload?.['error'];
    const message =
      (typeof errObj?.message === 'string' && errObj.message) ||
      (typeof payload?.['message'] === 'string' && payload['message']) ||
      `Request failed (HTTP ${res.status}).`;
    const code = (typeof errObj?.code === 'string' && errObj.code) || `HTTP_${res.status}`;
    throw new BetaApiError(message, res.status, code);
  }

  return (payload?.['data'] ?? payload) as T;
}

export interface BetaUser {
  id: string;
  email: string;
  isEmailVerified: boolean;
  profile?: {
    firstName: string;
    lastName: string;
    displayName?: string | null;
    themePreference?: string;
  } | null;
}

export interface RegistrationConfig {
  mode: string;
  signupEnabled: boolean;
  inviteRequired: boolean;
  betaProfile: boolean;
  betaEnrollmentEnabled: boolean;
  googleOAuthEnabled: boolean;
}

export interface VaultUsage {
  documentCount: number;
  pendingScanCount: number;
  cleanCount: number;
  blockedCount: number;
  usedBytes: number;
  quotaBytes: number;
  maxUploadBytes: number;
}

export interface VaultDocument {
  id: string;
  originalFilename: string;
  sanitizedFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  scanStatus: 'PENDING_SCAN' | 'CLEAN' | 'INFECTED' | 'SCAN_ERROR';
  scanDetail: string | null;
  scannedAt: string | null;
  createdAt: string;
}

export interface SessionItem {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

export interface LinkedIdentities {
  hasPassword: boolean;
  identities: Array<{
    provider: string;
    providerEmail: string;
    emailVerified: boolean;
    linkedAt: string;
    lastUsedAt: string | null;
  }>;
}
