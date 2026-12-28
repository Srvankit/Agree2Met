import pino from 'pino';
import { env } from '../config/env.js';
import { getRequestId } from './request-context.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

const SAFE_ERROR_TYPES = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'AppError',
  'BadRequestError',
  'UnauthorizedError',
  'ForbiddenError',
  'NotFoundError',
  'ConflictError',
  'ZodError',
  'MulterError',
  'TimeoutError',
  'AbortError',
  'PrismaClientKnownRequestError',
  'PrismaClientUnknownRequestError',
  'PrismaClientInitializationError',
  'PrismaClientValidationError',
  'PrismaClientRustPanicError',
  'S3ServiceException',
  'NoSuchBucket',
  'NoSuchKey',
  'NotFound',
  'AccessDenied',
  'UnknownEndpoint',
  'NetworkingError',
  'GaxiosError',
  'EmailProviderError',
]);

const SAFE_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'EACCES',
  'EPERM',
  'ENOSPC',
  'EMFILE',
  'E57P01',
  '57P01',
  '22P02',
  '23503',
  '23505',
  '40001',
  '40P01',
  'LIMIT_FILE_SIZE',
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'VALIDATION_ERROR',
  'INTERNAL_SERVER_ERROR',
  'SERVICE_UNAVAILABLE',
  'RATE_LIMIT_EXCEEDED',
  'ACCOUNT_LOCKED',
  'INVALID_CREDENTIALS',
  'INVALID_TOKEN',
  'SESSION_EXPIRED',
  'EMAIL_NOT_VERIFIED',
  'REFRESH_TOKEN_REUSE_DETECTED',
  'OAUTH_TX_REPLAYED',
  'OAUTH_IDENTITY_CONFLICT',
  'LAST_LOGIN_METHOD',
  'AUTH_CAPACITY_EXCEEDED',
  'UPLOAD_CAPACITY_EXCEEDED',
  'DOCUMENT_SCAN_PENDING',
  'DOCUMENT_INFECTED',
  'DOCUMENT_SCAN_ERROR',
  'STORAGE_QUOTA_EXCEEDED',
  'EMAIL_NETWORK_ERROR',
  'EMAIL_TIMEOUT',
  'EMAIL_PROVIDER_ERROR',
  'EMAIL_DUPLICATE_SUPPRESSED',
  'NoSuchBucket',
  'NoSuchKey',
  'NotFound',
  'AccessDenied',
]);

export function isValidRequestId(value: unknown): value is string {
  return typeof value === 'string' && REQUEST_ID_PATTERN.test(value);
}

/**
 * Strips query strings, fragments, and control characters from a URL/path so
 * tokens, OAuth codes/states, or arbitrary user input can never appear in logs.
 */
