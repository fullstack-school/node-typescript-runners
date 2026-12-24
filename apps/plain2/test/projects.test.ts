import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { startTestApp } from './helpers.ts';

const { pool, request, createUser, createProject } = await startTestApp();
const owner = await createUser();
const other = await createUser();
const admin = await createUser('admin');

const projectExists = async (id: string) =>
  (await pool.query('SELECT 1 FROM projects WHERE id = $1', [id])).rows.length === 1;

describe('POST /projects', () => {
  test('creates a project owned by the caller', async () => {
    const res = await request('POST', '/projects', { token: owner.token, body: { name: '  Launch  ' } });
    assert.equal(res.status, 201);
    const { id, createdAt, ...rest } = res.body;
    assert.deepEqual(rest, { name: 'Launch', ownerId: owner.id });
    assert.ok(!Number.isNaN(Date.parse(createdAt)));
    assert.ok(await projectExists(id));
  });

  const invalid: [string, unknown][] = [
    ['a missing name', {}],
    ['a blank name', { name: '   ' }],
    ['an oversized name', { name: 'x'.repeat(201) }],
    ['a name with a NUL character', { name: 'a\0b' }],
    ['an attempt to set the owner', { name: 'P', ownerId: other.id }],
  ];
  for (const [name, body] of invalid) {
    test(`rejects ${name}`, async () => {
      const res = await request('POST', '/projects', { token: owner.token, body });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });
  }
});

describe('DELETE /projects/:projectId', () => {
  test('lets the owner delete the project along with its tasks', async () => {
    const id = await createProject(owner);
    const kept = await createProject(owner);
    for (const project of [id, kept]) {
      await request('POST', `/projects/${project}/tasks`, { token: owner.token, body: { title: 'T' } });
    }

    const res = await request('DELETE', `/projects/${id}`, { token: owner.token });
    assert.equal(res.status, 204);
    assert.equal(res.body, undefined);
    assert.equal(await projectExists(id), false);
    const { rows } = await pool.query('SELECT project_id FROM tasks');
    assert.deepEqual(rows, [{ project_id: kept }]);
  });

  test("lets an admin delete someone else's project", async () => {
    const id = await createProject(owner);
    const res = await request('DELETE', `/projects/${id}`, { token: admin.token });
    assert.equal(res.status, 204);
    assert.equal(await projectExists(id), false);
  });

  test('forbids members who do not own the project', async () => {
    const id = await createProject(owner);
    const res = await request('DELETE', `/projects/${id}`, { token: other.token });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
    assert.ok(await projectExists(id));
  });

  test('applies a demotion to tokens that were already issued', async () => {
    const id = await createProject(owner);
    const demoted = await createUser('admin');
    await pool.query("UPDATE users SET role = 'member' WHERE id = $1", [demoted.id]);
    const res = await request('DELETE', `/projects/${id}`, { token: demoted.token });
    assert.equal(res.status, 403);
  });

  test('returns 404 for a project that does not exist or was already deleted', async () => {
    const id = await createProject(owner);
    await request('DELETE', `/projects/${id}`, { token: owner.token });
    const res = await request('DELETE', `/projects/${id}`, { token: owner.token });
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });

  test('rejects a malformed id', async () => {
    const res = await request('DELETE', '/projects/42', { token: owner.token });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.details[0].path, 'projectId');
  });
});
