import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserRepository } from '../src/repositories/userRepository.js';
import { type Session, TestApi } from './helpers.js';

let api: TestApi;
let owner: Session;
let other: Session;
let admin: Session;
beforeAll(async () => {
  api = await TestApi.start();
  owner = await api.signUp();
  other = await api.signUp();
  admin = await api.signUp('admin');
});
afterAll(() => api?.stop());

async function exists(projectId: string): Promise<boolean> {
  const { rowCount } = await api.pool.query('SELECT 1 FROM projects WHERE id = $1', [projectId]);
  return rowCount === 1;
}

describe('POST /projects', () => {
  it('creates a project owned by the caller', async () => {
    const res = await api.post('/projects', owner, { name: ' Launch ' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'Launch',
      ownerId: owner.user.id,
      createdAt: expect.any(String),
    });
    expect(await exists(res.body.id)).toBe(true);
  });

  it.each([
    ['missing name', {}],
    ['blank name', { name: '  ' }],
    ['overlong name', { name: 'x'.repeat(201) }],
    ['an attempt to set the owner', { name: 'P', ownerId: randomUUID() }],
  ])('rejects %s', async (_label, body) => {
    const res = await api.post('/projects', owner, body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('stores SQL metacharacters literally', async () => {
    const name = `'); DROP TABLE projects; --`;
    const res = await api.post('/projects', owner, { name }).expect(201);
    expect(res.body.name).toBe(name);
    expect(await exists(res.body.id)).toBe(true);
  });
});

describe('DELETE /projects/:projectId', () => {
  it('lets the owner delete the project along with its tasks only', async () => {
    const id = await api.createProject(owner);
    const kept = await api.createProject(owner);
    await api.post(`/projects/${id}/tasks`, owner, { title: 'T' }).expect(201);
    await api.post(`/projects/${kept}/tasks`, owner, { title: 'T' }).expect(201);

    const res = await api.delete(`/projects/${id}`, owner);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(await exists(id)).toBe(false);
    const { rows } = await api.pool.query('SELECT project_id FROM tasks WHERE project_id = ANY($1)', [
      [id, kept],
    ]);
    expect(rows).toEqual([{ project_id: kept }]);
  });

  it('lets an admin delete a project they do not own', async () => {
    const id = await api.createProject(owner);
    await api.delete(`/projects/${id}`, admin).expect(204);
    expect(await exists(id)).toBe(false);
  });

  it('forbids any other member and keeps the project', async () => {
    const id = await api.createProject(owner);
    const res = await api.delete(`/projects/${id}`, other);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(await exists(id)).toBe(true);
  });

  it('does not count being assigned a task as ownership', async () => {
    const id = await api.createProject(owner);
    await api
      .post(`/projects/${id}/tasks`, owner, { title: 'T', assigneeId: other.user.id })
      .expect(201);
    await api.delete(`/projects/${id}`, other).expect(403);
  });

  it('applies a demotion to tokens that were already issued', async () => {
    const formerAdmin = await api.signUp('admin');
    const id = await api.createProject(owner);
    await new UserRepository(api.pool).setRole(formerAdmin.user.email, 'member');
    await api.delete(`/projects/${id}`, formerAdmin).expect(403);
  });

  it('returns 404 for unknown and already deleted projects', async () => {
    await api.delete(`/projects/${randomUUID()}`, admin).expect(404);
    const id = await api.createProject(owner);
    await api.delete(`/projects/${id}`, owner).expect(204);
    const res = await api.delete(`/projects/${id}`, owner);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('rejects a malformed id', async () => {
    await api.delete('/projects/123', owner).expect(400);
  });
});
