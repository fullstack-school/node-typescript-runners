import type { Pool } from 'pg';
import { violatedConstraint } from '../db/pool.js';
import { NotFoundError, ValidationError } from '../errors.js';
import type { Task, TaskPriority, TaskStatus } from '../types.js';

// due_date is cast to text because pg would turn it into a local-time Date.
const COLUMNS = `id, project_id AS "projectId", assignee_id AS "assigneeId", title,
  due_date::text AS "dueDate", status, priority, created_at AS "createdAt"`;

export interface NewTask {
  projectId: string;
  assigneeId: string | null;
  title: string;
  dueDate: string | null;
  status: TaskStatus;
  priority: TaskPriority;
}

export interface TaskQuery {
  projectId: string;
  status?: TaskStatus | undefined;
  limit: number;
  offset: number;
}

export class TaskRepository {
  constructor(private readonly pool: Pool) {}

  async create(task: NewTask): Promise<Task> {
    try {
      const { rows } = await this.pool.query<Task>(
        `INSERT INTO tasks (project_id, assignee_id, title, due_date, status, priority)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
        [task.projectId, task.assigneeId, task.title, task.dueDate, task.status, task.priority],
      );
      return rows[0]!;
    } catch (err) {
      // Relying on the foreign keys avoids a race with concurrent deletes.
      switch (violatedConstraint(err)) {
        case 'tasks_project_id_fkey':
          throw new NotFoundError('Project not found');
        case 'tasks_assignee_id_fkey':
          throw new ValidationError('Invalid request', [
            { field: 'assigneeId', message: 'User does not exist' },
          ]);
        default:
          throw err;
      }
    }
  }

  async list(query: TaskQuery): Promise<{ tasks: Task[]; total: number }> {
    const where = `project_id = $1${query.status ? ' AND status = $2' : ''}`;
    const params: unknown[] = query.status ? [query.projectId, query.status] : [query.projectId];
    const n = params.length;
    const [page, count] = await Promise.all([
      this.pool.query<Task>(
        `SELECT ${COLUMNS} FROM tasks WHERE ${where}
         ORDER BY created_at, id LIMIT $${n + 1} OFFSET $${n + 2}`,
        [...params, query.limit, query.offset],
      ),
      this.pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM tasks WHERE ${where}`, params),
    ]);
    return { tasks: page.rows, total: count.rows[0]!.total };
  }
}
