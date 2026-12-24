import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserRepository } from '../src/repositories/users.js';
import { createTestContext, expectInvalid, type TestContext, type TestUser } from './helpers.js';

let ctx: TestContext;
let owner: TestUser;
let other: TestUser;
let admin: TestUser;
beforeAll(async () => {
  ctx = await createTestContext();
  owner = await ctx.createUser();
  other = await ctx.createUser();
  admin = await ctx.createUser('admin');
});
afterAll(() => ctx?.drop());

const exists = async (id: string) =>
  (await ctx.pool.query('SELECT 1 FROM projects WHERE id = $1', [id])).rowCount === 1;

describe('POST /projects', () => {
  const create = (body?: object) =>
    request(ctx.app).post('/projects').auth(owner.token, { type: 'bearer' }).send(body);

  it('creates a project owned by the caller', async () => {
    const res = await create({ name: '  Apollo ', description: 'Moon' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'Apollo',
      description: 'Moon',
      ownerId: owner.id,
      createdAt: expect.any(String),
    });
    expect(await exists(res.body.id)).toBe(true);
  });

  it('defaults the description to null', async () => {
    const res = await create({ name: 'Bare' }).expect(201);
    expect(res.body.description).toBeNull();
  });

  it('stores SQL metacharacters verbatim', async () => {
    const name = "'); DROP TABLE projects; --";
    const res = await create({ name }).expect(201);
    expect(res.body.name).toBe(name);
  });

  it('rejects invalid input', async () => {
    expectInvalid(await create({}), 'name');
    expectInvalid(await create({ name: '' }), 'name');
    expectInvalid(await create({ name: 'x'.repeat(201) }), 'name');
    expectInvalid(await create({ name: 'P', description: 5 }), 'description');
    expectInvalid(await create({ name: 'P', ownerId: other.id }), '');
    expectInvalid(await create(), '');
  });
});

describe('DELETE /projects/:projectId', () => {
  const del = (id: string, user: TestUser) =>
    request(ctx.app).delete(`/projects/${id}`).auth(user.token, { type: 'bearer' });

  it('lets the owner delete it, along with its tasks', async () => {
    const id = await ctx.createProject(owner);
    await request(ctx.app)
      .post(`/projects/${id}/tasks`)
      .auth(owner.token, { type: 'bearer' })
      .send({ title: 'T' })
      .expect(201);

    const res = await del(id, owner);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(await exists(id)).toBe(false);
    const tasks = await ctx.pool.query('SELECT 1 FROM tasks WHERE project_id = $1', [id]);
    expect(tasks.rowCount).toBe(0);
  });

  it("lets an admin delete someone else's project", async () => {
    const id = await ctx.createProject(owner);
    await del(id, admin).expect(204);
    expect(await exists(id)).toBe(false);
  });

  it('forbids any other member, and keeps the project', async () => {
    const id = await ctx.createProject(owner);
    const res = await del(id, other);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(await exists(id)).toBe(true);
  });

  it('applies a demotion immediately, even to an already issued token', async () => {
    const id = await ctx.createProject(owner);
    const demoted = await ctx.createUser('admin');
    await new UserRepository(ctx.pool).setRole(demoted.email, 'member');
    await del(id, demoted).expect(403);
  });

  it('returns 404 for a missing or already deleted project', async () => {
    const res = await del(randomUUID(), owner);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');

    const id = await ctx.createProject(owner);
    await del(id, owner).expect(204);
    await del(id, owner).expect(404);
  });

  it('returns 400 for a malformed id', async () => {
    expectInvalid(await del('123', owner), 'projectId');
  });
});
