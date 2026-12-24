import { Router } from 'express';
import type { HealthRepository } from '../repositories/healthRepository.ts';

export function healthRoutes(health: HealthRepository): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      await health.ping();
      res.json({ status: 'ok', database: 'up' });
    } catch (err) {
      console.error('Health check failed:', err);
      res.status(503).json({ status: 'error', database: 'down' });
    }
  });

  return router;
}
