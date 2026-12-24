import { randomBytes, randomUUID } from 'node:crypto';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { expect } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnvFile, readDatabaseUrl } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import type { Role, User } from '../src/models.js';
import { UserRepository } from '../src/repositories/users.js';

export const JWT_SECRET = 'test-secret-test-secret-test-secret';
export const PASSWORD = 'correct horse battery';

export interface TestDb {
  pool: Pool;
  drop: () => Promise<void>;
}

/**
 * Creates an empty, uniquely named schema in the DATABASE_URL database and a
 * pool confined to it, so tests never touch existing tables and test files can
 * run in parallel.
 */
export async function createTestDb(): Promise<TestDb> {
  loadEnvFile();
  const url = readDatabaseUrl();
  const schema = `test_${randomBytes(8).toString('hex')}`;
  const pool = createPool(url, { options: `-c search_path=${schema}` });
  await pool.query(`CREATE SCHEMA ${schema}`);
  return {
    pool,
    drop: async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    },
  };
}

export interface TestUser extends User {
  token: string;
}

export interface TestContext extends TestDb {
  app: Express;
  createUser: (role?: Role) => Promise<TestUser>;
  createProject: (owner: TestUser) => Promise<string>;
}

export async function createTestContext(): Promise<TestContext> {
  const db = await createTestDb();
  await runMigrations(db.pool);
  // A low bcrypt cost keeps the suite fast.
  const app = createApp(db.pool, {
    jwtSecret: JWT_SECRET,
    jwtExpiresInSeconds: 3600,
    bcryptRounds: 4,
  });

  return {
    ...db,
    app,
    async createUser(role = 'member') {
      const email = `${randomUUID()}@example.com`;
      const res = await request(app)
        .post('/auth/signup')
        .send({ email, name: 'Test User', password: PASSWORD })
        .expect(201);
      if (role !== 'member') await new UserRepository(db.pool).setRole(email, role);
      return { ...res.body.user, role, token: res.body.token };
    },
    async createProject(owner) {
      const res = await request(app)
        .post('/projects')
        .auth(owner.token, { type: 'bearer' })
        .send({ name: 'Project' })
        .expect(201);
      return res.body.id;
    },
  };
}

/** Asserts a 400 that blames exactly the given field ('' for the whole body). */
export function expectInvalid(res: request.Response, path: string): void {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_ERROR');
  expect(new Set(res.body.error.details.map((d: { path: string }) => d.path))).toEqual(
    new Set([path]),
  );
}
