import { z } from 'zod';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

const serverRoot = fs.existsSync(path.resolve(process.cwd(), 'server/.env.test'))
  ? path.resolve(process.cwd(), 'server')
  : process.cwd();

// Load isolated test environment first when running under NODE_ENV=test or Vitest
if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) {
  dotenv.config({ path: path.resolve(serverRoot, '.env.test') });
}

// Load .env from workspace root or server directory
dotenv.config({ path: path.resolve(serverRoot, '../.env') });
dotenv.config({ path: path.resolve(serverRoot, '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),

  // PostgreSQL
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  // Redis
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
  REDIS_KEY_PREFIX: z.string().max(64).optional().default(''),

  // S3 / R2 Object Storage
  STORAGE_ENDPOINT: z.string().default('localhost'),
  STORAGE_PORT: z.coerce.number().default(9000),
  STORAGE_USE_SSL: z
    .string()
    .transform((val) => val === 'true')
    .default('false'),
  STORAGE_ACCESS_KEY: z.string().default('minioadmin'),
  STORAGE_SECRET_KEY: z.string().default('minioadmin'),
  STORAGE_BUCKET: z.string().default('agree2met-dev'),
  STORAGE_REGION: z.string().default('us-east-1'),
  STORAGE_FORCE_PATH_STYLE: z
    .string()
    .transform((val) => val !== 'false')
    .default('true'),
  STORAGE_PUBLIC_ENDPOINT: z.string().optional().default(''),
  STORAGE_SEND_ACL: z.string().optional().default(''),

  // Transactional Email (SMTP default, or Brevo HTTPS API)
  EMAIL_PROVIDER: z.enum(['smtp', 'brevo']).default('smtp'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_SECURE: z
    .string()
    .transform((val) => val === 'true')
    .default('false'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('Agree2Met <no-reply@agree2met.local>'),
  BREVO_API_KEY: z.string().max(512).optional().default(''),
  BREVO_API_URL: z.string().max(512).optional().default('https://api.brevo.com/v3/smtp/email'),
  BREVO_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),

  // Rate Limiter
  RATE_LIMIT_MAX: z.coerce.number().default(100),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),

  // Registration & Signup Control (Phase 12B.5)
  REGISTRATION_MODE: z.enum(['open', 'invite-only', 'closed']).default('invite-only'),
  ALLOWED_SIGNUP_EMAILS: z.string().optional().default(''),
  ALLOWED_SIGNUP_DOMAINS: z.string().optional().default(''),

  // Authentication & JWT
  JWT_ACCESS_SECRET: z.string().default('agree2met_super_secret_jwt_access_key_min_32_characters!'),
  JWT_ACCESS_EXPIRATION: z.string().default('15m'),
  JWT_REFRESH_SECRET: z.string().default('agree2met_super_secret_jwt_refresh_key_min_32_characters!'),
  JWT_REFRESH_EXPIRATION: z.string().default('14d'),
  COOKIE_DOMAIN: z.string().optional().default(''),

  // PDF Generation Worker Sandbox (Phase 7 close-out)
  PDF_ALLOW_NO_SANDBOX: z
    .string()
    .transform((val) => val === 'true')
    .default('false'),
  PDF_ALLOW_NO_SANDBOX_IN_PROD: z
    .string()
    .transform((val) => val === 'true')
    .default('false'),

  // Reverse proxy trust setting (Phase 7 close-out / Phase 12 production requirement)
  TRUST_PROXY: z.string().optional().default('false'),
  OPS_TOKEN: z.string().max(256).optional().default(''),

  // AI Agreement Assistant (Phase 9 / 12B.4)
  AI_PROVIDER: z.enum(['gemini', 'fake', 'off']).default('off'),
  AI_API_KEY: z.string().max(256).optional().default(''),
  AI_MODEL: z.string().max(120).optional().default(''),
  AI_RATE_LIMIT_USER_PER_HOUR: z.coerce.number().int().min(1).max(1000).default(20),
  AI_QUOTA_ORG_PER_DAY: z.coerce.number().int().min(1).max(50000).default(200),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(45000),
  AI_MAX_INPUT_CHARS: z.coerce.number().int().min(1000).max(200000).default(60000),

  // Public Beta v1.0 Isolated Profile & Bounded Enrollment (defaults preserve full prod invite-only)
  BETA_PROFILE: z
    .string()
    .transform((val) => val === 'true')
    .default('false'),
  BETA_ENROLLMENT_ENABLED: z
    .string()
    .transform((val) => val === 'true')
    .default('false'),
  BETA_MAX_USERS: z.coerce.number().int().min(1).max(10000).default(50),
  BETA_MAX_SIGNUPS_PER_HOUR: z.coerce.number().int().min(1).max(1000).default(5),
  BETA_MAX_UPLOAD_BYTES: z.coerce.number().int().min(1024).max(52428800).default(10 * 1024 * 1024),
  BETA_MAX_STORAGE_BYTES_PER_USER: z.coerce
    .number()
    .int()
    .min(1024)
    .max(1024 * 1024 * 1024)
    .default(25 * 1024 * 1024),
  BETA_GLOBAL_STORAGE_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(100 * 1024 * 1024 * 1024)
    .default(2684354560), // 2.5 GiB
  EMAIL_DISPATCH_MODE: z.enum(['queue', 'outbox_inline']).default('queue'),
  PDF_ENGINE: z.enum(['puppeteer', 'pdf-lib']).optional(),
  GOOGLE_OAUTH_ENABLED: z
    .string()
    .transform((val) => val === 'true')
    .default('false'),
  GOOGLE_CLIENT_ID: z.string().max(256).optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().max(256).optional().default(''),
  GOOGLE_REDIRECT_URI: z.string().max(512).optional().default(''),
  SCANNER_WORKER_TOKEN: z.string().max(256).optional().default(''),
  CLIENT_DIST_DIR: z.string().max(512).optional().default(''),

  // Attachment Malware Scanner (Phase 10)
  SCANNER_MODE: z.enum(['clamav', 'skipped']).default('skipped'),
  SCANNER_ALLOW_SKIPPED_IN_PROD: z
    .string()
    .transform((val) => val === 'true')
    .default('false'),
  CLAMAV_HOST: z.string().max(255).optional().default('127.0.0.1'),
  CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  CLAMAV_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
}).superRefine((cfg, ctx) => {
  if (cfg.EMAIL_PROVIDER === 'brevo') {
    const apiKey = (cfg.BREVO_API_KEY ?? '').trim();
    if (!apiKey || apiKey.toUpperCase().includes('REPLACE_WITH')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['BREVO_API_KEY'],
        message: 'BREVO_API_KEY is required when EMAIL_PROVIDER=brevo',
      });
    }

    const apiUrl = (cfg.BREVO_API_URL ?? '').trim();
    let approvedBrevoUrl = false;
    try {
      const parsed = new URL(apiUrl);
      approvedBrevoUrl =
        parsed.protocol === 'https:' &&
        parsed.hostname.toLowerCase() === 'api.brevo.com' &&
        (parsed.port === '' || parsed.port === '443') &&
        parsed.pathname === '/v3/smtp/email' &&
        parsed.username === '' &&
        parsed.password === '' &&
        parsed.search === '' &&
        parsed.hash === '';
    } catch {
      approvedBrevoUrl = false;
    }
    if (!approvedBrevoUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['BREVO_API_URL'],
        message: 'BREVO_API_URL must match the approved endpoint https://api.brevo.com/v3/smtp/email',
      });
    }

    const fromRaw = (cfg.SMTP_FROM ?? '').trim();
    if (!fromRaw || !fromRaw.includes('@')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_FROM'],
        message: 'SMTP_FROM must contain a valid verified sender email address when EMAIL_PROVIDER=brevo',
      });
    }
  }

  if (cfg.GOOGLE_OAUTH_ENABLED) {
    if (!cfg.GOOGLE_CLIENT_ID.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['GOOGLE_CLIENT_ID'],
        message: 'GOOGLE_CLIENT_ID is required when GOOGLE_OAUTH_ENABLED=true',
      });
    }
    if (!cfg.GOOGLE_CLIENT_SECRET.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['GOOGLE_CLIENT_SECRET'],
        message: 'GOOGLE_CLIENT_SECRET is required when GOOGLE_OAUTH_ENABLED=true',
      });
    }
    try {
      const redirect = new URL(cfg.GOOGLE_REDIRECT_URI.trim());
      if (
        cfg.NODE_ENV === 'production' &&
        redirect.protocol !== 'https:'
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['GOOGLE_REDIRECT_URI'],
          message: 'GOOGLE_REDIRECT_URI must use https:// in production',
        });
      }
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['GOOGLE_REDIRECT_URI'],
        message: 'GOOGLE_REDIRECT_URI must be a valid URL when GOOGLE_OAUTH_ENABLED=true',
      });
    }
  }
});

export { envSchema };

export function parseTrustProxy(val: string | boolean | number | undefined): boolean | number | string {
  if (typeof val === 'boolean' || typeof val === 'number') return val;
  if (!val || val === 'false' || val === '0') return false;
  if (val === 'true') return true;
  if (/^\d+$/.test(val.trim())) return Number(val.trim());
  return val.trim();
}

export type Env = z.infer<typeof envSchema>;

let parsedEnv: Env;

try {
  parsedEnv = envSchema.parse(process.env);
} catch (error) {
  if (error instanceof z.ZodError) {
    const missing = error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ');
    console.error(`\x1b[31m[CONFIG ERROR] Invalid environment configuration: ${missing}\x1b[0m`);
    throw new Error(`Environment validation failed: ${missing}`);
  }
  throw error;
}

export const env = parsedEnv;
