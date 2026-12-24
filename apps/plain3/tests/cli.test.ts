// Runs the real entry points as child processes, the way a user would.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createTestDatabase,
  JWT_SECRET,
  PASSWORD,
  requester,
  type TestDatabase,
} from './helpers.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

let db: TestDatabase;
before(async () => {
  db = await createTestDatabase();
});
after(() => db.drop());

function start(args: string[], env: Record<string, string> = {}) {
  const child = spawn(process.execPath, args, {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: db.url, ...env },
  });
  const result = { child, output: '' };
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', (chunk) => (result.output += chunk));
  }
  return result;
}

async function run(...args: string[]) {
  const result = start(args);
  const [code] = await once(result.child, 'close');
  return { code, output: result.output };
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}

// These steps build on each other, so they run in order against one database.
describe('command line', () => {
  test('migrate applies migrations, then reports nothing to do', async () => {
    assert.deepEqual(await run('scripts/migrate.ts'), {
      code: 0,
      output: 'Applied 001_initial_schema.sql\n',
    });
    assert.deepEqual(await run('scripts/migrate.ts'), { code: 0, output: 'Already up to date\n' });
  });

  test('the server serves requests and shuts down cleanly on SIGTERM', async (t) => {
    const port = await freePort();
    const server = start(['src/server.ts'], { PORT: String(port), JWT_SECRET });
    t.after(() => server.child.kill('SIGKILL'));
    const closed = once(server.child, 'close');
    const ready = await Promise.race([
      once(server.child.stdout, 'data').then(() => true),
      closed.then(() => false),
    ]);
    assert.ok(ready, `server exited early:\n${server.output}`);

    const request = requester(`http://127.0.0.1:${port}`);
    assert.equal((await request('GET', '/health')).status, 200);
    const signup = await request('POST', '/auth/signup', {
      body: { email: 'boss@example.com', name: 'Boss', password: PASSWORD },
    });
    assert.equal(signup.status, 201);

    server.child.kill('SIGTERM');
    assert.deepEqual(await closed, [0, null]);
  });

  test('set-role promotes an existing user', async () => {
    const { code, output } = await run('scripts/set-role.ts', 'Boss@example.com', 'admin');
    assert.equal(code, 0, output);
    const { rows } = await db.pool.query('SELECT role FROM users');
    assert.deepEqual(rows, [{ role: 'admin' }]);
  });

  test('set-role fails for unknown users and roles', async () => {
    const unknownUser = await run('scripts/set-role.ts', 'nobody@example.com', 'admin');
    assert.equal(unknownUser.code, 1);
    assert.match(unknownUser.output, /No user/);
    const unknownRole = await run('scripts/set-role.ts', 'boss@example.com', 'king');
    assert.equal(unknownRole.code, 1);
    assert.match(unknownRole.output, /Usage/);
  });

  test('the server refuses to start with a weak JWT secret', async () => {
    const server = start(['src/server.ts'], { JWT_SECRET: 'short' });
    const [code] = await once(server.child, 'close');
    assert.equal(code, 1);
    assert.match(server.output, /JWT_SECRET: must be at least 32 characters/);
  });
});
