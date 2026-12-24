import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { startTestApp, type TestApp } from './helpers.ts';

let app: TestApp;
before(async () => {
  app = await startTestApp();
});
after(() => app.close());

async function projectExists(id: string): Promise<boolean> {
  const { rowCount } = await app.pool.query('SELECT 1 FROM projects WHERE id = $1', [id]);
  return rowCount === 1;
}

describe('POST /projects', () => {
  test('creates a project owned by the caller', async () => {
    const { user, token } = await app.signup();
    const res = await app.request('POST', '/projects', { token, body: { name: ' Launch ' } });
    assert.equal(res.status, 201);
    const { id, createdAt, ...rest } = res.body;
    assert.deepEqual(rest, { name: 'Launch', ownerId: user.id });
    assert.ok(!Number.isNaN(Date.parse(createdAt)));
    assert.ok(await projectExists(id));
  });

  for (const [label, body] of [
    ['a missing name', {}],
    ['a blank name', { name: ' ' }],
    ['an overlong name', { name: 'x'.repeat(201) }],
    ['an attempt to set the owner', { name: 'P', ownerId: randomUUID() }],
  ] as const) {
    test(`rejects ${label}`, async () => {
      const { token } = await app.signup();
      const res = await app.request('POST', '/projects', { token, body });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });
  }
});

describe('DELETE /projects/:projectId', () => {
  test('lets the owner delete the project along with its tasks', async () => {
    const { token } = await app.signup();
    const id = await app.createProject(token);
    const kept = await app.createProject(token);
    for (const project of [id, kept]) {
      const task = await app.request('POST', `/projects/${project}/tasks`, {
        token,
        body: { title: 'T' },
      });
      assert.equal(task.status, 201);
    }

    const res = await app.request('DELETE', `/projects/${id}`, { token });
    assert.equal(res.status, 204);
    assert.equal(res.body, undefined);
    assert.equal(await projectExists(id), false);
    assert.equal(await projectExists(kept), true);
    const { rows } = await app.pool.query(
      'SELECT project_id FROM tasks WHERE project_id = ANY($1::uuid[])',
      [[id, kept]],
    );
    assert.deepEqual(rows, [{ project_id: kept }]);
  });

  test("lets an admin delete someone else's project", async () => {
    const owner = await app.signup();
    const admin = await app.signupAdmin();
    const id = await app.createProject(owner.token);
    const res = await app.request('DELETE', `/projects/${id}`, { token: admin.token });
    assert.equal(res.status, 204);
    assert.equal(await projectExists(id), false);
  });

  test('forbids other members, and keeps the project', async () => {
    const owner = await app.signup();
    const other = await app.signup();
    const id = await app.createProject(owner.token);
    const res = await app.request('DELETE', `/projects/${id}`, { token: other.token });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
    assert.equal(await projectExists(id), true);
  });

  test('a demoted admin loses access immediately, even with an old token', async () => {
    const owner = await app.signup();
    const admin = await app.signupAdmin();
    const id = await app.createProject(owner.token);
    await app.pool.query("UPDATE users SET role = 'member' WHERE id = $1", [admin.user.id]);
    const res = await app.request('DELETE', `/projects/${id}`, { token: admin.token });
    assert.equal(res.status, 403);
  });

  test('returns 404 for unknown and already deleted projects', async () => {
    const { token } = await app.signup();
    const id = await app.createProject(token);
    await app.request('DELETE', `/projects/${id}`, { token });
    for (const missing of [id, randomUUID()]) {
      const res = await app.request('DELETE', `/projects/${missing}`, { token });
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    }
  });

  test('rejects an id that is not a UUID', async () => {
    const { token } = await app.signup();
    const res = await app.request('DELETE', '/projects/42', { token });
    assert.equal(res.status, 400);
  });
});
