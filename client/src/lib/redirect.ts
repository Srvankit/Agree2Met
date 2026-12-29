// Agree2Met Safe Redirect & Friendly Auth Error Helpers

export type AuthRedirectReason = 'auth_required' | 'expired';

const AUTH_ROUTES_PREFIX = ['/login', '/register', '/auth'];

/**
 * Validates a redirect query parameter to ensure it stays strictly relative to the
 * same origin (no protocol-relative //, no scheme :, no backslashes, no open redirects).
 */
export function validateSafeRedirect(
  raw: string | null | undefined,
  fallback = '/app',
): string {
  if (!raw || typeof raw !== 'string') {
    return fallback;
  }

  const candidate = raw.trim();
  if (!candidate) {
    return fallback;
  }

  // Decode up to twice cleanly to detect obfuscated // or \/ open redirects
  let decoded = candidate;
  for (let i = 0; i < 2; i += 1) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return fallback;
    }
  }

  const hasControlChars = Array.from(decoded).some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127;
  });

  // Must start cleanly with single '/' (never '//', '/\', '\\', control chars, or scheme)
  if (
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.startsWith('/\\') ||
    decoded.startsWith('//') ||
    decoded.startsWith('/\\') ||
    decoded.includes('\\') ||
    hasControlChars ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)
  ) {
    return fallback;
  }

  try {
    const dummyOrigin = 'https://agree2met.invalid';
    const parsed = new URL(candidate, dummyOrigin);
    if (parsed.origin !== dummyOrigin) {
      return fallback;
    }
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) {
      return fallback;
    }
    if (
      AUTH_ROUTES_PREFIX.some(
        (prefix) =>
          parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`),
      )
    ) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function getAuthReasonMessage(reason: string | null | undefined): string {
  if (reason === 'expired') {
    return 'Your session expired. Please log in to continue.';
  }
  if (reason === 'auth_required') {
    return 'Please log in to continue.';
  }
  if (reason === 'link_required') {
    return 'An account already exists with this email. Sign in with your password first, then link Google from My Account.';
  }
  if (reason === 'oauth_failed') {
    return 'Google sign-in could not be completed. Please try again.';
  }
  if (reason === 'enrollment_closed') {
    return 'Beta enrollment is currently paused or full. Existing accounts can still sign in.';
  }
  return '';
}

export function isAuthRequiredError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object' && err !== null) {
    const record = err as { statusCode?: number; status?: number; code?: string; message?: string };
    if (record.statusCode === 401 || record.status === 401 || record.code === 'UNAUTHORIZED') {
      return true;
    }
  }
  const msg =
    typeof err === 'string'
      ? err
      : typeof (err as any)?.message === 'string'
        ? (err as any).message
        : '';
  return /no access token|authentication required|session expired|refresh token.*invalid/i.test(msg);
}

export function sanitizeAuthErrorMessage(rawMessage: string, _statusCode?: number): string {
  if (/no access token provided|no access token|\bauthentication required\b/i.test(rawMessage)) {
    return 'Please log in to continue.';
  }
  return rawMessage;
}
