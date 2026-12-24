import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, NotFoundError } from '../errors.js';

export const notFoundHandler: RequestHandler = (req) => {
  throw new NotFoundError(`No route for ${req.method} ${req.path}`);
};

/** Client errors raised by Express itself: bad JSON, oversized body, bad URL encoding. */
function isHttpClientError(err: unknown): err is Error & { status: number } {
  const status = err instanceof Error && 'status' in err ? err.status : undefined;
  return typeof status === 'number' && status >= 400 && status < 500;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
  } else if (err instanceof AppError) {
    if (err.status === 401) res.set('WWW-Authenticate', 'Bearer');
    res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) },
    });
  } else if (isHttpClientError(err)) {
    res.status(err.status).json({ error: { code: 'BAD_REQUEST', message: err.message } });
  } else {
    console.error('Unhandled error', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  }
};
