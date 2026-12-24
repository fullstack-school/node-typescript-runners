import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, NotFoundError } from '../errors.js';

export const notFound: RequestHandler = () => {
  throw new NotFoundError('Route not found');
};

/** Express's own errors (malformed JSON, body too large, bad URL encoding) carry a 4xx status. */
function clientErrorStatus(err: unknown): number | undefined {
  const status = err instanceof Error && 'status' in err ? err.status : undefined;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    if (err.status === 401) res.set('WWW-Authenticate', 'Bearer');
    res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
    return;
  }

  const status = clientErrorStatus(err);
  if (status) {
    res.status(status).json({ error: { code: 'BAD_REQUEST', message: (err as Error).message } });
    return;
  }

  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
};
