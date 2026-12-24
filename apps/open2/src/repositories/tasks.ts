import type { Pool } from 'pg';
import { violatedConstraint } from '../db/pool.js';
import { NotFoundError, ValidationError } from '../errors.js';
import type { Task, TaskPriority, TaskStatus } from '../models.js';

// due_date is read as text: pg would otherwise turn it into a Date at local
// midnight, which can shift the day when serialized as UTC.
const COLUMNS = `id, project_id AS "projectId", title, status, priority,
  due_date::text AS "dueDate", assignee_id AS "assigneeId", created_at AS "createdAt"`;

export interface NewTask {
  projectId: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  assigneeId: string | null;
}

export interface TaskQuery {
  projectId: string;
  status?: TaskStatus | undefined;
  limit: number;
  offset: number;
}

export class TaskRepository {
  constructor(private readonly db: Pool) {}

  async create(input: NewTask): Promise<Task> {
    try {
      const { rows } = await this.db.query<Task>(
        `INSERT INTO tasks (project_id, title, status, priority, due_date, assignee_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
        [
          input.projectId,
          input.title,
          input.status,
          input.priority,
          input.dueDate,
          input.assigneeId,
        ],
      );
      return rows[0]!;
    } catch (err) {
      // Letting the foreign keys decide avoids a check-then-insert race.
      switch (violatedConstraint(err)) {
        case 'tasks_project_id_fkey':
          throw new NotFoundError('Project not found');
        case 'tasks_assignee_id_fkey':
          throw new ValidationError('Invalid request', [
            { path: 'assigneeId', message: 'User does not exist' },
          ]);
        default:
          throw err;
      }
    }
  }

  async list(query: TaskQuery): Promise<{ tasks: Task[]; total: number }> {
    const where = query.status ? 'project_id = $1 AND status = $2' : 'project_id = $1';
    const params: unknown[] = query.status ? [query.projectId, query.status] : [query.projectId];
    const n = params.length;

    const [page, count] = await Promise.all([
      this.db.query<Task>(
        `SELECT ${COLUMNS} FROM tasks WHERE ${where}
         ORDER BY created_at, id LIMIT $${n + 1} OFFSET $${n + 2}`,
        [...params, query.limit, query.offset],
      ),
      this.db.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM tasks WHERE ${where}`,
        params,
      ),
    ]);
    return { tasks: page.rows, total: count.rows[0]!.total };
  }
}
