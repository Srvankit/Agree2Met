// Agree2Met — Isolated Staging Infrastructure Connectivity Diagnostic Service
// NOT the live Agree2Met application API.
//
// Exposes ONLY:
//   - GET /health/live  (public minimal liveness response; zero external calls)
//   - GET /diag         (OPS_TOKEN-authenticated bounded read-only checks)
//
// Zero auth/registration/agreement/upload/signing/AI endpoints.
// Zero database mutations, zero emails sent, zero BullMQ workers, zero Redis polling.
// Zero new dependencies: uses Node.js built-ins plus existing server dependencies.

import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const APPROVED_BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
export const APPROVED_TIGRIS_ENDPOINT = 'https://t3.storage.dev';
export const SERVICE_NAME = 'agree2met-staging-diagnostics';
export const SERVICE_MODE = 'infrastructure-diagnostics-only';
export const DEFAULT_TIMEOUT_MS = 4000;
export const DEFAULT_RATE_LIMIT_MAX = 10;
export const DEFAULT_RATE_LIMIT_GLOBAL_MAX = 30;
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
export const MIN_OPS_TOKEN_LENGTH = 32;

const SECURITY_HEADERS = Object.freeze({
  'cache-control': 'no-store',
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'",
  'x-agree2met-mode': SERVICE_MODE,
});

function writeJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, { ...SECURITY_HEADERS, ...extraHeaders });
  res.end(body);
}

/**
 * Constant-time bearer token check using SHA-256 digests so token length is never leaked.
 */
export function verifyOpsToken(authHeader, configuredToken) {
  const expected = typeof configuredToken === 'string' ? configuredToken.trim() : '';
  if (expected.length < MIN_OPS_TOKEN_LENGTH) {
    return { ok: false, reason: 'not_configured' };
  }
  const header = typeof authHeader === 'string' ? authHeader.trim() : '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const provided = match?.[1]?.trim() ?? '';
  if (!provided) {
    return { ok: false, reason: 'unauthorized' };
  }
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  const providedDigest = crypto.createHash('sha256').update(provided, 'utf8').digest();
  return crypto.timingSafeEqual(expectedDigest, providedDigest)
    ? { ok: true }
    : { ok: false, reason: 'unauthorized' };
}

/**
 * Maps arbitrary driver errors to non-secret generic reason codes.
 * Never returns raw error messages, credentials, hostnames, SQL, or URIs.
 */
export function classifySafeErrorReason(err) {
  const httpStatus = err?.$metadata?.httpStatusCode;
  const raw = [err?.code, err?.name, err?.message].filter(Boolean).join(' ').toLowerCase();
  if (httpStatus === 404 || raw.includes('nosuchcorsconfiguration')) {
    return 'configuration_absent';
  }
  if (raw.includes('timeout') || raw.includes('timed out') || raw.includes('abort')) {
    return 'timeout';
  }
  if (raw.includes('42501') || raw.includes('permission denied')) {
    return 'permission_denied';
  }
  if (
    raw.includes('28p01') ||
    raw.includes('wrongpass') ||
    raw.includes('noauth') ||
    raw.includes('auth') ||
    raw.includes('password')
  ) {
    return 'auth_failed';
  }
  if (raw.includes('tls') || raw.includes('cert') || raw.includes('ssl')) {
    return 'tls_error';
  }
  if (raw.includes('econnrefused') || raw.includes('enotfound') || raw.includes('econnreset')) {
    return 'connection_failed';
  }
  if (raw.includes('invalid') || raw.includes('misconfig') || raw.includes('insecure')) {
    return 'misconfigured';
  }
  return 'unavailable';
}

export function withTimeout(promise, timeoutMs, label = 'operation') {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(`${label} timed out after ${timeoutMs}ms`);
        err.code = 'ETIMEDOUT';
        reject(err);
      }, timeoutMs);
      timer.unref?.();
    }),
  ]);
}

