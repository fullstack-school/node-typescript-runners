import { Router } from 'express';
import { currentUser } from '../middleware/authenticate.ts';
import type { ProjectService } from '../services/projectService.ts';
import type { TaskService } from '../services/taskService.ts';
import {
  createProjectBody,
  createTaskBody,
  listTasksQuery,
  parse,
  projectParams,
} from './schemas.ts';

export function projectRoutes(projects: ProjectService, tasks: TaskService): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const body = parse(createProjectBody, req.body);
    res.status(201).json(await projects.create(currentUser(res), body));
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
