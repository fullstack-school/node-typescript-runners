import { Router } from 'express';
import type { Pool } from 'pg';

export function healthRoutes(db: Pool): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ status: 'ok', database: 'up' });
    } catch (err) {
      console.error('Health check failed:', (err as Error).message);
      res.status(503).json({ status: 'error', database: 'down' });
    }
  });

  return router;
}
