// Runs the real entry points as child processes, pointed at a throwaway schema through PGOPTIONS.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, test } from 'node:test';
import { promisify } from 'node:util';
import { createTestSchema, databaseUrl, JWT_SECRET } from './helpers.ts';

const root = join(import.meta.dirname, '..');
const { pool, options } = await createTestSchema();
const env = { ...process.env, DATABASE_URL: databaseUrl, PGOPTIONS: options, JWT_SECRET, PORT: '0' };
const run = (...args: string[]) => promisify(execFile)(process.execPath, args, { cwd: root, env });

test('the migrate script creates the schema and can be re-run', async () => {
  assert.match((await run('src/scripts/migrate.ts')).stdout, /Applied 001_init\.sql/);
  assert.match((await run('src/scripts/migrate.ts')).stdout, /up to date/);
});

test('the set-role script promotes a user', async () => {
  await pool.query(`INSERT INTO users (email, password_hash) VALUES ('boss@example.com', 'x')`);
  await run('src/scripts/set-role.ts', 'Boss@example.com', 'admin');
  const { rows } = await pool.query('SELECT role FROM users');
  assert.deepEqual(rows, [{ role: 'admin' }]);

  await assert.rejects(run('src/scripts/set-role.ts', 'nobody@example.com', 'admin'), /No user with email/);
  await assert.rejects(run('src/scripts/set-role.ts', 'boss@example.com', 'king'), /Usage/);
});

test('the server starts, serves requests and shuts down cleanly on SIGTERM', { timeout: 20_000 }, async () => {
  const server = spawn(process.execPath, ['src/server.ts'], { cwd: root, env, stdio: ['ignore', 'pipe', 'inherit'] });
  after(() => server.kill('SIGKILL'));
  const [line] = await once(createInterface({ input: server.stdout }), 'line');
  const port = /port (\d+)/.exec(line)?.[1];
  const response = await fetch(`http://127.0.0.1:${port}/health`);
  assert.deepEqual(await response.json(), { status: 'ok' });

  server.kill('SIGTERM');
  const [code] = await once(server, 'exit');
  assert.equal(code, 0);
});
