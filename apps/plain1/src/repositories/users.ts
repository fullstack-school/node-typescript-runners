import type { Pool } from 'pg';
import type { Role, User } from '../models.ts';

const COLUMNS = 'id, email, role, created_at AS "createdAt"';

export class UserRepository {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async create(email: string, passwordHash: string): Promise<User> {
    const { rows } = await this.#pool.query<User>(
      `INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING ${COLUMNS}`,
      [email, passwordHash],
    );
    return rows[0]!;
  }

  async findById(id: string): Promise<User | undefined> {
    const { rows } = await this.#pool.query<User>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
    return rows[0];
  }

  /** Kept apart from the User type so the hash cannot end up in a response. */
  async findCredentials(email: string): Promise<{ user: User; passwordHash: string } | undefined> {
    const { rows } = await this.#pool.query<User & { passwordHash: string }>(
      `SELECT ${COLUMNS}, password_hash AS "passwordHash" FROM users WHERE email = $1`,
      [email],
    );
    if (!rows[0]) return undefined;
    const { passwordHash, ...user } = rows[0];
    return { user, passwordHash };
  }

  async setRole(email: string, role: Role): Promise<boolean> {
    const { rowCount } = await this.#pool.query('UPDATE users SET role = $2 WHERE email = $1', [email, role]);
    return rowCount === 1;
  }
}