export function stripUrlQuery(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) return '/';
  let candidate = rawUrl;
  if (/^https?:\/\//i.test(candidate)) {
    try {
      candidate = new URL(candidate).pathname;
    } catch {
      return '/';
    }
  }
  const withoutQuery = candidate.split(/[?#]/, 1)[0] || '/';
  const cleaned = withoutQuery
    .split('')
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('');
  if (!cleaned.startsWith('/')) return '/';
  return cleaned.length > 256 ? cleaned.slice(0, 256) : cleaned;
}

/**
 * Returns a strict allowlist representation of an error without message, stack,
 * cause, HTTP request/response objects, or arbitrary enumerable SDK properties.
 */
export function sanitizeErrorForLog(err: unknown): {
  type: string;
  code?: string;
  statusCode?: number;
  isOperational?: boolean;
} {
  if (!err || typeof err !== 'object') {
    return { type: 'Error' };
  }
  const e = err as {
    name?: unknown;
    constructor?: { name?: unknown };
    code?: unknown;
    statusCode?: unknown;
    status?: unknown;
    isOperational?: unknown;
    $metadata?: { httpStatusCode?: unknown };
  };

  const rawType =
    typeof e.name === 'string' && e.name
      ? e.name
      : typeof e.constructor?.name === 'string'
        ? e.constructor.name
        : 'Error';
  const type = SAFE_ERROR_TYPES.has(rawType) ? rawType : 'Error';

  const result: {
    type: string;
    code?: string;
    statusCode?: number;
    isOperational?: boolean;
  } = { type };

  if (typeof e.code === 'string' && (SAFE_ERROR_CODES.has(e.code) || /^P\d{4}$/.test(e.code))) {
    result.code = e.code;
  }

  const candidateStatus = e.statusCode ?? e.status ?? e.$metadata?.httpStatusCode;
  if (
    typeof candidateStatus === 'number' &&
    Number.isInteger(candidateStatus) &&
    candidateStatus >= 100 &&
    candidateStatus <= 599
  ) {
    result.statusCode = candidateStatus;
  }

  if (typeof e.isOperational === 'boolean') {
    result.isOperational = e.isOperational;
  }

  return result;
}

const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

function resolveSafeRoutePath(req: {
  baseUrl?: unknown;
  route?: { path?: unknown };
  originalUrl?: unknown;
  url?: unknown;
}): string {
  const routePath = typeof req.route?.path === 'string' ? req.route.path : '';
  if (routePath && routePath !== '*' && !routePath.includes('?')) {
    const base = typeof req.baseUrl === 'string' ? req.baseUrl : '';
    return stripUrlQuery(`${base}${routePath}`);
  }
  return stripUrlQuery(req.originalUrl ?? req.url);
}

/**
 * Strict allowlist pino-http request serializer.
 * Must be paired with wrapSerializers: false so pino-std-serializers never
 * attaches raw headers, query objects, params, or original URLs.
 */
export function safeReqSerializer(req: unknown): {
  id?: string;
  method: string;
  url: string;
} {
  if (!req || typeof req !== 'object') {
    return { method: 'UNKNOWN', url: '/' };
  }
  const r = req as {
    id?: unknown;
    method?: unknown;
    baseUrl?: unknown;
    route?: { path?: unknown };
    originalUrl?: unknown;
    url?: unknown;
  };
  const method =
    typeof r.method === 'string' && SAFE_HTTP_METHODS.has(r.method.toUpperCase())
      ? r.method.toUpperCase()
      : 'UNKNOWN';

  const out: { id?: string; method: string; url: string } = {
    method,
    url: resolveSafeRoutePath(r),
  };
  if (isValidRequestId(r.id)) {
    out.id = r.id;
  }
  return out;
}

/**
 * Strict allowlist pino-http response serializer (never emits Set-Cookie,
 * Location, or any other response headers).
 */
export function safeResSerializer(res: unknown): { statusCode: number | null } {
  if (!res || typeof res !== 'object') {
    return { statusCode: null };
  }
  const r = res as { statusCode?: unknown; headersSent?: unknown };
  const code = r.statusCode;
  if (typeof code === 'number' && Number.isInteger(code) && code >= 100 && code <= 599) {
    return { statusCode: code };
  }
  return { statusCode: null };
}

export const logger = pino({
  level:
    process.env.LOG_LEVEL ||
    (env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'development' ? 'debug' : 'info'),
  mixin() {
    const requestId = getRequestId();
    return requestId && isValidRequestId(requestId) ? { requestId } : {};
  },
  serializers: {
    req: safeReqSerializer,
    res: safeResSerializer,
    err: sanitizeErrorForLog,
  },
  redact: {
    paths: [
      'req.headers',
      'req.headers.cookie',
      'req.headers.authorization',
      'req.headers["proxy-authorization"]',
      'req.headers["x-csrf-token"]',
      'req.headers["x-api-key"]',
      'req.headers.api-key',
      'req.headers.referer',
      'req.query',
      'req.params',
      'req.body',
      'res.headers',
      'res.headers["set-cookie"]',
      'res.headers.location',
      'headers.cookie',
      'headers["set-cookie"]',
      'headers.authorization',
      'headers["proxy-authorization"]',
      'headers["x-csrf-token"]',
      'headers["x-api-key"]',
      'headers.api-key',
      'headers.referer',
      'headers.location',
      '*.set-cookie',
      '*.authorization',
      '*.cookie',
      'query',
      'password',
      'passwordHash',
      'token',
      'signingToken',
      'rawToken',
      'accessToken',
      'refreshToken',
      'idToken',
      'csrfToken',
      'oauthTx',
      'code',
      'state',
      'nonce',
      'codeVerifier',
      'codeChallenge',
      'accessCode',
      'accessCodes',
      'secret',
      'apiKey',
      'brevoApiKey',
      'BREVO_API_KEY',
      'accessKeyId',
      'secretAccessKey',
      'STORAGE_ACCESS_KEY',
      'STORAGE_SECRET_KEY',
      'SCANNER_WORKER_TOKEN',
      'OPS_TOKEN',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'GOOGLE_CLIENT_SECRET',
      'DATABASE_URL',
      'REDIS_URL',
      'downloadUrl',
      'presignedUrl',
      'html',
      'htmlContent',
      'text',
      'textContent',
    ],
    censor: '[REDACTED]',
  },
  transport:
    env.NODE_ENV === 'development'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            ignore: 'pid,hostname',
            translateTime: 'SYS:standard',
          },
        }
      : undefined,
});
