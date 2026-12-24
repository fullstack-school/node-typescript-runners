import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { assertError, JWT_SECRET, PASSWORD, startTestApp } from './helpers.ts';

const { pool, request, signUp } = await startTestApp();

describe('POST /auth/signup', () => {
  test('creates a member and returns a working token', async () => {
    const reply = await request('POST', '/auth/signup', {
      body: { email: '  Ada@Example.com ', password: PASSWORD },
    });
    assert.equal(reply.status, 201);
    assert.deepEqual(Object.keys(reply.body.user).sort(), ['createdAt', 'email', 'id', 'role']);
    assert.equal(reply.body.user.email, 'ada@example.com');
    assert.equal(reply.body.user.role, 'member');
    assert.equal((await request('GET', '/projects', { token: reply.body.token })).status, 200);
  });

  test('stores a salted hash, not the password', async () => {
    const [a, b] = [await signUp(), await signUp()];
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = ANY($1)', [[a.user.id, b.user.id]]);
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.match(row.password_hash, /^scrypt\$/);
      assert.ok(!row.password_hash.includes(PASSWORD));
    }
    assert.notEqual(rows[0].password_hash, rows[1].password_hash);
  });

  test('rejects an email that is taken, ignoring case', async () => {
    const { user } = await signUp();
    const body = { email: user.email.toUpperCase(), password: PASSWORD };
    assertError(await request('POST', '/auth/signup', { body }), 409, 'CONFLICT');
  });

  test('lets only one of several simultaneous signups win', async () => {
    const body = { email: 'race@example.com', password: PASSWORD };
    const replies = await Promise.all([1, 2, 3].map(() => request('POST', '/auth/signup', { body })));
    assert.deepEqual(replies.map((reply) => reply.status).sort(), [201, 409, 409]);
  });

  test('does not let a user choose their own role', async () => {
    const body = { email: 'sneaky@example.com', password: PASSWORD, role: 'admin' };
    assertError(await request('POST', '/auth/signup', { body }), 400, 'VALIDATION_ERROR');
  });

  const invalid: [string, unknown, string][] = [
    ['malformed email', { email: 'nope', password: PASSWORD }, 'email'],
    ['missing email', { password: PASSWORD }, 'email'],
    ['short password', { email: 'a@example.com', password: '1234567' }, 'password'],
    ['overlong password', { email: 'a@example.com', password: 'x'.repeat(129) }, 'password'],
    ['non-string password', { email: 'a@example.com', password: 12345678 }, 'password'],
    ['missing body', undefined, 'email'],
  ];
  for (const [name, body, path] of invalid) {
    test(`rejects ${name}`, async () => {
      assertError(await request('POST', '/auth/signup', { body }), 400, 'VALIDATION_ERROR', path);
    });
  }
});

describe('POST /auth/login', () => {
  test('returns the user and a working token', async () => {
    const { user } = await signUp();
    const reply = await request('POST', '/auth/login', {
      body: { email: user.email.toUpperCase(), password: PASSWORD },
    });
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.body.user, user);
    assert.equal((await request('GET', '/projects', { token: reply.body.token })).status, 200);
  });

  test('answers identically for a wrong password and an unknown email', async () => {
    const { user } = await signUp();
    const wrong = await request('POST', '/auth/login', { body: { email: user.email, password: 'wrong' } });
    const unknown = await request('POST', '/auth/login', {
      body: { email: 'nobody@example.com', password: PASSWORD },
    });
    assertError(wrong, 401, 'UNAUTHORIZED');
    assertError(unknown, 401, 'UNAUTHORIZED');
    assert.deepEqual(wrong.body, unknown.body);
  });

  test('rejects a missing password', async () => {
    const reply = await request('POST', '/auth/login', { body: { email: 'a@example.com' } });
    assertError(reply, 400, 'VALIDATION_ERROR', 'password');
  });
});

describe('bearer token', () => {
  const id = '00000000-0000-4000-8000-000000000000';

  test('is required on every project and task route', async () => {
    const routes = [
      ['POST', '/projects'],
      ['GET', '/projects'],
      ['GET', `/projects/${id}`],
      ['DELETE', `/projects/${id}`],
      ['POST', `/projects/${id}/tasks`],
      ['GET', `/projects/${id}/tasks`],
      ['PATCH', `/projects/${id}/tasks/${id}`],
    ] as const;
    for (const [method, path] of routes) {
      const reply = await request(method, path);
      assertError(reply, 401, 'UNAUTHORIZED');
      assert.equal(reply.headers.get('www-authenticate'), 'Bearer');
    }
  });

  test('is rejected when expired, forged, unsigned or malformed', async () => {
    const { user } = await signUp();
    const tokens = {
      expired: jwt.sign({}, JWT_SECRET, { subject: user.id, expiresIn: -1 }),
      forged: jwt.sign({}, 'some-other-secret', { subject: user.id }),
      unsigned: jwt.sign({}, null, { subject: user.id, algorithm: 'none' }),
      otherAlgorithm: jwt.sign({}, JWT_SECRET, { subject: user.id, algorithm: 'HS512' }),
      noSubject: jwt.sign({}, JWT_SECRET),
      malformed: 'not-a-token',
    };
    for (const [name, token] of Object.entries(tokens)) {
      const reply = await request('GET', '/projects', { token });
      assert.equal(reply.status, 401, name);
      assertError(reply, 401, 'UNAUTHORIZED');
    }
  });

  test('is rejected with a different scheme', async () => {
    const reply = await request('GET', '/projects', { headers: { authorization: 'Basic abc' } });
    assertError(reply, 401, 'UNAUTHORIZED');
  });

  test('stops working when the user is deleted', async () => {
    const { user, token } = await signUp();
    await pool.query('DELETE FROM users WHERE id = $1', [user.id]);
    assertError(await request('GET', '/projects', { token }), 401, 'UNAUTHORIZED');
  });
});