export function appendBoundedPoolParams(rawUrl) {
  if (!rawUrl) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '2');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '5');
    }
    if (!parsed.searchParams.has('connect_timeout')) {
      parsed.searchParams.set('connect_timeout', '5');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function isApprovedBrevoUrl(rawUrl) {
  try {
    const parsed = new URL((rawUrl || '').trim());
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'api.brevo.com' &&
      (parsed.port === '' || parsed.port === '443') &&
      parsed.pathname === '/v3/smtp/email' &&
      parsed.username === '' &&
      parsed.password === '' &&
      parsed.search === '' &&
      parsed.hash === ''
    );
  } catch {
    return false;
  }
}

export function evaluateBrevoConfigStatus(rawEnv = process.env) {
  const apiKey = (rawEnv.BREVO_API_KEY ?? '').trim();
  const apiUrl = (rawEnv.BREVO_API_URL ?? APPROVED_BREVO_API_URL).trim();
  const sender = (rawEnv.SMTP_FROM ?? '').trim();

  if (!apiKey) {
    return {
      provider: 'brevo',
      checkMode: 'config_only',
      status: 'not_yet_configured',
      connectivityVerified: false,
    };
  }
  if (apiKey.toUpperCase().includes('REPLACE_WITH')) {
    return {
      provider: 'brevo',
      checkMode: 'config_only',
      status: 'invalid_config',
      connectivityVerified: false,
    };
  }
  if (!isApprovedBrevoUrl(apiUrl)) {
    return {
      provider: 'brevo',
      checkMode: 'config_only',
      status: 'invalid_config',
      connectivityVerified: false,
    };
  }
  if (!sender || !sender.includes('@')) {
    return {
      provider: 'brevo',
      checkMode: 'config_only',
      status: 'not_yet_configured',
      connectivityVerified: false,
    };
  }
  return {
    provider: 'brevo',
    checkMode: 'config_only',
    status: 'configured_not_probed',
    connectivityVerified: false,
  };
}

export function isApprovedTigrisEndpoint(rawUrl) {
  try {
    const parsed = new URL((rawUrl || '').trim());
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 't3.storage.dev' &&
      (parsed.port === '' || parsed.port === '443') &&
      (parsed.pathname === '' || parsed.pathname === '/') &&
      parsed.username === '' &&
      parsed.password === '' &&
      parsed.search === '' &&
      parsed.hash === ''
    );
  } catch {
    return false;
  }
}

export function classifyS3ProbeError(err) {
  const code = String(err?.name || err?.Code || '');
  const http = err?.$metadata?.httpStatusCode ?? 0;
  if (http === 404 || code === 'NoSuchCORSConfiguration') {
    return { status: 'configuration_absent', http: http || 404 };
  }
  if (http === 403 || code === 'AccessDenied' || code === 'Forbidden') {
    return { status: 'restricted_permission_denied', http: http || 403 };
  }
  if (http === 501 || code === 'NotImplemented') {
    return { status: 'not_implemented', http: http || 501 };
  }
  return { status: 'unexpected_error', reason: classifySafeErrorReason(err), http: http || null };
}

export function evaluateObjectStorageConfig(rawEnv = process.env) {
  const accessKey = (rawEnv.STORAGE_ACCESS_KEY ?? '').trim();
  const secretKey = (rawEnv.STORAGE_SECRET_KEY ?? '').trim();
  const bucket = (rawEnv.STORAGE_BUCKET ?? '').trim();
  const endpoint = (rawEnv.STORAGE_ENDPOINT ?? '').trim();
  const region = (rawEnv.STORAGE_REGION ?? 'auto').trim();
  const forcePathStyle = String(rawEnv.STORAGE_FORCE_PATH_STYLE ?? 'false').trim().toLowerCase() === 'true';

  if (!accessKey && !secretKey && !bucket && !endpoint) {
    return { configured: false, status: 'not_yet_configured' };
  }
  if (!accessKey || !secretKey || !bucket || !endpoint) {
    return { configured: false, status: 'invalid_config', reason: 'incomplete_configuration' };
  }
  if (!isApprovedTigrisEndpoint(endpoint)) {
    return { configured: false, status: 'invalid_config', reason: 'unapproved_endpoint' };
  }
  if (region.toLowerCase() !== 'auto') {
    return { configured: false, status: 'invalid_config', reason: 'expected_region_auto' };
  }
  if (forcePathStyle) {
    return { configured: false, status: 'invalid_config', reason: 'virtual_hosted_style_required' };
  }
  return { configured: true, accessKey, secretKey, bucket, endpoint: APPROVED_TIGRIS_ENDPOINT, region: 'auto' };
}

