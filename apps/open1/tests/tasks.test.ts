import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Project, Task } from '../src/types.js';
import { errorFields, useApi, type Account } from './helpers.js';

const api = useApi();
let owner: Account;
let project: Project;

beforeAll(async () => {
  owner = await api.account();
  project = await api.project(owner);
});

describe('POST /projects/:projectId/tasks', () => {
  const create = (body: object, projectId = project.id) =>
    api.send('post', `/projects/${projectId}/tasks`, owner).send(body);

  it('creates a task with every field', async () => {
    const assignee = await api.account();
    const input = {
      title: 'Write docs',
      dueDate: '2028-02-29',
      status: 'in_progress',
      priority: 'high',
      assigneeId: assignee.user.id,
    };
    const res = await create(input).expect(201);
    expect(res.body).toEqual({
      ...input,
      id: expect.any(String),
      projectId: project.id,
      createdAt: expect.any(String),
    });
  });

  it('applies defaults when only a title is given', async () => {
    const res = await create({ title: 'Minimal' }).expect(201);
    expect(res.body).toMatchObject({ status: 'todo', priority: 'medium', dueDate: null, assigneeId: null });
  });

  it("lets a member add tasks to a teammate's project", async () => {
    await api.task(await api.account(), project.id);
  });

  it('stores SQL in a title as plain text', async () => {
    const title = "'); DROP TABLE tasks; --";
    expect((await create({ title }).expect(201)).body.title).toBe(title);
  });

  it.each([
    ['title', { title: undefined }],
    ['title', { title: '' }],
    ['title', { title: 'x'.repeat(501) }],
    ['dueDate', { dueDate: '2027-02-29' }],
    ['dueDate', { dueDate: '0000-01-01' }],
    ['dueDate', { dueDate: '2027-01-01T00:00:00Z' }],
    ['status', { status: 'blocked' }],
    ['priority', { priority: 'urgent' }],
    ['assigneeId', { assigneeId: 'bob' }],
    ['assigneeId', { assigneeId: randomUUID() }],
  ])('rejects an invalid %s: %j', async (field, override) => {
    const res = await create({ title: 'T', ...override }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(errorFields(res.body)).toEqual([field]);
  });

  it('returns 404 for an unknown project and 400 for a malformed id', async () => {
    await create({ title: 'T' }, randomUUID()).expect(404);
    await create({ title: 'T' }, 'nope').expect(400);
  });
});

describe('GET /projects/:projectId/tasks', () => {
  let listed: Project;
  let created: Task[];
  const list = (query = '', projectId = listed.id) =>
    api.send('get', `/projects/${projectId}/tasks${query}`, owner);
  const titles = (body: { data: Task[] }) => body.data.map((t) => t.title);

  beforeAll(async () => {
    listed = await api.project(owner);
    created = [];
    const statuses = ['todo', 'done', 'todo', 'in_progress', 'todo'];
    for (const [i, status] of statuses.entries()) {
      created.push(await api.task(owner, listed.id, { title: `T${i + 1}`, status }));
    }
  });

  it("returns only that project's tasks, oldest first", async () => {
    const res = await list().expect(200);
    expect(res.body).toEqual({
      data: created,
      pagination: { page: 1, limit: 20, total: 5, totalPages: 1 },
    });
  });

  it('is readable by other members', async () => {
    await api.send('get', `/projects/${listed.id}/tasks`, await api.account()).expect(200);
  });

  it.each([
    ['todo', ['T1', 'T3', 'T5']],
    ['in_progress', ['T4']],
    ['done', ['T2']],
  ])('filters by status %s', async (status, expected) => {
    const res = await list(`?status=${status}`).expect(200);
    expect(titles(res.body)).toEqual(expected);
    expect(res.body.pagination.total).toBe(expected.length);
  });

  it('splits results into pages', async () => {
    const pages = await Promise.all([1, 2, 3].map((page) => list(`?limit=2&page=${page}`).expect(200)));
    expect(pages.map((p) => titles(p.body))).toEqual([['T1', 'T2'], ['T3', 'T4'], ['T5']]);
    expect(pages[1]!.body.pagination).toEqual({ page: 2, limit: 2, total: 5, totalPages: 3 });
  });

  it('combines filtering and pagination', async () => {
    const res = await list('?status=todo&limit=2&page=2').expect(200);
    expect(titles(res.body)).toEqual(['T5']);
    expect(res.body.pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  it('still reports the total past the last page', async () => {
    const res = await list('?page=99').expect(200);
    expect(res.body).toMatchObject({ data: [], pagination: { page: 99, total: 5 } });
  });

  it('pages consistently through tasks created at the same instant', async () => {
    const bulk = await api.project(owner);
    await api.pool.query(
      `INSERT INTO tasks (project_id, title) SELECT $1, 'B' || i FROM generate_series(1, 25) i`,
      [bulk.id],
    );
    const seen = new Set<string>();
    for (let page = 1; page <= 5; page++) {
      const res = await list(`?limit=5&page=${page}`, bulk.id).expect(200);
      for (const title of titles(res.body)) seen.add(title);
    }
    expect(seen.size).toBe(25);
  });

  it('returns an empty page for a project without tasks', async () => {
    const empty = await api.project(owner);
    const res = await list('', empty.id).expect(200);
    expect(res.body).toEqual({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
  });

  it.each([
    ['status', '?status=nope'],
    ['status', '?status=todo&status=done'],
    ['page', '?page=0'],
    ['page', '?page=1.5'],
    ['page', '?page=1000001'],
    ['limit', '?limit=0'],
    ['limit', '?limit=101'],
    ['limit', '?limit=abc'],
  ])('rejects an invalid %s: %s', async (field, query) => {
    const res = await list(query).expect(400);
    expect(errorFields(res.body)).toEqual([field]);
  });

  it('returns 404 for an unknown project', async () => {
    await list('', randomUUID()).expect(404);
  });
});
