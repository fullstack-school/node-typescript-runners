import { Router } from 'express';
import { z } from 'zod';
import { TASK_PRIORITIES, TASK_STATUSES } from '../models.ts';
import type { TaskService } from '../services/task-service.ts';
import { parse, projectParams, text } from './validation.ts';

const createBody = z.strictObject({
  title: text(500),
  // PostgreSQL has no year 0.
  dueDate: z.iso
    .date()
    .refine((date) => !date.startsWith('0000'), 'Invalid ISO date')
    .nullable()
    .default(null),
  status: z.enum(TASK_STATUSES).default('todo'),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  assigneeId: z.guid().nullable().default(null),
});

const positiveInt = z.string().regex(/^\d+$/, 'Must be a positive integer').transform(Number);

const listQuery = z.strictObject({
  status: z.enum(TASK_STATUSES).optional(),
  page: positiveInt.pipe(z.number().min(1).max(1_000_000)).default(1),
  limit: positiveInt.pipe(z.number().min(1).max(100)).default(20),
});

/** Mounted at /projects/:projectId/tasks. */
export function taskRoutes(tasks: TaskService): Router {
  const router = Router({ mergeParams: true });

  router.post('/', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    const task = parse(createBody, req.body);
    res.status(201).json(await tasks.create(projectId, task));
  });

  router.get('/', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    res.json(await tasks.list(projectId, parse(listQuery, req.query)));
  });

  return router;
}
