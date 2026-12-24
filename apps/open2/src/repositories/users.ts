import type { Pool } from 'pg';
import { violatedConstraint } from '../db/pool.js';
import { ConflictError } from '../errors.js';
import type { Role, User } from '../models.js';

const COLUMNS = 'id, email, name, role, created_at AS "createdAt"';

export interface NewUser {
  email: string;
  name: string;
  passwordHash: string;
}

export class UserRepository {
  constructor(private readonly db: Pool) {}

  async create(input: NewUser): Promise<User> {
    try {
      const { rows } = await this.db.query<User>(
        `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
        [input.email, input.name, input.passwordHash],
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
    const { rows } = await this.db.query<User>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
    return rows[0];
  }

  /** The only query that returns the password hash; kept apart from the User it belongs to. */
  async findCredentials(email: string): Promise<{ user: User; passwordHash: string } | undefined> {
    const { rows } = await this.db.query<User & { passwordHash: string }>(
      `SELECT ${COLUMNS}, password_hash AS "passwordHash" FROM users WHERE email = $1`,
      [email],
    );
    if (!rows[0]) return undefined;
    const { passwordHash, ...user } = rows[0];
    return { user, passwordHash };
  }

  async setRole(email: string, role: Role): Promise<User | undefined> {
    const { rows } = await this.db.query<User>(
      `UPDATE users SET role = $2 WHERE email = $1 RETURNING ${COLUMNS}`,
      [email, role],
    );
    return rows[0];
  }
}
