import type { Pool } from 'pg';
import { violatedConstraint } from '../db/pool.ts';
import { NotFoundError, ValidationError } from '../errors.ts';
import type { Task, TaskPriority, TaskStatus } from '../models.ts';

const COLUMNS = `id, project_id AS "projectId", title, due_date AS "dueDate", status, priority,
  assignee_id AS "assigneeId", created_at AS "createdAt"`;

export interface NewTask {
  title: string;
  dueDate: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
}

export interface TaskQuery {
  status?: TaskStatus | undefined;
  limit: number;
  offset: number;
}

export class TaskRepository {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async create(projectId: string, task: NewTask): Promise<Task> {
    try {
      const { rows } = await this.#pool.query<Task>(
        `INSERT INTO tasks (project_id, title, due_date, status, priority, assignee_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
        [projectId, task.title, task.dueDate, task.status, task.priority, task.assigneeId],
      );
      return rows[0]!;
    } catch (err) {
      // Relying on the foreign keys avoids a race with concurrent deletes.
      switch (violatedConstraint(err)) {
        case 'tasks_project_id_fkey':
          throw new NotFoundError('Project');
        case 'tasks_assignee_id_fkey':
          throw new ValidationError([{ path: 'assigneeId', message: 'User does not exist' }]);
        default:
          throw err;
      }
    }
  }

  async list(projectId: string, query: TaskQuery): Promise<{ tasks: Task[]; total: number }> {
    const where = 'project_id = $1 AND ($2::text IS NULL OR status = $2)';
    const filter = [projectId, query.status ?? null];
    const [page, count] = await Promise.all([
      this.#pool.query<Task>(
        `SELECT ${COLUMNS} FROM tasks WHERE ${where} ORDER BY created_at, id LIMIT $3 OFFSET $4`,
        [...filter, query.limit, query.offset],
      ),
      this.#pool.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM tasks WHERE ${where}`,
        filter,
      ),
    ]);
    return { tasks: page.rows, total: count.rows[0]!.total };
  }
}
