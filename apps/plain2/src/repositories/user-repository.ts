import type { Pool } from 'pg';
import { violatedConstraint } from '../db/pool.ts';
import { ConflictError } from '../errors.ts';
import type { Role, User } from '../models.ts';

const COLUMNS = 'id, email, role, created_at AS "createdAt"';

export class UserRepository {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async create(email: string, passwordHash: string): Promise<User> {
    try {
      const { rows } = await this.#pool.query<User>(
        `INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING ${COLUMNS}`,
        [email, passwordHash],
      );
      return rows[0]!;
    } catch (err) {
      if (violatedConstraint(err) === 'users_email_key') {
        throw new ConflictError('Email is already registered');
      }
      throw err;
    }
  }

  async findById(id: string): Promise<User | undefined> {
    const { rows } = await this.#pool.query<User>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
    return rows[0];
  }

  /** The only query that exposes the password hash; kept separate from User on purpose. */
  async findCredentials(email: string): Promise<{ user: User; passwordHash: string } | undefined> {
    const { rows } = await this.#pool.query<User & { passwordHash: string }>(
      `SELECT ${COLUMNS}, password_hash AS "passwordHash" FROM users WHERE email = $1`,
      [email],
    );
    if (!rows[0]) return undefined;
    const { passwordHash, ...user } = rows[0];
    return { user, passwordHash };
  }

  async setRole(email: string, role: Role): Promise<User | undefined> {
    const { rows } = await this.#pool.query<User>(
      `UPDATE users SET role = $2 WHERE email = $1 RETURNING ${COLUMNS}`,
      [email, role],
    );
    return rows[0];
  }
}
