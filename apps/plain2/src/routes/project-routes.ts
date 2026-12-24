import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../middleware/authenticate.ts';
import type { ProjectService } from '../services/project-service.ts';
import { parse, projectParams, text } from './validation.ts';

const createBody = z.strictObject({ name: text(200) });

export function projectRoutes(projects: ProjectService): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const { name } = parse(createBody, req.body);
    res.status(201).json(await projects.create(currentUser(res), name));
  });

  router.delete('/:projectId', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    await projects.delete(currentUser(res), projectId);
    res.status(204).end();
  });

  return router;
}
