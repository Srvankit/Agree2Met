import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../errors/app-error.js';
import { sendError } from '../../utils/response.js';
import { logger, sanitizeErrorForLog, stripUrlQuery } from '../../utils/logger.js';
import { ZodError } from 'zod';

const PRISMA_AVAILABILITY_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', '57P01', 'E57P01']);

export function isDatabaseAvailabilityError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as any;
  const errCode = anyErr.code;
  const message = typeof anyErr.message === 'string' ? anyErr.message : '';
  return (
    anyErr.name === 'PrismaClientInitializationError' ||
    (typeof errCode === 'string' && PRISMA_AVAILABILITY_CODES.has(errCode)) ||
    /Can't reach database server|Timed out fetching a new connection|Connection terminated unexpectedly|Server has closed the connection|terminating connection due to administrator command/i.test(
      message,
    )
  );
}

export function errorHandlerMiddleware(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // Log all non-operational / unexpected errors with high severity
  if (err instanceof AppError) {
    if (!err.isOperational) {
      logger.error(
        {
          err: sanitizeErrorForLog(err),
          reqId: req.id,
          url: stripUrlQuery(req.originalUrl || req.url),
        },
        'Critical operational error',
      );
    }
    if (typeof err.retryAfterSeconds === 'number' && err.retryAfterSeconds > 0) {
      res.setHeader('Retry-After', String(Math.ceil(err.retryAfterSeconds)));
    }
    sendError(res, err.code, err.message, err.statusCode, err.details);
    return;
  }

  // Handle Zod validation errors
  if (err instanceof ZodError) {
    const details = err.errors.map((e) => ({
      field: e.path.join('.'),
      issue: e.message,
    }));
    sendError(res, 'VALIDATION_ERROR', 'Input validation failed.', 422, details);
    return;
  }

  // Handle Body parser / JSON syntax & payload size errors
  if (err instanceof SyntaxError && 'status' in err && (err as any).status === 400) {
    sendError(res, 'MALFORMED_JSON', 'Malformed JSON payload in request body.', 400);
    return;
  }

  if ((err as any).type === 'entity.too.large' || (err as any).status === 413) {
    sendError(res, 'PAYLOAD_TOO_LARGE', 'Request body exceeds the maximum allowed size of 1MB.', 413);
    return;
  }

  // Handle Multer upload limits (e.g. file size exceeded)
  if ((err as any).name === 'MulterError' || (err as any).code === 'LIMIT_FILE_SIZE') {
    sendError(res, 'FILE_TOO_LARGE', 'Uploaded file exceeds the maximum allowed size of 2MB.', 400);
    return;
  }

  // Handle Database connection / pool / availability errors cleanly without leaking connection strings
  const errCode = (err as any)?.code;
  if (isDatabaseAvailabilityError(err)) {
    logger.error(
      {
        err: sanitizeErrorForLog(err),
        reqId: req.id,
        url: stripUrlQuery(req.originalUrl || req.url),
      },
      'Database availability failure',
    );
    sendError(res, 'SERVICE_UNAVAILABLE', 'Database service is temporarily unavailable. Please try again shortly.', 503);
    return;
  }

  // Handle Object Storage (S3) network/availability errors without leaking internal endpoints
  if (
    (err as any)?.$metadata !== undefined ||
    errCode === 'ECONNREFUSED' ||
    err.name === 'TimeoutError' ||
    /S3ServiceException|UnknownEndpoint|NetworkingError/i.test(err.name || '')
  ) {
    logger.error(
      {
        err: sanitizeErrorForLog(err),
        reqId: req.id,
        url: stripUrlQuery(req.originalUrl || req.url),
      },
      'Storage/upstream dependency failure',
    );
    sendError(res, 'SERVICE_UNAVAILABLE', 'Storage service is temporarily unavailable. Please try again shortly.', 503);
    return;
  }

  // Unhandled / Generic server errors
  logger.error(
    {
      err: sanitizeErrorForLog(err),
      reqId: req.id,
      url: stripUrlQuery(req.originalUrl || req.url),
    },
    'Unhandled server exception',
  );
  sendError(
    res,
    'INTERNAL_SERVER_ERROR',
    process.env.NODE_ENV === 'production'
      ? 'An unexpected error occurred. Please try again later.'
      : err.message,
    500,
  );
}