export function evaluateObjectStorageStatus() {
  return {
    status: 'not_yet_configured',
    ready: false,
    connectivityVerified: false,
    privacyProvedByApi: false,
    frontendCorsReady: false,
    note: 'Optional Tigris read-only storage diagnostics not configured on this service.',
  };
}

export function createSimpleRateLimiter({
  maxPerIp = DEFAULT_RATE_LIMIT_MAX,
  maxGlobal = DEFAULT_RATE_LIMIT_GLOBAL_MAX,
  windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
  now = () => Date.now(),
} = {}) {
  const hits = new Map();
  let globalWindowStart = now();
  let globalCount = 0;

  return function checkLimit(ipKey) {
    const t = now();
    if (t - globalWindowStart >= windowMs) {
      globalWindowStart = t;
      globalCount = 0;
    }
    if (globalCount >= maxGlobal) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (t - globalWindowStart)) / 1000)) };
    }

    const existing = hits.get(ipKey);
    if (!existing || t - existing.start >= windowMs) {
      hits.set(ipKey, { start: t, count: 1 });
      globalCount += 1;
      if (hits.size > 1000) {
        for (const [k, v] of hits.entries()) {
          if (t - v.start >= windowMs) hits.delete(k);
        }
      }
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (existing.count >= maxPerIp) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (t - existing.start)) / 1000)) };
    }

    existing.count += 1;
    globalCount += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  };
}

