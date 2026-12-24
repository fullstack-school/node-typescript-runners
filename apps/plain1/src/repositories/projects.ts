import type { Pool } from 'pg';
import { toPage, type Page, type PageRequest, type Project } from '../models.ts';

const COLUMNS = 'id, name, owner_id AS "ownerId", created_at AS "createdAt"';

export class ProjectRepository {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async create(name: string, ownerId: string): Promise<Project> {
    const { rows } = await this.#pool.query<Project>(
      `INSERT INTO projects (name, owner_id) VALUES ($1, $2) RETURNING ${COLUMNS}`,
      [name, ownerId],
    );
    return rows[0]!;
  }

  async findById(id: string): Promise<Project | undefined> {
    const { rows } = await this.#pool.query<Project>(`SELECT ${COLUMNS} FROM projects WHERE id = $1`, [id]);
    return rows[0];
  }

  async list(request: PageRequest): Promise<Page<Project>> {
    const [items, count] = await Promise.all([
      this.#pool.query<Project>(
        `SELECT ${COLUMNS} FROM projects ORDER BY created_at, id LIMIT $1 OFFSET $2`,
        [request.limit, (request.page - 1) * request.limit],
      ),
      this.#pool.query<{ total: number }>('SELECT count(*)::int AS total FROM projects'),
    ]);
    return toPage(request, items.rows, count.rows[0]!.total);
  }

  async delete(id: string): Promise<boolean> {
    const { rowCount } = await this.#pool.query('DELETE FROM projects WHERE id = $1', [id]);
    return rowCount === 1;
  }
}
