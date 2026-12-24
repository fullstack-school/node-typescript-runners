import { Router } from 'express';
import type { AuthService } from '../services/authService.js';
import { logInBody, parse, signUpBody } from './schemas.js';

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
