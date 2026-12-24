import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { createPool } from '../src/db/pool.ts';
import { JWT_SECRET, PASSWORD, serve, startTestApp } from './helpers.ts';

const { request } = await startTestApp();

// Nothing listens on port 1, so every query fails.
const deadPool = createPool('postgres://postgres:postgres@127.0.0.1:1/nowhere');
after(() => deadPool.end());
const brokenRequest = await serve(createApp(deadPool, { jwtSecret: JWT_SECRET, jwtTtlSeconds: 60 }));

describe('GET /health', () => {
  test('reports ok without authentication', async () => {
    const res = await request('GET', '/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok', database: 'up' });
  });

  test('reports 503 when the database is unreachable', async (t) => {
    t.mock.method(console, 'error', () => {});
    const res = await brokenRequest('GET', '/health');
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, { status: 'error', database: 'down' });
  });
});

describe('error responses', () => {
  test('logs unexpected errors but hides them from the client', async (t) => {
    const log = t.mock.method(console, 'error', () => {});
    const res = await brokenRequest('POST', '/auth/login', {
      body: { email: 'x@example.com', password: PASSWORD },
    });
    assert.equal(res.status, 500);
    assert.deepEqual(res.body, { error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    assert.equal(log.mock.callCount(), 1);
  });

  test('returns JSON 404 for unknown routes', async () => {
    const res = await request('GET', '/nope');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  test('returns 400 for malformed JSON', async () => {
    const res = await request('POST', '/auth/login', { rawBody: '{"email":' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'BAD_REQUEST');
  });

  test('returns 413 for an oversized body', async () => {
    const res = await request('POST', '/auth/login', { body: { email: 'x'.repeat(200_000) } });
    assert.equal(res.status, 413);
    assert.equal(res.body.error.code, 'PAYLOAD_TOO_LARGE');
  });
});
