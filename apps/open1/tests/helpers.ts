import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll } from 'vitest';
import { createApp } from '../src/app.js';
import { loadDatabaseUrl, loadEnvFile } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import type { Project, Role, Task, User } from '../src/types.js';

export const authOptions = {
  jwtSecret: 'test-secret-that-is-at-least-32-characters',
  jwtExpiresInSeconds: 3600,
  bcryptRounds: 4,
};

export const PASSWORD = 'correct horse battery';

/**
 * Gives the calling test file its own empty PostgreSQL schema, dropped
 * afterwards. Files can run in parallel and existing tables are never touched.
 */
export function useSchema(): { readonly pool: Pool; readonly schema: string } {
  loadEnvFile();
  const url = loadDatabaseUrl();
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const pool = createPool(url, { options: `-c search_path=${schema}`, max: 5 });
  beforeAll(async () => {
    await pool.query(`CREATE SCHEMA ${schema}`);
  });
  afterAll(async () => {
    await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await pool.end();
  });
  return { pool, schema };
}

export interface Account {
  user: User;
  token: string;
}

export class TestApi {
  readonly app: Express;

  constructor(readonly pool: Pool) {
    this.app = createApp(pool, authOptions);
  }

  send(method: 'get' | 'post' | 'delete', path: string, account?: Account) {
    const req = request(this.app)[method](path);
    return account ? req.set('Authorization', `Bearer ${account.token}`) : req;
  }

  async account(role: Role = 'member'): Promise<Account> {
    const res = await this.send('post', '/auth/signup')
      .send({ email: `${randomUUID()}@example.com`, name: 'Someone', password: PASSWORD })
      .expect(201);
    if (role !== 'member') {
      await this.pool.query('UPDATE users SET role = $2 WHERE id = $1', [res.body.user.id, role]);
    }
    return res.body as Account;
  }

  async project(owner: Account): Promise<Project> {
    const res = await this.send('post', '/projects', owner).send({ name: 'Project' }).expect(201);
    return res.body as Project;
  }

  async task(actor: Account, projectId: string, body: object = {}): Promise<Task> {
    const res = await this.send('post', `/projects/${projectId}/tasks`, actor)
      .send({ title: 'Task', ...body })
      .expect(201);
    return res.body as Task;
  }
}

/** A TestApi backed by a freshly migrated schema. */
export function useApi(): TestApi {
  const { pool } = useSchema();
  beforeAll(async () => {
    await runMigrations(pool);
  });
  return new TestApi(pool);
}

export const errorFields = (body: { error: { details?: { field: string }[] } }) =>
  body.error.details?.map((d) => d.field);
