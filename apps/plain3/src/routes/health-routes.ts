import { Router } from 'express';
import type { Pool } from 'pg';

export function healthRoutes(pool: Pool): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', database: 'up' });
    } catch (error) {
      console.error('Health check failed:', error);
      res.status(503).json({ status: 'error', database: 'down' });
    }
  });

  return router;
}
