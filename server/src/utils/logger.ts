import pino from 'pino';
import { env } from '../config/env.js';
import { getRequestId } from './request-context.js';

export const logger = pino({
  level:
    process.env.LOG_LEVEL ||
    (env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'development' ? 'debug' : 'info'),
  mixin() {
    const requestId = getRequestId();
    return requestId ? { requestId } : {};
  },
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'headers.cookie',
      'headers.authorization',
      'password',
      'passwordHash',
      'token',
      'signingToken',
      'rawToken',
      'accessCode',
      'accessCodes',
      'refreshToken',
      'secret',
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
