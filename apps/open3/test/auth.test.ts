import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JWT_SECRET, PASSWORD, TestApi } from './helpers.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api?.stop());

const signUp = (body: object) => request(api.app).post('/auth/signup').send(body);
const logIn = (body: object) => request(api.app).post('/auth/login').send(body);

describe('POST /auth/signup', () => {
  it('creates a member, returns a usable token and never exposes the password', async () => {
    const res = await signUp({ email: 'ada@example.com', name: ' Ada ', password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: 'ada@example.com',
      name: 'Ada',
      role: 'member',
      createdAt: expect.any(String),
    });
    await api.post('/projects', res.body, { name: 'P' }).expect(201);
  });

  it('stores a salted hash, not the password', async () => {
    const a = await api.signUp();
    const b = await api.signUp();
    const { rows } = await api.pool.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = ANY($1)',
      [[a.user.id, b.user.id]],
    );
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.password_hash).toMatch(/^scrypt\$/);
      expect(row.password_hash).not.toContain(PASSWORD);
    }
    expect(rows[0]!.password_hash).not.toBe(rows[1]!.password_hash);
  });

  it('rejects an email that is taken, ignoring case', async () => {
    await signUp({ email: 'dup@example.com', name: 'A', password: PASSWORD }).expect(201);
    const res = await signUp({ email: 'DUP@Example.com', name: 'B', password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('lets only one of several simultaneous signups win', async () => {
    const body = { email: 'race@example.com', name: 'R', password: PASSWORD };
    const results = await Promise.all([1, 2, 3].map(() => signUp(body)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('does not let a client choose its role', async () => {
    const body = { email: 'evil@example.com', name: 'E', password: PASSWORD, role: 'admin' };
    await signUp(body).expect(400);
    const { rowCount } = await api.pool.query('SELECT 1 FROM users WHERE email = $1', [body.email]);
    expect(rowCount).toBe(0);
  });

  it.each([
    ['invalid email', { email: 'nope' }, 'email'],
    ['missing email', { email: undefined }, 'email'],
    ['short password', { password: 'short' }, 'password'],
    ['overlong password', { password: 'x'.repeat(129) }, 'password'],
    ['blank name', { name: '   ' }, 'name'],
    ['NUL in name', { name: 'a\0b' }, 'name'],
    ['non-string password', { password: 12345678 }, 'password'],
  ])('rejects %s', async (_label, override, path) => {
    const valid = { email: 'valid@example.com', name: 'V', password: PASSWORD };
    const res = await signUp({ ...valid, ...override });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual([path]);
  });

  it('rejects a request without a body', async () => {
    const res = await request(api.app).post('/auth/signup');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /auth/login', () => {
  it('returns the user and a working token, ignoring email case', async () => {
    const { user } = await api.signUp();
    const res = await logIn({ email: user.email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual(user);
    await api.post('/projects', res.body, { name: 'P' }).expect(201);
  });

  it('answers a wrong password and an unknown email identically', async () => {
    const { user } = await api.signUp();
    const wrong = await logIn({ email: user.email, password: 'wrong password' });
    const unknown = await logIn({ email: 'nobody@example.com', password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('rejects a missing password', async () => {
    await logIn({ email: 'a@example.com' }).expect(400);
  });
});

describe('authentication', () => {
  const id = '00000000-0000-4000-8000-000000000000';

  it.each([
    ['post', '/projects'],
    ['delete', `/projects/${id}`],
    ['post', `/projects/${id}/tasks`],
    ['get', `/projects/${id}/tasks`],
  ] as const)('is required for %s %s', async (method, path) => {
    const res = await request(api.app)[method](path);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  it('rejects bad tokens for a real user', async () => {
    const { user, token } = await api.signUp();
    const claims = { subject: user.id };
    const unsigned = jwt.sign({}, '', { ...claims, algorithm: 'none' });
    const bad = {
      garbage: 'garbage',
      expired: jwt.sign({}, JWT_SECRET, { ...claims, expiresIn: -1 }),
      wrongSecret: jwt.sign({}, 'another-secret-another-secret-another', claims),
      unsigned,
      wrongAlgorithm: jwt.sign({}, JWT_SECRET, { ...claims, algorithm: 'HS512' }),
      noSubject: jwt.sign({}, JWT_SECRET),
    };
    for (const [name, value] of Object.entries(bad)) {
      const res = await api.post('/projects', { user, token: value }, { name: 'P' });
      expect(res.status, name).toBe(401);
    }
    await request(api.app).post('/projects').set('Authorization', `Basic ${token}`).expect(401);
  });

  it('rejects the token of a user who no longer exists', async () => {
    const session = await api.signUp();
    await api.pool.query('DELETE FROM users WHERE id = $1', [session.user.id]);
    await api.post('/projects', session, { name: 'P' }).expect(401);
  });
});
