import type { RequestHandler, Response } from 'express';
import { UnauthorizedError } from '../errors.js';
import type { User } from '../models.js';
import type { AuthService } from '../services/auth.js';

export function authenticate(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedError('Missing bearer token');
    res.locals.user = await auth.authenticate(token);
    next();
  };
}

export function currentUser(res: Response): User {
  const user = res.locals.user as User | undefined;
  if (!user) throw new Error('Route is missing the authenticate middleware');
  return user;
}
