import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Task } from '../src/models.js';
import { createTestContext, expectInvalid, type TestContext, type TestUser } from './helpers.js';

let ctx: TestContext;
let user: TestUser;
let teammate: TestUser;
beforeAll(async () => {
  ctx = await createTestContext();
  user = await ctx.createUser();
  teammate = await ctx.createUser();
});
afterAll(() => ctx?.drop());

const add = (projectId: string, body: object, as = user) =>
  request(ctx.app)
    .post(`/projects/${projectId}/tasks`)
    .auth(as.token, { type: 'bearer' })
    .send(body);
const list = (projectId: string, query: object = {}, as = user) =>
  request(ctx.app)
    .get(`/projects/${projectId}/tasks`)
    .auth(as.token, { type: 'bearer' })
    .query(query);

describe('POST /projects/:projectId/tasks', () => {
  let projectId: string;
  beforeAll(async () => {
    projectId = await ctx.createProject(user);
  });

  it('creates a task with every field', async () => {
    const input = {
      title: 'Write docs',
      status: 'in_progress',
      priority: 'high',
      dueDate: '2028-02-29',
      assigneeId: teammate.id,
    };
    const res = await add(projectId, input);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      ...input,
      id: expect.any(String),
      projectId,
      createdAt: expect.any(String),
    });
  });

  it('applies defaults when only a title is given', async () => {
    const res = await add(projectId, { title: 'Minimal' }).expect(201);
    expect(res.body).toMatchObject({
      status: 'todo',
      priority: 'medium',
      dueDate: null,
      assigneeId: null,
    });
  });

  it("lets a teammate add to someone else's project", async () => {
    await add(projectId, { title: 'From teammate' }, teammate).expect(201);
  });

  it.each([
    ['title', { title: undefined }],
    ['title', { title: ' ' }],
    ['title', { title: 'x'.repeat(201) }],
    ['title', { title: 'a\0b' }],
    ['status', { status: 'blocked' }],
    ['priority', { priority: 'urgent' }],
    ['dueDate', { dueDate: '2027-02-29' }],
    ['dueDate', { dueDate: '0000-01-01' }],
    ['dueDate', { dueDate: '2027-01-01T00:00:00Z' }],
    ['assigneeId', { assigneeId: 'bob' }],
    ['', { colour: 'red' }],
  ])('rejects invalid input (%s): %j', async (path, override) => {
    expectInvalid(await add(projectId, { title: 'T', ...override }), path);
  });

  it('rejects an assignee who does not exist', async () => {
    expectInvalid(await add(projectId, { title: 'T', assigneeId: randomUUID() }), 'assigneeId');
  });

  it('returns 404 for a missing project and 400 for a malformed id', async () => {
    const res = await add(randomUUID(), { title: 'T' });
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Project not found');
    expectInvalid(await add('123', { title: 'T' }), 'projectId');
  });
});

describe('GET /projects/:projectId/tasks', () => {
  let projectId: string;
  const titles = (res: request.Response) => res.body.data.map((t: Task) => t.title);

  beforeAll(async () => {
    projectId = await ctx.createProject(user);
    // T1..T5: odd ones are todo, even ones are done.
    for (let i = 1; i <= 5; i++) {
      const task = { title: `T${i}`, status: i % 2 ? 'todo' : 'done', dueDate: '2027-01-31' };
      await add(projectId, task).expect(201);
    }
    await add(await ctx.createProject(user), { title: 'Elsewhere' }).expect(201);
  });

  it("lists only this project's tasks, oldest first, with default pagination", async () => {
    const res = await list(projectId);
    expect(res.status).toBe(200);
    expect(titles(res)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5']);
    expect(res.body.pagination).toEqual({ page: 1, limit: 20, total: 5, totalPages: 1 });
    expect(res.body.data[0]).toEqual({
      id: expect.any(String),
      projectId,
      title: 'T1',
      status: 'todo',
      priority: 'medium',
      dueDate: '2027-01-31',
      assigneeId: null,
      createdAt: expect.any(String),
    });
  });

  it('is visible to teammates', async () => {
    expect(titles(await list(projectId, {}, teammate))).toHaveLength(5);
  });

  it('filters by status', async () => {
    expect(titles(await list(projectId, { status: 'todo' }))).toEqual(['T1', 'T3', 'T5']);
    expect(titles(await list(projectId, { status: 'done' }))).toEqual(['T2', 'T4']);
    const none = await list(projectId, { status: 'in_progress' });
    expect(none.body).toEqual({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  it('walks through pages without gaps or repeats', async () => {
    const seen = [];
    for (const page of [1, 2, 3]) {
      const res = await list(projectId, { page, limit: 2 });
      expect(res.body.pagination).toEqual({ page, limit: 2, total: 5, totalPages: 3 });
      seen.push(...titles(res));
    }
    expect(seen).toEqual(['T1', 'T2', 'T3', 'T4', 'T5']);
  });

  it('keeps pages stable when tasks share a creation time', async () => {
    const id = await ctx.createProject(user);
    await ctx.pool.query(
      `INSERT INTO tasks (project_id, title) SELECT $1, 'S' || n FROM generate_series(1, 30) n`,
      [id],
    );
    const seen = [];
    for (const page of [1, 2, 3, 4, 5]) seen.push(...titles(await list(id, { page, limit: 6 })));
    expect(new Set(seen).size).toBe(30);
  });

  it('combines filtering and pagination, counting only matches', async () => {
    const res = await list(projectId, { status: 'todo', page: 2, limit: 2 });
    expect(titles(res)).toEqual(['T5']);
    expect(res.body.pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  it('returns an empty page past the end, still with the total', async () => {
    const res = await list(projectId, { page: 1_000_000, limit: 100 }).expect(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination.total).toBe(5);
  });

  it.each([
    ['status', 'status=blocked'],
    ['status', 'status=todo&status=done'],
    ['page', 'page=0'],
    ['page', 'page=1.5'],
    ['page', 'page=99999999999999999999'],
    ['limit', 'limit=0'],
    ['limit', 'limit=101'],
    ['limit', 'limit=ten'],
  ])('rejects an invalid %s: %s', async (path, query) => {
    const res = await request(ctx.app)
      .get(`/projects/${projectId}/tasks?${query}`)
      .auth(user.token, { type: 'bearer' });
    expectInvalid(res, path);
  });

  it('returns 404 for a missing project', async () => {
    await list(randomUUID()).expect(404);
  });
});
