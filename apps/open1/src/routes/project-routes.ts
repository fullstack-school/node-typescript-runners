import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../middleware/authenticate.js';
import type { ProjectService } from '../services/project-service.js';
import type { TaskService } from '../services/task-service.js';
import { TASK_PRIORITIES, TASK_STATUSES } from '../types.js';
import { parse, text } from './validation.js';

const projectParams = z.object({ projectId: z.guid() });

const createProjectBody = z.strictObject({
  name: text(200),
  description: text(5000).nullable().default(null),
});

const createTaskBody = z.strictObject({
  title: text(500),
  // PostgreSQL has no year 0.
  dueDate: z.iso
    .date()
    .refine((d) => !d.startsWith('0000'), 'Invalid ISO date')
    .nullable()
    .default(null),
  status: z.enum(TASK_STATUSES).default('todo'),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  assigneeId: z.guid().nullable().default(null),
});

const listTasksQuery = z.object({
  status: z.enum(TASK_STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function projectRoutes(projects: ProjectService, tasks: TaskService): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const project = await projects.create(currentUser(res), parse(createProjectBody, req.body));
    res.status(201).json(project);
  });

  router.delete('/:projectId', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    await projects.delete(currentUser(res), projectId);
    res.status(204).end();
  });

  router.post('/:projectId/tasks', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    const task = await tasks.create({ projectId, ...parse(createTaskBody, req.body) });
    res.status(201).json(task);
  });

  router.get('/:projectId/tasks', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    res.json(await tasks.list(projectId, parse(listTasksQuery, req.query)));
  });

  return router;
}
