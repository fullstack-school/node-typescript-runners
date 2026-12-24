import type { RequestHandler, Response } from 'express';
import { UnauthorizedError } from '../errors.ts';
import type { AuthService } from '../services/auth-service.ts';
import type { User } from '../types.ts';

export function authenticate(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
    if (!token) throw new UnauthorizedError('A bearer token is required');
    res.locals.user = await auth.authenticate(token);
    next();
  };
}

/** The user set by `authenticate`; only call this on routes behind it. */
export function currentUser(res: Response): User {
  return res.locals.user as User;
}
