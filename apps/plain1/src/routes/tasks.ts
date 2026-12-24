import { Router } from 'express';
import { z } from 'zod';
import { pagination, parse, text } from '../http/validation.ts';
import { TASK_PRIORITIES, TASK_STATUSES } from '../models.ts';
import type { TaskService } from '../services/tasks.ts';

const title = text(500);
const status = z.enum(TASK_STATUSES);
const priority = z.enum(TASK_PRIORITIES);
const assigneeId = z.guid().nullable();
const dueDate = z.iso
  .date()
  // Valid ISO, but Postgres has no year zero.
  .refine((value) => !value.startsWith('0000'), 'Invalid ISO date')
  .nullable();

const createBody = z.strictObject({
  title,
  dueDate: dueDate.default(null),
  status: status.default('todo'),
  priority: priority.default('medium'),
  assigneeId: assigneeId.default(null),
});

const updateBody = z
  .strictObject({ title, dueDate, status, priority, assigneeId })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Provide at least one field to update');

const listQuery = z.object({ ...pagination, status: status.optional() });
const projectParams = z.object({ projectId: z.guid() });
const taskParams = projectParams.extend({ taskId: z.guid() });

export function taskRoutes(tasks: TaskService): Router {
  const router = Router();

  router.post('/projects/:projectId/tasks', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    res.status(201).json(await tasks.create(projectId, parse(createBody, req.body)));
  });

  router.get('/projects/:projectId/tasks', async (req, res) => {
    const { projectId } = parse(projectParams, req.params);
    const { status, ...request } = parse(listQuery, req.query);
    res.json(await tasks.list(projectId, request, status));
  });

  router.patch('/projects/:projectId/tasks/:taskId', async (req, res) => {
    const { projectId, taskId } = parse(taskParams, req.params);
    res.json(await tasks.update(projectId, taskId, parse(updateBody, req.body)));
  });

  return router;
}
