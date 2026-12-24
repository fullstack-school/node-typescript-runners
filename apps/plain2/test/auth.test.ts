import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { SignJWT, UnsecuredJWT } from 'jose';
import { JWT_SECRET, PASSWORD, startTestApp } from './helpers.ts';

const { pool, request, createUser } = await startTestApp();

describe('POST /auth/signup', () => {
  test('creates a member and returns a working token', async () => {
    const res = await request('POST', '/auth/signup', {
      body: { email: 'ada@example.com', password: PASSWORD },
    });
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.body.user).sort(), ['createdAt', 'email', 'id', 'role']);
    assert.equal(res.body.user.email, 'ada@example.com');
    assert.equal(res.body.user.role, 'member');

    const project = await request('POST', '/projects', { token: res.body.token, body: { name: 'P' } });
    assert.equal(project.status, 201);
    assert.equal(project.body.ownerId, res.body.user.id);
  });

  test('stores a salted hash, not the password', async () => {
    const [a, b] = [await createUser(), await createUser()];
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id IN ($1, $2)', [a.id, b.id]);
    assert.equal(rows.length, 2);
    for (const { password_hash } of rows) {
      assert.match(password_hash, /^scrypt\$/);
      assert.ok(!password_hash.includes(PASSWORD));
    }
    assert.notEqual(rows[0].password_hash, rows[1].password_hash);
  });

  test('rejects an email that is already registered, ignoring case', async () => {
    const user = await createUser();
    const res = await request('POST', '/auth/signup', {
      body: { email: ` ${user.email.toUpperCase()} `, password: PASSWORD },
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'CONFLICT');
  });

  test('lets only one of several simultaneous sign-ups win', async () => {
    const body = { email: 'race@example.com', password: PASSWORD };
    const results = await Promise.all(
      Array.from({ length: 4 }, () => request('POST', '/auth/signup', { body })),
    );
    assert.deepEqual(results.map((res) => res.status).sort(), [201, 409, 409, 409]);
  });

  test('does not let clients choose their role', async () => {
    const res = await request('POST', '/auth/signup', {
      body: { email: 'sneaky@example.com', password: PASSWORD, role: 'admin' },
    });
    assert.equal(res.status, 400);
    const { rows } = await pool.query("SELECT 1 FROM users WHERE email = 'sneaky@example.com'");
    assert.equal(rows.length, 0);
  });

  const invalid: [string, unknown, string][] = [
    ['a missing email', { password: PASSWORD }, 'email'],
    ['a malformed email', { email: 'nope', password: PASSWORD }, 'email'],
    ['a missing password', { email: 'x@example.com' }, 'password'],
    ['a short password', { email: 'x@example.com', password: '1234567' }, 'password'],
    ['an oversized password', { email: 'x@example.com', password: 'x'.repeat(129) }, 'password'],
    ['a non-string password', { email: 'x@example.com', password: 12345678 }, 'password'],
    ['a non-object body', [], ''],
  ];
  for (const [name, body, path] of invalid) {
    test(`rejects ${name}`, async () => {
      const res = await request('POST', '/auth/signup', { body });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
      assert.deepEqual(res.body.error.details.map((issue: { path: string }) => issue.path), [path]);
    });
  }
});

test('sign-up without a body reports every missing field', async () => {
  const res = await request('POST', '/auth/signup');
  assert.equal(res.status, 400);
  assert.deepEqual(
    res.body.error.details.map((issue: { path: string }) => issue.path),
    ['email', 'password'],
  );
});

describe('POST /auth/login', () => {
  test('returns the user and a working token', async () => {
    const user = await createUser();
    const res = await request('POST', '/auth/login', {
      body: { email: user.email.toUpperCase(), password: PASSWORD },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.id, user.id);
    assert.ok(!JSON.stringify(res.body).includes('scrypt'));

    const project = await request('POST', '/projects', { token: res.body.token, body: { name: 'P' } });
    assert.equal(project.status, 201);
  });

  test('answers identically for a wrong password and an unknown email', async () => {
    const user = await createUser();
    const wrong = await request('POST', '/auth/login', { body: { email: user.email, password: 'wrong' } });
    const unknown = await request('POST', '/auth/login', {
      body: { email: 'nobody@example.com', password: PASSWORD },
    });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body.error.code, 'UNAUTHORIZED');
    assert.equal(unknown.status, 401);
    assert.deepEqual(unknown.body, wrong.body);
  });

  test('rejects a missing password', async () => {
    const res = await request('POST', '/auth/login', { body: { email: 'x@example.com' } });
    assert.equal(res.status, 400);
  });
});

describe('authentication', async () => {
  const id = '00000000-0000-4000-8000-000000000000';
  const routes: [string, string][] = [
    ['POST', '/projects'],
    ['DELETE', `/projects/${id}`],
    ['POST', `/projects/${id}/tasks`],
    ['GET', `/projects/${id}/tasks`],
  ];
  for (const [method, path] of routes) {
    test(`is required for ${method} ${path.replace(id, ':projectId')}`, async () => {
      const res = await request(method, path);
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    });
  }

  const user = await createUser();
  const sign = (secret: string, expiresIn: number, subject = user.id) =>
    new SignJWT()
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(subject)
      .setExpirationTime(Math.floor(Date.now() / 1000) + expiresIn)
      .sign(new TextEncoder().encode(secret));
  const createWith = (token: string) => request('POST', '/projects', { token, body: { name: 'P' } });

  test('accepts a correctly signed token', async () => {
    // Guards the rejections below against failing for an unrelated reason.
    assert.equal((await createWith(await sign(JWT_SECRET, 60))).status, 201);
  });

  const badTokens: [string, () => string | Promise<string>][] = [
    ['garbage', () => 'garbage'],
    ['an expired token', () => sign(JWT_SECRET, -60)],
    ['a token signed with another secret', () => sign('another-secret-of-at-least-32-characters', 60)],
    ['an unsigned token', () => new UnsecuredJWT().setSubject(user.id).setExpirationTime('1h').encode()],
    ['a token for a user that does not exist', () => sign(JWT_SECRET, 60, id)],
    [
      'a token without an expiry',
      () =>
        new SignJWT()
          .setProtectedHeader({ alg: 'HS256' })
          .setSubject(user.id)
          .sign(new TextEncoder().encode(JWT_SECRET)),
    ],
  ];
  for (const [name, makeToken] of badTokens) {
    test(`rejects ${name}`, async () => {
      const res = await createWith(await makeToken());
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    });
  }

  test('rejects schemes other than Bearer', async () => {
    const res = await request('POST', '/projects', {
      headers: { authorization: `Basic ${user.token}` },
      body: { name: 'P' },
    });
    assert.equal(res.status, 401);
  });
});
