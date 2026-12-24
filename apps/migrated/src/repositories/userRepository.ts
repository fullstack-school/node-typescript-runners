import type { Pool } from 'pg';
import { violatesConstraint } from '../db/pool.ts';
import { ConflictError } from '../errors/errors.ts';

export const ROLES = ['admin', 'member'] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt: Date;
}

const COLUMNS = 'id, email, name, role, created_at AS "createdAt"';

export class UserRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async create(input: { email: string; name: string; passwordHash: string }): Promise<User> {
    try {
      const { rows } = await this.pool.query<User>(
        `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
        [input.email, input.name, input.passwordHash],
      );
      return rows[0]!;
    } catch (err) {
      if (violatesConstraint(err, 'users_email_key')) {
        throw new ConflictError('Email is already registered');
      }
      throw err;
    }
  }

  async findById(id: string): Promise<User | undefined> {
    const { rows } = await this.pool.query<User>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
    return rows[0];
  }

  /** The only query that returns the password hash, kept apart from the user it belongs to. */
  async findCredentials(email: string): Promise<{ user: User; passwordHash: string } | undefined> {
    const { rows } = await this.pool.query<User & { passwordHash: string }>(
      `SELECT ${COLUMNS}, password_hash AS "passwordHash" FROM users WHERE email = $1`,
      [email],
    );
    if (!rows[0]) return undefined;
    const { passwordHash, ...user } = rows[0];
    return { user, passwordHash };
  }

  async setRole(email: string, role: Role): Promise<User | undefined> {
    const { rows } = await this.pool.query<User>(
      `UPDATE users SET role = $2 WHERE email = $1 RETURNING ${COLUMNS}`,
      [email, role],
    );
    return rows[0];
  }
}