function getClientIp(req, trustProxy) {
  if (trustProxy) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      const first = forwarded.split(',')[0].trim();
      if (first) return first;
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function createDefaultDependencies(rawEnv = process.env) {
  let prismaInstance = null;

  function getPrisma() {
    if (!prismaInstance) {
      const { PrismaClient } = require('@prisma/client');
      const boundedUrl = appendBoundedPoolParams(rawEnv.DATABASE_URL);
      prismaInstance = new PrismaClient({
        datasources: { db: { url: boundedUrl } },
        log: [],
      });
    }
    return prismaInstance;
  }

  return {
    async checkDatabase(timeoutMs = DEFAULT_TIMEOUT_MS) {
      const dbUrl = (rawEnv.DATABASE_URL ?? '').trim();
      if (!dbUrl) {
        return { ok: false, reason: 'not_configured', restrictedRoleMatched: false, migrationHistoryAvailable: false };
      }
      try {
        const prisma = getPrisma();
        const rows = await withTimeout(
          prisma.$queryRawUnsafe('SELECT 1 AS ok, current_user AS db_user'),
          timeoutMs,
          'postgres_select_1',
        );
        const dbUser = String(rows?.[0]?.db_user ?? '');
        const expectedRole = (rawEnv.DIAG_EXPECTED_DB_ROLE ?? 'agree2met_app').trim();
        const restrictedRoleMatched = expectedRole.length > 0 && dbUser === expectedRole;

        let migrationHistoryAvailable = false;
        let migrationCount = null;
        let migrationReason = null;
        try {
          const migRows = await withTimeout(
            prisma.$queryRawUnsafe(
              'SELECT COUNT(*)::int AS applied_count FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
            ),
            timeoutMs,
            'postgres_migrations_count',
          );
          migrationCount = Number(migRows?.[0]?.applied_count ?? 0);
          migrationHistoryAvailable = Number.isFinite(migrationCount);
        } catch (migErr) {
          migrationReason = classifySafeErrorReason(migErr);
        }

        return {
          ok: true,
          restrictedRoleMatched,
          migrationHistoryAvailable,
          ...(migrationCount !== null ? { appliedMigrations: migrationCount } : {}),
          ...(migrationReason ? { migrationReason } : {}),
        };
      } catch (err) {
        return {
          ok: false,
          reason: classifySafeErrorReason(err),
          restrictedRoleMatched: false,
          migrationHistoryAvailable: false,
        };
      }
    },

    async checkRedis(timeoutMs = DEFAULT_TIMEOUT_MS) {
      const redisUrl = (rawEnv.REDIS_URL ?? '').trim();
      if (!redisUrl) {
        return { ok: false, reason: 'not_configured', tls: false };
      }

      let parsed;
      try {
        parsed = new URL(redisUrl);
      } catch {
        return { ok: false, reason: 'misconfigured', tls: false };
      }

      const isTls = parsed.protocol === 'rediss:';
      if (!isTls && rawEnv.NODE_ENV === 'production') {
        return { ok: false, reason: 'tls_error', tls: false };
      }

      const { Redis } = require('ioredis');
      const client = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        connectTimeout: timeoutMs,
        enableReadyCheck: false,
        retryStrategy: () => null,
        ...(isTls ? { tls: { servername: parsed.hostname, rejectUnauthorized: true } } : {}),
      });
      client.on('error', () => {
        // Handled explicitly in try/catch without logging sensitive driver objects
      });

      try {
        await withTimeout(client.connect(), timeoutMs, 'redis_connect');
        const pong = await withTimeout(client.ping(), timeoutMs, 'redis_ping');
        return { ok: pong === 'PONG', tls: isTls, ...(pong === 'PONG' ? {} : { reason: 'unavailable' }) };
      } catch (err) {
        return { ok: false, tls: isTls, reason: classifySafeErrorReason(err) };
      } finally {
        try {
          await withTimeout(client.quit(), 1500, 'redis_quit');
        } catch {
          // Ignore quit error on failed sockets
        }
        client.disconnect();
      }
    },

    async checkStorage(timeoutMs = DEFAULT_TIMEOUT_MS) {
      const cfg = evaluateObjectStorageConfig(rawEnv);
      if (!cfg.configured) {
        return {
          status: cfg.status,
          ready: false,
          connectivityVerified: false,
          privacyProvedByApi: false,
          frontendCorsReady: false,
          ...(cfg.reason ? { reason: cfg.reason } : {}),
        };
      }

      if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
        return {
          status: 'misconfigured',
          ready: false,
          connectivityVerified: false,
          privacyProvedByApi: false,
          frontendCorsReady: false,
          reason: 'tls_error',
        };
      }

      const {
        S3Client,
        HeadBucketCommand,
        GetBucketPolicyStatusCommand,
        GetBucketAclCommand,
        GetBucketCorsCommand,
        GetPublicAccessBlockCommand,
        GetBucketEncryptionCommand,
      } = require('@aws-sdk/client-s3');

      const client = new S3Client({
        endpoint: cfg.endpoint,
        region: cfg.region,
        credentials: {
          accessKeyId: cfg.accessKey,
          secretAccessKey: cfg.secretKey,
        },
        forcePathStyle: false,
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      });

      const sendBounded = async (cmd) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        timer.unref?.();
        try {
          const res = await client.send(cmd, { abortSignal: controller.signal });
          return { ok: true, http: res?.$metadata?.httpStatusCode ?? 200, res };
        } catch (err) {
          return { ok: false, ...classifyS3ProbeError(err) };
        } finally {
          clearTimeout(timer);
        }
      };

      try {
        const head = await sendBounded(new HeadBucketCommand({ Bucket: cfg.bucket }));
        if (!head.ok) {
          return {
            status: head.status === 'restricted_permission_denied' ? 'permission_denied' : 'connectivity_failed',
            ready: false,
            connectivityVerified: false,
            privacyProvedByApi: false,
            frontendCorsReady: false,
            reason: head.reason || head.status,
          };
        }

        // Read-only metadata & privacy probes ONLY. Zero Put/Get/List/Delete object operations.
        const [policyStatus, acl, cors, pab, encryption] = await Promise.all([
          sendBounded(new GetBucketPolicyStatusCommand({ Bucket: cfg.bucket })),
          sendBounded(new GetBucketAclCommand({ Bucket: cfg.bucket })),
          sendBounded(new GetBucketCorsCommand({ Bucket: cfg.bucket })),
          sendBounded(new GetPublicAccessBlockCommand({ Bucket: cfg.bucket })),
          sendBounded(new GetBucketEncryptionCommand({ Bucket: cfg.bucket })),
        ]);

        const policyNonPublic =
          policyStatus.ok && policyStatus.res?.PolicyStatus?.IsPublic === false;
        const hasPublicGrant =
          acl.ok &&
          Boolean(
            (acl.res?.Grants ?? []).some((g) => {
              const uri = g?.Grantee?.URI || '';
              return uri.includes('AllUsers') || uri.includes('AuthenticatedUsers');
            }),
          );
        const aclNonPublic = acl.ok && !hasPublicGrant;
        const privacyProvedByApi = policyNonPublic && aclNonPublic;

        let corsSummary;
        let frontendCorsReady = false;
        if (cors.ok) {
          const rules = cors.res?.CORSRules ?? [];
          const hasWildcard = rules.some((r) =>
            (r.AllowedOrigins ?? []).some((o) => String(o).trim() === '*'),
          );
          if (rules.length === 0) {
            corsSummary = { status: 'configuration_absent', rulesCount: 0, hasWildcardOrigin: false };
          } else if (hasWildcard) {
            corsSummary = { status: 'wildcard_rejected', rulesCount: rules.length, hasWildcardOrigin: true };
          } else {
            corsSummary = { status: 'configured', rulesCount: rules.length, hasWildcardOrigin: false };
            frontendCorsReady = true;
          }
        } else {
          corsSummary = { status: cors.status, http: cors.http || null };
        }

        return {
          status: privacyProvedByApi ? 'connected_private_verified' : 'connected_privacy_unverified',
          provider: 'tigris',
          addressing: 'virtual-hosted-style',
          connectivityVerified: true,
          privacyProvedByApi,
          frontendCorsReady,
          ready: privacyProvedByApi && frontendCorsReady,
          probes: {
            policyStatus: policyStatus.ok
              ? { status: 'supported_ok', isPublic: Boolean(policyStatus.res?.PolicyStatus?.IsPublic) }
              : { status: policyStatus.status, http: policyStatus.http || null },
            bucketAcl: acl.ok
              ? { status: 'supported_ok', hasPublicGrant }
              : { status: acl.status, http: acl.http || null },
            cors: corsSummary,
            publicAccessBlock: pab.ok
              ? { status: 'supported_ok' }
              : { status: pab.status, http: pab.http || null },
            encryption: encryption.ok
              ? { status: 'supported_ok' }
              : { status: encryption.status, http: encryption.http || null },
          },
          note:
            'Read-only connectivity and privacy check only. Unsupported 501 APIs are never treated as proof of security.',
        };
      } finally {
        client.destroy();
      }
    },

    async close() {
      if (prismaInstance) {
        try {
          await withTimeout(prismaInstance.$disconnect(), 3000, 'prisma_disconnect');
        } catch {
          // Ignore disconnect error during shutdown
        }
        prismaInstance = null;
      }
    },
  };
}

