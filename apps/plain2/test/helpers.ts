import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after } from 'node:test';
import type { Express } from 'express';
import type { Pool } from 'pg';
import { createApp } from '../src/app.ts';
import { loadEnvFile, readDatabaseUrl } from '../src/config.ts';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';
import type { Role } from '../src/models.ts';

export const JWT_SECRET = 'test-secret-that-is-at-least-32-characters';

/**
 * Creates an empty schema in the DATABASE_URL database and drops it after the
 * file's tests. Test files are isolated from each other and from existing data.
 */
export async function createTestSchema(): Promise<{ url: string; pool: Pool }> {
  loadEnvFile();
  const baseUrl = readDatabaseUrl(process.env);
  const schema = `test_${randomBytes(8).toString('hex')}`;
  const url = new URL(baseUrl);
  url.searchParams.set('options', `-c search_path=${schema}`);

  const admin = createPool(baseUrl);
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = createPool(url.href);
  after(async () => {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  });
  return { url: url.href, pool };
}

export interface ApiResponse {
  status: number;
  headers: Headers;
  // Tests assert on the shape, so there is no value in typing every body.
  body: any;
}

export interface RequestOptions {
  token?: string | undefined;
  body?: unknown;
  /** Sent as is, instead of `body`. */
  rawBody?: string;
  headers?: Record<string, string>;
}

export type Request = (method: string, path: string, options?: RequestOptions) => Promise<ApiResponse>;

/** Serves the app on a random port until the file's tests are done. */
export async function serve(app: Express): Promise<Request> {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  after(() => {
    server.close();
    server.closeAllConnections();
  });
  return requester(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
}

export function requester(origin: string): Request {
  return async (method, path, { token, body, rawBody, headers } = {}) => {
    const res = await fetch(origin + path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token !== undefined && { authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: rawBody ?? (body === undefined ? null : JSON.stringify(body)),
    });
    const content = await res.text();
    return { status: res.status, headers: res.headers, body: content ? JSON.parse(content) : undefined };
  };
}

export interface TestUser {
  id: string;
  email: string;
  token: string;
}

export const PASSWORD = 'correct horse battery';

/** A migrated database, a running app, and shortcuts for common setup steps. */
export async function startTestApp() {
  const { pool } = await createTestSchema();
  await migrate(pool);
  const request = await serve(createApp(pool, { jwtSecret: JWT_SECRET, jwtTtlSeconds: 3600 }));
  let userCount = 0;

  return {
    pool,
    request,

    async createUser(role: Role = 'member'): Promise<TestUser> {
      const email = `user${++userCount}@example.com`;
      const res = await request('POST', '/auth/signup', { body: { email, password: PASSWORD } });
      if (res.status !== 201) throw new Error(`Sign-up failed: ${JSON.stringify(res.body)}`);
      if (role !== 'member') {
        await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, res.body.user.id]);
      }
      return { id: res.body.user.id, email, token: res.body.token };
    },

    async createProject(owner: TestUser): Promise<string> {
      const res = await request('POST', '/projects', { token: owner.token, body: { name: 'Project' } });
      if (res.status !== 201) throw new Error(`Project creation failed: ${JSON.stringify(res.body)}`);
      return res.body.id;
    },
  };
}
