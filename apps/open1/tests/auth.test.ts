import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { UserRepository } from '../src/repositories/user-repository.js';
import { authOptions, errorFields, PASSWORD, useApi } from './helpers.js';

const api = useApi();
const signup = (body?: object) => api.send('post', '/auth/signup').send(body);
const login = (body?: object) => api.send('post', '/auth/login').send(body);

describe('POST /auth/signup', () => {
  it('creates a member and returns a working token', async () => {
    const res = await signup({ email: 'ann@example.com', name: ' Ann ', password: PASSWORD }).expect(201);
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
    await api.send('post', '/projects', res.body).send({ name: 'P' }).expect(201);
  });

  it('stores a bcrypt hash, not the password', async () => {
    await signup({ email: 'hash@example.com', name: 'H', password: PASSWORD }).expect(201);
    const { rows } = await api.pool.query('SELECT * FROM users WHERE email = $1', ['hash@example.com']);
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
    expect(JSON.stringify(rows[0])).not.toContain(PASSWORD);
  });

  it('rejects an email already registered, ignoring case', async () => {
    await signup({ email: 'dup@example.com', name: 'D', password: PASSWORD }).expect(201);
    const res = await signup({ email: 'DUP@Example.com', name: 'D', password: PASSWORD }).expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('lets only one of several simultaneous signups win', async () => {
    const body = { email: 'race@example.com', name: 'R', password: PASSWORD };
    const statuses = (await Promise.all([signup(body), signup(body), signup(body)])).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, 409, 409]);
  });

  it('does not let the caller choose a role', async () => {
    const body = { email: 'evil@example.com', name: 'E', password: PASSWORD, role: 'admin' };
    const res = await signup(body).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    await login({ email: body.email, password: PASSWORD }).expect(401);
  });

  it.each([
    ['email', { email: 'nope' }],
    ['email', { email: undefined }],
    ['name', { name: '   ' }],
    ['name', { name: 'a\0b' }],
    ['password', { password: 'short' }],
    ['password', { password: 'x'.repeat(73) }],
    ['password', { password: 'é'.repeat(37) }],
    ['password', { password: 12345678 }],
  ])('rejects an invalid %s: %j', async (field, override) => {
    const res = await signup({ email: 'v@example.com', name: 'V', password: PASSWORD, ...override }).expect(400);
    expect(errorFields(res.body)).toEqual([field]);
  });

  it('rejects a missing body', async () => {
    await signup().expect(400);
  });
});

describe('POST /auth/login', () => {
  it('returns the user and a working token, ignoring email case', async () => {
    const { user } = await api.account();
    const res = await login({ email: user.email.toUpperCase(), password: PASSWORD }).expect(200);
    expect(res.body).toEqual({ user, token: expect.any(String) });
    await api.send('post', '/projects', res.body).send({ name: 'P' }).expect(201);
  });

  it('answers a wrong password and an unknown email identically', async () => {
    const { user } = await api.account();
    const wrong = await login({ email: user.email, password: 'wrong password' }).expect(401);
    const unknown = await login({ email: 'nobody@example.com', password: PASSWORD }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe('UNAUTHORIZED');
  });

  it('does not accept a 72-byte password with extra characters appended', async () => {
    const password = 'x'.repeat(72);
    await signup({ email: 'long@example.com', name: 'L', password }).expect(201);
    await login({ email: 'long@example.com', password }).expect(200);
    await login({ email: 'long@example.com', password: `${password}y` }).expect(401);
  });

  it('rejects missing fields', async () => {
    const res = await login({}).expect(400);
    expect(errorFields(res.body)).toEqual(['email', 'password']);
  });
});

describe('authentication', () => {
  const id = '3f0e7a52-6f0e-4c5c-9d53-0a4d1f1f3c11';
  const routes = [
    ['post', '/projects'],
    ['delete', `/projects/${id}`],
    ['post', `/projects/${id}/tasks`],
    ['get', `/projects/${id}/tasks`],
  ] as const;

  it.each(routes)('%s %s requires a token', async (method, path) => {
    const res = await api.send(method, path).expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  const createProject = (authorization: string) =>
    api.send('post', '/projects').set('Authorization', authorization).send({ name: 'P' });

  it('rejects unusable tokens', async () => {
    const { user, token } = await api.account();
    const { jwtSecret } = authOptions;
    const unsigned = jwt.sign({ sub: user.id }, '', { algorithm: 'none' });
    const bad = {
      garbage: 'Bearer nope',
      'other scheme': `Basic ${token}`,
      'other secret': `Bearer ${jwt.sign({ sub: user.id }, 'another-secret')}`,
      expired: `Bearer ${jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: -1 })}`,
      unsigned: `Bearer ${unsigned}`,
      'other algorithm': `Bearer ${jwt.sign({ sub: user.id }, jwtSecret, { algorithm: 'HS512' })}`,
      'no subject': `Bearer ${jwt.sign({}, jwtSecret)}`,
      'unknown user': `Bearer ${jwt.sign({ sub: id }, jwtSecret)}`,
    };
    for (const [name, header] of Object.entries(bad)) {
      expect((await createProject(header)).status, name).toBe(401);
    }
    await createProject(`Bearer ${token}`).expect(201);
  });

  it('issues tokens with the configured lifetime', async () => {
    const { token } = await api.account();
    const { iat, exp } = jwt.decode(token) as jwt.JwtPayload;
    expect(exp! - iat!).toBe(authOptions.jwtExpiresInSeconds);
  });
});

describe('UserRepository.setRole', () => {
  it('changes the role, or reports an unknown email', async () => {
    const users = new UserRepository(api.pool);
    const { user } = await api.account();
    expect(await users.setRole(user.email, 'admin')).toEqual({
      ...user,
      role: 'admin',
      createdAt: new Date(user.createdAt),
    });
    expect(await users.setRole('nobody@example.com', 'admin')).toBeUndefined();
  });
});
