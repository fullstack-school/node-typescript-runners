import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPool } from '../src/db/pool.ts';
import { assertError, PASSWORD, serve, startTestApp } from './helpers.ts';

const { request, signUp } = await startTestApp();

test('GET /health reports ok without authentication', async () => {
  const reply = await request('GET', '/health');
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.body, { status: 'ok' });
});

test('an unknown route returns a JSON 404', async () => {
  assertError(await request('GET', '/nope'), 404, 'NOT_FOUND');
});

test('malformed JSON returns 400', async () => {
  assertError(await request('POST', '/auth/login', { rawBody: '{"email":' }), 400, 'BAD_REQUEST');
});

test('an oversized body returns 413', async () => {
  const rawBody = JSON.stringify({ email: 'x'.repeat(200_000) });
  assertError(await request('POST', '/auth/login', { rawBody }), 413, 'BAD_REQUEST');
});

test('a badly encoded URL returns 400', async () => {
  const { token } = await signUp();
  assertError(await request('GET', '/projects/%E0%A4%A', { token }), 400, 'BAD_REQUEST');
});

test('when the database is unreachable, health is 503 and other failures are logged, not leaked', async () => {
  const logged: unknown[] = [];
  const pool = createPool('postgres://user:hunter2@127.0.0.1:1/none');
  const brokenRequest = await serve(pool, (error) => logged.push(error));

  const health = await brokenRequest('GET', '/health');
  assert.equal(health.status, 503);
  assert.deepEqual(health.body, { status: 'unavailable' });

  const signup = await brokenRequest('POST', '/auth/signup', {
    body: { email: 'a@example.com', password: PASSWORD },
  });
  assert.equal(signup.status, 500);
  assert.deepEqual(signup.body, { error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  assert.equal(logged.length, 2);
  await pool.end();
});
