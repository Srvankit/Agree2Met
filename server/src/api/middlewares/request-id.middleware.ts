import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { runWithRequestId } from '../../utils/request-context.js';
import { isValidRequestId } from '../../utils/logger.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      id?: string;
    }
  }
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const existingId = req.headers['x-request-id'];
  const requestId = isValidRequestId(existingId) ? existingId : crypto.randomUUID();

  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);
  runWithRequestId(requestId, () => next());
}
