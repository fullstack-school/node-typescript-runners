import type { Pool } from 'pg';
import { violatesConstraint } from '../db/pool.ts';
import { NotFoundError, ValidationError } from '../errors/errors.ts';

export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export interface NewTask {
  title: string;
  /** Calendar date, YYYY-MM-DD. */
  dueDate: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
}

export interface Task extends NewTask {
  id: string;
  projectId: string;
  createdAt: Date;
}

export interface TaskFilter {
  status?: TaskStatus | undefined;
  limit: number;
  offset: number;
}

// due_date is read as text because pg would turn a date into a local-time Date.
const COLUMNS = `id, project_id AS "projectId", title, due_date::text AS "dueDate", status, priority,
  assignee_id AS "assigneeId", created_at AS "createdAt"`;

export class TaskRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async create(projectId: string, task: NewTask): Promise<Task> {
    try {
      const { rows } = await this.pool.query<Task>(
        `INSERT INTO tasks (project_id, title, due_date, status, priority, assignee_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
        [projectId, task.title, task.dueDate, task.status, task.priority, task.assigneeId],
      );
      return rows[0]!;
    } catch (err) {
      if (violatesConstraint(err, 'tasks_assignee_id_fkey')) {
        throw new ValidationError([{ path: 'assigneeId', message: 'User does not exist' }]);
      }
      // The project was deleted after the service looked it up.
      if (violatesConstraint(err, 'tasks_project_id_fkey')) {
        throw new NotFoundError('Project not found');
      }
      throw err;
    }
  }

  /** Newest first; id breaks ties so pages never overlap. */
  async list(projectId: string, filter: TaskFilter): Promise<{ tasks: Task[]; total: number }> {
    const where = filter.status ? 'project_id = $1 AND status = $2' : 'project_id = $1';
    const params: unknown[] = filter.status ? [projectId, filter.status] : [projectId];
    const n = params.length;
    const [page, count] = await Promise.all([
      this.pool.query<Task>(
        `SELECT ${COLUMNS} FROM tasks WHERE ${where}
         ORDER BY created_at DESC, id DESC LIMIT $${n + 1} OFFSET $${n + 2}`,
        [...params, filter.limit, filter.offset],
      ),
      this.pool.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM tasks WHERE ${where}`,
        params,
      ),
    ]);
    return { tasks: page.rows, total: count.rows[0]!.total };
  }
}
