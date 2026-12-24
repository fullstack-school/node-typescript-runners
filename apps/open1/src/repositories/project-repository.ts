import type { Pool } from 'pg';
import type { Project } from '../types.js';

const COLUMNS = 'id, owner_id AS "ownerId", name, description, created_at AS "createdAt"';

export interface NewProject {
  ownerId: string;
  name: string;
  description: string | null;
}

export class ProjectRepository {
  constructor(private readonly pool: Pool) {}

  async create(project: NewProject): Promise<Project> {
    const { rows } = await this.pool.query<Project>(
      `INSERT INTO projects (owner_id, name, description) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
      [project.ownerId, project.name, project.description],
    );
    return rows[0]!;
  }

  async findById(id: string): Promise<Project | undefined> {
    const { rows } = await this.pool.query<Project>(`SELECT ${COLUMNS} FROM projects WHERE id = $1`, [id]);
    return rows[0];
  }

  /** Returns false if the project no longer exists. Its tasks are deleted with it. */
  async delete(id: string): Promise<boolean> {
    const { rowCount } = await this.pool.query('DELETE FROM projects WHERE id = $1', [id]);
    return rowCount === 1;
  }
}
