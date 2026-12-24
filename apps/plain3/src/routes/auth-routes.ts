import { Router } from 'express';
import type { AuthService } from '../services/auth-service.ts';
import { loginBody, parse, signupBody } from '../validation.ts';

export function authRoutes(auth: AuthService): Router {
  const router = Router();

  router.post('/signup', async (req, res) => {
    res.status(201).json(await auth.signup(parse(signupBody, req.body)));
  });

  router.post('/login', async (req, res) => {
    res.json(await auth.login(parse(loginBody, req.body)));
  });

  return router;
}
