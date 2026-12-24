import type { Pool } from 'pg';
import type { Project } from '../models.ts';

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
    const { rows } = await this.#pool.query<Project>(
      `SELECT ${COLUMNS} FROM projects WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  /** Also deletes the project's tasks, through ON DELETE CASCADE. */
  async delete(id: string): Promise<void> {
    await this.#pool.query('DELETE FROM projects WHERE id = $1', [id]);
  }
}
