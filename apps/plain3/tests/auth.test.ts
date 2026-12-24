import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { JWT_SECRET, PASSWORD, startTestApp, type TestApp } from './helpers.ts';

let app: TestApp;
before(async () => {
  app = await startTestApp();
});
after(() => app.close());

const newEmail = () => `${randomUUID()}@example.com`;

describe('POST /auth/signup', () => {
  test('creates a member and returns a usable token', async () => {
    const email = newEmail();
    const res = await app.request('POST', '/auth/signup', {
      body: { email, name: '  Ada  ', password: PASSWORD },
    });
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.body.user).sort(), [
      'createdAt',
      'email',
      'id',
      'name',
      'role',
    ]);
    assert.equal(res.body.user.email, email);
    assert.equal(res.body.user.name, 'Ada');
    assert.equal(res.body.user.role, 'member');
    await app.createProject(res.body.token);
  });

  test('stores a salted hash, not the password', async () => {
    const [a, b] = [await app.signup(), await app.signup()];
    const { rows } = await app.pool.query(
      'SELECT password_hash FROM users WHERE id = ANY($1::uuid[])',
      [[a.user.id, b.user.id]],
    );
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.match(row.password_hash, /^scrypt\$/);
      assert.ok(!row.password_hash.includes(PASSWORD));
    }
    assert.notEqual(rows[0].password_hash, rows[1].password_hash);
  });

  test('rejects an email that is already registered, ignoring case', async () => {
    const { user } = await app.signup();
    const res = await app.request('POST', '/auth/signup', {
      body: { email: user.email.toUpperCase(), name: 'Copy', password: PASSWORD },
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'CONFLICT');
  });

  test('simultaneous signups with one email create one account', async () => {
    const body = { email: newEmail(), name: 'Racer', password: PASSWORD };
    const results = await Promise.all(
      [1, 2, 3].map(() => app.request('POST', '/auth/signup', { body })),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
  });

  test('does not let clients choose their role', async () => {
    const email = newEmail();
    const res = await app.request('POST', '/auth/signup', {
      body: { email, name: 'Eve', password: PASSWORD, role: 'admin' },
    });
    assert.equal(res.status, 400);
    const { rowCount } = await app.pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
    assert.equal(rowCount, 0);
  });

  const valid = { email: 'valid@example.com', name: 'Valid', password: PASSWORD };
  for (const [label, body, path] of [
    ['malformed email', { ...valid, email: 'nope' }, 'email'],
    ['missing email', { name: 'x', password: PASSWORD }, 'email'],
    ['blank name', { ...valid, name: '   ' }, 'name'],
    ['NUL in name', { ...valid, name: 'a\0b' }, 'name'],
    ['short password', { ...valid, password: '1234567' }, 'password'],
    ['overlong password', { ...valid, password: 'x'.repeat(129) }, 'password'],
    ['non-string password', { ...valid, password: 12345678 }, 'password'],
  ] as const) {
    test(`rejects ${label}`, async () => {
      const res = await app.request('POST', '/auth/signup', { body });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
      assert.deepEqual(
        res.body.error.details.map((d: { path: string }) => d.path),
        [path],
      );
    });
  }

  test('rejects a missing body', async () => {
    const res = await app.request('POST', '/auth/signup');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });
});

describe('POST /auth/login', () => {
  test('returns the user and a usable token, ignoring email case', async () => {
    const { user } = await app.signup();
    const res = await app.request('POST', '/auth/login', {
      body: { email: user.email.toUpperCase(), password: PASSWORD },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.user, user);
    await app.createProject(res.body.token);
  });

  test('gives the same answer for a wrong password and an unknown email', async () => {
    const { user } = await app.signup();
    const wrong = await app.request('POST', '/auth/login', {
      body: { email: user.email, password: 'wrong password' },
    });
    const unknown = await app.request('POST', '/auth/login', {
      body: { email: newEmail(), password: PASSWORD },
    });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(wrong.body, unknown.body);
  });

  test('rejects a missing password', async () => {
    const res = await app.request('POST', '/auth/login', { body: { email: newEmail() } });
    assert.equal(res.status, 400);
  });
});

describe('authentication', () => {
  const missingId = randomUUID();
  for (const [method, path] of [
    ['POST', '/projects'],
    ['DELETE', `/projects/${missingId}`],
    ['POST', `/projects/${missingId}/tasks`],
    ['GET', `/projects/${missingId}/tasks`],
  ] as const) {
    test(`${method} ${path.replace(missingId, ':id')} requires a token`, async () => {
      const res = await app.request(method, path);
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
      assert.equal(res.headers.get('www-authenticate'), 'Bearer');
    });
  }

  const now = () => Math.floor(Date.now() / 1000);
  const unsigned = (subject: string) =>
    [{ alg: 'none', typ: 'JWT' }, { sub: subject, exp: now() + 60 }]
      .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
      .join('.') + '.';

  for (const [label, makeToken] of [
    ['garbage', () => 'garbage'],
    ['a token signed with another secret', (id) => jwt.sign({}, 'x'.repeat(32), { subject: id })],
    ['an expired token', (id) => jwt.sign({ exp: now() - 1 }, JWT_SECRET, { subject: id })],
    ['an unsigned token', unsigned],
    ['a token without a subject', () => jwt.sign({}, JWT_SECRET)],
    ['a token for a nonexistent user', () => jwt.sign({}, JWT_SECRET, { subject: randomUUID() })],
  ] as [string, (userId: string) => string][]) {
    test(`rejects ${label}`, async () => {
      const { user } = await app.signup();
      const res = await app.request('POST', '/projects', {
        token: makeToken(user.id),
        body: { name: 'P' },
      });
      assert.equal(res.status, 401);
    });
  }

  test('issued tokens carry the configured expiry', async () => {
    const { token } = await app.signup();
    const payload = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;
    assert.equal(payload.exp! - payload.iat!, 60);
  });

  test('rejects a non-Bearer scheme', async () => {
    const { token } = await app.signup();
    const res = await app.request('POST', '/projects', {
      headers: { authorization: `Basic ${token}` },
      body: { name: 'P' },
    });
    assert.equal(res.status, 401);
  });
});
