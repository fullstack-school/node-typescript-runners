import { Router } from 'express';
import { currentUser } from '../middleware/authenticate.js';
import type { ProjectService } from '../services/projects.js';
import type { TaskService } from '../services/tasks.js';
import {
  createProjectBody,
  createTaskBody,
  listTasksQuery,
  parse,
  projectParams,
} from './schemas.js';

/** Expects the authenticate middleware to have run. */
export function projectRoutes(projects: ProjectService, tasks: TaskService): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const input = parse(createProjectBody, req.body);
    res.status(201).json(await projects.create(currentUser(res), input));
  });

  router.delete('/:projectId', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    await projects.delete(currentUser(res), projectId);
    res.status(204).end();
  });

  router.post('/:projectId/tasks', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    const input = parse(createTaskBody, req.body);
    res.status(201).json(await tasks.create({ ...input, projectId }));
  });

  router.get('/:projectId/tasks', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    res.json(await tasks.list(projectId, parse(listTasksQuery, req.query)));
  });

  return router;
}
