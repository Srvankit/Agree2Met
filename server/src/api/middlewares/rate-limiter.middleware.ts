import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { sendError } from '../../utils/response.js';

export const globalRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many requests from this IP. Please try again later.',
      429,
    );
  },
  skip: (req) => {
    return (
      (env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== 'true') ||
      req.path === '/api/v1/health' ||
      req.path === '/health'
    );
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30, // 30 requests per 15 minutes
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.setHeader('Retry-After', '900');
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many authentication requests. Please try again later.',
      429,
    );
  },
  skip: (req) => env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== 'true',
});

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 login attempts per 15 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.setHeader('Retry-After', '900');
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many login attempts. Please wait 15 minutes before trying again.',
      429,
    );
  },
  skip: (req) => env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== 'true',
});

export const passwordResetRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 password reset requests per hour per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.setHeader('Retry-After', '3600');
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many password reset requests. Please try again in an hour.',
      429,
    );
  },
  skip: (req) => env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== 'true',
});

export const pdfGenerationRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // 10 requests per minute per organization
  keyGenerator: (req) => {
    const orgId = (req as any).organization?.id || req.ip;
    return `pdf-gen:${orgId}`;
  },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.setHeader('Retry-After', '60');
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'PDF generation rate limit exceeded (10 requests per minute per organization). Please try again shortly.',
      429,
    );
  },
  skip: (req) => {
    return env.NODE_ENV === 'test' && (req as any).headers['x-skip-rate-limit'] === 'true';
  },
});

export const signingRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.setHeader('Retry-After', '60');
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many signing requests from this IP. Please try again shortly.',
      429,
    );
  },
  skip: (req) => env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== 'true',
});

export const signingTokenRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20, // 20 requests per minute per signing token hash
  keyGenerator: (req) => {
    const raw = (req.body?.token || req.headers['x-signing-token'] || '').toString().trim();
    if (!raw) return `sign-token-empty:${req.ip}`;
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    return `sign-token:${hash}`;
  },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.setHeader('Retry-After', '60');
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many requests for this signing invitation. Please try again shortly.',
      429,
    );
  },
  skip: (req) => env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== 'true',
});

export const notificationPollingRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 120, // generous for 45s polling + burst navigation
  keyGenerator: (req) => `notif-poll:${(req as any).user?.id || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.setHeader('Retry-After', '60');
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many notification polling requests. Please slow down.',
      429,
    );
  },
  skip: (req) => env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== 'true',
});

export const reminderCreateRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20, // max 20 manual reminder schedules per minute per user+org
  keyGenerator: (req) => `rem-create:${(req as any).organization?.id || 'none'}:${(req as any).user?.id || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.setHeader('Retry-After', '60');
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many reminder creation requests. Please try again shortly.',
      429,
    );
  },
  skip: (req) => env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== 'true',
});
