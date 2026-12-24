import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { authOptions, PASSWORD, useApi } from './helpers.js';

const api = useApi();
// Nothing listens on port 1.
const offline = createApp(createPool('postgres://nobody:hunter2@127.0.0.1:1/none'), authOptions);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /health', () => {
  it('reports ok without authentication', async () => {
    const res = await api.send('get', '/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('returns 503 when the database is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(offline).get('/health').expect(503);
    expect(res.body).toEqual({ status: 'unavailable', database: 'down' });
  });
});

describe('error responses', () => {
  it('returns 404 for unknown routes', async () => {
    const res = await api.send('get', '/nope').expect(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'No route for GET /nope' } });
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await api
      .send('post', '/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 413 for an oversized body', async () => {
    await api.send('post', '/auth/login').send({ email: 'x'.repeat(200_000) }).expect(413);
  });

  it('returns 400 for a badly encoded URL', async () => {
    const res = await api.send('delete', '/projects/%ff', await api.account()).expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('logs unexpected errors and hides them from the client', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(offline)
      .post('/auth/signup')
      .send({ email: 'a@example.com', name: 'A', password: PASSWORD })
      .expect(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    expect(log).toHaveBeenCalledOnce();
  });
});
