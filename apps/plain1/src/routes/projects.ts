import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../http/authenticate.ts';
import { pagination, parse, text } from '../http/validation.ts';
import type { ProjectService } from '../services/projects.ts';

const createBody = z.strictObject({ name: text(200) });
const listQuery = z.object(pagination);
const params = z.object({ projectId: z.guid() });

export function projectRoutes(projects: ProjectService): Router {
  const router = Router();

  router.post('/projects', async (req, res) => {
    const { name } = parse(createBody, req.body);
    res.status(201).json(await projects.create(currentUser(req), name));
  });

  router.get('/projects', async (req, res) => {
    res.json(await projects.list(parse(listQuery, req.query)));
  });

  router.get('/projects/:projectId', async (req, res) => {
    res.json(await projects.get(parse(params, req.params).projectId));
  });

  router.delete('/projects/:projectId', async (req, res) => {
    await projects.delete(currentUser(req), parse(params, req.params).projectId);
    res.status(204).end();
  });

  return router;
}
