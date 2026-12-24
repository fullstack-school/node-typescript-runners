import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, NotFoundError } from '../errors.ts';

export const notFound: RequestHandler = () => {
  throw new NotFoundError('Route');
};

/** Express and its body parser attach a 4xx status to errors caused by the client. */
function toAppError(err: unknown): AppError | undefined {
  if (err instanceof AppError) return err;
  if (err instanceof Error && 'status' in err && typeof err.status === 'number') {
    if (err.status === 413) return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
    if (err.status >= 400 && err.status < 500) {
      return new AppError(err.status, 'BAD_REQUEST', 'Malformed request');
    }
  }
  return undefined;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  let appError = toAppError(err);
  if (!appError) {
    console.error('Unhandled error:', err);
    appError = new AppError(500, 'INTERNAL_ERROR', 'Internal server error');
  }
  const { status, code, message, details } = appError;
  res.status(status).json({ error: { code, message, details } });
};
