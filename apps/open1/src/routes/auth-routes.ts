import { Router } from 'express';
import { z } from 'zod';
import type { AuthService } from '../services/auth-service.js';
import { parse, text } from './validation.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

// Strict, so that an attempt to choose a role is rejected rather than ignored.
const signUpBody = z.strictObject({ email, name: text(100), password: z.string().min(8) });
const logInBody = z.strictObject({ email, password: z.string().min(1) });

export function authRoutes(auth: AuthService): Router {
  const router = Router();

  router.post('/signup', async (req, res) => {
    res.status(201).json(await auth.signUp(parse(signUpBody, req.body)));
  });

  router.post('/login', async (req, res) => {
    res.json(await auth.logIn(parse(logInBody, req.body)));
  });

  return router;
}
