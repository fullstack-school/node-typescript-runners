import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../http/validation.ts';
import type { AuthService } from '../services/auth.ts';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

const signUpBody = z.strictObject({ email, password: z.string().min(8).max(128) });
const logInBody = z.strictObject({ email, password: z.string().min(1).max(128) });

export function authRoutes(auth: AuthService): Router {
  const router = Router();

  router.post('/auth/signup', async (req, res) => {
    const body = parse(signUpBody, req.body);
    res.status(201).json(await auth.signUp(body.email, body.password));
  });

  router.post('/auth/login', async (req, res) => {
    const body = parse(logInBody, req.body);
    res.json(await auth.logIn(body.email, body.password));
  });

  return router;
}
