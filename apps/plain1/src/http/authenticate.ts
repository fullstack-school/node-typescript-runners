import type { Request, RequestHandler } from 'express';
import { UnauthorizedError } from '../errors.ts';
import type { User } from '../models.ts';
import type { AuthService } from '../services/auth.ts';

const users = new WeakMap<Request, User>();

/** Requires a valid `Authorization: Bearer <token>` header. */
export function authenticate(auth: AuthService): RequestHandler {
  return async (req, _res, next) => {
    const token = /^Bearer +(\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
    if (!token) throw new UnauthorizedError('Missing bearer token');
    users.set(req, await auth.authenticate(token));
    next();
  };
}

export function currentUser(req: Request): User {
  const user = users.get(req);
  if (!user) throw new UnauthorizedError('Missing bearer token');
  return user;
}
