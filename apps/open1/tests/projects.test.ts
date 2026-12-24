import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { UserRepository } from '../src/repositories/user-repository.js';
import { errorFields, useApi } from './helpers.js';

const api = useApi();

const exists = async (projectId: string) =>
  (await api.pool.query('SELECT 1 FROM projects WHERE id = $1', [projectId])).rowCount === 1;

describe('POST /projects', () => {
  it('creates a project owned by the caller', async () => {
    const owner = await api.account();
    const res = await api
      .send('post', '/projects', owner)
      .send({ name: ' Launch ', description: 'Ship it' })
      .expect(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      ownerId: owner.user.id,
      name: 'Launch',
      description: 'Ship it',
      createdAt: expect.any(String),
    });
    expect(await exists(res.body.id)).toBe(true);
  });

  it('makes the description optional', async () => {
    expect((await api.project(await api.account())).description).toBeNull();
  });

  it.each([
    ['name', {}],
    ['name', { name: ' ' }],
    ['name', { name: 'x'.repeat(201) }],
    ['description', { name: 'P', description: 5 }],
    ['', { name: 'P', ownerId: randomUUID() }],
  ])('rejects an invalid body (%s)', async (field, body) => {
    const res = await api.send('post', '/projects', await api.account()).send(body).expect(400);
    expect(errorFields(res.body)).toEqual([field]);
  });
});

describe('DELETE /projects/:projectId', () => {
  it('lets the owner delete the project along with its tasks', async () => {
    const owner = await api.account();
    const project = await api.project(owner);
    const other = await api.project(owner);
    await api.task(owner, project.id);
    await api.task(owner, other.id);

    const res = await api.send('delete', `/projects/${project.id}`, owner).expect(204);
    expect(res.text).toBe('');
    expect(await exists(project.id)).toBe(false);
    const { rows } = await api.pool.query('SELECT project_id FROM tasks WHERE project_id = ANY($1)', [
      [project.id, other.id],
    ]);
    expect(rows).toEqual([{ project_id: other.id }]);
  });

  it("lets an admin delete someone else's project", async () => {
    const project = await api.project(await api.account());
    await api.send('delete', `/projects/${project.id}`, await api.account('admin')).expect(204);
    expect(await exists(project.id)).toBe(false);
  });

  it('forbids other members, even if they have a task in it', async () => {
    const owner = await api.account();
    const member = await api.account();
    const project = await api.project(owner);
    await api.task(owner, project.id, { assigneeId: member.user.id });
    const res = await api.send('delete', `/projects/${project.id}`, member).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(await exists(project.id)).toBe(true);
  });

  it('applies role changes to tokens already issued', async () => {
    const users = new UserRepository(api.pool);
    const project = await api.project(await api.account());
    const actor = await api.account('admin');
    await users.setRole(actor.user.email, 'member');
    await api.send('delete', `/projects/${project.id}`, actor).expect(403);
    await users.setRole(actor.user.email, 'admin');
    await api.send('delete', `/projects/${project.id}`, actor).expect(204);
  });

  it('returns 404 for unknown and already deleted projects', async () => {
    const owner = await api.account();
    const project = await api.project(owner);
    await api.send('delete', `/projects/${project.id}`, owner).expect(204);
    await api.send('delete', `/projects/${project.id}`, owner).expect(404);
    const res = await api.send('delete', `/projects/${randomUUID()}`, owner).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('rejects a malformed id', async () => {
    const res = await api.send('delete', '/projects/42', await api.account()).expect(400);
    expect(errorFields(res.body)).toEqual(['projectId']);
  });
});
