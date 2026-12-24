import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, NotFoundError } from '../errors.ts';

export const notFound: RequestHandler = (req) => {
  throw new NotFoundError(`No route for ${req.method} ${req.path}`);
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof AppError) {
    if (error.status === 401) res.set('WWW-Authenticate', 'Bearer');
    const { code, message, details } = error;
    res.status(error.status).json({ error: { code, message, details } });
    return;
  }

  // Express and its body parser attach a 4xx status to errors the client caused,
  // such as malformed JSON or an oversized body.
  const status: unknown = error?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    const message =
      error.type === 'entity.parse.failed' ? 'Request body is not valid JSON' : error.message;
    res.status(status).json({ error: { code: 'BAD_REQUEST', message } });
    return;
  }

  console.error(error);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
};
