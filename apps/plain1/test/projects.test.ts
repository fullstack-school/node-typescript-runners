import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, test } from 'node:test';
import { assertError, startTestApp } from './helpers.ts';

const { pool, request, signUp, createProject } = await startTestApp();
const owner = await signUp();
const member = await signUp();
const admin = await signUp('admin');

describe('creating and reading projects', () => {
  test('creates a project owned by the caller', async () => {
    const created = await request('POST', '/projects', { token: owner.token, body: { name: '  Launch ' } });
    assert.equal(created.status, 201);
    assert.equal(created.body.name, 'Launch');
    assert.equal(created.body.ownerId, owner.user.id);

    const fetched = await request('GET', `/projects/${created.body.id}`, { token: member.token });
    assert.equal(fetched.status, 200);
    assert.deepEqual(fetched.body, created.body);
  });

  const invalid: [string, unknown, string][] = [
    ['missing name', {}, 'name'],
    ['blank name', { name: '   ' }, 'name'],
    ['overlong name', { name: 'x'.repeat(201) }, 'name'],
    ['NUL character', { name: 'a\0b' }, 'name'],
    ['client-supplied owner', { name: 'x', ownerId: randomUUID() }, ''],
  ];
  for (const [name, body, path] of invalid) {
    test(`rejects ${name}`, async () => {
      const reply = await request('POST', '/projects', { token: owner.token, body });
      assertError(reply, 400, 'VALIDATION_ERROR', path);
    });
  }

  test('stores SQL metacharacters literally', async () => {
    const name = `'); DROP TABLE projects; --`;
    const id = await createProject(owner.token, name);
    assert.equal((await request('GET', `/projects/${id}`, { token: owner.token })).body.name, name);
  });

  test('returns 404 for an unknown project and 400 for a malformed id', async () => {
    const { token } = owner;
    assertError(await request('GET', `/projects/${randomUUID()}`, { token }), 404, 'NOT_FOUND');
    assertError(await request('GET', '/projects/123', { token }), 400, 'VALIDATION_ERROR', 'projectId');
  });

  test('lists projects oldest first, in pages', async () => {
    await pool.query('DELETE FROM projects');
    const ids = [];
    for (const name of ['a', 'b', 'c']) ids.push(await createProject(owner.token, name));

    const first = await request('GET', '/projects?limit=2', { token: member.token });
    const second = await request('GET', '/projects?limit=2&page=2', { token: member.token });
    assert.deepEqual([...first.body.data, ...second.body.data].map((project) => project.id), ids);
    assert.deepEqual(second.body.pagination, { page: 2, limit: 2, total: 3, totalPages: 2 });
  });
});

describe('DELETE /projects/:projectId', () => {
  test('lets the owner delete, along with the tasks', async () => {
    const id = await createProject(owner.token);
    await request('POST', `/projects/${id}/tasks`, { token: owner.token, body: { title: 'Task' } });

    const reply = await request('DELETE', `/projects/${id}`, { token: owner.token });
    assert.equal(reply.status, 204);
    assert.equal(reply.body, undefined);
    assertError(await request('GET', `/projects/${id}`, { token: owner.token }), 404, 'NOT_FOUND');
    const { rowCount } = await pool.query('SELECT 1 FROM tasks WHERE project_id = $1', [id]);
    assert.equal(rowCount, 0);
  });

  test('lets an admin delete a project they do not own', async () => {
    const id = await createProject(owner.token);
    assert.equal((await request('DELETE', `/projects/${id}`, { token: admin.token })).status, 204);
  });

  test('forbids any other member and keeps the project', async () => {
    const id = await createProject(owner.token);
    assertError(await request('DELETE', `/projects/${id}`, { token: member.token }), 403, 'FORBIDDEN');
    assert.equal((await request('GET', `/projects/${id}`, { token: owner.token })).status, 200);
  });

  test('forbids a demoted admin whose token was issued earlier', async () => {
    const demoted = await signUp('admin');
    await pool.query(`UPDATE users SET role = 'member' WHERE id = $1`, [demoted.user.id]);
    const id = await createProject(owner.token);
    assertError(await request('DELETE', `/projects/${id}`, { token: demoted.token }), 403, 'FORBIDDEN');
  });

  test('returns 404 for an unknown or already deleted project', async () => {
    const id = await createProject(owner.token);
    await request('DELETE', `/projects/${id}`, { token: owner.token });
    assertError(await request('DELETE', `/projects/${id}`, { token: owner.token }), 404, 'NOT_FOUND');
    assertError(await request('DELETE', `/projects/${randomUUID()}`, { token: admin.token }), 404, 'NOT_FOUND');
  });
});
