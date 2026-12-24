// Runs the real entry points as child processes, the way an operator would.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { createTestSchema, JWT_SECRET, PASSWORD, requester } from './helpers.ts';

const { url } = await createTestSchema();
const root = path.join(import.meta.dirname, '..');
const env = { ...process.env, DATABASE_URL: url, JWT_SECRET, PORT: '0' };

function run(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = execFile(process.execPath, args, { cwd: root, env }, (_err, stdout, stderr) => {
      resolve({ code: child.exitCode ?? -1, stdout, stderr });
    });
  });
}

test('migrate, serve, promote an admin, then stop cleanly', { timeout: 30_000 }, async (t) => {
  const first = await run('scripts/migrate.ts');
  assert.equal(first.code, 0, first.stderr);
  assert.match(first.stdout, /Applied 001_create_users\.sql/);
  assert.match((await run('scripts/migrate.ts')).stdout, /Already up to date/);

  const server = spawn(process.execPath, ['src/server.ts'], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => server.kill('SIGKILL'));
  const [line] = await once(createInterface({ input: server.stdout }), 'line');
  const port = /port (\d+)/.exec(line)?.[1];
  const request = requester(`http://127.0.0.1:${port}`);
  assert.equal((await request('GET', '/health')).status, 200);

  const signUp = async (email: string) =>
    (await request('POST', '/auth/signup', { body: { email, password: PASSWORD } })).body.token;
  const ownerToken = await signUp('owner@example.com');
  const bossToken = await signUp('boss@example.com');
  const project = await request('POST', '/projects', { token: ownerToken, body: { name: 'P' } });
  const deleteAsBoss = () => request('DELETE', `/projects/${project.body.id}`, { token: bossToken });

  assert.equal((await deleteAsBoss()).status, 403);
  const promoted = await run('scripts/set-role.ts', 'Boss@Example.com', 'admin');
  assert.equal(promoted.stdout.trim(), 'boss@example.com is now admin');
  assert.equal((await deleteAsBoss()).status, 204);

  server.kill('SIGTERM');
  const [code] = await once(server, 'exit');
  assert.equal(code, 0);
});

test('set-role fails on bad input', async () => {
  for (const args of [[], ['a@example.com', 'owner'], ['missing@example.com', 'admin']]) {
    const { code, stderr } = await run('scripts/set-role.ts', ...args);
    assert.equal(code, 1);
    assert.notEqual(stderr, '');
  }
});
