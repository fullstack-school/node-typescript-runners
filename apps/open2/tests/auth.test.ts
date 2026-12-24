import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserRepository } from '../src/repositories/users.js';
import { createTestContext, expectInvalid, JWT_SECRET, PASSWORD, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(() => ctx?.drop());

const signup = (body: object) => request(ctx.app).post('/auth/signup').send(body);
const login = (body: object) => request(ctx.app).post('/auth/login').send(body);

describe('POST /auth/signup', () => {
  it('creates a member and returns a token, without the password hash', async () => {
    const res = await signup({ email: 'ann@example.com', name: ' Ann ', password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      user: {
        id: expect.any(String),
        email: 'ann@example.com',
        name: 'Ann',
        role: 'member',
        createdAt: expect.any(String),
      },
      token: expect.any(String),
    });
  });

  it('stores a bcrypt hash, not the password', async () => {
    await signup({ email: 'hash@example.com', name: 'H', password: PASSWORD }).expect(201);
    const { rows } = await ctx.pool.query(
      "SELECT password_hash FROM users WHERE email = 'hash@example.com'",
    );
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
    expect(rows[0].password_hash).not.toContain(PASSWORD);
  });

  it('rejects a duplicate email regardless of case', async () => {
    await signup({ email: 'dup@example.com', name: 'A', password: PASSWORD }).expect(201);
    const res = await signup({ email: 'DUP@Example.com', name: 'B', password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({ code: 'CONFLICT', message: 'Email is already registered' });
  });

  it('lets only one of several simultaneous signups win', async () => {
    const body = { email: 'race@example.com', name: 'R', password: PASSWORD };
    const results = await Promise.all(Array.from({ length: 5 }, () => signup(body)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
  });

  it('does not let users choose their own role', async () => {
    const body = { email: 'evil@example.com', name: 'E', password: PASSWORD };
    expectInvalid(await signup({ ...body, role: 'admin' }), '');
    const { rowCount } = await ctx.pool.query('SELECT 1 FROM users WHERE email = $1', [body.email]);
    expect(rowCount).toBe(0);
  });

  it.each([
    ['email', { email: 'nope' }],
    ['email', { email: undefined }],
    ['name', { name: '   ' }],
    ['name', { name: 'x'.repeat(101) }],
    ['name', { name: 'a\0b' }],
    ['password', { password: 'short' }],
    ['password', { password: 'é'.repeat(37) }], // 74 bytes, over bcrypt's limit
    ['password', { password: 12345678 }],
  ])('rejects an invalid %s: %j', async (path, override) => {
    const valid = { email: 'valid@example.com', name: 'V', password: PASSWORD };
    expectInvalid(await signup({ ...valid, ...override }), path);
  });
});

describe('POST /auth/login', () => {
  beforeAll(async () => {
    await signup({ email: 'login@example.com', name: 'L', password: PASSWORD }).expect(201);
  });

  it('returns the user and a token that works', async () => {
    const res = await login({ email: 'Login@Example.com', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'login@example.com', role: 'member' });
    expect(res.body.user).not.toHaveProperty('passwordHash');
    await request(ctx.app)
      .post('/projects')
      .auth(res.body.token, { type: 'bearer' })
      .send({ name: 'P' })
      .expect(201);
  });

  it('answers a wrong password and an unknown email identically', async () => {
    const wrong = await login({ email: 'login@example.com', password: 'wrong password' });
    const unknown = await login({ email: 'nobody@example.com', password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.message).toBe('Invalid email or password');
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('rejects a missing password', async () => {
    expectInvalid(await login({ email: 'login@example.com' }), 'password');
  });
});

describe('bearer authentication', () => {
  const create = (authorization?: string) => {
    const req = request(ctx.app).post('/projects').send({ name: 'P' });
    return authorization === undefined ? req : req.set('Authorization', authorization);
  };

  it.each(['POST /projects', 'DELETE /projects/x', 'POST /projects/x/tasks', 'GET /projects/x/tasks'])(
    '%s requires a token',
    async (route) => {
      const [method, path] = route.split(' ') as [string, string];
      const verb = method.toLowerCase() as 'get' | 'post' | 'delete';
      const res = await request(ctx.app)[verb](path);
      expect(res.status).toBe(401);
      expect(res.headers['www-authenticate']).toBe('Bearer');
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    },
  );

  it('rejects malformed credentials', async () => {
    await create('Bearer').expect(401);
    await create('Bearer not-a-jwt').expect(401);
    await create('Basic dXNlcjpwYXNz').expect(401);
  });

  it('rejects expired, forged, unsigned and wrong-algorithm tokens', async () => {
    const { id } = await ctx.createUser();
    const sign = (secret: string, options: jwt.SignOptions = {}) =>
      jwt.sign({}, secret, { subject: id, expiresIn: 60, ...options });

    await create(`Bearer ${sign(JWT_SECRET)}`).expect(201); // the control
    await create(`Bearer ${sign(JWT_SECRET, { expiresIn: -1 })}`).expect(401);
    await create(`Bearer ${sign('another-secret-another-secret-000')}`).expect(401);
    await create(`Bearer ${sign('', { algorithm: 'none' })}`).expect(401);
    await create(`Bearer ${sign(JWT_SECRET, { algorithm: 'HS512' })}`).expect(401);
  });

  it('issues tokens that expire after the configured time', async () => {
    const { token } = await ctx.createUser();
    const { iat, exp } = jwt.decode(token) as jwt.JwtPayload;
    expect(exp! - iat!).toBe(3600);
  });

  it('rejects a valid token whose user does not exist', async () => {
    await create(`Bearer ${jwt.sign({}, JWT_SECRET, { subject: randomUUID() })}`).expect(401);
    await create(`Bearer ${jwt.sign({}, JWT_SECRET)}`).expect(401);
  });
});

describe('UserRepository.setRole', () => {
  it('changes the role, and reports an unknown email', async () => {
    const users = new UserRepository(ctx.pool);
    const user = await ctx.createUser();
    expect(await users.setRole(user.email, 'admin')).toMatchObject({ id: user.id, role: 'admin' });
    expect(await users.setRole('nobody@example.com', 'admin')).toBeUndefined();
  });
});
