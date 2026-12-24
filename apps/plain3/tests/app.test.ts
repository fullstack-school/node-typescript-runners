import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createPool } from '../src/db/pool.ts';
import { serve, startTestApp, type TestApp } from './helpers.ts';

let app: TestApp;
before(async () => {
  app = await startTestApp();
});
after(() => app.close());

describe('GET /health', () => {
  test('reports ok without authentication', async () => {
    const res = await app.request('GET', '/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok', database: 'up' });
  });

  test('reports 503 when the database is unreachable', async (t) => {
    t.mock.method(console, 'error', () => {});
    const pool = createPool('postgres://nobody@127.0.0.1:1/none');
    const { request, close } = await serve(pool);
    t.after(async () => {
      await close();
      await pool.end();
    });
    const res = await request('GET', '/health');
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, { status: 'error', database: 'down' });
  });
});

describe('error handling', () => {
  test('unknown routes return a JSON 404', async () => {
    const res = await app.request('GET', '/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });

  test('malformed JSON returns 400', async () => {
    const res = await app.request('POST', '/auth/login', { rawBody: '{"email":' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.error, {
      code: 'BAD_REQUEST',
      message: 'Request body is not valid JSON',
    });
  });

  test('an oversized body returns 413', async () => {
    const res = await app.request('POST', '/auth/login', { body: { email: 'x'.repeat(200_000) } });
    assert.equal(res.status, 413);
  });

  test('a malformed URL escape returns 400', async () => {
    const { token } = await app.signup();
    const res = await app.request('GET', '/projects/%E0/tasks', { token });
    assert.equal(res.status, 400);
  });

  test('unexpected errors are logged but not shown to the client', async (t) => {
    const log = t.mock.method(console, 'error', () => {});
    const pool = createPool('postgres://nobody@127.0.0.1:1/none');
    const { request, close } = await serve(pool);
    t.after(async () => {
      await close();
      await pool.end();
    });
    const res = await request('POST', '/auth/login', {
      body: { email: 'a@example.com', password: 'whatever' },
    });
    assert.equal(res.status, 500);
    assert.deepEqual(res.body, {
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    assert.equal(log.mock.callCount(), 1);
  });
});
