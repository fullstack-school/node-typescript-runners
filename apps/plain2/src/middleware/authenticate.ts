import type { RequestHandler, Response } from 'express';
import { UnauthorizedError } from '../errors.ts';
import type { User } from '../models.ts';
import type { AuthService } from '../services/auth-service.ts';

export function authenticate(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer +(\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
    if (!token) throw new UnauthorizedError();
    res.locals.user = await auth.authenticate(token);
    next();
  };
}

/** The authenticated user. Only valid in handlers behind `authenticate`. */
export function currentUser(res: Response): User {
  return res.locals.user as User;
}
