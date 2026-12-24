import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { createApp } from '../src/app.ts';
import { loadEnvFile, readDatabaseUrl } from '../src/config.ts';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';
import type { User } from '../src/types.ts';

export const JWT_SECRET = 'test-secret-test-secret-test-secret';
export const PASSWORD = 'correct horse battery';

export interface TestDatabase {
  url: string;
  pool: Pool;
  drop: () => Promise<void>;
}

/**
 * Creates an empty, uniquely named schema in the DATABASE_URL database and a
 * URL whose connections use it. Existing data is never touched, and test files
 * can run in parallel.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  loadEnvFile();
  const baseUrl = readDatabaseUrl();
  const schema = `test_${randomBytes(8).toString('hex')}`;
  const admin = createPool(baseUrl);
  await admin.query(`CREATE SCHEMA ${schema}`);

  const url = new URL(baseUrl);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const pool = createPool(url.href);
  return {
    url: url.href,
    pool,
    async drop() {
      await pool.end();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}

export interface RequestOptions {
  token?: string;
  body?: unknown;
  /** Sent as is, unlike `body`, which is JSON-encoded. */
  rawBody?: string;
  headers?: Record<string, string>;
}

export interface ApiResponse {
  status: number;
  headers: Headers;
  // Responses are asserted on field by field, so static types would add nothing.
  body: any;
}

export type Request = (
  method: string,
  path: string,
  options?: RequestOptions,
) => Promise<ApiResponse>;

export function requester(baseUrl: string): Request {
  return async (method, path, { token, body, rawBody, headers = {} } = {}) => {
    const payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
    const response = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(payload !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
        ...headers,
      },
      ...(payload !== undefined && { body: payload }),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: text ? JSON.parse(text) : undefined,
    };
  };
}

/** Serves the app over HTTP on a free port. */
export async function serve(pool: Pool): Promise<{ request: Request; close: () => Promise<void> }> {
  const server = createServer(createApp(pool, { jwtSecret: JWT_SECRET, jwtExpiresInSeconds: 60 }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    request: requester(`http://127.0.0.1:${port}`),
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

export interface TestApp {
  request: Request;
  pool: Pool;
  signup: () => Promise<{ user: User; token: string }>;
  signupAdmin: () => Promise<{ user: User; token: string }>;
  createProject: (token: string) => Promise<string>;
  close: () => Promise<void>;
}

export async function startTestApp(): Promise<TestApp> {
  const db = await createTestDatabase();
  await migrate(db.pool);
  const { request, close } = await serve(db.pool);

  async function signup() {
    const { status, body } = await request('POST', '/auth/signup', {
      body: { email: `${randomUUID()}@example.com`, name: 'Test User', password: PASSWORD },
    });
    if (status !== 201) throw new Error(`signup failed: ${JSON.stringify(body)}`);
    return body;
  }

  return {
    request,
    pool: db.pool,
    signup,
    async signupAdmin() {
      const session = await signup();
      await db.pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [session.user.id]);
      return session;
    },
    async createProject(token) {
      const { status, body } = await request('POST', '/projects', {
        token,
        body: { name: 'Project' },
      });
      if (status !== 201) throw new Error(`createProject failed: ${JSON.stringify(body)}`);
      return body.id;
    },
    async close() {
      await close();
      await db.drop();
    },
  };
}
