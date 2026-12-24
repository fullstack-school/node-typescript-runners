import { randomBytes, randomUUID } from 'node:crypto';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import { loadEnvFile, requireDatabaseUrl } from '../src/config/config.ts';
import { runMigrations } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';
import { type Role, type User, UserRepository } from '../src/repositories/userRepository.ts';

export const JWT_SECRET = 'test-secret-test-secret-test-secret';
export const PASSWORD = 'correct horse battery';

export interface TestDb {
  pool: Pool;
  drop: () => Promise<void>;
}

/**
 * Creates an empty, uniquely named schema in the DATABASE_URL database. Tests never touch
 * existing tables, and test files can run in parallel.
 */
export async function createTestDb(): Promise<TestDb> {
  loadEnvFile();
  const schema = `test_${randomBytes(8).toString('hex')}`;
  const pool = createPool(requireDatabaseUrl(process.env), { schema });
  await pool.query(`CREATE SCHEMA ${schema}`);
  return {
    pool,
    drop: async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    },
  };
}

export interface Session {
  user: User;
  token: string;
}

export class TestApi {
  readonly app: Express;
  private readonly db: TestDb;

  private constructor(app: Express, db: TestDb) {
    this.app = app;
    this.db = db;
  }

  static async start(): Promise<TestApi> {
    const db = await createTestDb();
    await runMigrations(db.pool);
    const app = createApp({ pool: db.pool, jwtSecret: JWT_SECRET, jwtExpiresInSeconds: 3600 });
    return new TestApi(app, db);
  }

  get pool(): Pool {
    return this.db.pool;
  }

  stop(): Promise<void> {
    return this.db.drop();
  }

  async signUp(role: Role = 'member'): Promise<Session> {
    const email = `${randomUUID()}@example.com`;
    const res = await request(this.app)
      .post('/auth/signup')
      .send({ email, name: 'Test User', password: PASSWORD })
      .expect(201);
    if (role === 'admin') await new UserRepository(this.pool).setRole(email, role);
    return res.body as Session;
  }

  post(path: string, session: Session, body?: object) {
    return request(this.app).post(path).auth(session.token, { type: 'bearer' }).send(body);
  }

  get(path: string, session: Session) {
    return request(this.app).get(path).auth(session.token, { type: 'bearer' });
  }

  delete(path: string, session: Session) {
    return request(this.app).delete(path).auth(session.token, { type: 'bearer' });
  }

  async createProject(owner: Session, name = 'Project'): Promise<string> {
    const res = await this.post('/projects', owner, { name }).expect(201);
    return res.body.id as string;
  }
}
