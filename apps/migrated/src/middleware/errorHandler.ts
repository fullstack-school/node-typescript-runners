import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, NotFoundError } from '../errors/errors.ts';

export const routeNotFound: RequestHandler = (req) => {
  throw new NotFoundError(`No route for ${req.method} ${req.path}`);
};

/** Client errors raised by Express itself, such as malformed JSON or an oversized body. */
function isHttpClientError(err: unknown): err is { status: number; message: string } {
  const status = (err as { status?: unknown } | null)?.status;
  return err instanceof Error && typeof status === 'number' && status >= 400 && status < 500;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    if (err.status === 401) res.set('WWW-Authenticate', 'Bearer');
    const { code, message, details } = err;
    res.status(err.status).json({ error: { code, message, details } });
  } else if (isHttpClientError(err)) {
    res.status(err.status).json({ error: { code: 'BAD_REQUEST', message: err.message } });
  } else {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  }
};
