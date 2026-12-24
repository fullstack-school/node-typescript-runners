import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after } from 'node:test';
import type { Pool } from 'pg';
import { createApp } from '../src/app.ts';
import { loadEnvFile, readDatabaseUrl } from '../src/config.ts';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';
import type { User } from '../src/models.ts';

loadEnvFile();
export const databaseUrl = readDatabaseUrl(process.env);
export const JWT_SECRET = 'test-secret-that-is-at-least-32-characters';
export const PASSWORD = 'correct horse battery';

/** An empty, uniquely named schema in the test database, dropped when the test file ends. */
export async function createTestSchema() {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const options = `-c search_path=${schema}`;
  const pool = createPool(databaseUrl, options);
  after(async () => {
    await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await pool.end();
  });
  await pool.query(`CREATE SCHEMA ${schema}`);
  const { rows } = await pool.query('SELECT current_schema() AS name');
  assert.equal(rows[0].name, schema, 'tests must not run against the real tables');
  return { pool, options };
}

export interface Reply {
  status: number;
  headers: Headers;
  body: any;
}

export interface RequestOptions {
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
  rawBody?: string;
}

/** Serves the app over real HTTP on a free port. */
export async function serve(pool: Pool, logError?: (error: unknown) => void) {
  const app = createApp({ pool, jwt: { secret: JWT_SECRET, ttlSeconds: 3600 }, logError });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  after(() => {
    server.close();
    server.closeAllConnections();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return async function request(method: string, path: string, options: RequestOptions = {}): Promise<Reply> {
    const headers: Record<string, string> = { 'content-type': 'application/json', ...options.headers };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    const body = options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
    const response = await fetch(base + path, { method, headers, body });
    const content = await response.text();
    return { status: response.status, headers: response.headers, body: content ? JSON.parse(content) : undefined };
  };
}

export async function startTestApp() {
  const { pool } = await createTestSchema();
  await migrate(pool);
  const request = await serve(pool);

  async function signUp(role: 'member' | 'admin' = 'member'): Promise<{ user: User; token: string }> {
    const email = `${randomUUID()}@example.com`;
    const reply = await request('POST', '/auth/signup', { body: { email, password: PASSWORD } });
    assert.equal(reply.status, 201);
    if (role === 'admin') await pool.query(`UPDATE users SET role = 'admin' WHERE email = $1`, [email]);
    return reply.body;
  }

  async function createProject(token: string, name = 'Project'): Promise<string> {
    const reply = await request('POST', '/projects', { token, body: { name } });
    assert.equal(reply.status, 201);
    return reply.body.id;
  }

  return { pool, request, signUp, createProject };
}

export function assertError(reply: Reply, status: number, code: string, detailPath?: string): void {
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  assert.equal(reply.body.error.code, code);
  assert.equal(typeof reply.body.error.message, 'string');
  if (detailPath !== undefined) {
    const paths = reply.body.error.details.map((detail: { path: string }) => detail.path);
    assert.ok(paths.includes(detailPath), `expected a detail for "${detailPath}", got ${JSON.stringify(paths)}`);
  }
}
