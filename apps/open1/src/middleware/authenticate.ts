import type { RequestHandler, Response } from 'express';
import { UnauthorizedError } from '../errors.js';
import type { AuthService } from '../services/auth-service.js';
import type { User } from '../types.js';

export function authenticate(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer +(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedError('Missing bearer token');
    res.locals.user = await auth.authenticate(token);
    next();
  };
}

/** The user set by authenticate(); only call it on routes behind that middleware. */
export function currentUser(res: Response): User {
  return res.locals.user as User;
}
