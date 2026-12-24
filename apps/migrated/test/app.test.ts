import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { createPool } from '../src/db/pool.ts';
import { JWT_SECRET, PASSWORD, TestApi } from './helpers.ts';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api?.stop());
afterEach(() => vi.restoreAllMocks());

/** An app whose database refuses connections. */
function brokenApp() {
  const pool = createPool('postgres://nobody:secret@127.0.0.1:1/none');
  return createApp({ pool, jwtSecret: JWT_SECRET, jwtExpiresInSeconds: 60 });
}

describe('GET /health', () => {
  it('reports ok without authentication', async () => {
    const res = await request(api.app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('reports 503 when the database is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(brokenApp()).get('/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', database: 'down' });
  });
});

describe('error handling', () => {
  it('returns JSON for unknown routes', async () => {
    const res = await request(api.app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'No route for GET /nope' } });
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(api.app)
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 413 for an oversized body', async () => {
    const res = await request(api.app).post('/auth/login').send({ email: 'x'.repeat(200_000) });
    expect(res.status).toBe(413);
  });

  it('logs unexpected errors and hides them from the client', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(brokenApp())
      .post('/auth/login')
      .send({ email: 'a@example.com', password: PASSWORD });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    expect(log).toHaveBeenCalled();
  });
});
