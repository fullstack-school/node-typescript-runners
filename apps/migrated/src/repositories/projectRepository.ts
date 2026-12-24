import type { Pool } from 'pg';

export interface Project {
  id: string;
  name: string;
  ownerId: string;
  createdAt: Date;
}

const COLUMNS = 'id, name, owner_id AS "ownerId", created_at AS "createdAt"';

export class ProjectRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async create(input: { name: string; ownerId: string }): Promise<Project> {
    const { rows } = await this.pool.query<Project>(
      `INSERT INTO projects (name, owner_id) VALUES ($1, $2) RETURNING ${COLUMNS}`,
      [input.name, input.ownerId],
    );
    return rows[0]!;
  }

  async findById(id: string): Promise<Project | undefined> {
    const { rows } = await this.pool.query<Project>(
      `SELECT ${COLUMNS} FROM projects WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  /** Deletes the project and, by cascade, its tasks. Returns false if it did not exist. */
  async delete(id: string): Promise<boolean> {
    const { rowCount } = await this.pool.query('DELETE FROM projects WHERE id = $1', [id]);
    return rowCount === 1;
  }
}
