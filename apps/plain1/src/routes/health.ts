import { Router } from 'express';

export function healthRoutes(checkDatabase: () => Promise<unknown>, logError: (error: unknown) => void): Router {
  const router = Router();
  router.get('/health', async (_req, res) => {
    try {
      await checkDatabase();
      res.json({ status: 'ok' });
    } catch (error) {
      logError(error);
      res.status(503).json({ status: 'unavailable' });
    }
  });
  return router;
}
