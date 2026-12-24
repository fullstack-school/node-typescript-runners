import type { Pool } from 'pg';
import type { Project } from '../models.js';

const COLUMNS = 'id, name, description, owner_id AS "ownerId", created_at AS "createdAt"';

export interface NewProject {
  name: string;
  description: string | null;
  ownerId: string;
}

export class ProjectRepository {
  constructor(private readonly db: Pool) {}

  async create(input: NewProject): Promise<Project> {
    const { rows } = await this.db.query<Project>(
      `INSERT INTO projects (name, description, owner_id) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
      [input.name, input.description, input.ownerId],
    );
    return rows[0]!;
  }

  async findById(id: string): Promise<Project | undefined> {
    const { rows } = await this.db.query<Project>(
      `SELECT ${COLUMNS} FROM projects WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  /** Tasks go with it, via ON DELETE CASCADE. */
  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM projects WHERE id = $1', [id]);
  }
}