export function createDiagServer(rawEnv = process.env, deps = createDefaultDependencies(rawEnv)) {
  const timeoutMs = Math.min(
    Math.max(Number(rawEnv.DIAG_TIMEOUT_MS || DEFAULT_TIMEOUT_MS), 250),
    10_000,
  );
  const trustProxy = String(rawEnv.TRUST_PROXY ?? 'false').trim().toLowerCase() === 'true' || rawEnv.TRUST_PROXY === '1';
  const checkLimit = createSimpleRateLimiter({
    maxPerIp: Number(rawEnv.DIAG_RATE_LIMIT_MAX || DEFAULT_RATE_LIMIT_MAX),
    maxGlobal: Number(rawEnv.DIAG_RATE_LIMIT_GLOBAL_MAX || DEFAULT_RATE_LIMIT_GLOBAL_MAX),
    windowMs: Number(rawEnv.DIAG_RATE_LIMIT_WINDOW_MS || DEFAULT_RATE_LIMIT_WINDOW_MS),
  });

  const server = http.createServer(async (req, res) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    } catch {
      writeJson(res, 400, { error: 'BAD_REQUEST', mode: SERVICE_MODE });
      return;
    }

    if (pathname === '/health/live') {
      if (req.method !== 'GET') {
        writeJson(res, 405, { error: 'METHOD_NOT_ALLOWED', mode: SERVICE_MODE }, { allow: 'GET' });
        return;
      }
      writeJson(res, 200, {
        status: 'alive',
        service: SERVICE_NAME,
        mode: SERVICE_MODE,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (pathname === '/diag') {
      if (req.method !== 'GET') {
        writeJson(res, 405, { error: 'METHOD_NOT_ALLOWED', mode: SERVICE_MODE }, { allow: 'GET' });
        return;
      }

      const auth = verifyOpsToken(req.headers.authorization, rawEnv.OPS_TOKEN);
      if (!auth.ok) {
        if (auth.reason === 'not_configured') {
          writeJson(res, 503, { error: 'DIAG_NOT_CONFIGURED', mode: SERVICE_MODE });
        } else {
          writeJson(res, 401, { error: 'UNAUTHORIZED', mode: SERVICE_MODE });
        }
        return;
      }

      const limit = checkLimit(getClientIp(req, trustProxy));
      if (!limit.allowed) {
        writeJson(
          res,
          429,
          { error: 'RATE_LIMITED', mode: SERVICE_MODE },
          { 'retry-after': String(limit.retryAfterSeconds) },
        );
        return;
      }

      const storageConfigured = evaluateObjectStorageConfig(rawEnv).configured;
      const runStorageCheck =
        typeof deps.checkStorage === 'function'
          ? withTimeout(deps.checkStorage(timeoutMs), timeoutMs + 1000, 'diag_storage').catch((err) => ({
              status: 'connectivity_failed',
              ready: false,
              connectivityVerified: false,
              privacyProvedByApi: false,
              frontendCorsReady: false,
              reason: classifySafeErrorReason(err),
            }))
          : Promise.resolve(evaluateObjectStorageStatus());

      const [database, redis, storage] = await Promise.all([
        withTimeout(deps.checkDatabase(timeoutMs), timeoutMs + 500, 'diag_db').catch((err) => ({
          ok: false,
          reason: classifySafeErrorReason(err),
          restrictedRoleMatched: false,
          migrationHistoryAvailable: false,
        })),
        withTimeout(deps.checkRedis(timeoutMs), timeoutMs + 500, 'diag_redis').catch((err) => ({
          ok: false,
          tls: false,
          reason: classifySafeErrorReason(err),
        })),
        runStorageCheck,
      ]);

      const email = evaluateBrevoConfigStatus(rawEnv);
      const storageOk = !storageConfigured || (Boolean(storage?.connectivityVerified) && Boolean(storage?.privacyProvedByApi));
      const coreOk = Boolean(database?.ok) && Boolean(redis?.ok) && storageOk;

      writeJson(res, coreOk ? 200 : 503, {
        service: SERVICE_NAME,
        mode: SERVICE_MODE,
        overall: coreOk ? 'diagnostics_ok' : 'diagnostics_degraded',
        applicationReady: false,
        timestamp: new Date().toISOString(),
        notice:
          'Infrastructure connectivity diagnostics only. Not the live Agree2Met application API.',
        checks: {
          database,
          redis,
          storage,
          email,
        },
      });
      return;
    }

    writeJson(res, 404, { error: 'NOT_FOUND', mode: SERVICE_MODE });
  });

  server.requestTimeout = 10_000;
  server.headersTimeout = 5_000;
  server.keepAliveTimeout = 5_000;

  return { server, deps };
}

function startCli() {
  const port = Number(process.env.PORT || 5000);
  const { server, deps } = createDiagServer(process.env);
  let shuttingDown = false;

  server.listen(port, () => {
    process.stdout.write(
      JSON.stringify({
        service: SERVICE_NAME,
        mode: SERVICE_MODE,
        event: 'listening',
        port,
      }) + '\n',
    );
  });

  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    process.stdout.write(
      JSON.stringify({ service: SERVICE_NAME, event: 'shutting_down', signal }) + '\n',
    );
    const forceTimer = setTimeout(() => process.exit(1), 5000);
    forceTimer.unref?.();
    server.close(async () => {
      await deps.close?.();
      clearTimeout(forceTimer);
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  startCli();
}
