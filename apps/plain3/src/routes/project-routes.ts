import { Router } from 'express';
import { currentUser } from '../middleware/authenticate.ts';
import type { ProjectService } from '../services/project-service.ts';
import type { TaskService } from '../services/task-service.ts';
import {
  createProjectBody,
  createTaskBody,
  listTasksQuery,
  parse,
  projectParams,
} from '../validation.ts';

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
    res.status(201).json(await tasks.create(projectId, parse(createTaskBody, req.body)));
  });

  router.get('/:projectId/tasks', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    res.json(await tasks.list(projectId, parse(listTasksQuery, req.query)));
  });

  return router;
}
