import type { Pool } from 'pg';
import { violates } from '../db/pool.ts';
import { NotFoundError, ValidationError } from '../errors.ts';
import type { Task, TaskPriority, TaskStatus } from '../types.ts';

// due_date is formatted here because pg would otherwise turn it into a Date at
// local midnight, which can shift by a day when serialized as UTC.
const COLUMNS = `id, project_id AS "projectId", title,
  to_char(due_date, 'YYYY-MM-DD') AS "dueDate", status, priority,
  assignee_id AS "assigneeId", created_at AS "createdAt"`;

export interface NewTask {
  projectId: string;
  title: string;
  dueDate: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
}

export interface TaskFilter {
  projectId: string;
  status?: TaskStatus | undefined;
}

export class TaskRepository {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async create(task: NewTask): Promise<Task> {
    try {
      const { rows } = await this.#pool.query<Task>(
        `INSERT INTO tasks (project_id, title, due_date, status, priority, assignee_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
        [task.projectId, task.title, task.dueDate, task.status, task.priority, task.assigneeId],
      );
      return rows[0]!;
    } catch (error) {
      if (violates(error, 'tasks_project_id_fkey')) throw new NotFoundError('Project not found');
      if (violates(error, 'tasks_assignee_id_fkey')) {
        throw new ValidationError('Request validation failed', [
          { path: 'assigneeId', message: 'User does not exist' },
        ]);
      }
      throw error;
    }
  }

  async list(filter: TaskFilter, page: { limit: number; offset: number }): Promise<Task[]> {
    const { where, values } = whereClause(filter);
    const { rows } = await this.#pool.query<Task>(
      `SELECT ${COLUMNS} FROM tasks WHERE ${where}
       ORDER BY created_at, id
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, page.limit, page.offset],
    );
    return rows;
  }

  async count(filter: TaskFilter): Promise<number> {
    const { where, values } = whereClause(filter);
    const { rows } = await this.#pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM tasks WHERE ${where}`,
      values,
    );
    return rows[0]!.count;
  }
}

function whereClause(filter: TaskFilter): { where: string; values: string[] } {
  return filter.status
    ? { where: 'project_id = $1 AND status = $2', values: [filter.projectId, filter.status] }
    : { where: 'project_id = $1', values: [filter.projectId] };
}
