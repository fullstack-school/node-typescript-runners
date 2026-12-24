import type { Pool } from 'pg';
import { toPage, type Page, type PageRequest, type Task, type TaskStatus } from '../models.ts';

export type NewTask = Pick<Task, 'title' | 'dueDate' | 'status' | 'priority' | 'assigneeId'>;
export type TaskChanges = Partial<NewTask>;

// due_date is read as text: pg would otherwise turn it into a Date at local midnight,
// which can shift by a day when serialised.
const COLUMNS = `id, project_id AS "projectId", title, due_date::text AS "dueDate", status, priority,
  assignee_id AS "assigneeId", created_at AS "createdAt", updated_at AS "updatedAt"`;

const COLUMN_FOR: Record<keyof NewTask, string> = {
  title: 'title',
  dueDate: 'due_date',
  status: 'status',
  priority: 'priority',
  assigneeId: 'assignee_id',
};

export class TaskRepository {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async create(projectId: string, task: NewTask): Promise<Task> {
    const { rows } = await this.#pool.query<Task>(
      `INSERT INTO tasks (project_id, title, due_date, status, priority, assignee_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
      [projectId, task.title, task.dueDate, task.status, task.priority, task.assigneeId],
    );
    return rows[0]!;
  }

  async list(projectId: string, request: PageRequest, status?: TaskStatus): Promise<Page<Task>> {
    const where = status ? 'project_id = $1 AND status = $2' : 'project_id = $1';
    const params = status ? [projectId, status] : [projectId];
    const [items, count] = await Promise.all([
      this.#pool.query<Task>(
        `SELECT ${COLUMNS} FROM tasks WHERE ${where} ORDER BY created_at, id
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, request.limit, (request.page - 1) * request.limit],
      ),
      this.#pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM tasks WHERE ${where}`, params),
    ]);
    return toPage(request, items.rows, count.rows[0]!.total);
  }

  /** Writes only the given fields, so concurrent edits to different fields both survive. */
  async update(projectId: string, taskId: string, changes: TaskChanges): Promise<Task | undefined> {
    const params: unknown[] = [projectId, taskId];
    const assignments = ['updated_at = now()'];
    for (const key of Object.keys(COLUMN_FOR) as (keyof NewTask)[]) {
      if (changes[key] === undefined) continue;
      params.push(changes[key]);
      assignments.push(`${COLUMN_FOR[key]} = $${params.length}`);
    }
    const { rows } = await this.#pool.query<Task>(
      `UPDATE tasks SET ${assignments.join(', ')} WHERE project_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
      params,
    );
    return rows[0];
  }
}
