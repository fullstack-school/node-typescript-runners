import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors.ts';

/** Express and its body parser tag bad requests (malformed JSON, oversized body) with a 4xx status. */
function clientErrorStatus(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

export function errorHandler(logError: (error: unknown) => void): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (res.headersSent) return next(error);

    if (error instanceof AppError) {
      const { status, code, message, details } = error;
      if (status === 401) res.set('WWW-Authenticate', 'Bearer');
      res.status(status).json({ error: { code, message, details } });
      return;
    }

    const status = clientErrorStatus(error);
    if (status) {
      res.status(status).json({ error: { code: 'BAD_REQUEST', message: (error as Error).message } });
      return;
    }

    logError(error);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  };
}
